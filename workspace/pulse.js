// All reads use the current replay snapshot. Display heuristics never enter the strategy.
function cycleOf(trail, rs5, rs10, rotating) {
  if(!Number.isFinite(rs5)||!Number.isFinite(rs10)||trail.length<5||!trail.every(Number.isFinite)) return "证据不足";
  const now=trail.at(-1), avg=Market.mean(trail);
  if(rs5>0 && rs10>0 && avg>=50 && now>=55) return "主升";
  if(rs5<0 && rs10<0 && avg<45 && now<45) return "主跌";
  if(rs10>0 && now<40 && avg>=45) return "回撤 · 洗盘待证";
  if(rotating) return "轮动";
  return "混沌";
}
function mainLines(rows) {
  // A weaker second slot is explicitly labelled as a watch, never a forced confirmation.
  return rows.filter(r=>r.dayCount>=3 && r.dayCount>=r.list.length*.7 &&
      [r.rs3,r.rs5,r.rs10,r.ratio,r.upRate,r.delta].every(Number.isFinite))
    .map(r=>{
      const strong=r.rs5>0 && r.rs10>0 && r.ratio>=1;
      return {...r,strong,score:r.rs5*.5+r.rs10*.2+r.rs3*.3+(r.upRate-50)/10+Math.min(3,r.ratio)*2+r.delta};
    }).sort((a,b)=>Number(b.strong)-Number(a.strong)||b.score-a.score||a.group.localeCompare(b.group,"zh-CN")).slice(0,2);
}
function leadAt(group,t) {
  if(t<5) return [];
  const list=[];
  for(const id of data.groups.get(group)) {
    const bars=Array.from({length:6},(_,k)=>snap.at(id,t-5+k));
    if(!bars.every(Market.isLive) || (data.source==="StockDB" && bars.at(-1).is_st!==false)) continue;
    const last=bars.at(-1);
    list.push({id,name:snap.stocks.get(id).name,ret:Market.pct(last.c,bars[0].c),amount:last.amount});
  }
  if(list.length<2) return [];
  return list.sort((a,b)=>b.ret-a.ret||b.amount-a.amount||a.id.localeCompare(b.id));
}
function leaderClick(group,id) {
  if(typeof resetExternal==="function") resetExternal();
  theme=group;symbol=id;$("chartMode").value="stock";render();
}
function displayPulse(top,s) {
  const trail=s.trail||[], p=trail.at(-1), comparable=s.paired>0;
  const teams=mainLines(ranks);
  const sequence=matrixCache.columns.slice(-5).map(c=>mainLines([...c.groups.values()])[0]?.group);
  const rotating=sequence.length===5&&sequence.every(Boolean)&&new Set(sequence).size>=3;
  const phase=cycleOf(trail,snap.base(5),snap.base(10),rotating);
  const heat=!Number.isFinite(p)?"未知":p<20?"冰点":p<40?"偏冷":p<60?"中性":p<80?"偏热":"高热";
  const temp=tile("市场温度 · 上涨占比",heat+" "+fmt(p,1)+"%","",tone(p-50));
  temp.title="沪深非ST当日有效，前一数据日可比 "+s.paired+" 只 · 平盘 "+(s.paired-s.up-s.down)+" 只 · 其他无前值 "+(s.count-s.paired)+" 只";
  const gauge=el("span","","gauge");
  if(Number.isFinite(p)) {const pin=el("i","");pin.style.left=p+"%";gauge.append(pin);}
  temp.append(gauge);
  const cycle=tile("周期观察 · 规则参考",phase);
  cycle.append(el("small","ETF 5日 "+signed(snap.base(5))+" / 10日 "+signed(snap.base(10))));
  cycle.title="近5日上涨占比 "+trail.map(v=>fmt(v,1)).join(" → ")+" % · 510300 ETF 趋势结合广度，轮动参考分组前列更替。展示性判断。";
  const breadth=tile("沪深非 ST · "+s.count+" 只",comparable?s.up+" ↑　"+s.down+" ↓":"—");
  const bar=el("span","","breadth");
  if(comparable) for(const [count,color] of [[s.up,"var(--red)"],[s.paired-s.up-s.down,"#8595a9"],[s.down,"var(--green)"]]) {
    const part=el("i","");part.style.width=100*count/s.paired+"%";part.style.background=color;bar.append(part);
  }
  breadth.append(bar);
  const money=tile("成交额 · 环比",amount(s.amount),signed(s.priorAmount?Market.pct(s.amount,s.priorAmount):null));
  money.append(el("small","成交量 "+fmt(s.volume/1e8,1)+" 亿股"));
  const leads=el("div","","lead-buttons");
  teams.forEach(({group,strong},i)=>{
    const first=Leadership.model(data).frame(group,day)?.core;
    const btn=el("button","","");
    btn.append(el("small",strong?"主线 "+(i+1):"观察 "+(i+1)),el("strong",group),el("span",first?.name||"—"));
    btn.title="分组候选 · "+(first?first.role+" · 查看核心证据":"核心待证");
    btn.onclick=()=>first?leaderClick(group,first.id):selectTheme(group);leads.append(btn);
  });
  if(!teams.length) leads.append(el("small","可比题材不足"));
  top.replaceChildren(temp,cycle,breadth,money,leads);
}
function levelAt(bars,i) {
  const b=bars[i];
  if(!Market.isLive(b)) return null;
  function window(n,end) {
    if(end<n) return null;
    const seq=bars.slice(end-n,end);
    return seq.every(Market.isLive)?seq:null;
  }
  const ma=[5,10,20].map(n=>{
    const series=window(n,i+1),prev=window(n,i);
    const v=series?Market.mean(series.map(x=>x.c)):null;
    const prior=prev?Market.mean(prev.map(x=>x.c)):null;
    const state=v===null?"缺":b.c>=v?"线上":prior===null?"线下":bars[i-1].c<prior?"破位":"初破";
    return {v,state};
  });
  const prev=window(20,i);
  if(!prev) return {ma,stage:"历史不足"};
  const hi=Math.max(...prev.map(x=>x.h)),lo=Math.min(...prev.map(x=>x.l));
  const stage=b.c>hi?"突破前高":b.c<lo?"跌出区间":ma[2].state==="破位"?"走弱":
    ma[0].v>ma[1].v&&ma[1].v>ma[2].v&&b.c>=ma[0].v?"上行":b.c<ma[0].v&&b.c>=ma[2].v?"回踩":"整理";
  return {ma,stage,hi,lo};
}

