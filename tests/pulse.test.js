"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const vm=require("node:vm"), fs=require("node:fs");
const ctx=vm.createContext({Market:require("../workspace/market.js")});
vm.runInContext(fs.readFileSync(require.resolve("../workspace/pulse.js"),"utf8"),ctx);
const {cycleOf,levelAt,leadAt,mainLines}=ctx;
test("cycle separates trend, recoil, rotation and insufficient breadth",()=>{
  assert.equal(cycleOf([67,60,60,51,70],2,3,false),"主升");
  assert.equal(cycleOf([75,65,50,60,25],-1,2,true),"回撤 · 洗盘待证");
  assert.equal(cycleOf([12,12,38,56,13],-2,-2,true),"主跌");
  assert.equal(cycleOf([50,55,50,45,50],0,0,true),"轮动");
  assert.equal(cycleOf([50,55,50,45,50],0,0,false),"混沌");
  assert.equal(cycleOf([50,null,50,45,50],0,0,true),"证据不足");
});
test("box ignores current high and future rows, two closes confirm a breach",()=>{
  const bar=c=>({c,h:c+1,l:c-1,status:"ok"});
  const bars=Array.from({length:21},()=>bar(10));
  bars.push(bar(12),bar(9),bar(8),bar(1000));
  assert.equal(levelAt(bars,21).hi,11);
  assert.equal(levelAt(bars,21).stage,"突破前高");
  assert.equal(levelAt(bars,22).ma[2].state,"初破");
  assert.equal(levelAt(bars,23).ma[2].state,"破位");
  bars[5]=undefined;
  assert.equal(levelAt(bars,23).ma[2].v,null);
  assert.equal(levelAt(bars,23).stage,"历史不足");
});
test("leader requires observed history, explicit latest non-ST and uses as-of returns",()=>{
  const ids=["a","b","st","unknown","gapped"];
  ctx.data={groups:new Map([["group",ids]]),source:"StockDB"};
  ctx.snap={stocks:new Map(ids.map(id=>[id,{name:id}])),at:(id,t)=>{
    if(id==="gapped"&&t===2)return;
    const c=t<5?10:id==="a"?12:id==="b"?(t===5?11:15):99;
    return {status:"ok",amount:100,c,is_st:id==="unknown"?null:id==="st"};
  }};
  assert.equal(leadAt("group",5).length,2);
  assert.equal(leadAt("group",5)[0].name,"a");
  assert.equal(leadAt("group",6)[0].name,"b");
});
test("second line is watch-only when volume is weak; sparse groups stay excluded",()=>{
  const sample={dayCount:4,list:[1,2,3,4],rs3:2,rs5:1,rs10:3,ratio:1,upRate:70,delta:1};
  const lines=mainLines([{...sample,group:"a"},{...sample,group:"b",ratio:.9},{...sample,group:"c",dayCount:1}]);
  assert.equal(lines.length,2);
  assert.ok(lines[0].strong&&!lines[1].strong);
});
