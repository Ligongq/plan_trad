// Controller smoke test with DOM/Canvas doubles. Does not check browser layout.
"use strict";
const fs=require("node:fs");
const vm=require("node:vm");
const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"../workspace",name),"utf8");
class Element {
  constructor(){
    this.children=[];this.style={};this.clientHeight=460;this.clientWidth=640;
    this.selectedOptions=[{textContent:"成交占比"}];
  }
  append(...args){this.children.push(...args);}
  replaceChildren(...args){this.children=args;}
  addEventListener(key,fn){this[key]=fn;}
  getBoundingClientRect(){return {top:0};}
  querySelector(){return this.children.find(b=>b.className.includes("active"));}
  close(){this.open=false;}
  getContext(){
    this.drawing=[];
    return new Proxy({}, {get:(_,operation)=> (...args)=>{
      for(const n of args) if(typeof n==="number") assert.ok(Number.isFinite(n));
      this.drawing.push([operation,...args]);
    }});
  }
}
function controller(){
  const nodes=Object.fromEntries([...read("index.html").matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const document=Object.assign(new Element(),{getElementById:id=>nodes[id],createElement:()=>new Element()});
  const context=vm.createContext({document,window:{},ResizeObserver:class {observe(){}}});
  for(const file of ["market.js","app.js"]) vm.runInContext(read(file),context);
  nodes.zoom.value="20"; nodes.sort.value="share";nodes.volume.value="amount";
  return {nodes,document,context};
}
test("file import, old project paths, stock, date, zoom and chart controller",async()=>{
  const {nodes,document,context}=controller();
  nodes.root.files=[{webkitRelativePath:"final/example/tools/start_app.ps1"}];
  nodes.root.onchange();
  assert.match(nodes.report.textContent,/final\/example/);
  const raw=new ArrayBuffer(32*3), v=new DataView(raw);
  for(let t=0;t<3;t++){
    [20250106+t,1010,1100,950,1060+t].forEach((n,i)=>v.setUint32(t*32+i*4,n,true));
    v.setFloat32(t*32+20,10400,true);v.setUint32(t*32+24,1000,true);
  }
  nodes.folder.files=["sh000300","sh600000","sz000001"].map(id=>new File([raw],id+".day"));
  nodes.groups.files=[new File(["1600000\n0000001"],"A.blk"),new File(["0000001"],"B.blk")];
  await nodes.load.onclick();
  assert.equal(nodes.message.textContent,"");
  assert.equal(nodes.date.value,"2025-01-08");
  nodes.prev.onclick();
  const before=nodes.stock.textContent;
  document.keydown({key:"ArrowDown",target:{tagName:"BODY"},preventDefault(){}});
  assert.notEqual(nodes.stock.textContent,before);
  nodes.ranks.children[1].onclick();
  assert.equal(nodes.group.textContent,"B");
  assert.equal(nodes.date.value,"2025-01-07");
  assert.match(nodes.size.textContent,/2025-01-07 · 有效 1\/1/);
  assert.equal(nodes.zoom.value,"20");
  vm.runInContext("init(data,true)",context);
  assert.equal(nodes.group.textContent,"B");
  assert.equal(nodes.date.value,"2025-01-07");
  assert.equal(nodes.stock.textContent,"SZ000001");
  assert.match(nodes.ohlc.textContent,/2025-01-07/);
  nodes.chart.onmousemove({offsetX:18});
  assert.match(nodes.ohlc.textContent,/2025-01-06/);
  nodes.next.onclick();
  assert.match(nodes.ohlc.textContent,/2025-01-08/);
});

test("rotation, members and all three chart modes follow one replay cutoff",()=>{
  const {nodes,context}=controller();
  const dates=["2025-01-06","2025-01-07","2025-01-08","2025-01-09","2025-01-10",
    "2025-01-13","2025-01-14","2025-01-15","2025-01-16","2025-01-17"];
  const market=require("../workspace/market.js");
  const groups=market.parseGroups([["A.blk","1600000"],["B.blk","0000001"],["C.blk","1600001"]]);
  function rows(step,amount) {
    return new Map(dates.map((date,i)=>{
      const c=100+i*step;
      return [date,{o:c,h:c+1,l:c-1,c,volume:100,amount,status:"ok"}];
    }));
  }
  const sample=market.dataset(groups,rows(0,0),"StockDB");
  sample.add("sh600000",rows(1,40));
  sample.add("sz000001",rows(-1,30));
  const third=rows(3,20);
  third.delete(dates[6]);
  sample.add("sh600001",third);
  context.sample=sample;
  vm.runInContext("init(sample)",context);
  function matrix() {
    const [head,body]=nodes.rotationTable.children[0].children;
    const labels=head.children[0].children.slice(1).map(cell=>cell.textContent);
    const cell=(group,date)=>body.children.find(row=>row.children[0].textContent===group)
      .children[labels.indexOf(date)+1].children[0];
    return {labels,cell};
  }
  assert.deepEqual(matrix().labels,dates.slice(-8).reverse());
  nodes.rotationMetric.value="upRate";
  nodes.rotationMetric.onchange();
  assert.equal(parseFloat(matrix().cell("B",dates[5]).textContent),0);
  assert.equal(parseFloat(matrix().cell("A",dates[5]).textContent),100);
  matrix().cell("B",dates[5]).onclick();
  assert.deepEqual(matrix().labels,dates.slice(0,6).reverse());
  assert.equal(nodes.date.value,dates[5]);
  assert.equal(nodes.group.textContent,"B");
  assert.equal(nodes.stock.textContent,"SZ000001");
  assert.equal(nodes.members.children[0].children[1].textContent,"95.00");
  assert.match(nodes.ohlc.textContent,/2025-01-13.*95\.00/);
  nodes.rotationMetric.value="rs3";
  nodes.rotationMetric.onchange();
  assert.equal(matrix().cell("B",dates[1]).textContent,"—");
  assert.equal(parseFloat(matrix().cell("B",dates[3]).textContent),-3);
  const stock=nodes.chart.drawing;
  nodes.chartMode.value="theme";
  nodes.chartMode.onchange();
  assert.equal(nodes.stock.textContent,"B");
  assert.equal(nodes.quote.hidden,true);
  assert.notDeepEqual(nodes.chart.drawing,stock);
  nodes.chartMode.value="compare";
  nodes.chartMode.onchange();
  assert.equal(nodes.compareControls.hidden,false);
  nodes.compareOne.value="A";
  nodes.compareTwo.value="";
  nodes.compareOne.onchange();
  const pair=nodes.chart.drawing;
  nodes.compareTwo.value="C";
  nodes.compareTwo.onchange();
  const trio=nodes.chart.drawing;
  assert.notDeepEqual(trio,pair);
  const legend=()=>nodes.ohlc.children.slice(1).map(item=>item.textContent.trim());
  assert.deepEqual(legend(),["B 95.00","A 105.00","C 115.00","510300 ETF 100.00"]);
  nodes.chart.onmousemove({offsetX:18});
  assert.deepEqual(legend(),["B 100.00","A 100.00","C 100.00","510300 ETF 100.00"]);
  assert.equal(nodes.date.value,dates[5]);
  nodes.chart.onmouseleave();
  assert.ok(trio.some(([op,text])=>op==="fillText" && text===dates[5]));
  assert.ok(!trio.some(([op,text])=>op==="fillText" && dates.slice(6).includes(text)));
  nodes.next.onclick();
  assert.equal(nodes.date.value,dates[6]);
  assert.notDeepEqual(nodes.chart.drawing,trio);
  assert.equal(legend()[2],"C —");
  nodes.latest.onclick();
  assert.equal(legend()[2],"C —");
  nodes.timeline.oninput({target:{value:"6"}});
  nodes.prev.onclick();
  assert.deepEqual(nodes.chart.drawing,trio);
  nodes.chartMode.value="stock";
  nodes.chartMode.onchange();
  assert.deepEqual(nodes.chart.drawing,stock);
});
