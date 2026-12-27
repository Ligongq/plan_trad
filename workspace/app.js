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
let matrixCache, memberMetric="ret", pan=0, drag=null, viewKey="";
const benchmarkName=()=>data.source==="StockDB"?"510300 ETF":"沪深300";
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
  if (!preserveSelection) $("compareOne").value=$("compareTwo").value="";
  $("date").min=data.dates[0];
  $("date").max=data.dates.at(-1);
  $("empty").hidden=true;
  $("board").hidden=false;
  put("mode","本地只读 · "+data.source);
  if($("benchName")) put("benchName",benchmarkName());
  if($("stockInfo") && data.source!=="StockDB") put("stockInfo","当前为手动日线，点击 StockDB 可切换来源");

  render();
}
function move(t) {
  if (!data) return;
  pan=0;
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
  if (!data) return;
  const date=e.target.value;
  if (!date || date<data.dates[0]) {e.target.value=data.dates[day];return;}
  move(replayIndex(date));
};
$("sort").onchange=()=>render();
$("rotationMetric").onchange=()=>renderRotation();
$("chartMode").onchange=()=>renderChart();
$("compareOne").onchange=$("compareTwo").onchange=()=>renderChart();
$("memberSort").onclick=()=>{
  if (!snap) return;
  memberMetric=memberMetric==="ret"?"amount":memberMetric==="amount"?"rs5":"ret";
  render();
};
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
  if (!data) return;
  const last=day===data.dates.length-1;
  $("date").value=data.dates[day];
  $("prev").disabled=day===0;
  $("next").disabled=$("latest").disabled=last;
  put("clock",last?"最新数据日 · 非实时":"历史回放 · 截至当日");
  $("timeline").max=data.dates.length-1;
  $("timeline").value=day;
  snap=data.snapshot(day);
  const db=data.source==="StockDB";
  put("scope",db?"题材观察 · "+data.groups.size+" 组 · "+snap.total.count+" 只有效":
    "沪深主板代码范围 · 有效 "+snap.total.count+" / "+data.files+" 只");
  const {total,previousTotal,all}=snap;
  const amountChange=total.sh && total.sz && previousTotal?.sh && previousTotal.sz
    ? Market.pct(total.amount,previousTotal.amount) : null;
  put("warning",(db?"StockDB 日K · 组内成交占比 · 量按股、额按元解读":"本地日K · 不复权")+" · 静态分组 · 未筛历史 ST"+
    (total.sh && total.sz ? "" : " · 缺单边市场，占比留空")+
    (data.dropped.length?" · 已隔离 "+data.dropped.length+" 个异常来源":""));
  put("issues",data.dropped.length?(last?data.dropped.slice(0,8).join(" ｜ "):"请在最新基准日查看文件检查结果"):"");
  const fraction=(num,den)=>num===null?"—":num+"/"+den;
  $("stats").replaceChildren(
    tile(benchmarkName()+" · 日涨幅",signed(snap.base(1)),"",tone(snap.base(1))),
    tile(db?"分组样本成交额":"已载市场成交额",amount(total.count?total.amount:null),signed(amountChange)),
    db?tile("样本上涨 / 下跌",all.up===null?"—":all.up+" / "+all.down):tile("题材并集成交占比",all.share===null?"—":fmt(all.share)+"%"),
    tile("并集跑赢基准",all.breadth===null?"—":fmt(all.breadth,1)+"%",fraction(all.wins,all.dayCount)),
    tile("成分行情覆盖率",fmt(all.count/data.union.size*100,1)+"%",fraction(all.count,data.union.size)));
  put("check",data.source+" · 可见数据日 "+data.dates[0]+" 至 "+data.dates[day]+
    " · 当日缺行 "+[...snap.stocks.values()].filter(s=>!s.bar).length+
    " · 零成交 "+[...snap.stocks.values()].filter(s=>s.bar&&!Market.isLive(s.bar)).length+
    " · 分组中排除非主板代码 "+data.excluded+" 条 · 单列管理及参照关系 "+data.managed+" 条。"+
    "成交额变化与上一数据日有效样本比较，基准为 "+benchmarkName()+"。"+
    (db?"成交占比分母为载入分组内去重有效成交额，复权状态与量额单位待确认。":""));
  const key=$("sort").value;
  const pp=key.startsWith("rs") || key==="delta";
  ranks=snap.ranks.sort(descending(key));
  if (!theme) theme=(typeof initialFocus==="function" && initialFocus()) || ranks[0].group;
  put("metric",$("sort").selectedOptions[0].textContent+(pp?" (pp)":""));
  const max=ranks.reduce((m,r)=>Math.max(m,Math.abs(r[key])),1e-9);
  $("ranks").replaceChildren(...ranks.map((r,i)=>{
    const active=theme===r.group, btn=el("button","","row"+(active?" active":""));
    const name=el("span",""), v=r[key];
    const count=key.startsWith("rs")?r["n"+key.slice(2)]:key==="high20"?r.high20Eligible:["share","amount","delta","ratio"].includes(key)?r.count:r.dayCount;
    name.append(el("i",String(i+1).padStart(2,"0")),r.group,el("small",fraction(count,r.list.length)+" 只"));
    btn.title=r.group;
    const bar=el("u","");
    bar.style.width=(Number.isFinite(v)?Math.abs(v)/max*85:0)+"%";
    btn.append(name,el("b",key==="amount"?amount(v):["up","high20"].includes(key)?(v??"—"):v===null?"—":fmt(v)+(pp?"":key==="ratio"?"×":"%"),
      key==="ret"||pp?tone(v):""),bar);
    btn.onclick=()=>selectTheme(r.group);
    return btn;
  }));
  const current=ranks.find(r=>r.group===theme);
  const pairs=current.list.map(stock=>{
    const prior=snap.at(stock.id,day-5), base=snap.base(5);
    return {...stock,amount:Market.isLive(stock.bar)?stock.bar.amount:null,
      rs5:Market.isLive(stock.bar)&&Market.isLive(prior)&&base!==null?Market.pct(stock.bar.c,prior.c)-base:null};
  });
  members=pairs.sort(descending(memberMetric));
  put("memberSort",{ret:"涨幅 ↓",amount:"成交额 ↓",rs5:"5日超额 ↓"}[memberMetric]);
  if (!members.some(s=>s.id===symbol)) symbol=(typeof Leadership!=="undefined" && Leadership.model(data).frame(theme,day)?.core?.id)||(members.find(s=>Market.isLive(s.bar))||members[0]).id;
  put("group",theme);
  put("size",data.dates[day]+" · 有效 "+fraction(current.count,members.length));
  $("detail").replaceChildren(
    tile("成交额",amount(current.amount)),
    tile("额比前5日",current.ratio===null?"—":fmt(current.ratio)+"×"),
    tile("占比变化",current.delta===null?"—":fmt(current.delta)+" pp", "",tone(current.delta)),
    tile("成交占比",current.share===null?"—":fmt(current.share)+"%"),
    tile("跑赢 / 有效",fraction(current.wins,current.dayCount)),
    tile("等权日涨幅",signed(current.ret),"",tone(current.ret)),
    tile("上涨广度",current.upRate===null?"—":fmt(current.upRate,1)+"%",fraction(current.up,current.dayCount)),
    tile("创20日新高",fraction(current.high20,current.high20Eligible)),
    ...[3,5,10].map(n=>tile(n+"日超额 · "+current["n"+n]+"只",fmt(current["rs"+n])+" pp","",tone(current["rs"+n]))));
  $("members").replaceChildren(...members.map(s=>{
    const btn=el("button","","member"+(s.id===symbol && !(typeof outsideStock==="function"&&outsideStock())?" active":""));
    const name=el("span",s.name);
    if(s.name!==s.id.toUpperCase()) name.append(el("small",s.id.toUpperCase()));
    if(Market.isLive(s.bar)) btn.title="成交额 "+amount(s.bar.amount)+" · 相对题材 "+(s.ret===null||current.ret===null?"—":fmt(s.ret-current.ret)+" pp");
    const metric=memberMetric==="amount"?amount(s.amount):memberMetric==="rs5"?(s.rs5===null?"—":fmt(s.rs5)+" pp"):signed(s.ret);
    btn.append(name,el("span",fmt(s.bar?.c)),el("b",Market.isLive(s.bar)?metric:s.status,tone(memberMetric==="rs5"?s.rs5:s.ret)));
    btn.onclick=()=>{
      if(typeof resetExternal==="function") resetExternal();
      symbol=s.id;$("chartMode").value="stock";render();
    };
    return btn;
  }));
  const stock=snap.stocks.get(symbol);
  if(typeof renderLeaders==="function") renderLeaders(current);
  put("stock",stock.name);
  put("code",stock.name===symbol.toUpperCase()?"":symbol.toUpperCase());
  $("quote").replaceChildren(el("b",fmt(stock.bar?.c),tone(stock.ret)),
    el("span",Market.isLive(stock.bar)?signed(stock.ret):stock.status,tone(stock.ret)));
  for (const id of ["members","ranks"]) {
    const list=$(id), btn=list.querySelector(".active");
    if(!btn) continue;
    const y=btn.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(y<0 || y+btn.offsetHeight>list.clientHeight) list.scrollTop+=y-list.clientHeight/2+btn.offsetHeight/2;
  }
  renderRotation();
  if (typeof renderMarket==="function") renderMarket();
  if(typeof renderAgenda==="function") renderAgenda();
  renderChart();
}
function renderRotation() {
  if (!snap) return;
  const metric=$("rotationMetric").value||"delta";
  if (!matrixCache || matrixCache.data!==data || matrixCache.day!==day) {
    const start=Math.max(0,day-7);
    matrixCache={data,day,columns:data.dates.slice(start,day+1).map((date,offset)=>({date,index:start+offset,
      groups:new Map((start+offset===day?snap:data.snapshot(start+offset)).ranks.map(row=>[row.group,row]))}))};
  }
  const columns=matrixCache.columns.slice().reverse();
  const signedMetric=metric!=="upRate";
  const scale=Math.max(0.01,...columns.flatMap(c=>[...c.groups.values()].map(row=>Math.abs(row[metric]??0))));
  const table=el("table","");
  table.setAttribute?.("aria-label","截至观察日的题材轮动");
  const header=el("tr","");
  header.append(el("th","题材"),...columns.map(c=>el("th",c.date)));
  const head=el("thead",""); head.append(header);
  const body=el("tbody","");
  for (const group of ranks.map(row=>row.group)) {
    const row=el("tr","",group===theme?"current-theme":"");
    row.append(el("th",group));
    for (const c of columns) {
      const value=c.groups.get(group)[metric];
      const label=Number.isFinite(value)?(signedMetric&&value>0?"+":"")+fmt(value,1)+(signedMetric?" pp":"%"):"—";
      const cell=el("td",""), button=el("button",label);
      button.title=`${group} · ${c.date} · ${label}`;
      if (Number.isFinite(value)) {
        const color=value<0?"37,143,172":"210,119,66";
        button.style.backgroundColor=`rgba(${color},${0.14+0.5*Math.abs(value)/scale})`;
      }
      button.onclick=()=>{
        if(typeof resetExternal==="function") resetExternal();
        if (theme!==group) {theme=group; symbol=null;}
        move(c.index);
      };
      cell.append(button);row.append(cell);
    }
    body.append(row);
  }
  table.append(head,body);
  $("rotationTable").replaceChildren(table);
  if (typeof renderFocus==="function") renderFocus();
}
function renderChart() {
  if (!snap) return;
  const mode=$("chartMode").value||"stock";
  $("compareControls").hidden=mode!=="compare";
  if (mode==="compare") {
    // The left-hand selection always owns the first curve. Keep the other two distinct.
    const available=[...data.groups.keys()].filter(name=>name!==theme);
    for(const id of ["compareOne","compareTwo"]) {
      const select=$(id), previous=select.value;
      const choices=id==="compareOne" && available.length ? available : ["",...available];
      select.replaceChildren(...choices.map(name=>{
        const option=el("option",name||(id==="compareOne"?"无其他题材":"不叠加第三项"));
        option.value=name;
        return option;
      }));
      select.value=choices.includes(previous)?previous:choices[0];
      select.disabled=!available.length;
      if (select.value) available.splice(available.indexOf(select.value),1);
    }
  }
  for (const id of ["quote","stockLegend","code"]) $(id).hidden=mode!=="stock";
  put("stock",mode==="stock"?snap.stocks.get(symbol).name:mode==="theme"?theme:"题材竞争对比");
  const key=[theme,symbol,mode,day,typeof currentCode==="function"?currentCode():""].join("/");
  if(key!==viewKey) {pan=0;viewKey=key;}
  $("levels").hidden=$("stagePath").hidden=mode!=="stock";
  if(typeof renderLife==="function") $("roleLife").hidden=mode!=="stock";
  if (typeof renderSignals==="function") renderSignals(mode);
  draw();
}
function selectTheme(group) {
  if(typeof resetExternal==="function") resetExternal();
  theme=group; symbol=null; render();
}
document.addEventListener("keydown",e=>{
  if (!data || $("importer").open || /INPUT|SELECT/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
  const delta=["ArrowRight","ArrowDown","]"].includes(e.key)?1:-1;
  if (["ArrowLeft","ArrowRight"].includes(e.key)) move(day+delta);
  else if (["ArrowUp","ArrowDown"].includes(e.key)) {
    if(typeof resetExternal==="function") resetExternal();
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

// A broken equal-weight chain stays unavailable through the end of the window.
function groupSeries(name,start) {
  if (!plot || plot.data!==data || plot.day!==day || plot.start!==start)
    plot={data,day,start,series:new Map()};
  if (!plot.series.has(name)) {
    const rows=data.trend(name,day).slice(start);
    let level=rows[0].count ? 100 : null;
    const values=rows.map(({ret},index)=>{
      if (index) level=ret===null||level===null?null:level*(1+ret/100);
      return level;
    });
    plot.series.set(name,{name,values,shares:rows.map(row=>row.share),breadth:rows.map(row=>row.upRate)});
  }
  return plot.series.get(name);
}

let studyCache;
function visibleStudies(bars, external, params) {
  const identity=external?.bars||symbol, key=JSON.stringify(params);
  if (studyCache?.data!==data || studyCache.identity!==identity ||
      studyCache.length!==bars.length || studyCache.key!==key) {
    studyCache={data,identity,length:bars.length,key,series:CandleStudies.chartData(bars,params)};
  }
  return studyCache.series;
}

// The chart only receives bars at or before the replay cutoff.
function draw(cursor=null) {
  if (!snap) return;
  const canvas=$("chart"), w=canvas.clientWidth, h=canvas.clientHeight;
  if (!w || !h) return;
  const ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(w*ratio);
  canvas.height=Math.round(h*ratio);
  const ctx=canvas.getContext("2d");
  ctx.scale(ratio,ratio);
  ctx.font="11px Arial, Microsoft YaHei, sans-serif";
  const mode=$("chartMode").value||"stock", span=Number($("zoom").value);
  pan=mode==="stock"?Math.max(0,Math.min(pan,day+1-span)):0;
  const end=day-pan, start=Math.max(0,end-span+1), n=end-start+1;
  $("panReset").hidden=!pan;
  put("panState",pan?"图表截至 "+data.dates[end]:"");
  const left=14,right=w-58,step=(right-left)/n;
  const x=i=>left+(i+.5)*step;
  const selected=cursor===null?n-1:Math.max(0,Math.min(n-1,Math.floor((cursor-left)/step)));
  const date=data.dates[start+selected];
  const dark=window.getComputedStyle?.(canvas).colorScheme==="dark";
  const colors=dark?["#79b6ff","#f3bb5a","#d89bfa"]:["#255bda","#a76400","#a139ad"];
  const referenceColor=dark?"#a4b4c9":"#697397";
  function line(a,b,c,d,color,width=1) {
    ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
  }
  function label(text,a,b) {ctx.fillStyle=dark?"#a5b4c8":"#68788f";ctx.fillText(text,a,b);}
  function axis(top,bottom,values,ticks,format=v=>fmt(v)) {
    const nums=values.filter(Number.isFinite);
    let min=Math.min(...nums),max=Math.max(...nums);
    if (!nums.length) {label("暂无可比数据",right-92,(top+bottom)/2);return ()=>null;}
    if (min===max) {min-=.01;max+=.01;}
    const y=v=>bottom-(bottom-top)*(v-min)/(max-min);
    for(let i=0;i<=ticks;i++) {
      const v=min+i*(max-min)/ticks;
      line(left,y(v),right,y(v),dark?"#303b4b":"#e9edf4");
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
  function finish(crossY=null) {
    const ticks=Math.max(1,Math.min(n-1,Math.floor((right-left)/95)));
    for(let i=0;i<=ticks;i++) {
      const j=Math.round((n-1)*i/ticks);
      label(data.dates[start+j],Math.min(right-50,Math.max(left,x(j)-26)),h-5);
      if(n===1) break;
    }
    if(cursor!==null) {
      ctx.setLineDash([4,3]);
      line(x(selected),0,x(selected),h-20,"#7a90b2");
      if(Number.isFinite(crossY)) line(left,crossY,right,crossY,"#7a90b2");
    }
  }
  const initial=snap.bench(start);
  const benchmark=Array.from({length:n},(_,i)=>{
    const value=snap.bench(i+start);
    return value>0 && initial>0?100*value/initial:null;
  });
  if (mode==="theme" || mode==="compare") {
    const series=[groupSeries(theme,start)];
    if (mode==="compare") {
      for (const name of [$("compareOne").value,$("compareTwo").value])
        if (name) series.push(groupSeries(name,start));
    }
    const legend=(name,value,color)=>{
      const item=el("span","　"+name+" "+fmt(value));
      item.style.color=color;
      return item;
    };
    $("ohlc").replaceChildren(date+" · 起点 100",
      ...series.map((s,i)=>legend(s.name,s.values[selected],colors[i])),
      legend(benchmarkName(),benchmark[selected],referenceColor));
    const y=axis(12,h*.48,[...benchmark,...series.flatMap(s=>s.values)],4,v=>fmt(v,1));
    curve(benchmark,y,referenceColor);
    series.forEach((s,i)=>curve(s.values,y,colors[i]));
    function panel(field,title,top,bottom) {
      label(title,left,top-9);
      const py=axis(top,bottom,series.flatMap(s=>s[field]),1,v=>fmt(v,1));
      series.forEach((s,i)=>{
        curve(s[field],py,colors[i]);
        ctx.fillStyle=colors[i];
        ctx.fillText(fmt(s[field][selected])+"%",left+95+65*i,top-9);
      });
    }
    panel("shares","成交占比 / %",h*.57,h*.71);
    panel("breadth","上涨广度 / %",h*.80,h-26);
    finish();
    return;
  }
  const external=typeof outsideStock==="function" && outsideStock();
  if(typeof renderLife==="function") renderLife(start+selected,external);
  const bars=data.dates.slice(0,end+1).map((d,i)=>external?external.bars.get(d):snap.at(symbol,i));
  const points=bars.slice(start);
  const valid=points.filter(Market.isLive), b=points[selected];
  put("ohlc",date+"　"+(Market.isLive(b)?
    "开 "+fmt(b.o)+"　高 "+fmt(b.h)+"　低 "+fmt(b.l)+"　收 "+fmt(b.c)+"　换手 "+(Number.isFinite(b.turnover)?fmt(b.turnover)+"%":"—")+"　量 "+fmt(b.volume/1e4)+"万股　额 "+amount(b.amount):
    b?.status||"缺数据"));
  const rps=typeof rpsChart==="function" && rpsChart(start,n);
  const control=$("advanced"), available=typeof CandleStudies!=="undefined";
  if(rps && control) control.value="none";
  const kind=control?.value;
  const study=available&&CandleStudies.panels[kind];
  if(control) control.title=study?study.hint+" 缺行情重新预热。":"成交量常驻，任选一项辅助指标。";
  const params=available?CandleStudies.settings(typeof deskParams==="function"?deskParams():{}):null;
  const studies=available?visibleStudies(bars,external,params).slice(start):[];
  const guides=(typeof deskLevels==="function"?deskLevels():[])
    .filter(g=>Number.isFinite(g.value)&&g.value>0&&(!g.from||g.from<=data.dates[end]))
    .map(g=>({...g,index:g.from?data.dates.slice(start,end+1).findIndex(d=>d>=g.from):0}));
  const overlay=typeof stockOverlay==="function"?stockOverlay(start,n):null;
  const levels=points.map((_,i)=>typeof levelAt==="function"?levelAt(bars,start+i):null);
  const beforeWindow=overlay && start>0?levelAt(bars,start-1):null;
  const path=$("stagePath");
  path.replaceChildren();
  let prevStage=null;
  if(mode==="stock") {
    for(let i=Math.max(0,levels.length-15);i<levels.length;i++) {
      const stage=levels[i]?.stage;
      if(stage&&stage!=="历史不足"&&stage!==prevStage) {
        const item=el("span",data.dates[start+i].slice(5)+" "+stage);
        item.className=stage==="突破前高"?"up":["走弱","跌出区间"].includes(stage)?"down":"";
        path.append(item);
      }
      prevStage=stage;
    }
    while(path.children.length>4) path.firstElementChild.remove();
  }
  const avg=typeof showMA==="undefined"||showMA, box=typeof showBox==="undefined"||showBox;
  const lines=[0,1,2].map(k=>levels.map(l=>l?.ma[k].v));
  const palette=["#f2ca66","#74b8ff","#d999fa"];
  const ranges=available?studies.map(r=>r.box):levels.map(l=>l?.hi?{high:l.hi,low:l.lo}:null);
  const upper=ranges.map(l=>l?.high),lower=ranges.map(l=>l?.low);
  const current=levels[selected], info=$("levels");
  info.replaceChildren();
  if(current) {
    info.append(el("strong",current.stage));
    if(avg) current.ma.forEach(({v,state},k)=>{
      const item=el("span","MA"+[5,10,20][k]+" "+fmt(v));
      item.style.color=palette[k];
      item.append(el("b",state,state==="破位"?"down":state==="初破"?"caution":""));
      info.append(item);
    });
    if(box && ranges[selected]) {
      const since=ranges[selected].since;
      const age=since==null?"":" · 第"+(start+selected-since+1)+"日";
      info.append(el("small","箱体 "+fmt(lower[selected])+"–"+fmt(upper[selected])+age+" "+(studies[selected]?.exit||"")));
    }
    info.title="破位为连续两日收盘低于各自均线，初破为首次收在均线下。"+
      (params?"横盘箱体只看此前 "+params.boxDays+" 日，高低差不超过最低价的 "+params.boxWidth+"%，首尾收盘差不超过累计绝对变动的 "+params.boxEfficiency+"%，拟合位移不超过箱高的 "+params.boxSlope+"%。上下沿各需至少两次交替试探，收盘出界后重新积累完整窗口，缺行情重置。":"箱体为此前20日高低点。");
  }
  for(const g of guides) if(g.index<=selected) {
    const badge=el("small",g.name+" "+fmt(g.value));
    badge.style.color=g.color||colors[1];
    info.append(badge);
  }
  const base=rps||study?h*.47:h*.72, bottom=rps||study?h*.61:h-25;
  const price=axis(17,base,valid.flatMap(b=>[b.h,b.l]).concat(avg?lines.flat():[],box?[...upper,...lower]:[],guides.map(g=>g.value)),4);
  const size=axis(base+24,bottom,valid.length?[0,...valid.map(b=>b.volume)]:[],1,v=>fmt(v/1e4,1));
  label("成交量 / 万股    "+fmt(Market.isLive(b)?b.volume/1e4:null,1),left,base+17);
  if(box) {
    ctx.setLineDash([5,4]);
    if(available) {
      for(let i=0;i<n;i++) {
        const range=ranges[i];
        if(!range) continue;
        const a=x(i)-step/2, active=ranges[selected]===range;
        while(i+1<n && ranges[i+1]===range) i++;
        const z=x(i)+step/2, hi=price(range.high), lo=price(range.low);
        // A narrow range on a zoomed-out chart should not look like two
        // stray ticks. Keep its date and values on hover without backfilling.
        if(z-a<8 && !active) continue;
        ctx.fillStyle=active?"rgba(110,167,234,0.10)":"rgba(110,167,234,0.045)";
        ctx.fillRect(a,hi,z-a,lo-hi);
        ctx.setLineDash(active?[]:[4,3]);
        line(a,hi,z,hi,active?"#e5ae62":"#9b815c");
        line(a,lo,z,lo,active?"#5cc2cc":"#427782");
      }
    } else {
      curve(upper,price,"#957950");curve(lower,price,"#418e99");
    }
    ctx.setLineDash([]);
  }
  points.forEach((b,i)=>{
    if (!Market.isLive(b)) return;
    const color=b.c>=b.o?(dark?"#ff666f":"#df4654"):(dark?"#27c9a1":"#00967e");
    const bw=Math.max(1,Math.min(17,step*.68));
    line(x(i),price(b.h),x(i),price(b.l),color);
    ctx.fillStyle=color;
    ctx.fillRect(x(i)-bw/2,Math.min(price(b.o),price(b.c)),bw,Math.max(1,Math.abs(price(b.c)-price(b.o))));
    ctx.fillRect(x(i)-bw/2,size(b.volume),bw,size(0)-size(b.volume));
  });
  if(avg) lines.forEach((values,k)=>curve(values,price,palette[k]));
  if(guides.length) {
    ctx.setLineDash([7,4]);
    for(const g of guides) {
      const a=x(g.index)-step/2, y=price(g.value), color=g.color||colors[1];
      line(a,y,right,y,color,1.3);
      ctx.fillStyle=color;
      if(right-a>80) ctx.fillText(g.name+" "+fmt(g.value),a+2,y-3);
    }
    ctx.setLineDash([]);
  }
  if(typeof drawDeskStudy==='function') drawDeskStudy(ctx,points,start,x,price,base,selected,info);
  if(overlay) {
    levels.forEach((l,i)=>{
      if(!l) return;
      const prev=i?levels[i-1]:beforeWindow;
      const breakout=l.stage==="突破前高" && prev?.stage!=="突破前高";
      const breach=l.ma[2].state==="破位" && prev?.ma[2].state==="初破";
      if((breakout||breach)&&!overlay[i] && !(typeof chartStudy!=="undefined" && chartStudy)) {
        ctx.fillStyle=breakout?"#ff777d":"#45d6b6";
        ctx.fillText(breakout?"▲":"▼",x(i)-5,breakout?price(points[i].l)+12:price(points[i].h)-4);
      }
    });
    overlay.forEach((title,i)=>{
      if(!title || !Market.isLive(points[i])) return;
      ctx.fillStyle="#f3bb5a";
      ctx.fillText("◆",x(i)-5,price(points[i].h)-4);
    });
    if(overlay[selected]) $("ohlc").append(el("span","　◆ "+overlay[selected],"signal-hit"));
  }
  if(study) {
    const top=h*.69, floor=h-26, digits=kind==="macd"?3:1;
    const keys=kind==="macd"?[...study.lines,"MACD"]:study.lines;
    const values=keys.flatMap(k=>studies.map(row=>row[k]));
    if(kind==="macd" && values.some(Number.isFinite)) values.push(0);
    if(kind==="rsi" && values.some(Number.isFinite)) values.push(0,100);
    const y=axis(top,floor,values,2,v=>Math.abs(v)>=1e4?fmt(v/1e4,1)+"万":fmt(v,digits));
    label(study.title,left,top-9);
    const pad=kind==="macd"?88:72;
    keys.forEach((k,j)=>{
      const v=studies[selected][k];
      ctx.fillStyle=k==="MACD"?(v>=0?"#ff666f":"#27c9a1"):palette[j];
      ctx.fillText((k===study.title.split(" ")[0]&&k!=="MACD"?"":k+" ")+fmt(v,digits),
        left+pad+j*(right-left-pad)/keys.length,top-9);
    });
    if(kind==="macd") studies.forEach(({MACD:v},i)=>{
      if(!Number.isFinite(v)) return;
      line(x(i),y(0),x(i),y(v),v>=0?"#ff666f":"#27c9a1",Math.min(10,step*.58));
    });
    study.lines.forEach((k,j)=>curve(studies.map(row=>row[k]),y,palette[j]));
  }
  if(rps) {
    const top=h*.69, bottom=h-26;
    const y=axis(top,bottom,[0,100],2,v=>String(v));
    const palette=dark?["#75b8ff","#ffdd66","#45d4a0","#e2e9f4"]:["#2066bb","#a76400","#008061","#444c61"];
    ctx.setLineDash([4,3]);line(left,y(90),right,y(90),palette[1]);ctx.setLineDash([]);
    rps.forEach(({period,values},k)=>{
      ctx.fillStyle=palette[k];
      ctx.fillText(period+"日 "+fmt(values[selected],1),left+k*(right-left)/4,h*.66);
      curve(values,y,palette[k]);
      curve(values.map(v=>v>=87?v:null),y,dark?"#ff6767":"#d71331");
    });
    finish(Market.isLive(b)?price(b.c):null);
    return;
  }
  finish(Market.isLive(b)?price(b.c):null);
}
const priceCanvas=$("chart");
$("panReset").onclick=()=>{pan=0;draw();};
priceCanvas.onpointerdown=e=>{
  if(e.button!==0||!snap||$("chartMode").value!=="stock") return;
  drag={x:e.clientX,pan,id:e.pointerId};
  priceCanvas.setPointerCapture(e.pointerId);
  priceCanvas.style.cursor="grabbing";
};
priceCanvas.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId) return;
  const offset=Math.round((e.clientX-drag.x)*Number($("zoom").value)/Math.max(1,priceCanvas.clientWidth-72));
  if(pan!==drag.pan+offset) {pan=drag.pan+offset;draw();}
};
priceCanvas.onlostpointercapture=priceCanvas.onpointercancel=priceCanvas.onpointerup=()=>{
  drag=null;priceCanvas.style.cursor="crosshair";draw();
};
priceCanvas.ondblclick=()=>{pan=0;draw();};
priceCanvas.onmousemove=e=>{if(!drag) draw(e.offsetX);};
priceCanvas.onmouseleave=()=>{if(!drag) draw();};
new ResizeObserver(()=>draw()).observe($("canvasBox"));
