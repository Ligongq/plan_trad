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
    return new Proxy({}, {get:()=> (...args)=>{
      for(const n of args) if(typeof n==="number") assert.ok(Number.isFinite(n));
    }});
  }
}
test("file import, old project paths, stock, date, zoom and chart controller",async()=>{
  const nodes=Object.fromEntries([...read("index.html").matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
  const document=Object.assign(new Element(),{getElementById:id=>nodes[id],createElement:()=>new Element()});
  const context=vm.createContext({document,window:{},ResizeObserver:class {observe(){}}});
  for(const file of ["market.js","app.js"]) vm.runInContext(read(file),context);
  nodes.root.files=[{webkitRelativePath:"final/example/tools/start_app.ps1"}];
  nodes.root.onchange();
  assert.match(nodes.report.textContent,/final\/example/);
  nodes.zoom.value="20"; nodes.sort.value="share";nodes.volume.value="amount";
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
