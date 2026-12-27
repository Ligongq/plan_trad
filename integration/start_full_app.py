"""Run the complete upstream application with a local StockDB bridge."""

import argparse
from datetime import date
from functools import partial
from http.client import HTTPException as UpstreamHTTPError
import os
from pathlib import Path
import sys

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

from stockdb_local import SYMBOL, query
from screen import overview, screen


def market(kind: str, day: date, request: Request, *, port: int, previous: date | None = None, recent: str = ""):
    require_same_origin(request, port)
    if day > date.today() or day.year < 1990 or (previous and previous >= day):
        raise HTTPException(400, "回放日期无效")
    try:
        if kind == "overview":
            dates = recent.split(",") if recent else []
            if dates and (len(dates)>6 or dates!=sorted(set(dates)) or dates[-1]!=day.isoformat()
                          or any(date.fromisoformat(d).isoformat()!=d for d in dates)):
                raise HTTPException(400, "Invalid breadth window")
            payload = overview(day.isoformat(), previous.isoformat() if previous else None, dates)
        elif kind == "screen":
            payload = screen(day.isoformat())
        else:
            raise HTTPException(404, "未知行情查询")
        return JSONResponse(payload, headers={"Cache-Control": "no-store"})
    except (ValueError, KeyError, TypeError, OverflowError, OSError, UpstreamHTTPError) as exc:
        return JSONResponse({"error": f"行情计算未完成 · {exc}"}, status_code=503)


def require_same_origin(request: Request, port: int) -> None:
    if (request.headers.get('host') != f'127.0.0.1:{port}'
            or request.headers.get('x-webtrade') != 'daily'
            or request.headers.get('sec-fetch-site', 'same-origin') != 'same-origin'):
        raise HTTPException(403, 'Local Web-Trade requests only')


def groups(request: Request, *, port: int, path: Path | None):
    require_same_origin(request, port)
    if path is None:
        return {'csv': ''}
    try:
        with path.open('rb') as handle:
            data = handle.read(1024 * 1024 + 1)
    except OSError as exc:
        raise HTTPException(503, 'Local group CSV is unavailable') from exc
    if len(data) > 1024 * 1024:
        raise HTTPException(413, 'Group CSV exceeds 1 MiB')
    try:
        return {'csv': data.decode('utf-8-sig')}
    except UnicodeDecodeError as exc:
        raise HTTPException(422, 'Group CSV must use UTF-8') from exc


def daily(code: str, request: Request, *, port: int):
    require_same_origin(request, port)
    if not SYMBOL.fullmatch(code):
        raise HTTPException(400, 'Invalid security code')
    try:
        return {'code': code, 'rows': query(code)}
    except OSError:
        return JSONResponse({'error': '无法连接本机 StockDB 7899', 'offline': True}, status_code=503)
    except (ValueError, KeyError, TypeError, OverflowError, UpstreamHTTPError):
        return JSONResponse({'error': 'StockDB 日线无有效数据或字段异常'}, status_code=502)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, required=True)
    parser.add_argument('--port', type=int, default=8901)
    parser.add_argument('--groups', type=Path)
    args = parser.parse_args()
    app_root = args.app.resolve(strict=True)
    if not (app_root / 'frontend/dist/index.html').is_file():
        parser.error('Build the upstream frontend first')
    if args.groups:
        args.groups = args.groups.resolve(strict=True)
    isolated_home = app_root.parent / 'app-home'
    isolated_home.mkdir(exist_ok=True)
    os.environ['VIBE_TRADING_HOME'] = str(isolated_home)
    os.environ['VIBE_TRADING_ENABLE_SCHEDULER'] = '0'
    os.environ['VIBE_TRADING_BACKGROUND_WAKE'] = '0'
    os.environ['VIBE_TRADING_PAPER_AUTO_SETTLE'] = '0'
    sys.path.insert(0, str(app_root / 'agent'))
    os.chdir(app_root / 'agent')
    from api_server import app, serve_main
    from radar_api import attach
    attach(app, args.port)

    app.add_api_route('/local/groups', partial(groups, port=args.port, path=args.groups), methods=['GET'])
    app.add_api_route('/local/market/{kind}/{day}', partial(market, port=args.port), methods=['GET'])
    app.add_api_route('/local/daily/{code}', partial(daily, port=args.port), methods=['GET'])
    return serve_main(['--host', '127.0.0.1', '--port', str(args.port)])


if __name__ == '__main__':
    raise SystemExit(main())
