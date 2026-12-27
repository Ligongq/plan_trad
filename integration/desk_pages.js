// Independent desk routes. Share the daily tape and observation date, never re-fetch on navigation.
const deskRoutes = { market:'市场工作台',screen:'选股中心',ladder:'涨停全景',themes:'题材轮动',
  study:'启动研究',positions:'个人持仓' };
const pageNav=el('nav','','page-nav');
pageNav.setAttribute('aria-label','研究页面');
document.querySelector('header strong').replaceWith(pageNav);
for (const [key,name] of Object.entries(deskRoutes)) {
  const link=el('a',name);
  link.href='#'+key;
  pageNav.append(link);
}
const phasePanel=el('div','','phase-list scroll');
$('localThemes').before(phasePanel);
const positionsPage=el('div','');
positionsPage.id='positionsPage';
$('board').querySelector('.grid').before(positionsPage);
right.append($('studyPanel'));
const pageName=()=>Object.hasOwn(deskRoutes,location.hash.slice(1))?location.hash.slice(1):'market';
function markPage(){
  const current=pageName();
  document.body.dataset.page=current;
  document.title=deskRoutes[current]+' · Web-Trade';
  for (const a of pageNav.children) {
    if (a.hash==='#'+current) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
}
markPage();
if(pageName()==='themes') $('chartMode').value='theme';
const routeMode={};
window.addEventListener('hashchange',()=>{
  const previous=document.body.dataset.page;
  routeMode[previous]=$('chartMode').value;
  markPage();
  if(!snap)return;
  const key=pageName();
  $('chartMode').value=routeMode[key] || (key==='themes'?'theme':'stock');
  if(key==='study'||key==='screen'||key==='ladder') $('chartMode').value='stock';
  renderChart();
  window.scrollTo(0,0);
});
function goDeskStock(code) {
  routeMode.market='stock';
  location.hash='market';
  viewStock(code);
}
let themeKey, themeSource, lastPositionDay, positionQuotes;
function renderDeskPage(mode){
  const current=pageName();
  if(current!=='study'||mode!=='stock')chartStudy=null;
  positionsPage.hidden=current!=='positions';
  if (current==='positions' && (lastPositionDay!==dateNow() || positionQuotes!==marketResult)){
    lastPositionDay=dateNow(); positionQuotes=marketResult; deskPositions();
  } else if(current!=='positions') lastPositionDay=null;
  phasePanel.hidden=current!=='themes';
  if (!phasePanel.hidden) {
    drawPhases();
    for(const row of $('rotationTable').querySelectorAll('tbody tr')) row.hidden=false;
  }
  $('studyPanel').hidden=current!=='study';
  if(current==='study' && mode==='stock') deskStudy();
  const actions=$('signals');
  if(current!=='study' && mode==='stock' && !actions.querySelector('.study-open')){
    actions.append(action('启动研究 ↗',()=>location.hash='study','study-open'));
  }
  if(current==='study' && mode==='stock'){
    const old=$('signals').querySelector('.manual-stock');
    if(!old) actions.append(action('返回看盘',()=>goDeskStock(currentCode()),'manual-stock'));
  }
  $('scope').textContent=current==='themes'?'静态题材 · '+data.groups.size+' 组 · 日线回放':
    current==='positions'?'本地记录 · 不连接交易账户':
    current==='study'?'按观察日截断 · 原始日线':current==='ladder'?'东财收盘池 × StockDB · 仅供观察':
    current==='screen'?'沪深非 ST · 不限题材分组':data.source+' · '+benchmarkName();
}
function dailyPhase(r) {
  if (!r || ![r.rs3,r.rs5,r.delta,r.upRate].every(Number.isFinite) ||
      Math.min(r.dayCount,r.n3,r.n5)<Math.max(3,r.list.length*.7)) return ['待补',''];
  const wide=r.upRate>=50;
  if (r.rs5>0 && r.rs3>0 && wide && r.delta>0) return ['扩散','up'];
  if (r.rs5>0 && (!wide || r.rs3<=0)) return ['分化','lt-amber'];
  if (r.rs5<=0 && r.rs3>0 && wide) return ['回暖','lt-sky'];
  if (r.rs5<=0 && r.rs3<=0 && !wide && r.delta<0) return ['降温','down'];
  return ['轮动','lt-muted'];
}
function drawPhases(){
  const key=[day,theme].join('.');
  if(themeSource===data && key===themeKey)return;
  themeKey=key; themeSource=data;
  const head=el('div','','phase-heading');
  head.append(el('b','题材状态'),el('small','按 5 日超额排序'));
  const info=el('details','');
  info.append(el('summary','如何看状态与核心换位'),el('p',
    '扩散看 3、5 日超额同正、上涨至少一半且成交占比提升。5 日仍强但短期落后或广度不足记分化。5 日不强，3 日转正且广度过半记回暖。两期均不强、广度不足且份额收缩记降温。其余记轮动。可比不足七成或少于三只留待补。仅描述分组行情，未认定主升或退潮。'));
  const labels=el('div','','phase-row phase-labels');
  labels.append(...['题材 / 核心候选','昨日 → 今日','5日超额'].map(x=>el('small',x)));
  const engine=Leadership.model(data);
  const list=ranks.slice().sort(descending('rs5')).map(r=>{
    const btn=action('',()=>{if($('chartMode').value==='stock')$('chartMode').value='theme';selectTheme(r.group);},'phase-row'+(theme===r.group?' picked':''));
    const title=el('span',r.group);
    const now=engine.frame(r.group,day)?.core, prior=engine.frame(r.group,day-1)?.core;
    title.append(el('small',(prior && prior.id!==now?.id?prior.name+' → ':'')+(now?.name||'待证')));
    const track=el('span','');
    for(const col of matrixCache.columns.slice(-2)) {
      const [name,cls]=dailyPhase(col.groups.get(r.group));
      track.append(el('i',name,cls));
    }
    btn.append(title,track,el('b',fmt(r.rs5,1)+' pp',tone(r.rs5)));
    btn.title='上涨广度 '+fmt(r.upRate,1)+'% · 成交占比变化 '+fmt(r.delta,2)+' pp · 3日超额 '+fmt(r.rs3,1)+' pp';
    return btn;
  });
  const y=phasePanel.scrollTop;
  phasePanel.replaceChildren(head,info,labels,...list);
  phasePanel.scrollTop=y;
}
function studyReadout(report) {
  const f=report.observation,p=report.parameters,last=report.replay.at(-1);
  const events=report.replay.filter(x=>x.stage);
  const roots=events.filter(x=>x.stage==='首次');
  const pending=f.startup==='待补';
  const body=el('div','','study-reading');
  const head=el('div','','study-caption');
  head.append(el('b','启动研究'),el('small',report.code+'  /  '+report.date));
  const status=el('div','','study-conclusion');
  status.append(el('strong',pending?'历史不足':last.stage?last.stage+' · '+last.startup:'今日未触发'),
    el('small',last.stage?'始于 '+last.start:'仅判定收盘突破'));
  const checks=[
    ['收盘涨幅',signed(f.change),'≥ '+p.rise+'%',f.change==null?null:f.change+1e-9>=p.rise],
    [p.shortDays+' 日收盘高点',fmt(f.highShort),'收盘 '+fmt(f.close),f.highShort==null?null:f.close>f.highShort],
    [p.longDays+' 日收盘高点',fmt(f.highLong),'收盘 '+fmt(f.close),f.highLong==null?null:f.close>f.highLong],
    ['量比 · 前 '+p.volumeDays+' 日',fmt(f.ratio)+'×',f.volume||'待补','标签']
  ];
  body.append(head,status);
  for(const [label,value,detail,valid] of checks){
    const line=el('div','','study-check');
    line.append(el('span',label),el('b',value),el('small',detail),
      el('i',valid===null?'待补':typeof valid==='string'?valid:valid?'达标':'未达',valid===true?'lt-sky':''));
    body.append(line);
  }
  const risk=el('div','','study-risk');
  risk.append(el('span','MA20　'+fmt(f.ma20)+'　'+f.maState,/破|线下/.test(f.maState)?'lt-amber':''));
  if(f.pressure)risk.append(el('span','放量下压','lt-amber'));
  if(f.sliding)risk.append(el('span',p.weakDays+' 日连续弱收','lt-amber'));
  for(const line of report.lines){
    const tag=el('small',line.name+' '+fmt(line.value));
    tag.style.color=line.color; risk.append(tag);
  }
  body.append(risk);
  const label=el('div','','study-caption');
  label.append(el('b','突破记录'),el('small',report.inputs.length+' 日内 · '+roots.length+' 次启动'));
  body.append(label);
  const path=el('div','','study-history scroll');
  for(const row of events.slice().reverse()){
    const btn=action('',()=>move(data.dates.indexOf(row.date)));
    btn.append(el('small',row.date),el('b',row.stage,row.stage==='延续'?'lt-muted':'lt-sky'),
      el('span',row.startup),el('small',row.volume));
    btn.title='本轮首日 '+row.start+' · 点击回放当日';
    path.append(btn);
  }
  if(!events.length)path.append(el('p','当前窗口没有可确认的突破'));
  body.append(path,el('p','图中标出首日和升级，点击记录回放。连续突破只计一次，短窗转长窗单列升级。量能仅分档，未校验除权与成交。'));
  return body;
}

$('rotationMetric').addEventListener('change',()=>{
  if(pageName()==='themes')for(const row of $('rotationTable').querySelectorAll('tbody tr')) row.hidden=false;
});
function drawDeskStudy(ctx, points, start, x, price, base, selected, info){
  if(!chartStudy || !indicators || pageName()!=='study' || chartStudy.code!==currentCode())return;
  ctx.save();
  ctx.font='bold 11px Microsoft YaHei,sans-serif';
  ctx.textAlign='center';
  let lastX=-50;
  points.forEach((b,i)=>{
    const entry=chartStudy.replay[start+i];
    if(!entry?.stage || !b)return;
    const color=entry.stage==='升级'?'#ffc675':'#80c2ff';
    if (i===selected) info.append(el('small',entry.stage+' · '+entry.startup,'lt-sky'));
    if (entry.stage==='延续')return;
    const pos=x(i), y=Math.min(base-4,price(b.l)+17);
    ctx.fillStyle=color;
    ctx.fillText(pos-lastX<21?'•':entry.stage==='升级'?'升':'起',pos,y);
    lastX=pos;
  });
  ctx.restore();
}
