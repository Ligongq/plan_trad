const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const load = name => fs.readFileSync(__dirname + '/../integration/' + name + '.js','utf8');
const dates = Array.from({length:25},(_,i) => '2026-12-'+String(i+1).padStart(2,'0'));
const book = new Map();
const {positionBook, positionUpdate, positionAnalysis, positionSummary, deskDefaults, deskLevels, deskSave, deskLineKey, positionKey} =
  vm.runInNewContext(load('desk_study') + '\n' + load('desk_positions') +
    '\n;({positionBook,positionUpdate,positionAnalysis,positionSummary,deskDefaults,deskLevels,deskSave,deskLineKey,positionKey})',{
    CandleStudies:require('../workspace/indicators'),
    localStorage:{getItem:k=>book.get(k)??null,setItem:(k,v)=>book.set(k,v)},
    data:{dates,source:'StockDB'}, day:23, currentCode:()=> '000001', dateNow:()=>dates[23], isStockDB:()=>true
  });
const bar = c=>({status:'ok',o:c,h:c+1,l:c-1,c,volume:100});
const item = {code:'000001',at:dates[20],from:dates[20],shares:100,cost:10,stop:9,target:13,trail:10};
const series = () => new Map(dates.map((d,i)=>[d,bar(i<20?20:[10,12,11,10.8,99][i-20])]));
test('持仓修订和移除按日期生效，拦截非法代码、日期、股数和价线',()=>{
  let log = positionUpdate([],item);
  log = positionUpdate(log,{...item,at:dates[22],shares:200});
  log = positionUpdate(log,{code:item.code,at:dates[24],removed:true});
  assert.equal(positionBook(log,dates[19]).length,0);
  assert.equal(positionBook(log,dates[21])[0].shares,100);
  assert.equal(positionBook(log,dates[22])[0].shares,200);
  assert.equal(positionBook(log,dates[24]).length,0);
  for(const bad of [{code:'<html>'},{code:'123456'},{from:'2026-02-31'},{cost:0},{shares:0.1},{stop:13},{trail:100}])
    assert.throws(()=>positionUpdate([],{...item,...bad}));
});
test('最高收盘只在持有期内求值，回撤线按收盘触及，均线可使用预热',()=>{
  const r = positionAnalysis(item,dates,series(),dates[23],deskDefaults);
  assert.equal(r.peak,12);
  assert.equal(r.peakDay,dates[21]);
  assert.equal(r.trail,10.8);
  assert.equal(r.distances.trail,0);
  assert.ok(r.alerts.includes('回撤触线'));
  assert.ok(r.ma20>12);
  assert.equal(r.gain,80);
  assert.equal(positionAnalysis(item,dates,series(),dates[19],deskDefaults),null);
  const hit=positionAnalysis({...item,target:12},dates,series(),dates[21],deskDefaults);
  assert.ok(hit.alerts.includes('止盈触线'));
});
test('持有期内部断档不补最高价，缺当日行情不进分母',()=>{
  const rows=series();
  rows.delete(dates[21]);
  const r=positionAnalysis(item,dates,rows,dates[23],deskDefaults);
  assert.equal(r.peak,null);
  assert.equal(r.trail,null);
  assert.equal(r.ma20,null);
  rows.delete(dates[23]);
  const q=positionAnalysis(item,dates,rows,dates[23],deskDefaults);
  assert.equal(q.value,null);
  assert.equal(positionSummary([q]).gain,null);
  const s=positionSummary([r,q]);
  assert.equal(s.rate,8);
  assert.equal(s.covered,1);
  assert.equal(s.count,2);
});
test('持仓价线从生效日可见，已有手工价线优先，后续持仓变化不倒填',()=>{
  deskSave(positionKey,[item,{...item,cost:11,at:dates[24]}]);
  assert.equal(deskLevels()[0].value,10);
  assert.equal(deskLevels()[0].from,dates[20]);
  deskSave(deskLineKey(),{from:dates[22],cost:8});
  assert.equal(deskLevels()[0].value,8);
  assert.equal(deskLevels().length,1);
});
