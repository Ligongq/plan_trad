"""Read-only Web-Trade feeds. Shanghai timestamps are acquisition times, not publication times.

Optional UTF-8 CSV in runtime/radar-feeds (YYYY-MM-DD = observation date)
  tdx-YYYY-MM-DD.csv   day,source,at,code,rank   (also ths/em/baidu)
  zt-YYYY-MM-DD.csv    day,source,at,code,name,close,streak,first,last,breaks
For zt use source=em, prices in yuan, optional last four columns. A file is
one snapshot. CSV is user-provided evidence and is always labelled as such.
"""
import csv
import datetime as dt
import json
import os
import re
from decimal import Decimal, InvalidOperation
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from time import monotonic

import requests
import screen

ROOT = Path(__file__).resolve().parents[1] / "runtime" / "radar-feeds"
TZ = dt.timezone(dt.timedelta(hours=8))
STAMP = "%Y-%m-%d %H:%M"
CUTOFF = dt.time(22)
CLOSE = dt.time(15, 5)
ORIGINS = {"ths": "同花顺小时榜", "em": "东方财富人气榜", "tdx": "通达信热榜",
           "baidu": "百度热搜", "zt": "东方财富收盘涨停池"}
LOCKS = {key: Lock() for key in ORIGINS}
THS = "https://eq.10jqka.com.cn/open/api/hot_list/v1/hot_stock/a/hour/data.txt"
ZT = "https://push2ex.eastmoney.com/getTopicZTPool"


def now():
    return dt.datetime.now(TZ)


def _day(day):
    if not isinstance(day, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", day):
        raise ValueError("日期格式应为 YYYY-MM-DD")
    if dt.date.fromisoformat(day) > now().date():
        raise ValueError("不能查询未来日期")
    return day


def _save(path, snapshot):
    path.parent.mkdir(exist_ok=True, parents=True)
    with NamedTemporaryFile("w", encoding="utf8", dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        json.dump(snapshot, out, ensure_ascii=False, allow_nan=False)
    try:
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def _csv(path, day, source):
    if path.stat().st_size > 2_000_000:
        raise ValueError("CSV 文件过大")
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    if not rows or any(r.get("day") != day or r.get("source") != source or
                       not r.get("at") or r["at"] != rows[0]["at"] for r in rows):
        raise ValueError("CSV 日期、来源或快照时间不一致")
    stamp = dt.datetime.strptime(rows[0]["at"], STAMP).replace(tzinfo=TZ)
    if stamp > now():
        raise ValueError("CSV 快照时间晚于当前时间")
    return rows, stamp


def _ranks(rows):
    if not rows:
        raise ValueError("榜单为空")
    data = []
    codes, ranks = set(), set()
    for code, rank in rows:
        if (not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code)
                or not re.fullmatch("[1-9][0-9]{0,4}", str(rank))
                or code in codes or int(rank) in ranks):
            raise ValueError("热榜代码或排名无效、重复")
        codes.add(code)
        ranks.add(int(rank))
        data.append([code, int(rank)])
    return sorted(data, key=lambda x: x[1])


def _latest(source, day, loader):
    if source == "ths":
        result = requests.get(THS, timeout=(3, 6))
        result.raise_for_status()
        body = result.json()
        if body["status_code"] != 0:
            raise ValueError("同花顺小时榜暂不可用")
        return [[x["code"], x["order"]] for x in body["data"]["stock_list"]]
    if not loader:
        raise ValueError("未配置榜单来源")
    return loader(source, day)


def hot(source, day="", loader=None):
    """Never project a current ranking onto a past date or fetch after the cutoff."""
    if source not in LOCKS or source == "zt":
        raise ValueError("未知热榜")
    day = _day(day or now().date().isoformat())
    path = ROOT / f"{source}-{day}.json"
    with LOCKS[source]:
        stamp = now()
        imported = path.with_suffix(".csv")
        if imported.is_file():
            try:
                rows, at = _csv(imported, day, source)
                if at.date().isoformat() != day or at.time() > CUTOFF:
                    raise ValueError("热榜日期不符或超过 22:00 截点")
                data = _ranks([[x["code"], x["rank"]] for x in rows])
                return dict(day=day, source=source, at=at.strftime(STAMP), ts=at.timestamp(),
                            data=data, origin=ORIGINS[source] + " · 本地 CSV", stale=False)
            except (KeyError, TypeError, csv.Error) as exc:
                raise ValueError("请检查 CSV 列 day,source,at,code,rank") from exc
        if source == "tdx":
            raise ValueError(f"通达信未接入公开热榜接口，请导入 runtime/radar-feeds/{imported.name}")
        old = None
        if path.is_file():
            try:
                saved = json.loads(path.read_text("utf8"))
                at = dt.datetime.fromtimestamp(saved["ts"], TZ)
                if (saved["source"] == source and saved["day"] == at.date().isoformat() == day
                        and at.time() <= CUTOFF and at <= stamp and at.strftime(STAMP) == saved["at"]):
                    saved["data"] = _ranks(saved["data"])
                    old = saved
            except (KeyError, TypeError, ValueError, OverflowError):
                pass
        if day != stamp.date().isoformat() or stamp.time() >= CUTOFF:
            if old:
                return dict(old, stale=True)
            raise ValueError("该日 22:00 前没有保存快照，不能用当前榜单补历史")
        if old and stamp.timestamp() - old["ts"] < 300:
            return old
        try:
            data = _ranks(_latest(source, day, loader))
            at = now()
            if at.date().isoformat() != day or at.time() > CUTOFF:
                raise ValueError("数据到达时已过 22:00")
            result = dict(day=day, source=source, at=at.strftime(STAMP), ts=at.timestamp(),
                          data=data, origin=ORIGINS[source], stale=False)
            _save(path, result)
            return result
        except Exception as exc:
            if old:
                return dict(old, stale=True)
            raise ValueError(ORIGINS[source] + "不可用或未在 22:00 前取得快照") from exc


def _number(value, positive=False):
    if value in ("", None):
        return None
    if not re.fullmatch("[0-9]{1,5}", str(value)) or (positive and not int(value)):
        raise ValueError("涨停池计数字段异常")
    return int(value)


def _clock(value):
    if value in (None, "", 0):
        return None
    text = str(value)
    if re.fullmatch("[0-9]{5,6}", text):
        text = text.zfill(6)
        text = f"{text[:2]}:{text[2:4]}:{text[4:]}"
    return dt.time.fromisoformat(text).strftime("%H:%M:%S")


def _normalize(rows, *, pool=False):
    repeated = set()
    result = {}
    for item in rows:
        code = item["code"]
        price = Decimal(str(item["close"]))
        if (not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code)
                or not price.is_finite() or price <= 0):
            raise ValueError("涨停池代码重复或价格异常")
        if code in result:
            if not pool:
                raise ValueError("CSV 代码重复")
            repeated.add(code)
        result[code] = dict(code=code, name=item["name"], close=str(price), amount=item.get("amount"),
                            first=_clock(item.get("first")), last=_clock(item.get("last")),
                            streak=_number(item.get("streak"), True), breaks=_number(item.get("breaks")))
    if not result:
        raise ValueError("未返回可核验的收盘榜单")
    return [row for code, row in result.items() if code not in repeated]


def _pool(day, body):
    data = body.get("data")
    # qdate is shared across responses for distinct requested dates. Never use it
    # to assign a bar to a session. Cross-check amount + price per symbol below.
    if body["rc"] != 0 or not data:
        raise ValueError("东方财富未返回该交易日的涨停池")
    if not isinstance(data.get("pool"), list) or len(data["pool"]) != data.get("tc"):
        raise ValueError("东方财富榜单截断或数量不符")
    qdate = dt.datetime.strptime(str(data["qdate"]), "%Y%m%d").date()
    if not dt.date.fromisoformat(day) <= qdate <= now().date():
        raise ValueError("涨停池返回的行情时间范围异常")
    return _normalize((dict(code=x["c"], name=x["n"], close=Decimal(str(x["p"])) / 1000,
                           amount=x["amount"], first=x.get("fbt"), last=x.get("lbt"), streak=x.get("lbc"),
                           breaks=x.get("zbc")) for x in data["pool"]), pool=True)


def _evidence(day, *, reverse=False):
    stamp = now()
    earliest = dt.datetime.combine(dt.date.fromisoformat(day), CLOSE, TZ)
    if stamp < earliest:
        raise ValueError("当日 15:05 后才读取收盘池")
    order = 'desc' if reverse else 'asc'
    path = ROOT / (f"zt-{day}-desc.json" if reverse else f"zt-{day}.json")
    imported = path.with_suffix(".csv")
    origin = ORIGINS["zt"]
    if not reverse and imported.is_file():
        rows, at = _csv(imported, day, "em")
        if at < earliest:
            raise ValueError("导入的涨停池早于当日收盘")
        return _normalize(rows), at.strftime(STAMP), origin + " · 本地 CSV", len(rows), None
    if path.is_file():
        saved = json.loads(path.read_text("utf8"))
        at = dt.datetime.strptime(saved["at"], STAMP).replace(tzinfo=TZ)
        if saved["source"] != ZT or saved.get("day") != day or not earliest <= at <= stamp:
            raise ValueError("缓存来源或时间异常")
        data = saved["body"]["data"]
        return _pool(day, saved["body"]), saved["at"], origin, data["tc"], data["qdate"]
    response = requests.get(ZT, params=dict(ut="7eea3edcaed734bea9cbfc24409ed989",
        dpt="wz.ztzt", Pageindex=0, pagesize=500, sort="fbt:" + order, date=day.replace("-", "")),
        timeout=(3, 6))
    response.raise_for_status()
    body = response.json()
    rows = _pool(day, body)
    at = now().strftime(STAMP)
    _save(path, dict(source=ZT, day=day, at=at, body=body, order=order))
    return rows, at, origin, body["data"]["tc"], body["data"]["qdate"]


def _verified_pool(evidence, bars, online):
    result, conflicts = {}, set()
    for item in evidence:
        code = item["code"]
        if code not in bars:
            continue
        bar, amount = bars[code], item["amount"]
        if (Decimal(str(bar["c"])) != Decimal(item["close"])
                or bar.get("h", bar["c"]) != bar["c"]
                or (online and (type(amount) not in (int, float) or not amount > 0
                                or not abs(bar["amount"] - amount) <= 10_000))):
            conflicts.add(code)
        else:
            result[code] = item
    return result, conflicts


def ladder(days, *, previous=None, repair=False):
    """Use ordered exchange sessions from the caller. Non-membership proves nothing."""
    if not days or len(days) > 5 or list(days) != sorted(set(days)):
        raise ValueError("请传入最近 1 至 5 个升序交易日")
    days = [_day(day) for day in days]
    meta, rows, history, issues = [], {}, [], []
    bucket = int(monotonic() // 180)
    prior = {}
    if previous and _day(previous) < days[0]:
        try:
            prior = screen.eligible(screen.quotes(previous, bucket), previous)
        except (OSError, ValueError):
            pass
    for i, day in enumerate(days):
        state = dict(day=day, origin=ORIGINS["zt"], at=None, count=None, error=None)
        meta.append(state)
        history.append({})
        issues.append(set())
        try:
            bars = screen.eligible(screen.quotes(day, bucket), day)
            history[i] = bars
            if not bars:
                raise ValueError("缺少沪深非 ST 日线")
            with LOCKS["zt"]:
                evidence, state["at"], state["origin"], state["raw"], state["qdate"] = _evidence(day)
            online = state["qdate"] is not None
            valid, conflicts = _verified_pool(evidence, bars, online)
            issues[i] = conflicts
            state.update(count=0, excluded=sum(e["code"] not in bars for e in evidence),
                         conflicts=state["raw"] - len(evidence) + len(conflicts), recovered=0)
            if repair and online and state["conflicts"]:
                try:
                    with LOCKS["zt"]:
                        other, at, _, total, qdate = _evidence(day, reverse=True)
                    if total != state["raw"] or qdate != state["qdate"]:
                        raise ValueError("两次返回的批次不同")
                    extra, mismatched = _verified_pool(other, bars, True)
                    state.update(secondAt=at, secondConflicts=total-len(other)+len(mismatched))
                    for code, item in extra.items():
                        if code not in valid:
                            valid[code] = item
                            state["recovered"] += 1
                        elif any(valid[code][k] != item[k] for k in ("streak","first","last","breaks")):
                            valid[code] = {**valid[code], "streak":None, "first":None, "last":None, "breaks":None}
                            state["metadataConflict"] = state.get("metadataConflict",0)+1
                except (OSError, ValueError, KeyError, TypeError, InvalidOperation, requests.RequestException):
                    state["retryError"] = "倒序快照不可用或批次不同"
            for code,item in valid.items():
                state["count"] += 1
                record = rows.setdefault(code, dict(code=code, pattern=[None] * len(days),
                                                     hits=0, streak=None, first=None, last=None, breaks=None))
                record.update(name=bars[code]["name"] or item["name"], latest=day)
                record["pattern"][i] = True
                record["hits"] += 1
                if i == len(days) - 1:
                    for field in ("first", "last", "streak", "breaks"):
                        record[field] = item[field]
            if not state["count"]:
                state["error"] = "无可交叉核验的涨停记录"
        except (OSError, requests.RequestException):
            state["error"] = "来源、行情或本地快照不可用"
        except (KeyError, TypeError, InvalidOperation, csv.Error, json.JSONDecodeError):
            state["error"] = "涨停池字段异常"
        except ValueError as exc:
            state["error"] = str(exc)
    for code, record in rows.items():
        cells = []
        for i, bars in enumerate(history):
            bar = bars.get(code)
            pre = (history[i-1] if i else prior).get(code)
            change = round((bar["c"]/pre["c"]-1)*100, 2) if bar and pre else None
            if record["pattern"][i]:
                kind = "verified"
            elif not bar:
                kind = "unavailable"
            elif code in issues[i]:
                kind = "conflict"
            elif bar.get("h",bar["c"]) > bar["c"]:
                kind = "below_high"
            else:
                kind = "unverified"
            cells.append(dict(kind=kind, change=change, close=bar["c"] if bar else None))
        record["cells"] = cells
    ranked = sorted(rows.values(), key=lambda x: (not x["pattern"][-1], -(x["streak"] or 0),
                                                  -x["hits"], x["code"]))
    return dict(day=days[-1], days=meta, rows=ranked, notes=[
        "东方财富按日请求，qdate 可能为最新日。联网榜逐只核对 StockDB 沪深非 ST 收盘价与成交额（容差 1 万元），CSV 只核对收盘价。未入榜、重复、冲突或缺数均保留未知。",
        "连板由当日榜单提供，窗口板数是已核对的最低次数。抓取时间不代表历史可知时间，不能作为法定限价或成交证据。"])

