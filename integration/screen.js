// Local research only. Keep screen candidates outside theme/portfolio membership.
const formulaNames={daily:"每日观察",pocket:"口袋支点",reversal:"月线反转 6.5",train:"顺向火车轨 3.0",gap:"净利润断层"};
const hints={
  daily:"近5根有250日收盘新高，且 RPS120 或 250 > 95.99",
  pocket:"高相对强度、量价突破、趋势与回撤条件同时成立",
  reversal:"日线计算，近15根首次满足强度、新高、均线与位置条件",
  train:"RPS120 + 250 > 185，检查均线、回撤和换手率",
  gap:"仅用量价识别向上跳空与缺口保持，N=20，ZTB=1，未查询财务数据"
};
const watchKey="webtrade.watch.v1";
let watch=new Set();
try {
  const saved=JSON.parse(localStorage.getItem(watchKey)||"[]");
  if(Array.isArray(saved)) watch=new Set(saved.filter(code=>/^\d{6}$/.test(code)));
} catch { /* memory only */ }
let marketDate, marketData, marketResult, scanResult, outside;
let showMA=true, showBox=true;
let formula="daily", indicators=true, scanOpen=false, scanBusy=false, pageIndex=0, rpsMode=false;
let marketRequest=0, chartRequest=0, overviewTimer;
const perPage=12;
const dateNow=()=>data.dates[day];
const currentCode=()=>outside?.code||symbol.slice(2);
const isStockDB=()=>data?.source==="StockDB";
function action(text,handler,cls="") {
  const b=el("button",text,cls);
  b.type="button"; b.onclick=handler;
  return b;
}
function toggleWatch(code) {
  if(watch.has(code)) watch.delete(code);
  else watch.add(code);
  try { localStorage.setItem(watchKey,JSON.stringify([...watch])); }
  catch { put("watchMessage","浏览器未允许保存，仅本页有效"); }
  renderWatch();
  renderSignals($("chartMode").value);
  if(typeof deskRender==="function") deskRender($("chartMode").value);
}
function renderWatch() {
  const strip=$("watchStrip");
  if(!isStockDB()) {strip.replaceChildren();return;}
  const code=el("input","");
  code.placeholder="代码或简称";code.setAttribute("aria-label","查找沪深股票");
  const message=el("small","","");message.id="watchMessage";
  const search=()=>{
    const q=code.value.trim();
    const found=Object.entries(marketResult?.stocks||{}).filter(([k,r])=>k===q||r[0]===q);
    if(found.length===1) viewStock(found[0][0]);
    else message.textContent="请输入当日有效非 ST 股票的六位代码或完整简称";
  };
  code.onkeydown=e=>{if(e.key==="Enter") search();};
  strip.replaceChildren(el("b","重点关注"),code,action("查看",search),message);
  for (const id of watch) {
    const quote=marketResult?.stocks[id];
    const item=el("span","","watch-item");
    const btn=action(quote?(quote[0]||id)+" "+fmt(quote[1])+" "+signed(quote[2]):id+" —",()=>viewStock(id),tone(quote?.[2]));
    btn.disabled=!quote;
    const remove=action("×",()=>toggleWatch(id));
    remove.setAttribute("aria-label","移除关注 "+id);
    item.append(btn,remove);strip.append(item);
  }
  if(!watch.size) strip.append(el("small","在个股图上点 ☆ 加入关注"));
}
function outsideStock(){return outside;}
function resetExternal() {
  chartRequest++;
  outside=null;
}
async function viewStock(code) {
  const quote=marketResult?.stocks[code];
  if(!quote) return;
  resetExternal();
  const request=chartRequest;
  const id=(code.startsWith("6")?"sh":"sz")+code;
  const group=[...data.groups].find(([,ids])=>ids.has(id));
  $("chartMode").value="stock";
  if(group && data.bars.get(id)?.size) {
    if(!data.groups.get(theme).has(id)) theme=group[0];
    symbol=id;render();return;
  }
  put("watchMessage","读取 "+code+"…");
  try {
    const result=await (typeof memo==="function"?memo("daily/"+code):localGet("daily/"+code));
    if(!active || request!==chartRequest || result.code!==code) return;
    outside={code,name:quote[0],bars:new Map(result.rows)};
    if(typeof renderAgenda==="function")renderAgenda();
    render();
    put("watchMessage","");
  } catch {
    if(active && request===chartRequest) put("watchMessage",code+" 日线不可用");
  }
}
function renderMarket() {
  const date=dateNow();
  if(marketDate===date && marketData===data) return;
  const sameDataset=marketData===data;
  marketData=data;marketDate=date;
  const request=++marketRequest;
  clearTimeout(overviewTimer);
  if(!sameDataset) resetExternal();
  else chartRequest++;
  scanEpoch++;scanBusy=false;scanResult=marketResult=null;scanError="";rpsMode=false;
  pageIndex=0;
  $("marketOverview").hidden=!isStockDB();
  $("stats").hidden=isStockDB();
  if(isStockDB()) put("scope","题材观察 · "+data.groups.size+" 组 · "+snap.total.count+" 只有效");
  renderWatch();renderScreen();
  if(!isStockDB()) return;
  const top=$("marketOverview");
  top.replaceChildren(el("small",date+" · 正在读取沪深 A 股成交和涨跌分布…"));
  const prior=day>0?"?previous="+data.dates[day-1]+"&recent="+data.dates.slice(Math.max(0,day-5),day+1).join(","):"";
  overviewTimer=setTimeout(async()=>{
    if(!active || request!==marketRequest) return;
    try {
      const summary=await localGet("market/overview/"+date+prior);
      if(!active || request!==marketRequest || summary.date!==date) return;
      marketResult=summary;
      const s=summary;
      displayPulse(top,s);
      if(typeof deskRender==="function") runScreen("peek");
      top.title="StockDB 当日沪深 A 股返回 "+s.raw+" 只，状态不明 "+s.unknown+" 只。涨跌按未复权收盘对比前一数据日。";
      renderWatch();renderScreen();renderChart();
    } catch(e) {
      if(active && request===marketRequest) top.replaceChildren(el("small","沪深概览不可用 · "+e.message));
    }
  },140);
}
let scanError="";
let scanEpoch=0;
const scanPending=new Map();
function scanReady(answer) {
  scanResult=answer;
  scanResult.dateIndex=new Map(answer.chartDays.map((d,i)=>[d,i]));
  scanResult.byCode=new Map(answer.rows.map(row=>[row.code,row]));
  pageIndex=0;
}

async function runScreen(mode="run") {
  const request=marketRequest, date=dateNow(), epoch=++scanEpoch;
  const desk=typeof deskRender==="function";
  scanBusy=true;scanError="";renderScreen();
  try {
    if(!scanPending.has(date)) scanPending.set(date,localGet(desk?"scan?day="+date+"&mode="+mode:"market/screen/"+date,180000)
      .finally(()=>scanPending.delete(date)));
    const answer=await scanPending.get(date);
    if(!active || request!==marketRequest || epoch!==scanEpoch || answer.empty || answer.date!==date) return;
    scanReady(answer);
  } catch(e) {
    if(epoch===scanEpoch) scanError=e.message;
  } finally {
    if(epoch===scanEpoch){
      scanBusy=false;
      if(active && request===marketRequest) {renderScreen();renderChart();}
    }
  }
}
function renderScreen() {
  const panel=$("screenPanel");
  if(typeof deskScreen==="function") return deskScreen(panel);
  panel.replaceChildren();
  if(!isStockDB()) return;
  const bar=el("div","","screen-bar");
  const run=action(scanBusy?"沪深筛选中…":scanResult?"重新筛选":"沪深选股",()=>{scanOpen=true;runScreen();},"primary");
  run.disabled=scanBusy||!marketResult;
  bar.append(run);
  for(const [key,name] of Object.entries(formulaNames)) {
    const count=scanResult?.rows.filter(r=>r.flags[key]===true).length;
    const button=action(name+(count===undefined?"":" "+count),()=>{
      formula=key;pageIndex=0;scanOpen=true;
      if(!scanResult && !scanBusy && marketResult) runScreen();
      else renderScreen();
    },key===formula && scanOpen?"chosen":"");
    button.disabled=!marketResult;button.title=hints[key];bar.append(button);
  }
  if(scanOpen) bar.append(action("收起",()=>{scanOpen=false;renderScreen();}));
  bar.append(el("small","参考公式 · 原始日线"));
  panel.append(bar);
  if(!scanOpen) return;
  if(!scanResult) {
    panel.append(el("small",scanBusy?"正在读取观察日及预热日线，按当日非 ST 股票排名…":scanError||"点击沪深选股计算当前观察日"));
    return;
  }
  const hits=scanResult.rows.filter(r=>r.flags[formula]===true);
  const unknown=scanResult.rows.filter(r=>r.flags[formula]===null).length;
  const page=hits.slice(pageIndex*perPage,(pageIndex+1)*perPage);
  const stamp=el("div","","screen-bar");
  stamp.append(el("small",dateNow()+" · "+hints[formula]+" · 命中 "+hits.length+" / "+scanResult.count+" · 未判定 "+unknown));
  if(hits.length>perPage) {
    const prev=action("上页",()=>{pageIndex--;renderScreen();});
    const next=action("下页",()=>{pageIndex++;renderScreen();});
    prev.disabled=!pageIndex;next.disabled=(pageIndex+1)*perPage>=hits.length;
    stamp.append(prev,el("small",(pageIndex+1)+"/"+Math.ceil(hits.length/perPage)),next);
  }
  const list=el("div","","screen-list");
  for(const row of page) {
    const b=action(row.name+" "+row.code+" · "+fmt(row.close),()=>viewStock(row.code));
    b.title="RPS120 "+fmt(row.ranks[120])+" · 有效日线 "+row.bars;
    const id=(row.code.startsWith("6")?"sh":"sz")+row.code;
    const local=[...data.groups].filter(([,ids])=>ids.has(id)).map(([name])=>name);
    const tags=row.tags||{}, sectors=tags["申万二级"]||tags["申万一级"]||[], concepts=tags["概念"]||[];
    const names=[...new Set([...local,...concepts.filter(x=>!/[0-9]{4}|融资融券|沪股通|深股通|标普|MSCI|同花顺|富时|央企国企改革/.test(x))])];
    const label=[sectors[0],names[0]].filter(Boolean).join(" · ")||"暂无分组";
    b.append(el("small",label));b.title+="\n当前行业 / 题材（仅展示） "+[...sectors,...local,...concepts].join("、");
    list.append(b);
  }
  stamp.title="本地 RPS 排名 "+scanResult.rankCount+" 只，历史异常 "+scanResult.isolated+" 行。未与通达信扩展数据对表。";
  stamp.append(el("small","行业 / 题材为当前标签"));
  panel.append(stamp,list);
}
function renderSignals(mode) {
  const line=$("signals");
  line.replaceChildren();
  $("stockLegend").classList.toggle("rps-only",!!rpsChartRow());
  if(!isStockDB() || mode!=="stock") return;
  const code=currentCode(), row=scanResult?.byCode.get(code);
  if(outside) {
    const quote=marketResult?.stocks[code];
    put("stock",outside.name);
    const tags=row?.tags||{};
    const sector=tags["申万二级"]?.[0]||tags["申万一级"]?.[0];
    put("code",code+(sector?" · "+sector:"")+" · 分组外");
    $("quote").replaceChildren(el("b",fmt(quote?.[1]),tone(quote?.[2])),el("span",signed(quote?.[2]),tone(quote?.[2])));
    line.append(action("返回成分股",()=>{resetExternal();render();}));
  }
  if(marketResult?.stocks[code] || watch.has(code))
    line.append(action(watch.has(code)?"★ 已关注":"☆ 加入关注",()=>toggleWatch(code)));
  const toggle=(label,on,fn)=>{
    const button=action(label,()=>{fn();renderChart();},on?"on":"");
    button.setAttribute("aria-pressed",String(on));line.append(button);
  };
  toggle("均线",showMA,()=>showMA=!showMA);
  toggle("箱体",showBox,()=>showBox=!showBox);
  toggle("信号",indicators,()=>indicators=!indicators);
  if(row) {
    line.append(action(rpsMode?"关闭 RPS":"RPS 四线",()=>{rpsMode=!rpsMode;renderChart();}));
    const hits=Object.keys(row.flags).filter(k=>row.flags[k]===true);
    line.lastElementChild.title="RPS 20 / 50 / 120 / 250　"+[20,50,120,250].map(n=>fmt(row.ranks[n],1)).join(" / ");
    const label=el("small",dateNow().slice(5)+" "+(hits.length?"◆ "+hits.map(k=>formulaNames[k]).join("、"):"无已确认命中"),"signal-hit");
    label.title="标记自 "+scanResult.firstMark+" · "+Object.entries(row.flags).map(([k,v])=>formulaNames[k]+" "+(v===null?"未判定":v?"命中":"未命中")).join("　");
    line.append(label);
  }
}
function rpsChartRow() {
  return rpsMode && isStockDB() && scanResult?.byCode.get(currentCode());
}
function rpsChart(start,n) {
  const row=rpsChartRow();
  if(!row) return null;
  return [20,50,120,250].map((period,k)=>({
    period, values:data.dates.slice(start,start+n).map(d=>{
      const v=row.trend[scanResult.dateIndex.get(d)]?.[k];
      return Number.isFinite(v)?v/10:null;
    })
  }));
}
function stockOverlay(start,n) {
  if(!isStockDB()||!indicators) return null;
  const marks=scanResult?.byCode.get(currentCode())?.marks||{};
  return data.dates.slice(start,start+n).map(date=>(marks[date]||[]).map(k=>formulaNames[k]).join("、"));
}
