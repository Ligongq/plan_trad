"""Loopback-only read adapter for the free-stockdb daily table and Web-Trade."""
import datetime as dt
import http.client
import json
import math
import re
import socket
import subprocess
import time
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode
from preview import Preview, DIST

ROOT = Path(__file__).resolve().parent
DB_PORT = 7899
SYMBOL = re.compile(r'(?:60[0135]|00[0123]|30[012]|688)[0-9]{3}|510300')
MAX_BYTES = 12 * 1024 * 1024


def read_daily(code, pattern):
    if not SYMBOL.fullmatch(code) or not re.fullmatch(r'(?:[0-9]{4})?\*', pattern):
        raise ValueError("代码或日期无效")
    conn = http.client.HTTPConnection("127.0.0.1", DB_PORT, timeout=8)
    try:
        query = urlencode({"cmd":"get", "t":f"日k:{code}:{pattern}", "json":1})
        conn.request("GET", "/?"+query)
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError(f"StockDB HTTP {response.status}")
        raw = response.read(MAX_BYTES+1)
        if len(raw)>MAX_BYTES:
            raise ValueError("返回过大")
        return json.loads(raw.decode("utf-8-sig"))
    finally:
        conn.close()


def normalize(payload, code):
    rows = {}
    def visit(obj, depth=0):
        if depth>8:
            raise ValueError("返回结构嵌套过深")
        if isinstance(obj,list):
            for item in obj:
                visit(item,depth+1)
        elif isinstance(obj,dict):
            if obj.get("error") or obj.get("success") is False or obj.get("ok") is False:
                raise ValueError("StockDB 返回错误，请检查本机版本和访问配置")
            if not {"date","close"} <= obj.keys():
                for item in obj.values():
                    if isinstance(item,(list,dict)):
                        visit(item,depth+1)
                return
            if str(obj.get("code","")).zfill(6)!=code:
                raise ValueError("返回代码与请求不匹配")
            date=dt.datetime.strptime(str(obj["date"]).replace("-",""),"%Y%m%d").date()
            if date.weekday()>4 or date>dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date():
                raise ValueError("日期异常")
            values=[float(obj[k]) for k in ("open","high","low","close","volume","amount")]
            if not all(math.isfinite(x) and x>=0 for x in values):
                raise ValueError("无效价格或量额")
            o,h,l,c,v,a=values
            if v==a==0:
                bar={"status":"零成交 / 疑停"}
            elif min(o,h,l,c)<=0 or h<max(o,c,l) or l>min(o,c) or not v or not a:
                raise ValueError("OHLC 或量额异常")
            else:
                bar=dict(o=o,h=h,l=l,c=c,volume=v,amount=a,status="ok")
                turn=obj.get("turnover")
                if type(turn) in (int,float) and math.isfinite(turn) and turn>=0:
                    bar["turnover"]=turn
                if type(obj.get("is_st")) is bool:
                    bar["is_st"]=obj["is_st"]
            key=date.isoformat()
            if key in rows and rows[key]!=bar:
                raise ValueError("同日记录冲突")
            rows[key]=bar
    visit(payload)
    return sorted(rows.items())[-260:]


def query(code):
    result=normalize(read_daily(code,"*"),code)
    if not result:
        year=dt.date.today().year
        for y in (year,year-1):
            result+=normalize(read_daily(code,str(y)+"*"),code)
    if not any(bar["status"]=="ok" for _,bar in result):
        raise ValueError("未返回可用日K，检查数据同步和接口格式")
    return sorted(result)[-260:]


class Local(Preview):
    def send_json(self, obj, status=200):
        raw=json.dumps(obj,ensure_ascii=False,allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("Content-Length",str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.headers.get("Host")!=f"127.0.0.1:{self.server.server_port}":
            return self.send_error(403)
        if not self.path.startswith("/local/"):
            return super().do_GET()
        if self.headers.get("X-WebTrade")!="daily" or self.headers.get("Sec-Fetch-Site","same-origin")!="same-origin":
            return self.send_error(403)
        if self.path=="/local/groups":
            file=ROOT/"groups.csv"
            return self.send_json({"csv":file.read_text(encoding="utf-8-sig") if file.exists() else ""})
        code=self.path.removeprefix("/local/daily/")
        if not SYMBOL.fullmatch(code):
            return self.send_error(400)
        try:
            result=query(code)
        except OSError:
            return self.send_json({"error":"无法连接 127.0.0.1:7899，请启动 stockdb.exe 后重试","offline":True},503)
        except (ValueError,KeyError,TypeError,OverflowError,http.client.HTTPException) as e:
            msg=str(e) if type(e) is ValueError and not str(e).isascii() else "响应格式异常，检查日K字段或本机端口"
            return self.send_json({"error":msg},502)
        return self.send_json({"code":code,"rows":result})


def connected():
    try:
        with socket.create_connection(("127.0.0.1",DB_PORT),timeout=1):
            return True
    except OSError:
        return False


def start_stockdb():
    if connected():
        return
    config=ROOT/"stockdb-path.txt"
    directory=Path(config.read_text(encoding="utf-8-sig").strip()) if config.exists() else ROOT.parent/"free-stockdb-windows-v0.9.9-more-power"
    if not directory.is_absolute() or directory.name.lower()!="free-stockdb-windows-v0.9.9-more-power":
        print("Start stockdb.exe manually, then click retry.")
        return
    found=[p for p in directory.rglob("stockdb.exe") if (p.parent/"data").is_dir()]
    if len(found)==1:
        exe=found[0]
        print("Found:",exe)
        if input("Start this stockdb.exe? [Y/N] ").strip().lower()=="y":
            subprocess.Popen([str(exe)],cwd=str(exe.parent),creationflags=subprocess.CREATE_NEW_CONSOLE)
            for _ in range(25):
                if connected():
                    return
                time.sleep(1)
    if not connected():
        print("StockDB offline. Start stockdb.exe manually and retry in the browser.")


if __name__=="__main__":
    if not (DIST/"index.html").exists():
        raise SystemExit("Extract the entire ZIP first.")
    start_stockdb()
    with ThreadingHTTPServer(("127.0.0.1",0),Local) as server:
        url=f"http://127.0.0.1:{server.server_port}/web-trade"
        print("Web-Trade + local StockDB. Keep this window open.",url,flush=True)
        webbrowser.open(url)
        server.serve_forever()
