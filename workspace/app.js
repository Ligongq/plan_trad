"use strict";
const $=id=>document.getElementById(id);
const put=(id,text)=>$(id).textContent=text;
const fmt=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):"—";
const signed=v=>Number.isFinite(v)?(v>0?"+":"")+fmt(v)+"%":"—";
const amount=v=>Number.isFinite(v)?(v>=1e8?fmt(v/1e8)+" 亿":fmt(v/1e4)+" 万"):"—";
const tone=v=>v>0?"up":v<0?"down":"";
function el(tag,text,cls="") {
  const n=document.createElement(tag);
  n.textContent=text;
  n.className=cls;
  return n;
}
let data, day, theme, symbol, snap, ranks, members, plot;
$("open").onclick=$("start").onclick=()=>$("importer").showModal();
$("close").onclick=()=>$("importer").close();
$("scan").onclick=()=>$("finder").showModal();
$("dismiss").onclick=()=>$("finder").close();
$("root").onchange=()=>{
  const paths=[...$("root").files].map(f=>f.webkitRelativePath);
  const candidates=new Map();
  for (const path of paths) {
    if (/(^|\/)(node_modules|\.venv|venv|dist|build|site-packages|\.git)\//i.test(path)) continue;
    const m=path.match(/^(.*)\/(启动完整应用\.cmd|tools\/start_app\.ps1|frontend\/package\.json|agent\/backtest\/runner\.py|workspace\/market\.js|TASKS\.md|agent\/src\/market_data\.py|tools\/start_app\.cmd)$/i);
    if (!m) continue;
    if (!candidates.has(m[1])) candidates.set(m[1],[]);
    candidates.get(m[1]).push(m[2]);
  }
  put("report",[...candidates].sort((a,b)=>b[1].length-a[1].length).map(([folder,files])=>{
    const sub=paths.filter(p=>p.startsWith(folder+"/"));
    const db=sub.filter(p=>/\.(db|duckdb|sqlite3?|parquet)$/i.test(p));
    return folder+"\n  "+files.join(" · ")+"\n  数据文件 "+db.length+" 个 · 日线 "+sub.filter(p=>/\.day$/i.test(p)).length+" 个";
  }).join("\n\n") || "未发现已知入口。请检查父目录或未解压的工程包。");
};
$("timeline").oninput=e=>move(Number(e.target.value));
$("load").onclick=async()=>{
  $("load").disabled=true;
  try {
    put("message","检查日线与分组…");
    const chosen=$("groups").files;
    const inputs=chosen.length ? chosen : (window.localGroups || []);
    const next=await Market.load($("folder").files,inputs,
      (n,total)=>put("message",n+" / "+total));
    init(next);
    $("importer").close();
    put("message","");
  } catch(e) { put("message",e.message); }
  finally { $("load").disabled=false; }
};
function init(next, preserveSelection=false) {
  const previousDate=preserveSelection ? data?.dates[day] : undefined;
  data=next;
  day=previousDate ? replayIndex(previousDate) : data.dates.length-1;
  if (!preserveSelection || !data.groups.has(theme)) theme=symbol=null;
  $("empty").hidden=true;
  $("board").hidden=false;
  put("mode","本地只读 · "+data.source);
  if($("benchName")) put("benchName",data.source==="StockDB"?"510300 ETF":"沪深300");
  if($("stockInfo") && data.source!=="StockDB") put("stockInfo","当前为手动日线，点击 StockDB 可切换来源");

  render();
}
function move(t) {
  day=Math.min(Math.max(0,t),data.dates.length-1);
  render();
}
function replayIndex(date) {
  const after=data.dates.findIndex(d=>d>date);
  return after<0 ? data.dates.length-1 : Math.max(0,after-1);
}
$("prev").onclick=()=>move(day-1);
$("next").onclick=()=>move(day+1);
$("latest").onclick=()=>move(data.dates.length-1);
$("date").onchange=e=>{
  const date=e.target.value;
  if (!date) {e.target.value=data.dates[day];return;}
  move(replayIndex(date));
};
$("sort").onchange=()=>render();
$("volume").onchange=$("zoom").onchange=()=>draw();
const descending=key=>(a,b)=>{
  const left=a[key], right=b[key];
  if (!Number.isFinite(left)) return Number.isFinite(right)?1:0;
  return Number.isFinite(right)?right-left:-1;
};
function tile(label,value,extra="",cls="") {
  const box=el("div",""), b=el("b",value,cls);
  if(extra) b.append(el("em",extra));
  box.append(el("small",label),b);
  return box;
}
function render() {
  const last=day===data.dates.length-1;
  $("date").value=data.dates[day];
  $("prev").disabled=day===0;
  $("next").disabled=$("latest").disabled=last;
  put("clock",last?"最新数据日 · 非实时":"历史回放 · 截至当日");
  $("timeline").max=data.dates.length-1;
  $("timeline").value=day;
  snap=data.snapshot(day);
  const db=data.source==="StockDB";
  put("scope",(db?"分组样本 · 有效 ":"沪深主板代码范围 · 有效 ")+snap.total.count+" / "+data.files+" 只");
  const {total,all}=snap;
  put("warning",(db?"StockDB 日K · 复权和量额单位待核对":"静态样本 · 不复权")+" · 未筛历史 ST · 禁用于无偏回测"+
    (total.sh && total.sz ? "" : " · 缺单边市场，占比留空")+
    (data.dropped.length?" · 已隔离 "+data.dropped.length+" 个异常来源":""));
  put("issues",data.dropped.length?(last?data.dropped.slice(0,8).join(" ｜ "):"请在最新基准日查看文件检查结果"):"");
  const fraction=(num,den)=>num===null?"—":num+"/"+den;
  $("stats").replaceChildren(
    tile(db?"510300 ETF · 日涨幅":"沪深300 · 日涨幅",signed(snap.base(1)),"",tone(snap.base(1))),
    tile(db?"分组样本成交额":"已载市场成交额",amount(total.count?total.amount:null)),
    db?tile("样本上涨 / 有效",fraction(all.up,all.dayCount)):tile("题材并集成交占比",all.share===null?"—":fmt(all.share)+"%"),
    tile("并集跑赢基准",all.breadth===null?"—":fmt(all.breadth,1)+"%",fraction(all.wins,all.dayCount)),
    tile("成分行情覆盖率",fmt(all.count/data.union.size*100,1)+"%",fraction(all.count,data.union.size)));
  put("check",data.source+" · 可见数据日 "+data.dates[0]+" 至 "+data.dates[day]+
    " · 当日缺行 "+[...snap.stocks.values()].filter(s=>!s.bar).length+
    " · 零成交 "+[...snap.stocks.values()].filter(s=>s.bar&&!Market.isLive(s.bar)).length+
    " · 分组中排除非主板代码 "+data.excluded+" 条 · 单列管理及参照关系 "+data.managed+" 条。");
  const key=$("sort").value;
  const pp=key.startsWith("rs") || key==="delta";
  ranks=snap.ranks.sort(descending(key));
  if (!theme) theme=ranks[0].group;
  put("metric",$("sort").selectedOptions[0].textContent+(pp?" (pp)":""));
  const max=ranks.reduce((m,r)=>Math.max(m,Math.abs(r[key])),1e-9);
  $("ranks").replaceChildren(...ranks.map((r,i)=>{
    const active=theme===r.group, btn=el("button","","row"+(active?" active":""));
    const name=el("span",""), v=r[key];
    const count=key.startsWith("rs")?r["n"+key.slice(2)]:["share","amount","delta","ratio"].includes(key)?r.count:r.dayCount;
    name.append(el("i",String(i+1).padStart(2,"0")),r.group,el("small",fraction(count,r.list.length)+" 只"));
    btn.title=r.group;
    const bar=el("u","");
    bar.style.width=(Number.isFinite(v)?Math.abs(v)/max*85:0)+"%";
    btn.append(name,el("b",key==="amount"?amount(v):key==="up"?(v??"—"):v===null?"—":fmt(v)+(pp?"":key==="ratio"?"×":"%"),
      key==="ret"||pp?tone(v):""),bar);
    btn.onclick=()=>selectTheme(r.group);
    return btn;
  }));
  const current=ranks.find(r=>r.group===theme);
  members=current.list.slice().sort(descending("ret"));
  if (!members.some(s=>s.id===symbol)) symbol=(members.find(s=>Market.isLive(s.bar))||members[0]).id;
  put("group",theme);
  put("size",data.dates[day]+" · 有效 "+fraction(current.count,members.length));
  $("detail").replaceChildren(
    tile("成交额",amount(current.amount)),
    tile("额比前5日",current.ratio===null?"—":fmt(current.ratio)+"×"),
    tile("占比变化",current.delta===null?"—":fmt(current.delta)+" pp", "",tone(current.delta)),
    tile("成交占比",current.share===null?"—":fmt(current.share)+"%"),
    tile("跑赢 / 有效",fraction(current.wins,current.dayCount)),
    tile("等权日涨幅",signed(current.ret),"",tone(current.ret)),
    ...[3,5,10].map(n=>tile(n+"日超额 · "+current["n"+n]+"只",fmt(current["rs"+n])+" pp","",tone(current["rs"+n]))));
  $("members").replaceChildren(...members.map(s=>{
    const btn=el("button","","member"+(s.id===symbol?" active":""));
    const name=el("span",s.name);
    if(s.name!==s.id.toUpperCase()) name.append(el("small",s.id.toUpperCase()));
    if(Market.isLive(s.bar)) btn.title="成交额 "+amount(s.bar.amount)+" · 相对题材 "+(s.ret===null||current.ret===null?"—":fmt(s.ret-current.ret)+" pp");
    btn.append(name,el("span",fmt(s.bar?.c)),el("b",Market.isLive(s.bar)?signed(s.ret):s.status,tone(s.ret)));
    btn.onclick=()=>{symbol=s.id;render();};
    return btn;
  }));
  const stock=snap.stocks.get(symbol);
  put("stock",stock.name);
  put("code",stock.name===symbol.toUpperCase()?"":symbol.toUpperCase());
  $("quote").replaceChildren(el("b",fmt(stock.bar?.c),tone(stock.ret)),
    el("span",Market.isLive(stock.bar)?signed(stock.ret):stock.status,tone(stock.ret)));
  for (const id of ["members","ranks"]) {
    const list=$(id), btn=list.querySelector(".active");
    const y=btn.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(y<0 || y+btn.offsetHeight>list.clientHeight) list.scrollTop+=y-list.clientHeight/2+btn.offsetHeight/2;
  }
  draw();
}
function selectTheme(group) { theme=group; symbol=null; render(); }
document.addEventListener("keydown",e=>{
  if (!data || $("importer").open || /INPUT|SELECT/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
  const delta=["ArrowRight","ArrowDown","]"].includes(e.key)?1:-1;
  if (["ArrowLeft","ArrowRight"].includes(e.key)) move(day+delta);
  else if (["ArrowUp","ArrowDown"].includes(e.key)) {
    symbol=members[(members.findIndex(s=>s.id===symbol)+delta+members.length)%members.length].id;
    render();
  } else if (["[","]"].includes(e.key)) {
    selectTheme(ranks[(ranks.findIndex(r=>r.group===theme)+delta+ranks.length)%ranks.length].group);
  } else return;
  e.preventDefault();
});
$("chart").addEventListener("wheel",e=>{
  e.preventDefault();
  const z=$("zoom");
  z.selectedIndex=Math.max(0,Math.min(z.length-1,z.selectedIndex+Math.sign(e.deltaY)));
  draw();
},{passive:false});

// The chart only receives bars at or before the replay cutoff.
function draw(cursor=null) {
  if (!data) return;
  const canvas=$("chart"), w=canvas.clientWidth, h=canvas.clientHeight;
  if (!w || !h) return;
  const ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(w*ratio);
  canvas.height=Math.round(h*ratio);
  const ctx=canvas.getContext("2d");
  ctx.scale(ratio,ratio);
  ctx.font="11px Arial, Microsoft YaHei, sans-serif";
  const start=Math.max(0,day-Number($("zoom").value)+1), n=day-start+1;
  const left=14,right=w-58,step=(right-left)/n;
  const x=i=>left+(i+.5)*step;
  const points=Array.from({length:n},(_,i)=>snap.at(symbol,start+i));
  const valid=points.filter(Market.isLive);
  const selected=cursor===null?n-1:Math.max(0,Math.min(n-1,Math.floor((cursor-left)/step)));
  const b=points[selected], date=data.dates[start+selected];
  put("ohlc",date+"　"+(Market.isLive(b)?
    "开 "+fmt(b.o)+"　高 "+fmt(b.h)+"　低 "+fmt(b.l)+"　收 "+fmt(b.c)+"　量 "+fmt(b.volume/1e4)+"万股　额 "+amount(b.amount):
    b?.status||"缺数据"));
  function line(a,b,c,d,color,width=1) {
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
  }
  function label(text,a,b) {ctx.fillStyle="#68788f";ctx.fillText(text,a,b);}
  function axis(top,bottom,values,ticks,format=v=>fmt(v)) {
    const nums=values.filter(Number.isFinite);
    let min=Math.min(...nums),max=Math.max(...nums);
    if (!nums.length) {label("暂无可比数据",right-92,(top+bottom)/2);return ()=>null;}
    if (min===max) {min-=.01;max+=.01;}
    const y=v=>bottom-(bottom-top)*(v-min)/(max-min);
    for(let i=0;i<=ticks;i++) {
      const v=min+i*(max-min)/ticks;
      line(left,y(v),right,y(v),"#e9edf4");
      label(format(v),right+5,y(v)+4);
    }
    return y;
  }
  function curve(values,y,color) {
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=1.65;
    values.forEach((v,i)=>{
      if (!Number.isFinite(v)) return;
      if (!Number.isFinite(values[i-1])) {ctx.moveTo(x(i),y(v));ctx.fillStyle=color;ctx.fillRect(x(i)-1,y(v)-1,2,2);}
      else ctx.lineTo(x(i),y(v));
    });
    ctx.stroke();
  }
  const field=$("volume").value, vol=field==="volume";
  const price=axis(10,h*.44,valid.flatMap(b=>[b.h,b.l]),4);
  const size=axis(h*.51,h*.61,valid.length?[0,...valid.map(b=>b[field])]:[],1,
    v=>fmt(v/(vol?1e4:1e8),1));
  label(vol?"成交量 / 万股":"成交额 / 亿元",left,h*.49);
  points.forEach((b,i)=>{
    if (!Market.isLive(b)) return;
    const color=b.c>=b.o?"#df4654":"#00967e";
    const bw=Math.max(1,Math.min(17,step*.68));
    line(x(i),price(b.h),x(i),price(b.l),color);
    ctx.fillStyle=color;
    ctx.fillRect(x(i)-bw/2,Math.min(price(b.o),price(b.c)),bw,Math.max(1,Math.abs(price(b.c)-price(b.o))));
    ctx.fillRect(x(i)-bw/2,size(b[field]),bw,size(0)-size(b[field]));
  });
  if (!plot || plot.data!==data || plot.day!==day || plot.theme!==theme)
    plot={data,day,theme,rows:data.trend(theme,day)};
  const trend=plot.rows.slice(start), shares=trend.map(t=>t.share);
  label("题材成交占比 / %    "+fmt(shares[selected]),left,h*.66);
  curve(shares,axis(h*.68,h*.76,shares,1),"#008c93");
  const stocks=points.map(b=>Market.isLive(b)&&Market.isLive(points[0])?100*b.c/points[0].c:null);
  const benchmark=points.map((_,i)=>100*snap.bench(i+start)/snap.bench(start));
  let acc=shares[0]===null && !members.some(s=>Market.isLive(snap.at(s.id,start)))?null:100;
  const group=trend.map(({ret},i)=>{
    if (i) acc=ret===null||acc===null?null:acc*(1+ret/100);
    return acc;
  });
  const y=axis(h*.81,h-26,[...stocks,...group,...benchmark],1,v=>fmt(v,1));
  curve(benchmark,y,"#777e9d");curve(group,y,"#c2800a");curve(stocks,y,"#255bda");
  const ticks=Math.max(1,Math.min(n-1,Math.floor((right-left)/95)));
  for(let i=0;i<=ticks;i++) {
    const j=Math.round((n-1)*i/ticks);
    label(data.dates[start+j],Math.min(right-50,Math.max(left,x(j)-26)),h-5);
    if(n===1) break;
  }
  if(cursor!==null) {
    ctx.setLineDash([4,3]);
    line(x(selected),0,x(selected),h-20,"#7a90b2");
    if(Market.isLive(b)) line(left,price(b.c),right,price(b.c),"#7a90b2");
  }
}
$("chart").onmousemove=e=>draw(e.offsetX);
$("chart").onmouseleave=()=>draw();
new ResizeObserver(()=>draw()).observe($("canvasBox"));
