"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const M=require("../workspace/market.js");
const days=["2025-01-02","2025-01-03","2025-01-06","2025-01-07","2025-01-08","2025-01-09",
  "2025-01-10","2025-01-13","2025-01-14","2025-01-15","2025-01-16","2025-01-17","2025-01-20"];
const bar=(c,amount)=>({c,amount,status:"ok"});
const series=(cs,a)=>new Map(cs.map((v,i)=>[days[i],bar(v,a)]));
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+" != "+y);
const meta=M.parseGroups([["A.blk","1600000\n1600000\n0000001"],["B.blk","0000001\n1600001"]]);
function sample(future=90) {
  const flat=Array(10).fill(100);
  const d=M.dataset(meta,series([...flat,100,100,100],0),"test");
  d.add("sh600000",series([...flat,110,121,future],10));
  d.add("sz000001",series([...flat,90,81,81],20));
  d.add("sh600001",series([...flat,120,144,180],30));
  d.add("sz000002",series([...flat,100,100,100],40));
  return d;
}
test("two groups / three days: manual excess pp, breadth and turnover",()=>{
  const d=sample();
  for (const [day,a,b,w1,w2] of [[10,0,5,1,1],[11,1,12.5,1,1],[12,-14.5,30.5,0,1]]) {
    const {ranks:[A,B],all}=d.snapshot(day);
    for(const n of [3,5,10]) {
      near(A["rs"+n],a);near(B["rs"+n],b);
      assert.equal(A["n"+n],2);
    }
    assert.equal(A.wins,w1); assert.equal(B.wins,w2);
    near(A.share,30);near(B.share,50);near(all.share,60);
    assert.equal(all.count,3);
  }
  assert.equal(d.snapshot(2).ranks[0].rs3,null);
});
test("changing the next day cannot change earlier results",()=>{
  const a=sample(), b=sample(99999);
  assert.deepEqual(a.snapshot(11).ranks,b.snapshot(11).ranks);
  assert.deepEqual(a.trend("A",11),b.trend("A",11));
  assert.notDeepEqual(a.snapshot(12).ranks,b.snapshot(12).ranks);
});
test("missing, possible suspension, unequal calendar and no denominator",()=>{
  const d=sample();
  d.bars.get("sh600000").delete(days[8]);
  d.bars.get("sz000001").set(days[11],{status:"零成交 / 疑停"});
  const a=d.snapshot(11).ranks[0];
  assert.equal(a.rs3,null);assert.equal(a.count,1);assert.equal(a.dayCount,1);
  const sparse=M.dataset(meta,series([100,101],0),"test");
  sparse.add("sh600000",series([100,102],1));
  assert.equal(sparse.snapshot(1).all.share,null);
  assert.equal(sparse.snapshot(1).ranks[1].amount,null);
  assert.equal(sparse.snapshot(1).ranks[1].breadth,null);
});
test("subtract non-flat benchmark and exclude ties",()=>{
  const d=M.dataset(meta,series([100,101,101,105],0),"test");
  d.add("sh600000",series([100,101,100,110],1));
  d.add("sz000001",series([100,101,101,105],1));
  near(d.snapshot(3).all.rs3,2.5);
  near(d.snapshot(3).all.breadth,50);
});
test("preserve original fields, separate management and reject unsupported markets",()=>{
  const x=M.parseGroups([["groups.csv","\uFEFFgroup,position,code,name,note,market\nT,1,000001,X,,USZA\nT,2,AB,C,,UNQQ\n观察,3,600000,Y,,USHA\nT,4,300001,Z,,USZA"]]);
  assert.deepEqual([...x.groups.get("T")],["sz000001"]);
  assert.equal(x.records[1].code,"AB");assert.equal(x.managed,1);assert.equal(x.excluded,2);
  assert.throws(()=>M.parseGroups([["bad.blk","???"]]));
});
test("32-byte day format: cent prices, yuan, shares, zero rows, corruption",()=>{
  const b=new ArrayBuffer(32), v=new DataView(b);
  [20250102,1010,1100,950,1060].forEach((n,i)=>v.setUint32(i*4,n,true));
  assert.equal(M.decodeDay(b).get(days[0]).status,"零成交 / 疑停");
  v.setFloat32(20,10400,true);v.setUint32(24,1000,true);
  assert.deepEqual(M.decodeDay(b).get(days[0]),{o:10.1,h:11,l:9.5,c:10.6,amount:10400,volume:1000,status:"ok"});
  assert.throws(()=>M.decodeDay(b.slice(1)));
  v.setUint32(8,999,true);assert.throws(()=>M.decodeDay(b));
  v.setUint32(0,20250231,true);assert.throws(()=>M.decodeDay(b));
});
test("local file adapter, quarantine and cutoff access",async()=>{
  const raw=new ArrayBuffer(32), v=new DataView(raw);
  [20250102,1010,1100,950,1060].forEach((n,i)=>v.setUint32(i*4,n,true));
  v.setFloat32(20,10400,true);v.setUint32(24,1000,true);
  const dayFiles=["sh000300","sh600000","sz000001"].map(id=>new File([raw],id+".day"));
  const group=[new File(["1600000\n0000001"],"A.blk")];
  const d=await M.load([...dayFiles,new File(["?"],"sz000002.day")],group);
  assert.equal(d.dropped.length,1);
  assert.equal(d.snapshot(0).all.share,100);
  await assert.rejects(M.load(dayFiles.slice(1),group),/sh000300/);
  await assert.rejects(M.load([...dayFiles,dayFiles[0]],group),/重复/);
  const snap=sample().snapshot(10);
  assert.equal(snap.at("sh600000",11),undefined);
  assert.equal(snap.bench(11),undefined);
});
test("share change in pp, five prior sessions and missing one side on cutoff",()=>{
  const d=M.dataset(meta,series(Array(7).fill(100),0),"test");
  d.add("sh600000",series(Array(7).fill(100),10));
  const sz=series(Array(6).fill(100),30);
  sz.get(days[5]).amount=10;
  d.add("sz000001",sz);
  assert.equal(d.snapshot(4).ranks[1].ratio,null);
  near(d.snapshot(5).ranks[1].ratio,1/3);
  near(d.snapshot(5).ranks[1].delta,-25);
  assert.equal(d.snapshot(6).ranks[0].share,null);
  assert.equal(d.trend("A",6)[6].share,null);
});

test("new highs require 20 complete prior sessions and a strict break of the high",()=>{
  const dates=Array.from({length:22},(_,i)=>"session-"+i);
  const d=M.dataset(meta,new Map(dates.map(date=>[date,bar(100,0)])),"test");
  function highs(firstHigh) {
    return new Map(dates.map((date,i)=>[date,{...bar(10,1),h:i===0?firstHigh:i===20?12:11}]));
  }
  const first=highs(11), tied=highs(12), incomplete=highs(11);
  incomplete.delete(dates[6]);
  d.add("sh600000",first);
  d.add("sz000001",tied);
  d.add("sh600001",incomplete);
  assert.equal(d.snapshot(19).all.high20,null);
  const before=d.snapshot(20).all;
  assert.equal(before.high20Eligible,2);
  assert.equal(before.high20,1);
  first.get(dates[21]).h=999;
  assert.deepEqual(d.snapshot(20).all,before);
  first.get(dates[8]).status="零成交 / 疑停";
  assert.equal(d.snapshot(20).all.high20Eligible,1);
  assert.equal(d.snapshot(20).all.high20,0);
});

test("breadth counts only paired closes and distinguishes no advances from missing evidence",()=>{
  const d=M.dataset(meta,series([100,100,100,100],0),"test");
  const sh=series([10,11,12,12],10);
  sh.delete(days[2]);
  d.add("sh600000",sh);
  d.add("sz000001",series([10,10,9,10],10));
  const rows=d.trend("A",3);
  assert.deepEqual(rows.map(row=>row.upRate),[null,50,0,100]);
  for (const [i,row] of rows.entries()) {
    const group=d.snapshot(i).ranks[0];
    assert.equal(row.upRate,group.upRate);
    assert.equal(row.share,group.share);
    assert.equal(row.ret,group.ret);
  }
  assert.equal(rows[2].share,null);
  assert.equal(d.snapshot(2).all.down,1);
  assert.equal(d.snapshot(3).all.dayCount,1);
});
