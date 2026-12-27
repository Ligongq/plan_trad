// Optional bridge, enabled only when the local launcher serves /local/groups.
const stockBtn=$("stockdb"), stockInfo=$("stockInfo");
let loadedGroups, loadedSummary;
const replayControls=["sort","chartMode","rotationMetric","zoom","volume"];
function saveReplay() {
  if (!data) return;
  savedReplay = data.source==="StockDB" && loadedGroups ? {
    csv:loadedGroups,summary:loadedSummary,data,day,theme,symbol,memberMetric,
    controls:replayControls.map(id=>[id,$(id).value]),
    compareOne:$("compareOne").value,compareTwo:$("compareTwo").value
  } : undefined;
}
function restoreReplay(saved) {
  ({data,day,theme,symbol,memberMetric}=saved);
  loadedGroups=saved.csv;
  loadedSummary=saved.summary;
  for (const [id,value] of saved.controls) $(id).value=value;
  init(data,true);
  if ($("chartMode").value==="compare") {
    $("compareOne").value=saved.compareOne;
    renderChart();
    $("compareTwo").value=saved.compareTwo;
    renderChart();
  }
  stockInfo.textContent=loadedSummary+" · 沿用本页快照";
  stockBtn.textContent="刷新 StockDB";
}
async function localGet(path,timeout=12000) {
  const r=await fetch("/local/"+path,{headers:{"X-WebTrade":"daily"},cache:"no-store",signal:AbortSignal.timeout(timeout)});
  if(!r.headers.get("content-type")?.includes("application/json")) throw Error("请用 Start-WebTrade.cmd 启动");
  const result=await r.json();
  if(!r.ok || result.error) throw Object.assign(Error(result.detail||result.error||"请求失败"),{offline:result.offline});
  return result;
}
async function pullStockDB(){
  if(!active || stockBtn.disabled) return;
  stockBtn.disabled=true;
  $("open").disabled=$("dictionary").disabled=true;
  const status=s=>{if(active) {stockInfo.textContent=s;if(!data && typeof deskRender==="function")put("clock",s);}};
  try {
    const items=await Promise.all(localFiles.map(async f=>[f.name,await f.text()]));
    if(!items.length) throw Error("先载入分组，再连接 StockDB");
    const meta=Market.parseGroups(items);
    const ids=[...new Set([...meta.groups.values()].flatMap(set=>[...set]))];
    const result=new Map(),errors=[];
    let done=0,offline=false;
    async function fetchOne(id){
      try{
        const res=await localGet("daily/"+id.slice(2));
        if(res.code!==id.slice(2)||!res.rows?.length) throw Error("接口无日线");
        result.set(id,new Map(res.rows));
      }catch(e){
        offline ||= !!e.offline || e.name==="TimeoutError" || e.name==="TypeError";
        errors.push(id+" "+e.message);
      }
      status("StockDB · 已查 "+(++done)+" / "+ids.length+"，有效 "+result.size);
    }
    for(const id of ids.slice(0,5)){
      await fetchOne(id);
      if(result.size||offline||!active) break;
    }
    if(!result.size) throw Error(errors[0]+"。未加载行情。");
    let pointer=done;
    const worker=async()=>{while(active && !offline && pointer<ids.length) await fetchOne(ids[pointer++]);};
    await Promise.all([worker(),worker(),worker(),worker()]);
    if(!active) return;
    if(offline) throw Error("读取中断，未替换当前数据。请检查 StockDB 端口并重试。");
    let ref=new Map();
    try{ref=new Map((await localGet("daily/510300")).rows);}catch{ /* unavailable reference stays blank */ }
    if(!active) return;
    const dates=[...new Set([...result.values()].flatMap(rows=>[...rows.keys()]))].sort().slice(-260);
    const calendar=new Map(dates.map(d=>[d,ref.get(d)||{}]));
    const next=Market.dataset(meta,calendar,"StockDB");
    for(const id of ids) next.add(id,result.get(id)||new Map());
    next.dropped.push(...errors);
    const refreshing=data?.source==="StockDB";
    if(!refreshing) $("sort").value="amount";
    init(next,refreshing);
    loadedGroups=items.length===1 && items[0][0]==="groups.csv" ? items[0][1] : undefined;
    loadedSummary="StockDB · 日K "+result.size+"/"+ids.length+" 只 · 参考 510300 ETF"+
      (ref.size?"":" 缺失，超额留空")+" · 仅分组样本，非全市场"+(errors.length?" · 异常见底部":"")+
      " · 读取于 "+new Date().toLocaleString("zh-CN",{hour12:false});
    status(loadedSummary);
    if(typeof deskStore==="function" && !errors.length && ref.size && loadedGroups===deskDefaultGroups)
      deskStore(loadedGroups,loadedSummary,result,calendar);
    stockBtn.textContent="刷新 StockDB";
  }catch(e){status("本次 StockDB 读取失败 · "+e.message);stockBtn.textContent="重试 StockDB";}
  finally{if(active) stockBtn.disabled=$("open").disabled=$("dictionary").disabled=false;}
}
stockBtn.onclick=pullStockDB;
let deskDefaultGroups;
localGet("groups").then(async ({csv})=>{
  if(!active || typeof csv!=="string") return;
  stockBtn.hidden=stockInfo.hidden=false;
  if(csv && !data && !localFiles.length){
    localFiles=[new File([csv],"groups.csv")];
    if(savedReplay?.csv===csv) {
      restoreReplay(savedReplay);
      return;
    }
    savedReplay=undefined;
    deskDefaultGroups=csv;
    if(typeof deskHistory==="function" && await deskHistory(csv))return;
    layoutOnly(Market.parseGroups([["groups.csv",csv]]));
    pullStockDB();
  } else if (!csv) stockInfo.textContent="请选择分组文件，再连接 StockDB";
}).catch(()=>{ /* Normal upstream build has no local bridge. */ });
