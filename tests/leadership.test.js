"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const Leadership=require("../workspace/leadership.js");
function sample() {
  const dates=Array.from({length:20},(_,i)=>"d"+i);
  const ids=["a","b","c","d","e"];
  const data={source:"StockDB",dates,groups:new Map([["g",new Set(ids)]]),names:new Map(),benchmarkClose:()=>100,bars:new Map()};
  for(const id of ids) {
    const rows=new Map();
    for(const [i,date] of dates.entries()){
      let c=100,volume=100;
      if(id==="a" && i>=13) {c=[105,108,112,100,94,92,91][i-13];if(i===13)volume=140;}
      else if(i>=14) c=101;
      rows.set(date,{c,amount:volume*c,volume,status:"ok",is_st:false});
    }
    data.bars.set(id,rows);
  }
  return data;
}
test("no forward confirmation on the launch date, no inclusion of the leader in peers",()=>{
  const m=Leadership.model(sample()), row=t=>m.frame("g",t).rows.get("a");
  assert.equal(row(13).role,"先锋");
  assert.equal(row(13).follow,null);
  assert.equal(row(14).follow.lag,1);
  assert.deepEqual(row(15).follow,{hits:4,eligible:4,ratio:1,lag:2,end:15});
  assert.equal(row(15).role,"趋势龙头");
  assert.equal(row(17).role,"掉队");
  assert.equal(row(13).follow,null);
});
test("laggard breakout and capital anchor are distinct",()=>{
  const data=sample();
  Object.assign(data.bars.get("b").get("d15"),{c:106,volume:150,amount:15900});
  for(const row of data.bars.get("e").values()) row.amount*=8;
  const frame=Leadership.model(data).frame("g",15);
  assert.equal(frame.rows.get("b").lag,"A");
  assert.equal(frame.rows.get("b").role,"补涨");
  assert.equal(frame.rows.get("e").role,"中军");
});
test("no false trend from a strong stock without breadth, missing benchmark or low volume",()=>{
  for(const mode of ["flat","reference","volume"]){
    const data=sample();
    if(mode==="flat") for(const id of ["b","c","d","e"]) data.bars.get(id).get("d15").c=100;
    if(mode==="reference")data.benchmarkClose=()=>undefined;
    if(mode==="volume")data.bars.get("a").get("d13").volume=90;
    const r=Leadership.model(data).frame("g",15).rows.get("a");
    assert.notEqual(r.role,"趋势龙头");
    if(mode==="volume")assert.notEqual(r.launch,13);
  }
});
test("missing bars and unknown risk status block eligibility, no forced fallback",()=>{
  const data=sample();
  data.bars.get("a").get("d12").is_st=true;
  data.bars.get("c").get("d15").is_st=null;
  data.bars.get("d").delete("d14");
  const frame=Leadership.model(data).frame("g",15);
  assert.equal(frame.size,2);assert.equal(frame.ok,false);assert.equal(frame.core,null);
  assert.equal(frame.excluded.size,3);
});
test("a shared core cannot be called a theme hand-off, even on consecutive sessions",()=>{
  const data=sample();
  data.groups.set("two",new Set(["a","b","c","d"]));
  const columns=[13,14,15].map(index=>({index,groups:new Map([["g",{strong:true,group:"g",delta:-1}],["two",{strong:true,group:"two",delta:1,rs3:4}]])}));
  columns[0].groups.delete("two");
  const rows=Leadership.relay(data,columns,items=>items.reverse());
  assert.equal(rows[2].kind,"核心交叉");assert.equal(rows[2].shared,4);
});
