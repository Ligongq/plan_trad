"""Read local StockDB A-share bars without applying research or ST filters."""

from functools import lru_cache
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
import http.client
import json
import math
from urllib.parse import urlencode


# 302132 is a ChiNext share. 689xxx depositary receipts are not A shares.
_A_SHARES = ("000", "001", "002", "003", "300", "301", "302",
             "600", "601", "603", "605", "688")
_FIELDS = "code,date,name,open,high,low,close,volume,amount,is_st,turnover"
_MAX_BYTES = 12 * 1024 * 1024


def _read(prefix: str, first: str, last: str, keys=False) -> list:
    params = {"cmd": "vals", "t": "日k", "k1": "qz:" + prefix,
              "k2": f"fwd:{first},{last}", "json": 1, "ap": "get." + _FIELDS}
    if keys:
        params["cmd"] = "keys"
        del params["ap"]
    conn = http.client.HTTPConnection("127.0.0.1", 7899, timeout=45)
    try:
        conn.request("GET", "/?" + urlencode(params))
        response = conn.getresponse()
        size = response.length
        raw = response.read(_MAX_BYTES + 1)
        if response.status != 200:
            raise ValueError(f"StockDB {prefix} HTTP {response.status}")
        if len(raw) > _MAX_BYTES or (size is not None and size != len(raw)):
            raise ValueError(f"StockDB {prefix} 响应过大或不完整")
    finally:
        conn.close()
    rows = json.loads(raw)
    if not isinstance(rows, list):
        raise ValueError(f"StockDB {prefix} 未返回日线列表")
    return rows


def _load(start: date, end: date, prefixes: list[str]) -> dict[str, list[dict]]:
    sessions = {}
    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        if day.weekday() < 5:
            sessions[day.strftime("%Y%m%d")] = day.isoformat()
    first, last = start.strftime("%Y%m%d"), end.strftime("%Y%m%d")
    result = {}
    # Bound outstanding requests as well as the number of worker threads.
    with ThreadPoolExecutor(max_workers=3) as pool:
        for i in range(0, len(prefixes), 3):
            tasks = [(p, pool.submit(_read, p, first, last)) for p in prefixes[i:i+3]]
            for prefix, task in tasks:
                rows = task.result()
                if len(rows) > len(sessions) * 10 ** (6 - len(prefix)):
                    raise ValueError(f"StockDB {prefix} 超出日期或代码范围")
                names = {}
                keys = None
                for index, row in enumerate(rows):
                    if row is None:
                        if keys is None:
                            keys = _read(prefix, first, last, keys=True)
                            expected = [f"日k:{r[0]}:{r[1]}" if r else None for r in rows]
                            if len(keys) != len(rows) or any(k != e for k,e in zip(keys,expected) if e):
                                raise ValueError("StockDB 空行无法定位")
                        _, code, stamp = keys[index].split(":")
                        if not code.startswith(prefix) or stamp not in sessions:
                            raise ValueError("StockDB 空行键异常")
                        if code.startswith(_A_SHARES):
                            result.setdefault(code, []).append(dict(date=sessions[stamp], missing=True, is_st=None))
                        continue
                    if not isinstance(row, list) or len(row) != 11:
                        raise ValueError(f"StockDB {prefix} 日线字段不完整")
                    code, stamp, name, o, h, low, c, volume, amount, st, turn = row
                    if (not isinstance(code, str) or len(code) != 6 or not code.isdigit()
                            or not code.startswith(prefix) or str(stamp) not in sessions):
                        raise ValueError(f"StockDB {prefix} 代码或日期异常 {code}/{stamp}")
                    if not code.startswith(_A_SHARES):
                        continue
                    if not all(type(v) in (int, float) and math.isfinite(v) and v >= 0
                               for v in (o, h, low, c, volume, amount)):
                        raise ValueError(f"StockDB {code}/{stamp} 价格或量额异常")
                    if type(turn) not in (int, float) or not math.isfinite(turn) or turn < 0:
                        turn = None
                    if not isinstance(name, str):
                        name = ""
                    bars = result.setdefault(code, [])
                    bars.append(dict(date=sessions[str(stamp)], name=names.setdefault(name, name),
                                     o=o, h=h, l=low, c=c, volume=volume, amount=amount,
                                     turnover=turn, is_st=st if type(st) is bool else None))
    for code, bars in result.items():
        bars.sort(key=lambda b: b["date"])
        for a, b in zip(bars, bars[1:]):
            if a["date"] == b["date"]:
                raise ValueError(f"StockDB 重复日线 {code}/{a['date']}")
    return result


def snapshot(day: str) -> dict[str, list[dict]]:
    """One exact day, without falling back to another session."""
    end = date.fromisoformat(day)
    return _load(end, end, ["00", "30", "60", "68"])


def history(day: str) -> dict[str, list[dict]]:
    """Use the same 510-day lookback for every stock, with no synthetic bars."""
    end = date.fromisoformat(day)
    # Four digits limit each projection to 100 codes × at most 365 weekdays.
    prefixes = [p + str(digit) for p in _A_SHARES for digit in range(10)]
    result = _load(end - timedelta(days=510), end, prefixes)
    # Verify that prefix slicing did not drop the tail of any security.
    latest = snapshot(day)
    actual = {code: bars[-1] for code, bars in result.items() if bars[-1]["date"] == day}
    if actual != {code: bars[0] for code, bars in latest.items()}:
        raise ValueError(f"StockDB {day} 历史分片与当日横截面不一致")
    return result


@lru_cache(maxsize=1)
def stock_labels(bucket):
    """Current display labels only. Never an input to historical calculations."""
    conn = http.client.HTTPConnection("127.0.0.1", 7899, timeout=8)
    try:
        conn.request("GET", "/?" + urlencode({"cmd":"get","t":"板块*","json":1}))
        response = conn.getresponse()
        raw = response.read(_MAX_BYTES+1)
        if response.status != 200 or len(raw)>_MAX_BYTES:
            return {}
        tags = {}
        for _, board in json.loads(raw):
            if not isinstance(board,dict):
                continue
            category, name = board.get("category"), board.get("name")
            if category not in ("申万一级","申万二级","概念") or not isinstance(name,str):
                continue
            for code in board.get("symbols") or []:
                if isinstance(code,str) and len(code)==6 and code.isdigit():
                    tags.setdefault(code,{}).setdefault(category,[]).append(name)
        return tags
    except (OSError, http.client.HTTPException, ValueError, TypeError):
        return {}
    finally:
        conn.close()
