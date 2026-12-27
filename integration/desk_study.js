// Exploratory daily observations only. No orders or changes to the P1/STRICT gate.
const deskVersion = 'observation-v2';
const deskKey = 'webtrade.observation-v1';
// label, preview value, min, max, step
const deskFields = {
  volumeDays: ['量比基期 · 日', 5, 2, 60, 1],
  shortDays: ['短窗 · 日', 5, 2, 119, 1],
  longDays: ['长窗 · 日', 20, 3, 120, 1],
  rise: ['涨幅 ≥ %', 5, 0, 100, 0.1],
  warm: ['温和量比 ≥', 1.2, 0.1, 20, 0.1],
  strong: ['放量比 ≥', 1.5, 0.1, 30, 0.1],
  weakDays: ['连弱观察 · 日', 3, 2, 10, 1],
  lowZone: ['收在振幅底部 %', 20, 1, 50, 1],
  boxDays: ['箱体 · 日', 20, 5, 120, 1],
  boxWidth: ['箱宽上限 %', 18, 1, 100, 1],
  boxEfficiency: ['净位移 / 路程 ≤ %', 40, 0, 100, 1],
  boxSlope: ['拟合位移 / 箱宽 ≤ %', 50, 0, 100, 1],
};
const deskLineTypes = {
  cost: ['成本', '#74b8ff'],
  target: ['止盈', '#ffd266'],
  stop: ['止损', '#fa91c9'],
};
const deskDefaults = Object.fromEntries(Object.entries(deskFields).map(([k, v]) => [k, v[1]]));
function deskValid(p) {
  return (
    Object.entries(deskFields).every(
      ([k, [, , min, max, step]]) =>
        Number.isFinite(p?.[k]) &&
        p[k] >= min &&
        p[k] <= max &&
        Math.abs(p[k] / step - Math.round(p[k] / step)) < 1e-8,
    ) &&
    p.shortDays < p.longDays &&
    p.warm < p.strong
  );
}
const deskMemory = new Map();
function deskRead(key) {
  if (!deskMemory.has(key)) {
    try {
      deskMemory.set(key, JSON.parse(localStorage.getItem(key)));
    } catch {
      deskMemory.set(key, null);
    }
  }
  return deskMemory.get(key);
}
function deskSave(key, record) {
  deskMemory.set(key, record);
  try {
    localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
function deskParams() {
  const record = deskRead(deskKey);
  return deskValid(record?.parameters) ? record.parameters : deskDefaults;
}
function deskLineKey() {
  return deskKey + '.line.' + data.source + '.' + currentCode();
}
function deskLevels() {
  const record = deskRead(deskLineKey());
  if (!record?.from || record.from > data.dates[day])
    return typeof deskPositionLevels === 'function' ? deskPositionLevels() : [];
  return Object.entries(deskLineTypes).flatMap(([key, [name, color]]) => {
    const value = record[key];
    return Number.isFinite(value) && value > 0 ? [{ name, value, color, from: record.from }] : [];
  });
}

function deskObserve(bars, p) {
  const valid = (b) =>
    b?.status === 'ok' &&
    [b.o, b.h, b.l, b.c, b.volume].every((v) => Number.isFinite(v) && v > 0) &&
    b.h >= Math.max(b.o, b.c) &&
    b.l <= Math.min(b.o, b.c);
  const b = bars.at(-1);
  if (!valid(b))
    return { status: '缺有效日线', startup: '待补', maState: '待补', pressure: null, sliding: null };
  // Never skip a suspension or a gap to obtain an earlier high or average.
  function windowValue(n, skip, getter) {
    const end = bars.length - skip;
    if (end < n) return null;
    const rows = bars.slice(end - n, end);
    return rows.every(valid) ? getter(rows) : null;
  }
  const priorHigh = (rows) => Math.max(...rows.map((row) => row.c));
  const avg = (key) => (rows) => rows.reduce((s, row) => s + row[key], 0) / rows.length;
  const prev = windowValue(1, 1, avg('c'));
  const highShort = windowValue(p.shortDays, 1, priorHigh);
  const highLong = windowValue(p.longDays, 1, priorHigh);
  const volumeMean = windowValue(p.volumeDays, 1, avg('volume'));
  const ratio = volumeMean ? b.volume / volumeMean : null;
  const change = prev ? (b.c / prev - 1) * 100 : null;
  const startup =
    highLong == null
      ? '待补'
      : change + 1e-9 < p.rise
        ? '涨幅未达'
        : b.c > highLong
          ? '长窗突破'
          : b.c > highShort
            ? '短窗候选'
            : '未突破';
  const volume =
    ratio == null ? '待补' : ratio >= p.strong ? '放量' : ratio >= p.warm ? '温和' : '低于温和线';
  const ma20 = windowValue(20, 0, avg('c')),
    ma20Prev = windowValue(20, 1, avg('c'));
  const maState =
    ma20 == null
      ? '待补'
      : b.c + 1e-9 >= ma20
        ? '线上'
        : ma20Prev == null
          ? '线下'
          : prev + 1e-9 < ma20Prev
            ? '连续线下'
            : '初破';
  const location = b.h > b.l ? (100 * (b.c - b.l)) / (b.h - b.l) : null;
  const pressure =
    location == null || ratio == null
      ? null
      : b.c < prev && b.c < b.o && ratio >= p.strong && location <= p.lowZone + 1e-9;
  const sliding = windowValue(p.weakDays + 1, 0, (rows) =>
    rows
      .slice(1)
      .every(
        (row, i) =>
          row.c < rows[i].c &&
          (row.h === row.l || (row.c - row.l) * 100 <= (row.h - row.l) * p.lowZone + 1e-9),
      ),
  );
  return {
    sliding,
    status: '已试算',
    startup,
    highLong,
    highShort,
    prev,
    close: b.c,
    change,
    volumeMean,
    ratio,
    volume,
    ma20,
    ma20Prev,
    maState,
    location,
    pressure,
  };
}

function deskTrial(inputs, p) {
  const boxes = CandleStudies.chartData(inputs, p);
  let previous = null;
  return inputs.map((bar, i) => {
    const f = deskObserve(inputs.slice(Math.max(0, i - Math.max(20, p.longDays, p.volumeDays)), i + 1), p);
    const hit = f.startup === '长窗突破' || f.startup === '短窗候选';
    const start = hit ? previous?.start || bar.date : null;
    const stage = !hit ? null : previous?.start ?
      (f.startup==='长窗突破' && !previous.long ? '升级' : '延续') : '首次';
    previous = hit ? {start, long: previous?.long || f.startup==='长窗突破'} : null;
    return {
      ...(p.boxVersion===1 ? {} : {start,stage}),
      date: bar.date,
      startup: f.startup,
      volume: f.volume || '待补',
      ma: f.maState,
      pressure: f.pressure,
      sliding: f.sliding,
      box: boxes[i].box || null,
      exit: boxes[i].exit || null,
    };
  });
}
function deskReport() {
  const parameters = deskParams(),
    external = outsideStock();
  const start = 0;
  const inputs = data.dates.slice(start, day + 1).map((date, i) => {
    const b = external ? external.bars.get(date) : snap.at(symbol, start + i);
    return {
      date,
      is_st: b?.is_st,
      status: b?.status || '缺行情',
      o: b?.o,
      h: b?.h,
      l: b?.l,
      c: b?.c,
      volume: b?.volume,
    };
  });
  return {
    version: deskVersion,
    revision: deskRead(deskKey)?.revision || 0,
    parameters,
    code: currentCode(),
    source: data.source,
    date: data.dates[day],
    scope:
      '观察日及以前的原始日线。涨幅对前收，量比对设定基期的前期均量。未认证除权及限价。手动价线仅供对照。',
    inputs,
    observation: deskObserve(inputs, parameters),
    lines: deskLevels(),
    replay: deskTrial(inputs, parameters),
  };
}
function deskExport(report) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  );
  const link = el('a', '');
  link.download = report.code + '-' + report.date + '-' + deskVersion + '-r' + report.revision + '.json';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let chartStudy = null;
function deskStudy() {
  const panel = $('studyPanel');
  if (!panel) return;
  panel.hidden = ($('chartMode').value || 'stock') !== 'stock';
  if (panel.hidden) return;
  const report = deskReport(),
    p = report.parameters,
    f = report.observation;
  chartStudy = report;
  const headline = el('div', '', 'study-row');
  headline.append(studyReadout(report));
  const exportBtn = action('导出记录', () => deskExport(report));
  exportBtn.title = '导出已应用参数、输入日线及结果，包含已启用的个人价线';
  const key = [report.source, report.code, report.date].join('.');
  if (panel.dataset.study === key) {
    headline.append(panel.querySelector('.study-actions'));
    panel.firstElementChild.replaceWith(headline);
    panel.querySelector('.study-export').onclick = exportBtn.onclick;
    return;
  }
  panel.dataset.study = key;
  panel.classList.remove('editing');
  panel.scrollTop=0;
  const actions = el('div', '', 'study-actions'),
    form = el('form', '', 'study-form');
  form.hidden = true;
  const toggle = action('调整参数', () => {
    form.hidden = !form.hidden;
    toggle.textContent = form.hidden ? '调整参数' : '返回记录';
    panel.classList.toggle('editing',!form.hidden);
    panel.scrollTop=0;
    toggle.setAttribute('aria-expanded', String(!form.hidden));
  });
  toggle.setAttribute('aria-expanded', 'false');
  exportBtn.className = 'study-export';
  actions.append(toggle, exportBtn);
  headline.append(actions);
  const fields = {};
  function addField(group, key, title, value, min, max, step, required = true) {
    const label = el('label', title),
      input = el('input', '');
    input.type = 'number';
    Object.assign(input, { min, max, step, required, value: value ?? '', placeholder: '未设' });
    fields[key] = input;
    label.append(input);
    group.append(label);
  }
  const config = el('div', '', 'study-fields');
  for (const [k, [title, , min, max, step]] of Object.entries(deskFields))
    addField(config, k, title, p[k], min, max, step);
  const lines = el('div', '', 'study-fields'),
    saved = deskRead(deskLineKey());
  const enabled = saved?.from <= report.date;
  for (const [k, [title]] of Object.entries(deskLineTypes))
    addField(lines, k, title + ' · 元', enabled ? saved[k] : null, 0.0001, 1e7, 'any', false);
  const label = el('label', '价线起始日'),
    from = el('input', '');
  from.type = 'date';
  from.max = report.date;
  from.value = enabled ? saved.from : report.date;
  from.required = true;
  label.append(from);
  lines.append(label);
  const msg = el('span', '', 'study-alert');
  msg.setAttribute('role', 'status');
  const submit = el('button', '应用并保存', 'primary');
  submit.type = 'submit';
  lines.append(
    submit,
    action('恢复试算默认值', () => {
      for (const [k, v] of Object.entries(deskDefaults)) fields[k].value = v;
      preview();
    }),
    msg,
  );
  const revisionBox = el('div', '', 'study-fields');
  const versions = el('select', '');
  versions.setAttribute('aria-label', '选择历史参数');
  const history = (deskRead(deskKey)?.history || []).filter((v) => deskValid(v.parameters));
  const presets = [{ revision: 0, parameters: deskDefaults }, ...history];
  for (const [i, item] of presets.entries()) {
    const choice = el(
      'option',
      i ? '第 ' + item.revision + ' 版 · ' + item.at.slice(0, 10) : '初始参考参数',
    );
    choice.value = String(i);
    versions.append(choice);
  }
  versions.value = String(presets.length - 1);
  const compare = el('div', '', 'study-comparison');
  const preview = () => {
    const proposal = Object.fromEntries(
      Object.entries(deskDefaults).map(([k]) => [k, fields[k].valueAsNumber]),
    );
    if (!deskValid(proposal)) {
      compare.replaceChildren(el('small', '请检查参数范围'));
      return;
    }
    const changed = deskTrial(report.inputs, proposal).flatMap((row, i) => {
      const old = report.replay[i],
        before = old.box,
        after = row.box;
      const changes = [];
      for (const key of ['startup', 'volume', 'pressure', 'sliding'])
        if (old[key] !== row[key])
          changes.push(
            ['pressure', 'sliding'].includes(key)
              ? row[key]
                ? '新增预警'
                : '预警取消或待补'
              : old[key] + ' → ' + row[key],
          );
      if (old.stage!==row.stage || old.start!==row.start)
        changes.push((old.stage||'无')+' → '+(row.stage||'无')+(row.start?' · 起于 '+row.start:''));
      if (before?.low !== after?.low || before?.high !== after?.high || old.exit !== row.exit)
        changes.push('箱体变化');
      return changes.length ? [row.date + '　' + changes.join(' · ')] : [];
    });
    compare.replaceChildren(
      el(
        'b',
        '截至 ' +
          report.date +
          '  · ' +
          report.inputs.length +
          ' 个数据日中，' +
          changed.length +
          ' 日与已应用值不同',
      ),
      ...changed.reverse().map((x) => el('small', x)),
    );
  };
  config.oninput = preview;
  revisionBox.append(
    versions,
    action('载入到表单', () => {
      for (const [k, v] of Object.entries(presets[Number(versions.value)].parameters))
        if (fields[k]) fields[k].value = v;
      preview();
    }),
    action('比较历史差异', preview),
    el('small', '先试填，点应用才生效。保留最近 30 个参数版本。'),
  );
  form.append(
    el('b','启动与量价'),
    revisionBox,
    el(
      'small',
      '观察参数 v2 · 第 ' +
        report.revision +
        ' 版　以收盘严格突破此前最高收盘试算，涨幅对前收，量比对设定基期的前期均量。仅作观察，不判定涨停或成交。',
    ),
    config,
    compare,
    el(
      'small',
      'MA20 连续线下指两次收盘低于各自均线。连弱看连续下跌并收在振幅底部或全天同价，不要求放量。单日量价预警要求收阴、较前收下跌、放量且收在日内振幅底部。',
    ),
    el('b','手动参考线 · 可选'), lines,
    el('small', '个人价线按股票保存在本浏览器，从起始日显示。留空并保存可清除。原始日线未校验除权影响。'),
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    const parameters = Object.fromEntries(
      Object.keys(deskDefaults).map((k) => [k, fields[k].valueAsNumber]),
    );
    if (!deskValid(parameters)) {
      msg.textContent = '短窗应小于长窗，温和量比应低于放量比。';
      return;
    }
    const prices = { from: from.value };
    for (const k of Object.keys(deskLineTypes)) prices[k] = fields[k].valueAsNumber || null;
    if (prices.stop && prices.target && prices.stop >= prices.target) {
      msg.textContent = '止损价应低于止盈价。';
      return;
    }
    const anyLine = Object.keys(deskLineTypes).some((k) => prices[k]);
    if (saved && !enabled && anyLine) {
      msg.textContent = '此股已有更晚启用的价线，请到对应日期编辑。';
      return;
    }
    const linesSaved = (!enabled && !anyLine) || deskSave(deskLineKey(), anyLine ? prices : null);
    const changed = Object.keys(p).some((k) => parameters[k] !== p[k]);
    const revision = report.revision + 1;
    const prefsSaved =
      !changed ||
      deskSave(deskKey, {
        version: deskVersion,
        revision,
        parameters,
        history: [...history, { revision, parameters, at: new Date().toISOString() }].slice(-30),
      });
    delete panel.dataset.study;
    renderChart();
    if (!linesSaved || !prefsSaved) panel.prepend(el('small', '存储不可用，改动仅本页有效', 'study-alert'));
  };
  panel.replaceChildren(headline, form);
}
