"""Independent, read-only market radar and opt-in provider requests."""
import datetime as dt
import json
import re
import subprocess
from collections import defaultdict
from functools import lru_cache, partial
from pathlib import Path
from threading import Lock
from time import time, monotonic

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

import screen
from stockdb_local import query
from start_full_app import require_same_origin, daily, market

ROOT = Path(__file__).resolve().parent
DIST = ROOT.parent / 'runtime' / 'radar-dist'
TZ = dt.timezone(dt.timedelta(hours=8))
LOCKS = defaultdict(Lock)
CACHE = {}
DEFAULT_AUTHOR = "4df747be1bf143a998171ef03559b517"


def now():
    return dt.datetime.now(TZ)


@lru_cache(maxsize=2)
def sessions(bucket):
    return [day for day, bar in query("510300") if bar["status"] == "ok"]


def daily_snapshot(day, bucket):
    raw = screen.quotes(day, bucket)
    return screen.eligible(raw, day)


def market_day(day, previous, bucket):
    values = screen.overview(day, previous)
    stocks = values.pop('stocks')
    current = daily_snapshot(day, bucket)
    tags = screen.stock_labels(int(monotonic() // 3600))
    rows = []
    for code, (name, price, pct) in stocks.items():
        item = current[code]
        labels = tags.get(code, {})
        industry = (labels.get("申万一级") or [""])[0]
        concepts = list(dict.fromkeys(labels.get("概念", [])))
        rows.append([code, name, price, round(pct, 5) if pct is not None else None,
                     item["amount"], item["turnover"], industry, concepts])
    return dict(**values, rows=rows)


@lru_cache(maxsize=64)
def daily_summary(day, prior, bucket):
    result = screen.overview(day, prior)
    return [day, result['amount'], result['up'], result['down'], result['paired']]


def series(days, bucket):
    # Process oldest first, reusing adjacent snapshots. Only summaries are retained.
    return [daily_summary(day, prev, bucket) for prev, day in zip(days, days[1:])]


def fetch(url, **kwargs):
    import requests
    result = requests.request(kwargs.pop("method", "GET"), url, timeout=(4, 8), **kwargs)
    result.raise_for_status()
    return result


def ranks(source, day):
    if source == 'em':
        result = fetch("https://emappdata.eastmoney.com/stockrank/getAllCurrentList",
                       method="POST", json=dict(appId="appId01", globalId="786e4c21-70dc-435a-93bb-38",
                                                marketType="", pageNo=1, pageSize=100)).json()
        return [[x["sc"][2:], int(x["rk"])] for x in result['data']]
    if source == 'baidu':
        stamp = now()
        args = dict(bizType="wisexmlnew", dsp="iphone", product="search", style="tablelist",
                    market="ab", type="今日", day=stamp.strftime("%Y%m%d"), hour=stamp.hour,
                    pn=0, rn=20, finClientType="pc")
        data = fetch("https://finance.pae.baidu.com/selfselect/listsugrecomm", params=args).json()
        return [[str(x['code']).zfill(6), i] for i, x in enumerate(data['Result']['list']['body'], 1)]
    if source == "ths":
        # User-triggered only. The installed client owns its configuration and credentials.
        client = Path.home() / '.codex/skills/ifind-finance-data/call-node.js'
        if not client.is_file():
            raise ValueError("未配置本机 iFinD 客户端")
        stamp = dt.date.fromisoformat(day)
        prompt = stamp.strftime('%Y年%m月%d日') + '个股热度排名名次小于等于20的A股，按当日个股热度排名名次从小到大排列'
        script = """require(process.argv[1]).call('stock','search_stocks',{query:process.argv[2]})
          .then(r=>process.stdout.write(JSON.parse(r.data.result.content[0].text).data.answer))
          .catch(()=>process.exit(1))"""
        result = subprocess.run(['node', '-e', script, str(client), prompt], capture_output=True,
                                encoding="utf-8", timeout=40, check=True, cwd=client.parent)
        return parse_ifind(result.stdout, day)
    raise ValueError("未知来源")


def parse_ifind(table, day):
    # iFinD may return two different date columns and sort by today's rank.
    lines = [[c.strip() for c in line.strip().strip('|').split('|')]
             for line in table.splitlines() if line.strip().startswith('|')]
    column = lines[0].index("个股热度排名[" + day.replace('-', '') + "]")
    rows = [[line[0][:6], int(line[column].split('/')[0])] for line in lines[1:]
            if re.fullmatch(r'\d{6}\.(SZ|SH|BJ)', line[0])]
    if sorted(r[1] for r in rows) != list(range(1, 21)):
        raise ValueError("排名不完整")
    return rows


def parse_posts(html):
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(html, "html.parser")
    posts = {}
    for anchor in soup.select("a[href^='/a/']"):
        href = anchor["href"]
        if not re.fullmatch(r'/a/[a-zA-Z0-9]+', href) or href in posts:
            continue
        body = anchor.get_text(' ', strip=True)
        if not body:
            continue
        for box in anchor.find_parents("section", limit=4):
            prefix = box.get_text(' ', strip=True).split(body)[0]
            match = re.search(r'(\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?)\s+(.{1,100})$', prefix.strip())
            if match:
                posts[href] = dict(author=prefix.split()[0], date=match[1], title=match[2],
                                   text=body[:320], url='https://www.jiuyangongshe.com'+href)
                break
    return list(posts.values())


def feed(source, day, author=DEFAULT_AUTHOR):
    key = (source, day if source == 'ths' else author if source == 'jy' else 'live')
    with LOCKS[key]:
        old = CACHE.get(key)
        if old and time()-old["ts"] < (3600 if source == 'ths' else 600):
            return old
        try:
            if source == 'jy':
                data = parse_posts(fetch('https://www.jiuyangongshe.com/u/' + author,
                                         allow_redirects=False).content.decode('utf8'))
            else:
                data = ranks(source, day)
                if (any(not re.fullmatch(r'[0-9]{6}', c) or not 1 <= r <= 100 for c, r in data)
                        or len({c for c, _ in data}) != len(data)
                        or len({r for _, r in data}) != len(data)):
                    raise ValueError("榜单格式异常")
                data.sort(key=lambda x: x[1])
            if not data:
                raise ValueError("没有数据")
            CACHE[key] = dict(ts=time(), at=now().strftime('%Y-%m-%d %H:%M'), data=data)
            return CACHE[key]
        except Exception:
            if old:
                return dict(**old, stale=True)
            raise HTTPException(503, "暂未取到数据，请稍后重试或检查来源权限") from None


def endpoint(kind: str, request: Request, *, port: int, day: str = "", author: str = DEFAULT_AUTHOR):
    require_same_origin(request, port)
    try:
        if kind not in ('dates','board','series','jy','em','baidu','ths'):
            raise HTTPException(404)
        if kind == 'jy':
            if not re.fullmatch('[a-zA-Z0-9]{6,48}', author):
                raise HTTPException(400, "作者标识无效")
            return feed(kind, "", author)
        if kind in ('em','baidu'):
            return feed(kind, "")
        dates = sessions(int(time() // 180))
        if kind == "dates":
            return dates
        if day not in dates:
            raise HTTPException(400, "请选择有数据的交易日")
        if kind == 'ths':
            return feed(kind, day)
        i = dates.index(day)
        bucket = int(monotonic() // 180)
        if kind == 'board':
            return market_day(day, dates[i-1] if i else None, bucket)
        with LOCKS["series"]:
            return series(dates[max(0, i-30):i+1], bucket)
    except HTTPException:
        raise
    except Exception:
        return JSONResponse({"detail": "本机行情暂不可用，请检查 StockDB 7899 及日线同步。"}, status_code=503)


class RadarHome:
    """Leave the upstream CLI free to register its own SPA fallback at '/'."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if (scope['type'] == 'http' and scope['method'] == 'GET'
                and scope['path'] == '/' and not scope.get('query_string')):
            return await RedirectResponse('/radar/')(scope, receive, send)
        await self.app(scope, receive, send)


def attach(app, port):
    if not (DIST/'index.html').is_file():
        return False

    app.add_middleware(RadarHome)
    app.add_api_route('/local/radar/{kind}', partial(endpoint, port=port), methods=['GET'])
    app.mount('/radar', StaticFiles(directory=DIST, html=True), name='radar')
    return True


if __name__ == "__main__":
    import argparse
    import uvicorn
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8902)
    args = parser.parse_args()
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    if not attach(app, args.port):
        raise SystemExit("Build the radar first: node integration/radar/build.mjs")
    app.add_api_route('/local/market/{kind}/{day}', partial(market, port=args.port), methods=['GET'])
    app.add_api_route('/local/daily/{code}', partial(daily, port=args.port), methods=['GET'])
    uvicorn.run(app, host='127.0.0.1', port=args.port)
