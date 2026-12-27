// Role labels are replay annotations, independent of screening and orders.
const roleTint=role=>({"先锋":"amber","启动":"amber","趋势龙头":"rose","相对领涨":"rose","中军":"sky","补涨":"lilac","掉队":"mint","回落":"mint"})[role]||"muted";
function leadJump(group,id,t) {
  if(typeof resetExternal==="function") resetExternal();
  theme=group;symbol=id;$("chartMode").value="stock";move(t);
}
function leadFacts(r) {
  const follow=r.follow;
  const lead=r.launch==null?"无有效启动记录":data.dates[r.launch].slice(5)+" 启动 "+fmt(r.lift)+"×";
  const diffusion=follow?"随后"+follow.lag+"日跟进 "+follow.hits+"/"+follow.eligible:"跟进待证";
  return [lead,diffusion,"跑赢同伴 "+r.win+"/"+r.sessions,"守 MA5 "+r.held+"/5"];
}
function leadExplain(r) {
  return [r.name+" · "+r.role+(r.anchor&&r.role!=="中军"?" / 中军":""),
    ...leadFacts(r),r.lag?"启动前落后于 "+r.lag:null,
    "今日量 / 前5日均量 "+fmt(r.vr)+"×","近5日成交占组 "+fmt(r.share,1)+"%","5日涨幅 "+signed(r.r5),
    "跟进指启动后其他成员上涨并跑赢基准，非因果判断"].filter(Boolean).join(" ｜ ");
}
function renderLeaders(current) {
  const engine=Leadership.model(data), f=engine.frame(theme,day), root=$("leaders");
  const previous=engine.frame(theme,day-1)?.core;
  $("detail").replaceChildren(tile("成交额",amount(current.amount)),tile("上涨广度",fmt(current.upRate,1)+"%"),tile("5日超额",fmt(current.rs5,1)+" pp","",tone(current.rs5)));
  root.replaceChildren(el("strong","龙头竞争"),el("small","可比 "+f.size+"/"+f.total+" · 角色推断"));
  root.title="连续9日量价，至少3只且覆盖七成。启动、同伴跟进、相对强弱、均线与成交占比综合判断。";
  members.forEach((s,i)=>{
    const btn=$("members").children[i], sub=btn.querySelector("small")||el("small",s.id.toUpperCase());
    const r=f.ok&&f.rows.get(s.id);
    const tag=r?.role||f.excluded.get(s.id)||"待证";
    const mark=el("b"," · "+tag,"lt-"+roleTint(tag));
    sub.append(mark);
    if(!sub.parentElement) btn.firstElementChild.append(sub);
    btn.title+=" ｜ "+(r?leadExplain(r):tag);
  });
  if(!f.ok){root.append(el("p","组内连续量价或资格不足"));return;}
  const others=[...f.rows.values()].sort((a,b)=>b.score-a.score||b.cash-a.cash||a.id.localeCompare(b.id));
  const active=f.core;
  function entry(r,tag,note) {
    const btn=el("button","","role-row"+(r.id===symbol&&!(typeof outsideStock==="function"&&outsideStock())?" selected":""));
    btn.append(el("small",tag,"lt-"+roleTint(r.role)),el("b",r.name),el("span",note));
    btn.title=f.rows.has(r.id)?leadExplain(r):"上个数据日核心 · 今日"+(f.excluded.get(r.id)||"证据不足");
    btn.onclick=()=>leaderClick(theme,r.id);root.append(btn);
  }
  if(active) entry(active,"核心候选",active.role+(previous?.id===active.id?" · 留任":previous?" · 换位":""));
  else root.append(el("p","核心待证 · 暂无达标成员"));
  for(const role of ["先锋","趋势龙头","中军","补涨","掉队"]) {
    const r=others.find(v=>v.role===role||(role==="中军"&&v.anchor));
    if(!r || (r===active&&role===r.role)) continue;
    const note={"先锋":r.launch!=null?data.dates[r.launch].slice(5)+" 启动":"—","趋势龙头":"跟进 "+r.follow?.hits+"/"+r.follow?.eligible,
      "中军":"额占 "+fmt(r.share,1)+"%","补涨":"跟 "+r.lag,"掉队":"连弱 2 日"}[role];
    entry(r,role,note);
  }
  if(previous&&previous.id!==active?.id && !others.some(v=>v.id===previous.id && v.role==="掉队"))
    entry(f.rows.get(previous.id)||previous,"昨日核心",f.rows.get(previous.id)?.role||"今日待证");
  if(f.five.id!==active?.id) entry(f.five,"5日涨幅首位",signed(f.five.r5));
  else root.append(el("small","同时领涨近5日 "+signed(f.five.r5)));
}
let lifeFrame;
function renderLife(t,external) {
  const root=$("roleLife");
  if(external) {root.replaceChildren();lifeFrame=null;return;}
  const model=Leadership.model(data), f=model.frame(theme,t);
  if(lifeFrame?.frame===f && lifeFrame.symbol===symbol) return;
  lifeFrame={frame:f,symbol};
  const row=f.ok&&f.rows.get(symbol);
  const summary=el("div","","life-facts");
  summary.append(el("b",data.dates[t].slice(5)+"  "+(row?.role||"待证"),"lt-"+roleTint(row?.role)));
  if(row) {
    for(const part of leadFacts(row)) summary.append(el("span",part));
    summary.title=leadExplain(row);
  } else summary.append(el("span",f.excluded.get(symbol)||"组内可比数据不足"));
  const timeline=el("div","","life-rail");
  for(let i=Math.max(0,t-7);i<=t;i++){
    const frame=model.frame(theme,i), r=frame.ok&&frame.rows.get(symbol);
    const label=r?.role||"待证";
    const btn=el("button","","lt-"+roleTint(label)+(r?.wasCore?" held-core":""));
    btn.append(el("small",data.dates[i].slice(5)),el("span",label));
    btn.title=data.dates[i]+" · "+(r?.wasCore?"当日核心 · ":"")+(r?leadExplain(r):frame.excluded.get(symbol)||"待证")+" · 点击回放";
    btn.onclick=()=>move(i);
    timeline.append(btn);
  }
  root.replaceChildren(summary,timeline);
}
let relayView="首位变化";
const relayHistory=new WeakMap();
function priorRelays(){
  if(!relayHistory.has(data))relayHistory.set(data,new Map());
  const cache=relayHistory.get(data), cols=[];
  for(let i=Math.max(0,day-61);i<=day;i++){
    if(!cache.has(i)) {
      const groups=new Map(data.snapshot(i).ranks.map(r=>[r.group,{
        group:r.group,dayCount:r.dayCount,list:{length:r.list.length},rs3:r.rs3,rs5:r.rs5,
        rs10:r.rs10,ratio:r.ratio,upRate:r.upRate,delta:r.delta
      }]));
      cache.set(i,{index:i,groups});
    }
    cols.push(cache.get(i));
  }
  return Leadership.relay(data,cols,mainLines).slice(-60);
}
function renderRelay() {
  const root=$("relay");
  const head=el("div","","relay-heading");
  head.append(el("strong","题材接力"));
  const menu=el("select","");
  menu.setAttribute("aria-label","题材接力视角");
  for(const label of ["首位变化","组内换位","近60日接力"]) menu.append(el("option",label));
  menu.value=relayView;
  menu.onchange=()=>{relayView=menu.value;renderRelay();root.scrollTop=0;};
  head.append(menu);root.replaceChildren(head);
  const intra=relayView==="组内换位", past=relayView==="近60日接力";
  const model=Leadership.model(data);
  const rows=intra?matrixCache.columns.map(({index:t})=>{
    const core=model.frame(theme,t)?.core, prev=model.frame(theme,t-1)?.core;
    return {group:theme,core,t,kind:!core?"待证":!prev?"出现":core.id===prev.id?"延续":"换位",old:prev?.name};
  }):past?priorRelays().filter(r=>r.kind==="接力候选"||r.kind==="核心交叉"):
    Leadership.relay(data,matrixCache.columns,mainLines).slice(-6);
  root.append(el("small",intra?theme+" · 核心候选":past?"剔除共同成分后比较广度":"分组首位 · 连续两日再判接力"));
  if(!rows.length) root.append(el("p","截至观察日暂无记录"));
  rows.reverse();
  if(past) rows.sort((a,b)=>Number(b.kind==="接力候选")-Number(a.kind==="接力候选"));
  let section;
  for(const r of rows){
    if(past && r.kind!==section) {
      section=r.kind;
      root.append(el("div",section+" · "+rows.filter(x=>x.kind===section).length+" 日", "relay-section"));
    }
    const btn=el("button","","relay-line");
    const group=r.group||"—",role=r.core?.role||"—";
    const primary=past?r.from+" → "+group:intra?r.core?.name||"—":group;
    const tag=el("b",r.kind,r.kind==="接力候选"?"lt-amber":r.kind==="核心交叉"?"lt-lilac":"lt-sky");
    btn.append(el("small",data.dates[r.t].slice(5)),el("span",primary),tag);
    const counts=r.oldCount&&r.newCount?"独有股上涨 "+r.oldCount.hits+"/"+r.oldCount.n+" → "+r.newCount.hits+"/"+r.newCount.n:"";
    const desc=past?((r.old||"—")+" → "+(r.core?.name||"—")):intra?role:(r.core?r.core.name+" · "+role:"核心待证");
    btn.append(el("small",desc+(past&&r.kind==="核心交叉"?" · 重合 "+r.shared+" 只":"")));
    if(r.kind==="接力候选")btn.append(el("small",counts,"lt-amber"));
    btn.title=[data.dates[r.t],r.from?r.from+" → "+group:group,r.from?"重合 "+r.shared+" 只":"",counts,r.core?leadExplain(r.core):"核心待证","点击回放当日"].filter(Boolean).join(" ｜ ");
    btn.disabled=!r.group;
    btn.onclick=()=>{leadJump(r.group,r.core?.id,r.t);root.scrollTop=0;};
    root.append(btn);
  }
}
