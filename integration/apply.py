"""Apply a reproducible overlay to a clean disposable checkout, never to the original project."""
from pathlib import Path
import subprocess
import sys
import json

base = Path(__file__).resolve().parent
src = base.parent / 'workspace'
root = Path(sys.argv[1]).resolve()
def git(*args):
    return subprocess.check_output(['git','-C',str(root),*args],text=True).strip()
revision=git('rev-parse','HEAD')
if revision not in {'83294caed618e69d77523effaad5a29bfa47b288',
                    '47e1b89f3c5428e65f332a5e3d38603f652bc783'} or git('status','--porcelain'):
    sys.exit('Expected a clean disposable checkout of the pinned upstream revision')
if root == (base.parent/'upstream/Vibe-Trading').resolve():
    sys.exit('Create an independent checkout first')
front=root/'frontend/src'
out=front/'pages/webtrade'
if out.exists():
    sys.exit('Refusing to overwrite an existing page')
changes={}
def edit(rel,old,new):
    path=front/rel
    text=changes.get(path) or path.read_text(encoding='utf8')
    if text.count(old)!=1:
        sys.exit('Unexpected source layout: '+rel)
    changes[path]=text.replace(old,new)

edit('router.tsx','const Home = lazy','const WebTrade = lazy(() => import("@/pages/webtrade/WebTrade"));\nconst Home = lazy')
edit('router.tsx','    children: [','    children: [\n      { path: "/web-trade", element: wrap(WebTrade) },')
if revision == '83294caed618e69d77523effaad5a29bfa47b288':
    edit('components/layout/navigation.ts','    { id: "alphaZoo"', '    { id: "webTrade", to: "/web-trade", icon: CandlestickChart },\n    { id: "alphaZoo"')
    edit('components/layout/__tests__/Navigation.test.tsx','["/alpha-zoo",','["/web-trade", "/alpha-zoo",')
    edit('components/layout/__tests__/Navigation.test.tsx','toHaveLength(13)','toHaveLength(14)')
else:
    edit('components/layout/navigation.ts','import { FlaskConical','import { CandlestickChart, ListChecks, FlaskConical')
    edit('components/layout/navigation.ts','  { id: "alphaZoo"', '  { id: "webTrade", to: "/web-trade", icon: CandlestickChart },\n  { id: "alphaZoo"')
    edit('components/layout/navigation.ts', '  { id: "reports"', '  { id: "legacyBacktests", to: "/legacy-backtests", icon: ListChecks },\n  { id: "reports"')
    edit('components/layout/SidebarNavigation.tsx', '["projects", "news", "portfolio", "scheduled"]',
         '["projects", "news", "portfolio", "scheduled", "legacyBacktests"]')
    edit('router.tsx', 'const WebTrade = lazy', 'const LegacyBacktests = lazy(() => import("@/pages/LegacyBacktests"));\nconst WebTrade = lazy')
    edit('router.tsx', '      { path: "/web-trade"', '      { path: "/legacy-backtests", element: wrap(LegacyBacktests) },\n      { path: "/web-trade"')
    changes[front/'pages/LegacyBacktests.tsx'] = (base/'LegacyBacktests.tsx').read_text(encoding='utf8')
langs=[('en',['Market replay','Explore local daily bars and theme breadth.','Select the vipdoc folder and static groups to begin.']),
                    ('zh-CN',['行情回放','查看本地日线、题材成交占比和相对强度。','载入分组后连接本机 StockDB，或导入通达信 vipdoc。'])]
langs.extend((path.stem,langs[0][1]) for path in sorted((front/'i18n/locales').glob('*.json'))
             if path.stem not in {'en','zh-CN','tsconfig'})
for lang,values in langs:
    path=front/'i18n/locales'/(lang+'.json')
    obj=json.loads(path.read_text(encoding='utf8'))
    for target,value in zip([obj['layout'],obj['navigation']['descriptions'],obj['navigation']['instructions']],values):
        target['webTrade']=value
    if revision == '47e1b89f3c5428e65f332a5e3d38603f652bc783':
        chinese = lang == 'zh-CN'
        obj['layout']['legacyBacktests'] = '旧版回测与首板' if chinese else 'Legacy backtests & first-board research'
        obj['navigation']['descriptions']['legacyBacktests'] = (
            'V1-A 回测任务、历史结果和首板价量研究由原本机应用（8899）提供。' if chinese
            else 'Open V1-A tasks, saved results, and first-board research in the original local app (port 8899).')
        obj['navigation']['instructions']['legacyBacktests'] = (
            '选择「V1-A 回测任务中心」或「首板价量研究」。' if chinese
            else 'Choose V1-A Backtest Tasks or First-board Research.')
        obj['legacyBacktests'] = {
            'tasks': 'V1-A 回测任务中心' if chinese else 'V1-A Backtest Tasks',
            'firstBoard': '首板价量研究' if chinese else 'First-board Research',
            'startup': ('如果旧版页面无法连接，请在原项目双击「启动完整应用.cmd」，再打开上面的入口。' if chinese
                        else 'If the original app is offline, run 启动完整应用.cmd in its project folder and follow either link again.'),
        }
    changes[path]=json.dumps(obj,ensure_ascii=False,indent=2)+'\n'

def read(name):
    return (src/name).read_text(encoding='utf8')
panel=read('index.html').split('<header>',1)[1].replace('<script src="market.js"></script>','').split('<script',1)[0]
panel=panel.replace('<button id="open"', '<input hidden id="dictFiles" type="file" multiple accept=".blk,.csv"><button id="dictionary">载入分组</button><button id="open"').replace('导入本地数据','导入日线')
panel=panel.replace('<canvas id="chart"', '<div id="waiting"><div><strong>载入日线后显示 K 线</strong></div><p>成交额 / 成交量</p><p>题材成交占比</p><p>相对走势 · 起点 100</p></div><canvas id="chart"')
panel=panel.replace('2　选择多个题材文件','2　<span id="dictNote">选择多个题材文件</span>')
panel=panel.replace('<button id="open"', '<button id="stockdb" hidden class="primary">连接 StockDB</button><button id="open"').replace('<main>', '<main><div hidden role="status" id="stockInfo"></div>')
panel=panel.replace('<b>沪深300</b>','<b id="benchName">沪深300</b>')
changes[out/'panel.txt']='<header>'+panel
changes[out/'workspace.css']=read('style.css').replace(':root',':host').replace('body{',':host{display:block;color-scheme:light;')
changes[out/'workspace.css']+=(base/'panel.css').read_text(encoding='utf8')
changes[out/'WebTrade.tsx']=(base/'WebTrade.tsx').read_text(encoding='utf8')
changes[out/'controller.d.ts']='export declare function mount(root: ShadowRoot): () => void;\n'
logic=read('market.js').split('if (typeof module')[0]
app=read('app.js').replace('document.getElementById','root.getElementById').replace('document.addEventListener("keydown",e=>','const onKey=e=>')
app=app.replace('  e.preventDefault();\n});','  e.preventDefault();\n};')
app=app.split('new ResizeObserver')[0]
app=app.replace('window.localGroups || []','localFiles').replace('  data=next;', '  enableQuotes(true);\n  data=next;')
app+=(base/'panel.js').read_text(encoding='utf8')
app+=(base/'stockdb.js').read_text(encoding='utf8')
changes[out/'controller.js']=logic+"""
export function mount(root) {
let active=true;
"""+app.replace('    init(next);','    if(!active) return;\n    init(next);').replace('catch(e) { put','catch(e) { if(active) put').replace('finally { $("load")','finally { if(active) $("load")')+"""
const observer=new ResizeObserver(()=>draw());
observer.observe($("canvasBox"));
const handle=e=>{
  if(!e.defaultPrevented && (!e.target.closest("input,textarea,select,[contenteditable=true]"))) {
    const target=e.composedPath()[0];
    if(!["INPUT","SELECT","TEXTAREA"].includes(target.tagName)) onKey(e);
  }
};
document.addEventListener("keydown",handle);
return ()=>{active=false;observer.disconnect();document.removeEventListener("keydown",handle);};
}
"""
out.mkdir()
for path,text in changes.items():
    path.write_text(text,encoding='utf8')
