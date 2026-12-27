"use strict";
// Selected public disclosures only. Market scores and stock filters never consume this list.
const TradeAgenda = (() => {
  const key="webtrade.publicAgenda.v1";
  const colors={"政策":"policy","展会":"fair","财报":"report"};
  const events=[
    {kind:"政策",date:"2026-01-01",published:"2025-10-29",title:"网络安全法修改决定施行",
      url:"https://www.cac.gov.cn/2025-10/29/c_1763461514706581.htm"},
    {kind:"展会",date:"2026-01-06",end:"2026-01-09",published:"2025-11-25",title:"CES 2026",us:true,
      url:"https://www.ces.tech/press-releases/cta-announces-official-ces-2026-media-days-schedule"},
    {kind:"政策",date:"2026-07-15",published:"2026-04-10",title:"AI 拟人化互动服务暂行办法施行",
      url:"https://www.cac.gov.cn/2026-04/10/c_1777558395023172.htm"},
    {kind:"财报",date:"2026-08-29",published:"2026-08-29",title:"恒宝股份半年报摘要",code:"002104",disclosed:true,
      url:"https://static.cninfo.com.cn/finalpage/2026-08-29/1225533092.PDF"},
    {kind:"财报",date:"2026-10-27",published:"2026-10-27",title:"恒宝股份三季报",code:"002104",disclosed:true,
      url:"https://static.cninfo.com.cn/finalpage/2026-10-27/1225625892.PDF"},
    {kind:"财报",date:"2026-10-30",published:"2026-10-30",title:"电科网安三季报",code:"002268",disclosed:true,
      url:"https://static.cninfo.com.cn/finalpage/2026-10-30/1225645380.PDF"},
    {kind:"政策",date:"2027-01-01",published:"2025-12-31",title:"电子产品信息清除国标实施",
      url:"https://www.cac.gov.cn/2025-12/31/c_1768735141277082.htm"},
    {kind:"政策",date:"2027-01-01",published:"2026-08-31",title:"医疗保障法施行",
      url:"https://www.cppcc.gov.cn/zxxw/yw/tpyw/202608/t20260831_906920.html"},
    {kind:"展会",date:"2027-01-06",end:"2027-01-09",published:"2026-11-02",title:"CES 2027",us:true,
      url:"https://www.ces.tech/press-releases/largest-mobility-footprint-ever-at-ces-2027"}
  ];
  const validDate=d=>typeof d==="string" && /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
  function valid(e) {
    if(!e || !Object.hasOwn(colors,e.kind) || !validDate(e.date) || !validDate(e.published) ||
       typeof e.title!=="string" || !e.title.trim() || e.title.length>48 ||
       (e.end && (!validDate(e.end)||e.end<e.date)) || (e.code && !/^\d{6}$/.test(e.code)) ||
       (e.disclosed && (e.kind!=="财报" || e.published!==e.date))) return false;
    try {
      const url=new URL(e.url);
      return url.protocol==="https:" && !url.username && !url.password;
    } catch {return false;}
  }
  function visibleOn(e) {
    // Day-only disclosures are not proven known by that day's mainland close.
    return new Date(Date.parse(e.published)+(e.us?2:1)*86400000).toISOString().slice(0,10);
  }
  function list(cutoff,code,local=[]) {
    const result=events.concat(local.filter(valid)).filter(e=>visibleOn(e)<=cutoff);
    const order=e=>e.date<=cutoff && cutoff<=(e.end||e.date)?0:e.date>cutoff?1:2;
    return result.sort((a,b)=>order(a)-order(b) ||
      (order(a)===2?b.date.localeCompare(a.date):a.date.localeCompare(b.date)) ||
      (Number(b.code===code)-Number(a.code===code)));
  }
  function preview(rows,code) {
    const unique=[...new Set(rows.map(e=>e.kind))];
    return unique.map(kind=>rows.find(e=>e.kind===kind && e.code && e.code===code)||
      rows.find(e=>e.kind===kind));
  }
  function status(e,cutoff) {
    if(e.disclosed) return "已披露";
    if(e.date>cutoff) return "预定";
    return cutoff<=(e.end||e.date)?"日程内":"计划日已过";
  }
  function read() {
    try {
      const rows=JSON.parse(localStorage.getItem(key)||"[]");
      return Array.isArray(rows)?rows.filter(valid):[];
    } catch {return [];}
  }
  function button(label,click) {
    const b=el("button",label);
    b.type="button";
    b.onclick=click;
    return b;
  }
  function source(e) {
    const a=el("a","来源 ↗");
    a.href=e.url;
    a.target="_blank";
    a.rel="noopener noreferrer";
    a.title=e.title+" · "+new URL(e.url).hostname;
    return a;
  }
  let expanded=false,editing=false,filter="全部";
  function render(cutoff,code) {
    const root=$("agenda"), local=read(), rows=list(cutoff,code,local);
    const strip=el("div","","agenda-strip");
    const refresh=()=>render(cutoff,code);
    const more=button(expanded?"收起":"全部 "+rows.length,()=>{expanded=!expanded;editing=false;filter="全部";refresh();});
    more.setAttribute("aria-expanded",String(expanded));
    const add=button(editing?"取消":"＋ 记录",()=>{expanded=true;editing=!editing;refresh();});
    const title=el("strong","关键日程");
    title.append(el("small","精选 · 非实时"));
    const short=el("div","","agenda-short");
    if(!rows.length) short.append(el("small","截至观察日暂无已知日程"));
    for(const e of preview(rows,code)) {
      const chip=button("",()=>{expanded=true;filter=e.kind;refresh();});
      chip.className="agenda-chip";
      const date=e.date.slice(e.date.slice(0,4)===cutoff.slice(0,4)?5:0);
      chip.append(el("b",e.kind,colors[e.kind]),el("time",date),el("span",e.title),el("small",status(e,cutoff)));
      chip.title=e.title+" · "+e.date+(e.end?" 至 "+e.end:"")+" · 查看来源";
      short.append(chip);
    }
    strip.append(title,short,more,add);
    root.replaceChildren(strip);
    if(!expanded) return;
    const nav=el("div","","agenda-nav");
    for(const category of ["全部",...Object.keys(colors)]) {
      const btn=button(category,()=>{filter=category;refresh();});
      btn.setAttribute("aria-pressed",String(filter===category));
      nav.append(btn);
    }
    nav.append(el("small","截至 "+cutoff+" · 公开日次日起可见，境外日程再延后一天。计划日期不证明已发生。"));
    const msg=el("small","","agenda-msg");
    msg.setAttribute("role","alert");
    root.append(nav,msg);
    function save(next) {
      try {localStorage.setItem(key,JSON.stringify(next));}
      catch {msg.textContent="本地存储不可用，未保存更改";return;}
      editing=false;refresh();
    }
    if(editing) {
      const form=el("form","","agenda-form");
      const field=(title,type,values=[])=>{
        const label=el("label",title);
        const input=el(values.length?"select":"input","");
        if(values.length) values.forEach(v=>input.append(el("option",v)));
        else input.type=type;
        input.required=true;
        label.append(input);form.append(label);
        return input;
      };
      const kind=field("类别","",["政策","展会","财报预告日程","财报已披露"]);
      const name=field("事件名称","text"),date=field("事件日期","date"),published=field("来源公开日","date");
      const link=field("来源网址","url"),codeField=field("股票代码（可选）","text");
      const region=field("时区","",["境内","境外"]);
      name.maxLength=48;link.placeholder="https://…";codeField.required=false;codeField.maxLength=6;
      date.value=cutoff;
      const submit=el("button","本机保存","primary");
      submit.type="submit";form.append(submit);
      form.onsubmit=event=>{
        event.preventDefault();
        const row={kind:kind.value.slice(0,2),title:name.value.trim(),date:date.value,published:published.value,
          url:link.value.trim(),code:codeField.value.trim(),us:region.value==="境外",disclosed:kind.value==="财报已披露"};
        if(!valid(row)) {msg.textContent="检查日期、六位代码及 HTTPS 链接。已披露财报的两个日期须一致。";return;}
        if(visibleOn(row)>cutoff) {msg.textContent="该记录从 "+visibleOn(row)+" 可见，请切换到该日之后再录入";return;}
        if(local.some(e=>e.url===row.url&&e.date===row.date&&e.title===row.title)) {msg.textContent="已存在相同记录";return;}
        filter=row.kind;save([...local,row]);
      };
      root.append(form);
    }
    const full=el("div","","agenda-all");
    for(const e of rows.filter(e=>filter==="全部"||e.kind===filter)) {
      const row=el("div","","agenda-row");
      row.append(el("b",e.kind,colors[e.kind]),el("time",e.date+(e.end?" 至 "+e.end:"")),
        el("span",e.title+(e.code?" · "+e.code:"")+(e.us?"（当地日期）":"")),el("small",status(e,cutoff)),
        el("small","公开 "+e.published),source(e));
      if(local.includes(e)) {
        const del=button("移除自录",()=>{del.textContent="确认移除";del.onclick=()=>save(local.filter(x=>x!==e));});
        row.append(del);
      }
      full.append(row);
    }
    if(!full.children.length) full.append(el("small","截至观察日该类暂无记录"));
    root.append(full);
  }
  return {list,preview,visibleOn,status,valid,render};
})();
function renderAgenda() {
  TradeAgenda.render(data.dates[day],typeof currentCode==="function"?currentCode():symbol?.slice(2));
}
