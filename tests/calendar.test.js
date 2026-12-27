"use strict";
const test=require("node:test"), assert=require("node:assert/strict"), vm=require("node:vm"), fs=require("node:fs");
const calendar=vm.runInNewContext(fs.readFileSync(require.resolve("../workspace/calendar.js"),"utf8")+"\nTradeAgenda",{URL});
test("only public schedules are visible and scheduled dates don't turn into disclosures",()=>{
  const ces=day=>calendar.list(day).find(e=>e.title==="CES 2027");
  assert.equal(ces("2026-11-03"),undefined);
  const event=ces("2026-11-04");
  assert.equal(event.date,"2027-01-06");
  assert.equal(calendar.status(event,"2026-12-25"),"预定");
  assert.equal(calendar.status(event,"2027-01-07"),"日程内");
  assert.equal(calendar.status(event,"2027-01-10"),"计划日已过");
  const report=day=>calendar.list(day).find(e=>e.title==="恒宝股份三季报");
  assert.equal(report("2026-10-27"),undefined);
  assert.equal(calendar.status(report("2026-10-28"),"2026-10-28"),"已披露");
});
test("summary includes all three categories and favors the selected stock",()=>{
  const rows=calendar.list("2026-12-25","002104");
  assert.ok(rows.every(calendar.valid));
  const chips=calendar.preview(rows,"002104");
  assert.equal(chips.length,3);
  assert.equal(chips.find(e=>e.kind==="财报").code,"002104");
  assert.ok(chips.some(e=>e.title==="CES 2027"));
});
test("untrusted entries have no executable source URLs and cannot leak before publication",()=>{
  const local={kind:"财报",title:"预定报告",date:"2027-02-16",published:"2026-12-22",url:"https://example.org/public"};
  assert.equal(calendar.list("2026-12-22","",[local]).includes(local),false);
  assert.ok(calendar.list("2026-12-23","",[local]).includes(local));
  assert.equal(calendar.valid({...local,disclosed:true}),false);
  assert.equal(calendar.valid({...local,date:"2027-02-30"}),false);
  assert.equal(calendar.valid({...local,url:"javascript:alert(1)"}),false);
});
