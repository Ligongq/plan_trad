"""Independent Web-Trade server. No upstream checkout, account or Node runtime required."""
import argparse
import datetime as dt
import json
import logging
from functools import lru_cache, partial
from pathlib import Path
from threading import Event, Thread
from time import monotonic

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, Response
from fastapi.middleware.trustedhost import TrustedHostMiddleware

import radar_cache
import radar_feeds as feeds
import screen
from stockdb_local import query
from start_full_app import daily, require_same_origin, market

BASE = Path(__file__).resolve().parent
WORK = BASE.parent / "workspace"
RUNTIME = BASE.parent / "runtime"


def read(path):
    return path.read_text(encoding="utf-8-sig")


def page():
    html = read(WORK / 'index.html').split('<script src="pulse.js"')[0]
    html = html.replace("connect-src 'none'", "connect-src 'self'").replace(
        '<script src="market.js"></script>', '').replace('<link rel="stylesheet" href="lead.css">','').replace(
        '<link rel="stylesheet" href="calendar.css">','')
    html = html.replace('<button id="open"', '<input hidden id="dictFiles" type="file" multiple accept=".blk,.csv"><button id="dictionary">载入分组</button><button id="stockdb" hidden class="primary">连接 StockDB</button><button id="open"')
    html = html.replace('<canvas id="chart"', '<div id="waiting"><div><strong>正在读取行情</strong></div><p>成交量</p></div><canvas id="chart"')
    html = html.replace('2　选择多个题材文件','2　<span id="dictNote">选择多个题材文件</span>').replace('<b>沪深300</b>', '<b id="benchName">沪深300</b>')
    html = html.replace('<div id="screenPanel"></div>', read(BASE/'desk.html')).replace(
        '<input id="timeline"', '<div id="studyPanel"></div><input id="timeline"').replace(
        '<div class="chart-controls">','<div class="chart-controls"><select id="advanced" aria-label="技术副图"><option value="none">成交量</option>'+''.join(
        f'<option value="{key}">量 + {key.upper()}</option>' for key in ('macd','kdj','rsi','obv'))+'</select>')
    html = html.replace('<span id="mode">','<a href="http://127.0.0.1:8899/backtest-tasks" target="_blank" rel="noopener">本机回测 ↗</a><span id="mode">')
    return html + '<script src="/desk.js"></script>'


def bundle():
    app = read(WORK / 'app.js').replace('window.localGroups || []', 'localFiles').replace(
        '  data=next;', '  enableQuotes(true);\n  data=next;').replace(
        '  if (typeof renderSignals==="function") renderSignals(mode);',
        '  renderSignals(mode); deskRender(mode);')
    return '"use strict";(()=>{let active=true,savedReplay;\n' + '\n;\n'.join([
        *(read(WORK/f'{name}.js') for name in ('market','indicators','focus','pulse','leadership','lead-ui','calendar')),
        app, *(read(BASE/f'{name}.js') for name in ('panel','screen','desk_study','desk','desk_positions','desk_pages','stockdb'))
    ])+'\n})();'


@lru_cache(maxsize=2)
def dates(bucket):
    return [d for d,b in query('510300') if b['status']=='ok']


def em(source, day):
    import requests
    r = requests.post("https://emappdata.eastmoney.com/stockrank/getAllCurrentList",
                      json=dict(appId="appId01", globalId="786e4c21-70dc-435a-93bb-38", marketType="",
                                pageNo=1, pageSize=100), timeout=(3, 6))
    r.raise_for_status()
    return [[x['sc'][2:], int(x['rk'])] for x in r.json()['data']]


def archive(stop):
    last = None
    while not stop.is_set():
        now = feeds.now()
        if now.hour==21 and now.minute>=57 and last!=now.date():
            last=now.date()
            for k in ('em','ths'):
                try:
                    feeds.hot(k, now.date().isoformat(), em)
                except Exception:
                    logging.exception("热榜收盘快照不可用 %s", k)
        stop.wait(30)


def groups_text(path):
    if path:
        return read(path)
    path = RUNTIME/'leadership-validation/quotes.json'
    if path.is_file():
        return json.loads(read(path))['groups']
    return 'group,symbol,name\n基础,sh600000,浦发银行\n基础,sz000001,平安银行'


@lru_cache(maxsize=36)
def leaders(day, prev, bucket):
    stats=screen.overview(day,prev)
    eligible=screen.eligible(screen.quotes(day,bucket),day)
    return {code:(x[0],x[2],eligible[code]['amount']) for code,x in stats['stocks'].items()},stats['amount']


def rotation(ds, label, code):
    tags=screen.stock_labels(int(monotonic()//3600))
    universe={k for k,v in tags.items() if k!=code and label in v.get('概念',[])}
    trail=[]
    for prev, day in zip(ds,ds[1:]):
        daily_rows,amount=leaders(day,prev,int(monotonic()//180))
        subset=[daily_rows[k] for k in sorted(universe & daily_rows.keys())]
        valid=[x for x in subset if x[1] is not None]
        trail.append(dict(day=day,n=len(valid),up=sum(x[1]>0 for x in valid),
                     share=sum(x[2] for x in subset)/amount*100 if subset and amount else None,
                     lead=max(valid,key=lambda x:x[1])[0] if valid else None))
    return trail


def create(port, path=None):
    app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
    app.add_middleware(TrustedHostMiddleware,allowed_hosts=['127.0.0.1'])
    app.add_api_route('/local/daily/{code}',partial(daily,port=port),methods=['GET'])
    app.add_api_route('/local/market/{kind}/{day}',partial(market,port=port),methods=['GET'])

    @app.get('/')
    @app.get('/web-trade')
    def home():
        return HTMLResponse(page(),headers={'Cache-Control':'no-store'})

    @app.get('/desk.js')
    def js():
        return Response(bundle(),media_type='application/javascript',headers={'Cache-Control':'no-store'})

    @app.get('/style.css')
    def css():
        return Response('\n'.join(read(x) for x in (WORK/'style.css',BASE/'panel.css',WORK/'lead.css',
                         WORK/'calendar.css', BASE/'desk.css',BASE/'desk_study.css', BASE/'desk_pages.css', BASE/'desk_positions.css')),media_type='text/css',
                         headers={'Cache-Control':'no-store'})

    @app.get('/local/{kind}')
    def local(kind: str,request: Request,day: str='',mode: str='run',label: str='',code: str=''):
        require_same_origin(request,port)
        try:
            if kind=='groups':
                return {'csv':groups_text(path)}
            if kind in ('em','ths','tdx'):
                return feeds.hot(kind,day,em)
            ds=dates(int(monotonic()//180))
            if day not in ds:
                raise ValueError("观察日缺少基准日线")
            i=ds.index(day)
            if kind=='ladder':
                return feeds.ladder(ds[max(0,i-4):i+1], previous=ds[i-5] if i>=5 else None, repair=True)
            if kind=='scan':
                return radar_cache.snapshot(day,mode)
            if kind=='labels':
                return screen.stock_labels(int(monotonic()//3600))
            if kind=='peers':
                return rotation(ds[max(0,i-5):i+1],label,code)
            raise HTTPException(404)
        except ValueError as exc:
            raise HTTPException(422,str(exc)) from exc
        except (OSError,KeyError,TypeError) as exc:
            raise HTTPException(503,'行情或快照不可用，请核对 StockDB 连接') from exc
    return app


if __name__ == '__main__':
    import uvicorn
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8910)
    parser.add_argument('--groups',type=Path)
    args=parser.parse_args()
    stop=Event()
    Thread(target=archive,args=(stop,),daemon=True).start()
    try:
        uvicorn.run(create(args.port,args.groups),host='127.0.0.1',port=args.port)
    finally:
        stop.set()

