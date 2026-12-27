// A local, effective-dated notebook. No broker connection, order or account model.
const positionKey = 'webtrade.positions.v1';
const positionCode = /^(?:60[0135]|00[0123]|30[012]|688)[0-9]{3}$/;
const positionDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0,10) === s;
function positionValid(item) {
  if (!item || typeof item.code !== 'string' || !positionCode.test(item.code) || !positionDate(item.at))
    return false;
  if (item.removed === true) return true;
  const price = v => Number.isFinite(v) && v > 0 && v <= 1e7;
  return positionDate(item.from) && item.from <= item.at &&
    Number.isInteger(item.shares) && item.shares > 0 && item.shares <= 1e10 &&
    price(item.cost) && (item.stop == null || price(item.stop)) &&
    (item.target == null || price(item.target)) &&
    (item.stop == null || item.target == null || item.stop < item.target) &&
    (item.trail == null || (Number.isFinite(item.trail) && item.trail > 0 && item.trail < 100));
}
function positionBook(log, asOf) {
  const active = new Map();
  for (const r of log) {
    if (positionValid(r) && r.at <= asOf && (!active.has(r.code) || r.at >= active.get(r.code).at))
      active.set(r.code, r);
  }
  return [...active.values()].filter(r => !r.removed).sort((a,b) => a.code.localeCompare(b.code));
}
function positionUpdate(log, item) {
  if (!positionValid(item)) throw Error('请检查代码、日期、股数、价格和回撤比例，止损须低于止盈。');
  return [...log.filter(r => r.code !== item.code || r.at !== item.at), item];
}
function positionAnalysis(item, dates, rows, asOf, params) {
  const days = dates.filter(d => d <= asOf);
  if (item.removed || item.from > asOf || item.at > asOf) return null;
  const bars = days.map(d => rows.get(d));
  const valid = CandleStudies.validBar;
  const bar = bars.at(-1);
  const cost = item.shares * item.cost;
  if (days.at(-1) !== asOf || !valid(bar))
    return {cost, close:null, value:null, gain:null, alerts:[], missing:['缺当日有效行情']};
  const close = bar.c, value = close * item.shares;
  const obs = deskObserve(bars,params);
  const start = days.indexOf(item.from);
  const complete = start >= 0 && bars.slice(start).every(valid);
  let peak = null, peakDay = null;
  if (complete) {
    for (let i=start;i<days.length;i++) {
      if (!peak || bars[i].c > peak) {
        peak = bars[i].c;
        peakDay = days[i];
      }
    }
  }
  const trail = peak && item.trail ? peak * (1 - item.trail / 100) : null;
  const alerts = [], missing = [];
  const distances = {};
  for (const [key,price,name] of [['stop',item.stop,'止损'],['target',item.target,'止盈'],['trail',trail,'回撤']]) {
    if (price == null) continue;
    // A positive distance is the remaining move to the configured line.
    const distance = (key === 'target' ? price - close : close - price) / close * 100;
    distances[key] = Math.abs(distance) < 1e-9 ? 0 : distance;
    if (distances[key] <= 0) alerts.push(name + '触线');
  }
  if (!complete) missing.push(start < 0 ? '起点超出行情或非数据日' : '持有期行情有缺口');
  if (obs.ma20 == null) missing.push('MA20 待补');
  else if (obs.maState !== '线上') alerts.push('MA20 ' + obs.maState);
  if (obs.pressure) alerts.push('放量下压');
  if (obs.sliding) alerts.push('连续弱收');
  if (obs.sliding == null || obs.pressure == null) missing.push('量价待补');
  if (bar.is_st === true) alerts.push('当日 ST');
  return {cost,close,value,gain:value-cost,rate:100*(close/item.cost-1),ma20:obs.ma20,peak,peakDay,
    drawdown:peak ? (close/peak-1)*100 : null,trail,alerts,distances,missing};
}
function positionSummary(list) {
  const marked = list.filter(r => Number.isFinite(r?.value));
  const total = key => marked.reduce((n,x)=>n+x[key],0);
  const cost = total('cost'), gain=total('gain');
  return {covered:marked.length,count:list.length,alerts:marked.filter(r=>r.alerts.length).length,
    value:marked.length ? total('value') : null,gain:marked.length ? gain : null,rate:cost ? gain/cost*100:null};
}
function positionLog() {
  const records = deskRead(positionKey);
  return Array.isArray(records) ? records : [];
}
function deskPositionLevels() {
  if (!isStockDB()) return [];
  const item = positionBook(positionLog(),dateNow()).find(r=>r.code===currentCode());
  if (!item) return [];
  return Object.entries(deskLineTypes).flatMap(([key,[name,color]]) =>
    item[key] ? [{name,value:item[key],color,from:item.at}] : []);
}
let positionVolatile = false;
function positionCommit(item) {
  const log = positionUpdate(positionLog(), item);
  positionVolatile = !deskSave(positionKey,log);
  deskPositions();
}
function positionEditor(item) {
  const asOf = dateNow();
  const dialog = el('dialog','','pos-editor');
  const title = el('div','','head');
  title.append(el('h2',item?'编辑持仓':'新增持仓'), action('关闭',()=>dialog.close()));
  const form = el('form',''), inputs = {};
  const grid = el('div','','pos-fields');
  for (const [key,name,type] of [
    ['code','沪深代码','text'],['from','建仓日期','date'],['shares','持股数量 · 股','number'],
    ['cost','每股成本 · 元','number'],['stop','固定止损 · 元','number'],
    ['target','固定止盈 · 元','number'],['trail','最高收盘回撤 · %','number']]) {
    const label = el('label',name);
    const field = inputs[key] = el('input','');
    field.type=type;
    field.required = !['stop','target','trail'].includes(key);
    field.placeholder = field.required ? '必填' : '选填';
    if (key==='code') {
      field.readOnly=!!item;
      field.maxLength=6;
      field.inputMode='numeric';
      field.pattern=positionCode.source;
    } else if (key==='from') field.max=asOf;
    else {
      field.min=key==='shares'?1:0.0001;
      field.step=key==='shares'?1:'any';
      if (key==='trail') field.max=99.9999;
    }
    field.value=item?.[key] ?? (key==='from' ? asOf : '');
    label.append(field);
    grid.append(label);
  }
  const status = el('p','','pos-warning');
  status.setAttribute('role','status');
  const use = action('读取已设个人价线',()=>{
    const code=inputs.code.value;
    const rec=positionCode.test(code) && deskRead(deskKey+'.line.StockDB.'+code);
    if (!rec || !positionDate(rec.from) || rec.from>asOf) {
      status.textContent='该代码在观察日没有可用的个人价线。';
      return;
    }
    for (const key of ['cost','stop','target']) inputs[key].value=rec[key]??'';
    inputs.from.value=rec.from;
    status.textContent='已填入个人价线，请核对建仓日期与成本。';
  });
  const save=el('button','保存持仓','primary');
  save.type='submit';
  const buttons=el('div','','pos-actions');
  buttons.append(use,save);
  form.append(grid,el('p',item?'修改自观察日 '+asOf+' 生效，更早的日期沿用原记录。':
    '同一股票合并记录，新增从建仓日生效。价线和回撤比例均可留空。'),status,buttons);
  form.onsubmit=e=>{
    e.preventDefault();
    const r={code:inputs.code.value,from:inputs.from.value};
    r.at=item ? asOf : r.from;
    for (const key of ['shares','cost','stop','target','trail'])
      r[key]=inputs[key].value ? inputs[key].valueAsNumber : null;
    if (dateNow()!==asOf || r.at>asOf) {
      status.textContent='日期变化，请重新打开。';
      return;
    }
    if (!item && (positionBook(positionLog(),asOf).some(x=>x.code===r.code) ||
        positionLog().some(x=>x.code===r.code && x.at>r.at && x.at<=asOf))) {
      status.textContent='该期间已有记录，请编辑原持仓或选择更晚的建仓日。';
      return;
    }
    try {positionCommit(r);dialog.close();}
    catch (err) {status.textContent=err.message;}
  };
  dialog.append(title,form);
  dialog.onclose=()=>dialog.remove();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  document.body.append(dialog);
  dialog.showModal();
}

const positionMoney = new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const positionFmt = n=>Number.isFinite(n) ? positionMoney.format(n) : '—';
let positionRender=0;
async function deskPositions() {
  const panel=$('positionsPage');
  if (!panel) return;
  const request=++positionRender;
  if (!isStockDB() || !data?.dates?.[day]) {
    panel.replaceChildren(el('p','请在 StockDB 日线加载后查看持仓。'));
    return;
  }
  const asOf=dateNow(), items=positionBook(positionLog(),asOf);
  const head=el('div','','pos-head');
  head.append(el('h2','个人持仓'),el('small',asOf+' 收盘 · 手动记录 · 仅存本浏览器'),el('span','','spacer'),
    action('＋ 新增持仓',()=>positionEditor(),'primary'));
  const body=el('div','','pos-body');
  panel.replaceChildren(head,body);
  if (positionVolatile) head.append(el('span','浏览器存储不可用，仅本页有效','pos-warning'));
  if (!items.length) {
    const empty=el('div','','pos-empty');
    empty.append(el('h2','观察日暂无持仓'),el('p','输入代码、股数、成本和建仓日，跟踪浮动盈亏和收盘回撤。'),
      action('手动录入',()=>positionEditor(),'primary'));
    body.append(empty);
    return;
  }
  body.append(el('p','正在核对 '+items.length+' 只证券的持有期日线…'));
  const dates=data.dates.slice(0,day+1), settings=deskParams();
  const reports=[];
  let cursor=0;
  async function load() {
    while (cursor<items.length && request===positionRender) {
      const i=cursor++, item=items[i], code=item.code;
      let rows=data.bars.get((code.startsWith('6')?'sh':'sz')+code);
      if (!rows?.size) {
        try {
          const reply=await memo('daily/'+code);
          if (reply.code===code) rows=new Map(reply.rows);
        } catch { /* keep missing quotes out of totals */ }
      }
      reports[i]=positionAnalysis(item,dates,rows || new Map(),asOf,settings);
    }
  }
  await Promise.all([load(),load(),load()]);
  if (request!==positionRender || dateNow()!==asOf) return;
  const s=positionSummary(reports);
  const strip=el('div','','pos-strip');
  for (const [title,value,cls] of [
    ['行情覆盖',s.covered+' / '+s.count],['已估值市值 · 元',positionFmt(s.value)],
    ['浮动盈亏 · 元',positionFmt(s.gain),tone(s.gain)],['持仓收益率',signed(s.rate),tone(s.rate)],
    ['触线或风险提醒',s.covered ? s.alerts+' 只' : '—',s.alerts?'pos-warning':'']]) {
    const cell=el('div','');
    cell.append(el('small',title),el('b',value,cls));
    strip.append(cell);
  }
  body.replaceChildren(strip);
  if (s.covered<s.count)
    body.append(el('p','有 '+(s.count-s.covered)+' 只缺当日行情。以上仅汇总已估值持仓。','pos-warning'));
  const scroll=el('div','','scroll pos-table');
  const table=el('table','');
  const row=el('tr','');
  for (const name of ['证券 / 建仓日','股数 / 成本','收盘 / 市值','浮盈亏 / 比例','最高收盘 / 回撤','固定止损','固定止盈','跟踪线','MA20','收盘检查','管理'])
    row.append(el('th',name));
  table.createTHead().append(row);
  const tbody=table.createTBody();
  const indices=items.map((_,i)=>i).sort((i,j)=>reports[j].alerts.length-reports[i].alerts.length);
  for (const i of indices) {
    const item=items[i],r=reports[i],code=item.code;
    const tr=el('tr','');
    const cell=(content,detail,cls='')=>{
      const td=el('td','');
      td.append(el('b',content,cls));
      if(detail) td.append(el('small',detail));
      tr.append(td);
      return td;
    };
    const quote=marketResult?.stocks[code];
    cell((quote?.[0]||'')+' '+code,item.from);
    cell(item.shares.toLocaleString('zh-CN'),fmt(item.cost,4));
    cell(fmt(r.close),positionFmt(r.value));
    cell(positionFmt(r.gain),signed(r.rate),tone(r.gain));
    const peak=cell(fmt(r.peak),signed(r.drawdown));
    peak.title=r.peakDay?'最高收盘日 '+r.peakDay:'缺持有期完整行情';
    for (const key of ['stop','target','trail']) {
      const distance=r.distances?.[key];
      const value=key==='trail'?r.trail:item[key];
      const line=cell(fmt(value,key==='trail'?2:4),distance==null?'—':distance<=0?'已触线':'距 '+fmt(distance)+'%',
        distance<=0?'pos-warning':'');
      if (key==='trail' && item.trail) line.title='持有期最高收盘回撤 '+item.trail+'%';
    }
    cell(fmt(r.ma20));
    cell(r.alerts.join(' · ') || (r.missing.length ? '待核对' : '未触发'),r.missing.join(' · '),r.alerts.length?'pos-warning':'');
    const actions=el('td','');
    const view=action('查看K线',()=>goDeskStock(code));
    view.disabled=!quote;
    if (!quote) view.title='不在当日有效股票列表';
    actions.append(view,action('编辑',()=>positionEditor(item)),action('移除',()=>{
      if(dateNow()===asOf && confirm('从 '+asOf+' 移除 '+code+' 的持仓记录？更早日期不变。'))
        positionCommit({code,at:asOf,removed:true});
    }));
    tr.append(actions);
    tbody.append(tr);
  }
  scroll.append(table);
  body.append(scroll,el('p','距线按当前收盘计算。跟踪线取建仓至观察日最高收盘 ×（1 − 自设回撤比例），行情不全时留空。'),
    el('p','使用未复权日线，未计费用、分红或送转。提醒仅作收盘核对，不代表成交。图上已有个人价线优先于持仓固定线。'));
}
