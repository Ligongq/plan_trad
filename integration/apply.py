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
    edit('components/layout/navigation.ts','import { FlaskConical','import { CandlestickChart, FlaskConical')
    edit('components/layout/navigation.ts', '  { id: "agent",',
         '  { id: "webTrade", to: "/web-trade", icon: CandlestickChart },\n  { id: "agent",')
    edit('components/layout/navigation.ts', '  { id: "agent", to: "/",', '  { id: "agent", to: "/agent",')
    edit('components/layout/navigation.ts', 'to === "/" ?', 'to === "/agent" ?')
    edit('components/layout/SidebarNavigation.tsx', '["projects", "news", "portfolio", "scheduled"]',
         '["webTrade", "projects", "news", "portfolio", "scheduled"]')
    edit('components/layout/SidebarNavigation.tsx','<Link to="/" aria-label="Vibe-Trading"', '<Link to="/web-trade" aria-label="Vibe-Trading"')
    edit('router.tsx', 'import { createBrowserRouter }', 'import { createBrowserRouter, Navigate, useLocation }')
    edit('router.tsx', 'import("@/pages/Reports").then((m) => ({ default: m.Reports }))',
         'import("@/pages/webtrade/BacktestWorkspace")')
    # The original reports, paper drafts and scheduled sessions link to "/".
    # Only a fresh launch at the bare address should go to the market page.
    edit('router.tsx', 'export const router =', '''function Landing() {
  const location = useLocation();
  if (location.key === "default" && !location.search && !location.hash && !location.state) {
    return <Navigate to="/web-trade" replace />;
  }
  return <Navigate to={"/agent" + location.search + location.hash} state={location.state} replace />;
}

export const router =''')
    edit('router.tsx', '      { path: "/", element: wrap(Agent) },',
         '      { path: "/", element: <Landing /> },\n      { path: "/legacy-backtests", element: <Navigate to="/reports" replace /> },')
    changes[out/'BacktestWorkspace.tsx'] = (base/'BacktestWorkspace.tsx').read_text(encoding='utf8')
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
        obj['layout']['webTrade'] = '市场工作台' if chinese else 'Market workspace'
        obj['backtestWorkspace'] = {
            'nav': '策略研究与本地结果' if chinese else 'Strategy research and local results',
            'lab': '策略实验室' if chinese else 'Research Lab',
            'tasks': '本机 V1-A 任务' if chinese else 'Local V1-A tasks',
            'firstBoard': '首板案例' if chinese else 'First-board cases',
        }
    changes[path]=json.dumps(obj,ensure_ascii=False,indent=2)+'\n'

def read(name):
    return (src/name).read_text(encoding='utf8')
panel=read('index.html').split('<header>',1)[1].replace('<script src="market.js"></script>','').split('<script',1)[0]
panel=panel.replace('<button id="open"', '<input hidden id="dictFiles" type="file" multiple accept=".blk,.csv"><button id="dictionary">载入分组</button><button id="open"').replace('导入本地数据','导入日线')
panel=panel.replace('<canvas id="chart"', '<div id="waiting"><div><strong>载入日线后显示 K 线</strong></div><p>成交量</p></div><canvas id="chart"')
panel=panel.replace('2　选择多个题材文件','2　<span id="dictNote">选择多个题材文件</span>')
panel=panel.replace('<button id="open"', '<button id="stockdb" hidden class="primary">连接 StockDB</button><button id="open"')
panel=panel.replace('<b>沪深300</b>','<b id="benchName">沪深300</b>')
changes[out/'panel.txt']='<header>'+panel
changes[out/'workspace.css']=read('style.css').replace(':root',':host').replace('body{',':host{display:block;')
changes[out/'workspace.css']+=(base/'panel.css').read_text(encoding='utf8')+read('lead.css')+read('calendar.css')
changes[out/'WebTrade.tsx']=(base/'WebTrade.tsx').read_text(encoding='utf8')
changes[out/'controller.d.ts']='export declare function mount(root: ShadowRoot): () => void;\n'
logic=read('market.js').split('if (typeof module')[0]
app=read('app.js').replace('document.getElementById','root.getElementById').replace('document.addEventListener("keydown",e=>','const onKey=e=>')
app=app.replace('  e.preventDefault();\n});','  e.preventDefault();\n};')
app=app.split('new ResizeObserver')[0]
app=app.replace('window.localGroups || []','localFiles').replace('  data=next;', '  enableQuotes(true);\n  data=next;')
app+=read("focus.js")
app+=read("pulse.js")
app+=read("leadership.js").split("if(typeof module")[0]+"\n"+read("lead-ui.js")+"\n"+read("calendar.js")+"\n"
app+=(base/'panel.js').read_text(encoding='utf8')
app+=(base/'stockdb.js').read_text(encoding='utf8')
app+=(base/'screen.js').read_text(encoding='utf8')
changes[out/'controller.js']=logic+"""
// Keep one completed local replay per tab. Never persist quotes or private groups.
let savedReplay;
export function mount(root) {
let active=true;
"""+app.replace('    init(next);','    if(!active) return;\n    init(next);').replace('catch(e) { put','catch(e) { if(active) put').replace('finally { $("load")','finally { if(active) $("load")')+"""
const observer=new ResizeObserver(()=>draw());
observer.observe($("canvasBox"));
const handle=e=>{
  if(root.host.isConnected && !e.defaultPrevented && (!e.target.closest("input,textarea,select,[contenteditable=true]"))) {
    const target=e.composedPath()[0];
    if(!["INPUT","SELECT","TEXTAREA"].includes(target.tagName)) onKey(e);
  }
};
document.addEventListener("keydown",handle);
return ()=>{
  saveReplay();
  active=false;
  observer.disconnect();
  document.removeEventListener("keydown",handle);
};
}
"""
out.mkdir()
for path,text in changes.items():
    path.write_text(text,encoding='utf8')
