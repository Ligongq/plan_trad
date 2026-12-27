// Only the local ignored quotes file is read. No network, returns or order logic.
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm"), assert=require("node:assert/strict");
const Market=require("../workspace/market.js"), Leadership=require("../workspace/leadership.js");
const dir=path.resolve(__dirname,"../runtime/leadership-validation");
const read=name=>fs.readFileSync(path.join(dir,name));
const raw=read("quotes.json"), input=JSON.parse(raw);
const sha256=require("node:crypto").createHash("sha256").update(raw).digest("hex");
const ctx=vm.createContext({Market});
vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../workspace/pulse.js"),"utf8"),ctx);
const meta=Market.parseGroups([["groups.csv",input.groups]]);
const calendar=[...new Set(Object.entries(input.rows).filter(([id])=>id!=="sh510300").flatMap(([,rows])=>rows.map(([d])=>d)))].sort().slice(-260);
const ref=new Map(input.rows.sh510300);
function load(n) {
  const dates=calendar.slice(0,n);
  const data=Market.dataset(meta,new Map(dates.map(d=>[d,ref.get(d)||{}])),"StockDB");
  for(const id of data.union) data.add(id,new Map(input.rows[id].filter(([d])=>d<=dates.at(-1))));
  return data;
}
const data=load(260), engine=Leadership.model(data);
const all=[], roles={},samples={},transitions=[], group="网络安全";
let comparable=0,different=0,partial=0;
const brief=r=>r&&({name:r.name,id:r.id,role:r.role,start:calendar[r.launch],lift:r.lift,vol:r.vr,held:r.held,win:r.win,lag:r.lag,share:r.share,follow:r.follow,ret5:r.r5});
const columns=[];
for(let t=calendar.length-62;t<calendar.length;t++){
  const date=calendar[t];
  columns.push({index:t,groups:new Map(data.snapshot(t).ranks.map(r=>[r.group,r]))});
  if(t<calendar.length-60) continue;
  for(const name of data.groups.keys()) {
    const f=engine.frame(name,t),prior=engine.frame(name,t-1);
    if(!f.ok){partial++;continue;}
    if(f.core){comparable++;if(f.core.id!==f.five.id)different++;}
    for(const row of f.rows.values()){
      roles[row.role]=(roles[row.role]||0)+1;
      samples[row.role]={date,group:name,...brief(row)};
      const old=prior.rows.get(row.id);
      if(old&&old.role!==row.role&&old.role!=="观察"&&row.role!=="观察") transitions.push({date,group:name,old:old.role,...brief(row)});
    }
    all.push({date,group:name,core:brief(f.core),first:brief(f.five)});
  }
}
const relay=Leadership.relay(data,columns,ctx.mainLines).slice(2).map(({t,core,...rest})=>({date:calendar[t],core:core?.name,...rest}));
let prefixChecks=0;
for(const t of [206,218,240,257,258]){
  const short=load(t+1);
  const m=Leadership.model(short);
  for(const name of data.groups.keys()){
    assert.deepEqual(m.frame(name,t),engine.frame(name,t));prefixChecks++;
  }
  const small=columns.filter(c=>c.index<=t).map(c=>({index:c.index,groups:new Map(short.snapshot(c.index).ranks.map(r=>[r.group,r]))}));
  assert.deepEqual(Leadership.relay(short,small,ctx.mainLines),Leadership.relay(data,columns,ctx.mainLines).slice(0,small.length));
}
const facts=JSON.parse(read("independent-facts.json"));
assert.equal(facts.sha256,sha256);
let checks=0,matchedFollow=0;
const close=(a,b)=>{assert.ok(Math.abs(a-b)<1e-6,a+" != "+b);checks++;};
for(const f of facts.asof) {
  const v=engine.frame(group,calendar.indexOf(f.day)).rows.get(f.code);
  close(v.vr,f.volume_over_prior5);close(v.share,f.amount_share_5d_pct);close(v.r5,f.return_5d_pct);
  close(v.ret,f.return_pct);close(v.held,f.closes_at_or_above_ma5);close(v.excess,f.peer_excess_pp);
  assert.equal(v.breakout,f.breakout);checks++;
}
for(const f of facts.retrospective_follow) {
  const v=engine.frame(group,calendar.indexOf(f.known_on)).rows.get(f.exclude);
  if(calendar[v.launch]===f.start) {
    assert.equal(v.follow.hits,f.hits.length);assert.equal(v.follow.eligible,f.peer_count);matchedFollow++;
  }
}
assert.ok(matchedFollow>0);
for (const f of facts.relay) {
  const actual=relay.find(r=>r.date===f.day);
  assert.equal(actual.from,f.left);assert.equal(actual.group,f.right);
  assert.equal(actual.shared,f.shared);
  if(f.shared) {
    assert.equal(actual.kind,"核心交叉");assert.equal(actual.core,actual.old);
  } else {
    assert.equal(actual.kind,"接力候选");
    assert.deepEqual([actual.oldCount.hits,actual.oldCount.n],f.old);
    assert.deepEqual([actual.newCount.hits,actual.newCount.n],f.new);
    assert.ok(Math.abs(actual.oldBreadth-100*f.old[0]/f.old[1])<1e-6);
    assert.ok(Math.abs(actual.newBreadth-100*f.new[0]/f.new[1])<1e-6);
    assert.equal(relay.find(r=>r.date===calendar[calendar.indexOf(f.day)-1]).kind,"换位");
  }
}
const report={relayChecks:facts.relay,sha256,from:calendar.at(-60),to:calendar.at(-1),groups:data.groups.size,stocks:data.union.size,partial,comparable,different,roles,samples,prefixChecks,checks,matchedFollow,relay,transitions,all};
fs.writeFileSync(path.join(dir,"report.json"),JSON.stringify(report,null,2));
console.log({partial,comparable,different,roles,prefixChecks,checks,matchedFollow});
console.table(relay.filter(x=>x.kind==="接力候选"||x.kind==="核心交叉"||x.date>="2026-12-17"));
console.table(all.filter(v=>v.group===group&&v.date>="2026-12-17").map(x=>[x.date,x.core?.name,x.core?.role,x.first?.name]));
console.table(Object.values(samples).map(x=>[x.date,x.group,x.name,x.role,x.start,x.lag,x.follow?.hits]));

