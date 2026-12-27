// Only closed bars up to the requested cutoff. One cache per immutable daily dataset.
const Leadership = (() => {
  const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
  const pct=(v,base)=>100*(v/base-1);
  const sum=xs=>xs.reduce((s,x)=>s+x,0);
  const compare=(a,b)=>b.score-a.score||b.cash-a.cash||a.id.localeCompare(b.id);
  const caches=new WeakMap();
  function model(data) {
    if(caches.has(data)) return caches.get(data);
    const stock=new Map(), books=new Map();
    const at=(id,t)=>data.bars.get(id)?.get(data.dates[t]);
    const usable=b=>b?.status==="ok" && b.c>0 && b.volume>0 && b.amount>0 &&
      (data.source==="StockDB"?b.is_st===false:b.is_st!==true);
    function facts(id,t) {
      if(!stock.has(id)) stock.set(id,[]);
      const byDate=stock.get(id);
      if(byDate[t]!==undefined) return byDate[t];
      if(t<8) return null;
      const bars=Array.from({length:9},(_,k)=>at(id,t-8+k));
      if(!bars.every(usable)) return byDate[t]=null;
      const b=bars[8], prior=bars.slice(3,8), recent=bars.slice(-5);
      const above=recent.map((bar,i)=>bar.c+1e-9>=mean(bars.slice(i,i+5).map(q=>q.c)));
      const ret=pct(b.c,bars[7].c), vr=b.volume/mean(prior.map(q=>q.volume));
      const breakout=b.c>Math.max(...prior.map(q=>q.c));
      return byDate[t]={id,name:data.names.get(id)||id.toUpperCase(),ret,vr,breakout,
        r5:pct(b.c,bars[3].c),r3:pct(b.c,bars[5].c),held:above.filter(Boolean).length,
        above:above.at(-1),cash:sum(recent.map(q=>q.amount)),amount:b.amount,
        start:breakout && ret>=3-1e-9 && (vr>=1.2 || ret>=7-1e-9)};
    }
    function response(ids,id,start,t) {
      if(start==null || t<=start) return null;
      const end=Math.min(start+2,t), a=data.benchmarkClose(start), b=data.benchmarkClose(end);
      if(!(a>0 && b>0)) return null;
      const threshold=Math.max(0,pct(b,a));
      let eligible=0,hits=0;
      for(const other of ids) {
        if(other===id) continue;
        const span=Array.from({length:end-start+1},(_,i)=>at(other,start+i));
        if(!span.every(usable)) continue;
        eligible++;
        if(pct(span.at(-1).c,span[0].c)>threshold+1e-9) hits++;
      }
      return eligible>=Math.max(2,Math.ceil((ids.size-1)*.7))?
        {hits,eligible,ratio:hits/eligible,lag:end-start,end}:null;
    }
    function derive(group,t,past) {
      const ids=data.groups.get(group);
      const rows=new Map(), excluded=new Map();
      for(const id of ids) {
        const f=facts(id,t);
        if(f) rows.set(id,{...f});
        else {
          const b=at(id,t);
          excluded.set(id,b?.is_st===true?"ST":!usable(b)?"量价或资格缺失":"连续记录不足");
        }
      }
      const candidates=[...rows.values()], size=rows.size;
      const ok=size>=3 && size>=ids.size*.7;
      const result={t,group,rows,excluded,ok,size,total:ids.size,core:null};
      if(!ok) return result;
      const history=past.slice(-10).reverse();
      const cash=sum(candidates.map(x=>x.cash)), totalRet=sum(candidates.map(x=>x.ret));
      const strongest=Math.max(...candidates.map(x=>x.cash));
      const last=history[0];
      for(const r of candidates) {
        const prev=[];
        for(const frame of history) {
          const row=frame.ok&&frame.rows.get(r.id);
          if(!row) break;
          prev.push(row);
        }
        r.share=100*r.cash/cash;
        r.excess=r.ret-(totalRet-r.ret)/(size-1);
        r.win=Number(r.excess>1e-9)+prev.slice(0,4).filter(x=>x.excess>1e-9).length;
        r.sessions=Math.min(5,prev.length+1);
        const old=prev[0];
        const ongoing=old?.launch!=null && t-old.launch<10 && old.role!=="掉队";
        r.launch=ongoing?old.launch:r.start?t:null;
        r.lift=ongoing?old.lift:r.start?r.vr:null;
        r.headStart=ongoing?old.headStart:r.start?r.excess:null;
        r.follow=response(ids,r.id,r.launch,t);
        const started=r.launch!=null, age=started?t-r.launch:null;
        const mature=r.sessions===5;
        const strong=r.excess>0 && r.ret>0;
        const lastCore=prev.slice(0,5).some(x=>x.wasCore||x.role==="先锋"||x.role==="趋势龙头"||x.role==="中军");
        const lost=lastCore && old && !old.above && !r.above && old.excess<0 && r.excess<0 && r.r3<0;
        const anchor=r.cash===strongest && r.share>=Math.max(10,125/size) && r.r5>0 && r.held>=3 && r.above;
        const trend=mature && r.r5>=4 && r.held>=4 && r.win>=3 && r.above && r.r3>0 &&
          started && r.headStart>0 && r.follow?.ratio>=.5;
        let lag=null,first=false;
        if(ongoing) {lag=old.lag;first=old.first;}
        else if(started) {
          // Only compare to prior starts still leading BEFORE this candidate broke out.
          const established=last?.ok?[...last.rows.values()].filter(x=>x.id!==r.id &&
            x.launch!=null && x.role!=="掉队" && x.r5>0 && x.above):[];
          first=prev.length>=4 && !established.some(x=>t-x.launch<=5) && r.excess>0;
          const early=established.filter(x=>t-x.launch>=2 && t-x.launch<=7 &&
            old && old.r5+3<=x.r5).sort(compare)[0];
          if(early) lag=early.name;
        }
        r.lag=lag;r.first=first;
        const catchUp=lag && age<=2 && r.above && strong;
        const pioneer=first && age<=3 && r.above && r.r3>0;
        r.role=lost?"掉队":trend?"趋势龙头":catchUp?"补涨":pioneer?"先锋":anchor?"中军":
          started&&age<=1?"启动":!r.above&&started?"回落":"观察";
        r.anchor=!!anchor&&!lost;
        // Auditable priority among qualified candidates, never a probability.
        const lead=started && r.headStart>0;
        r.score=(lead?2:0)+(first?1:0)+(started && r.lift>=1.2?1:0)+
          r.held/5*2+r.win/5*2+(lead&&r.follow?r.follow.ratio*3:0)+
          (r.anchor?1:0)+(r.r5>0?1:0);
        r.qualified=!lost && r.above && r.r5>0 &&
          (trend || pioneer || (r.anchor && r.win>=2) || (lead&&r.follow?.ratio>=.5 && r.win>=3));
        if(r.qualified && r.role==="观察") r.role="相对领涨";
        r.wasCore=false;
      }
      const core=candidates.filter(r=>r.qualified).sort(compare)[0];
      if(core) {
        core.wasCore=true;
        result.core=core;
      }
      result.five=candidates.sort((a,b)=>b.r5-a.r5||b.amount-a.amount||a.id.localeCompare(b.id))[0];
      return result;
    }
    function frame(group,t) {
      if(!data.groups.has(group)||t<0||t>=data.dates.length) return null;
      if(!books.has(group)) books.set(group,[]);
      const past=books.get(group);
      while(past.length<=t) past.push(derive(group,past.length,past));
      return past[t];
    }
    const api={frame};
    caches.set(data,api);
    return api;
  }

  // For a topic hand-off both sides must be supported by exclusive constituents.
  function relay(data,columns,rank) {
    const modelFor=model(data);
    const rows=columns.map(c=>{
      const first=rank([...c.groups.values()])[0];
      const group=first?.group;
      const core=group?modelFor.frame(group,c.index)?.core:null;
      return {group,core,t:c.index,strong:first?.strong,kind:group?"观察":"证据不足"};
    });
    for(let i=1;i<rows.length;i++) {
      const b=rows[i], p=rows[i-1];
      if(!b.group||!p.group||b.t!==p.t+1) continue;
      const continuing=b.group===p.group;
      const a=continuing?rows[i-2]:p;
      b.kind=continuing?"延续":"换位";
      if(!a?.group||a.group===b.group || (continuing && p.t!==a.t+1)) continue;
      const from=data.groups.get(a.group), to=data.groups.get(b.group);
      b.from=a.group;b.old=a.core?.name;
      b.shared=[...to].filter(id=>from.has(id)).length;
      const before=columns[continuing?i-1:i], now=columns[i];
      const weak=before.groups.get(a.group), active=before.groups.get(b.group);
      if(!a.core||!b.core||!p.core) {b.kind="待证";continue;}
      if(from.has(b.core.id)||to.has(a.core.id)||(continuing&&from.has(p.core.id))) {
        b.kind="核心交叉";continue;
      }
      const exclusive=(ids,except)=>{
        const independent=[...ids].filter(id=>!except.has(id));
        const pairs=independent.map(id=>[data.bars.get(id)?.get(data.dates[a.t]),data.bars.get(id)?.get(data.dates[b.t])])
          .filter(pair=>pair.every(v=>v?.status==="ok" && v.is_st===false && v.c>0));
        if(pairs.length<Math.max(2,independent.length*.7)) return null;
        return {hits:pairs.filter(([v,w])=>w.c>v.c).length,n:pairs.length};
      };
      b.oldCount=exclusive(from,to);b.newCount=exclusive(to,from);
      const breadth=count=>count?100*count.hits/count.n:null;
      b.oldBreadth=breadth(b.oldCount);b.newBreadth=breadth(b.newCount);
      const sustain=now.groups.get(b.group);
      if(![b.oldBreadth,b.newBreadth,weak?.delta,active?.delta,sustain?.rs3].every(Number.isFinite)) {b.kind="待证";continue;}
      const expands=b.newBreadth>=50 && b.newBreadth>b.oldBreadth && active.delta>0 && weak.delta<0;
      if(a.strong&&p.strong&&b.strong&&expands&&sustain.rs3>0) b.kind=continuing?"接力候选":"换位";
      else b.kind=continuing?"延续":"换位";
    }
    return rows;
  }
  return {model,relay};
})();
if(typeof module!=="undefined") module.exports=Leadership;

