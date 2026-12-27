// This controller is only loaded by the independent dark workspace.
const left = document.querySelector('.left'),
  right = document.querySelector('.right');
function wrapLegacy(section, id) {
  const panel = el('div', '', 'desk-legacy');
  panel.id = id;
  panel.append(...section.children);
  section.append(panel);
}
wrapLegacy(left, 'localThemes');
wrapLegacy(right, 'localMembers');
left.prepend($('deskLeft'));
right.prepend($('deskRight'));
$('advanced').onchange = () => {
  rpsMode = false;
  renderChart();
};
const descriptions = {
  daily: '半年或一年跑赢约 96% 的可比股，最近五天内收盘创过一年新高。',
  pocket: '强势股今天涨了至少 5%，成交额或价格明显突破，同时检查中期趋势和前期回撤。',
  reversal: '股价从低位走强，站上中长期趋势线，最近 15 根日线首次满足这组反转条件。',
  train: '半年和一年都靠前，价格沿均线推进。再排除回撤过大或换手过高的个股。',
  gap: '找向上跳空后仍未回补的强势股。只检查量价，不代表净利润已增长。',
};
const selectedTabs = { left: '选股', right: '同花顺' };
let hotKey = '',
  ladderKey = '',
  peerKey = '',
  peerChoice = '',
  universe = {},
  labelsStamp = '',
  poolPage = 0,
  searchText = '',
  onlyFav = false,
  ladderKind = '当日',
  ladderN = 3;
const nowCN = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const deskMemo = new Map();
function memo(path, ttl = 600000) {
  const old = deskMemo.get(path);
  if (old && Date.now() - old.at < ttl) return old.promise;
  const promise = localGet(path, 90000).catch((err) => {
    deskMemo.delete(path);
    throw err;
  });
  if (deskMemo.size >= 32) deskMemo.delete(deskMemo.keys().next().value);
  deskMemo.set(path, { promise, at: Date.now() });
  return promise;
}
function deskTabs(key, options) {
  const parent = $(key + 'Tabs');
  parent.replaceChildren(
    ...options.map((v) =>
      action(
        v,
        () => {
          selectedTabs[key] = v;
          deskRender($('chartMode').value);
        },
        selectedTabs[key] === v ? 'picked' : '',
      ),
    ),
  );
}
function deskRender(mode) {
  renderDeskPage(mode);
  const enabled = isStockDB();
  const route = document.body.dataset.page;
  const l = route==='market' || route==='themes' ? '主线' :
    route==='ladder' ? '涨停' : route==='screen' ? selectedTabs.left : '';
  const hot = route==='market', peers = route==='screen';
  $('deskLeft').hidden = !enabled || !l || l==='主线';
  $('deskRight').hidden = !enabled || !(hot || peers);
  $('advanced').hidden = mode !== 'stock';
  $('localThemes').hidden = enabled && l !== '主线';
  $('localMembers').hidden = enabled && route !== 'themes';
  if (!enabled) return;
  deskTabs('left', ['选股', '全市场']);
  deskTabs('right', ['同花顺', '东财', '通达信']);
  $('leftTabs').hidden = route!=='screen';
  $('rightTabs').hidden = !hot;
  $('hotPanel').hidden = !hot;
  $('peerPanel').hidden = !peers;
  $('screenPanel').hidden = l !== '选股';
  $('stockPool').hidden = l !== '全市场';
  $('ladder').hidden = l !== '涨停';
  if (!marketResult) {
    $('hotPanel').replaceChildren();
    $('peerPanel').replaceChildren();
    $('stockPool').replaceChildren();
    $('ladder').replaceChildren();
    hotKey = ladderKey = peerKey = '';
    return;
  }
  if (peers && labelsStamp !== dateNow()) {
    universe = {};
    labelsStamp = dateNow();
    const stamp = labelsStamp;
    memo('labels?day=' + stamp)
      .then((tags) => {
        if (stamp === dateNow()) {
          universe = tags;
          peerKey = '';
          deskRender($('chartMode').value);
        }
      })
      .catch(() => {
        labelsStamp = '';
      });
  }
  if (l === '选股') renderScreen();
  if (l === '全市场') deskPool();
  if (l === '涨停') deskLadder();
  if (hot) deskHot();
  if (peers) deskPeers();
}
function highlightDesk(id) {
  const code = currentCode();
  for (const el of $(id).querySelectorAll('[data-code]'))
    el.classList.toggle('picked', el.dataset.code === code);
}
function stockLine(code, lead = '', hint = '') {
  const quote = marketResult.stocks[code];
  const button = action('', () => viewStock(code), 'd-stock' + (code === currentCode() ? ' picked' : ''));
  button.disabled = !quote;
  const text = el('span', quote?.[0] || code);
  text.append(el('small', hint || code));
  button.append(
    el('i', lead),
    text,
    el('span', fmt(quote?.[1])),
    el('b', signed(quote?.[2]), tone(quote?.[2])),
  );
  button.title = hint + ' ' + code;
  button.dataset.code = code;
  return button;
}
function pageList(panel, rows, index, change, renderRow) {
  const size = 40,
    pages = Math.max(1, Math.ceil(rows.length / size));
  index = Math.min(index, pages - 1);
  const list = el('div', '', 'd-list scroll');
  list.append(...rows.slice(size * index, size * (index + 1)).map(renderRow));
  panel.append(list);
  if (pages > 1) {
    const nav = el('div', '', 'd-nav');
    const prev = action('‹', () => change(index - 1)),
      next = action('›', () => change(index + 1));
    prev.disabled = !index;
    next.disabled = index === pages - 1;
    nav.append(prev, el('small', index + 1 + ' / ' + pages), next);
    panel.append(nav);
  }
}
function deskScreen(panel) {
  if (!isStockDB()) {
    panel.replaceChildren();
    return;
  }
  const was = panel.querySelector('.d-list')?.scrollTop || 0;
  const filters = el('div', '', 'd-filters');
  for (const [k, name] of Object.entries(formulaNames)) {
    const n = scanResult?.rows.filter((x) => x.flags[k] === true).length;
    const btn = action(
      name + (n != null ? '  ' + n : ''),
      () => {
        formula = k;
        pageIndex = 0;
        try {
          sessionStorage.setItem('desk.formula', k);
        } catch {}
        if (!scanBusy && !scanResult) runScreen();
        else renderScreen();
      },
      k === formula ? 'picked' : '',
    );
    btn.title = hints[k];
    btn.disabled = !marketResult;
    filters.append(btn);
  }
  const go = action(
    scanBusy ? '读取中…' : scanResult ? '重算' : '开始筛选',
    () => runScreen(scanResult ? 'force' : 'run'),
    scanResult ? '' : 'primary',
  );
  go.disabled = scanBusy || !marketResult;
  filters.append(go);
  const note = el('p', descriptions[formula], 'd-note');
  note.title = hints[formula];
  panel.replaceChildren(filters, note);
  if (scanError) panel.append(el('p', scanError, 'down'));
  if (!scanResult) {
    panel.append(el('p', scanBusy ? '正在读取缓存或计算日线…' : '选择公式后一次计算五组，跨页保留。'));
    return;
  }
  const hits = scanResult.rows.filter((x) => x.flags[formula] === true);
  const summary = el(
    'small',
    hits.length +
      ' / ' +
      scanResult.count +
      ' 命中 · 未判定 ' +
      scanResult.rows.filter((x) => x.flags[formula] == null).length +
      (scanResult.reused ? ' · 已缓存' : ' · 已保存'),
    'd-meta',
  );
  summary.title = scanResult.saved + ' · ' + scanResult.version;
  panel.append(summary);
  pageList(
    panel,
    hits,
    pageIndex,
    (i) => {
      pageIndex = i;
      renderScreen();
      panel.querySelector('.d-list').scrollTop = 0;
    },
    (x, i) => {
      const tags = x.tags || {};
      const group = tags['概念']?.find((k) => !broad.test(k));
      return stockLine(
        x.code,
        '' + (pageIndex * 40 + i + 1),
        [tags['申万二级']?.[0], group].filter(Boolean).join(' · ') || x.code,
      );
    },
  );
  panel.querySelector('.d-list').scrollTop = was;
}
const broad = /融资融券|沪股通|深股通|MSCI|富时|标普|昨日|上证|中证|深证|同花顺|沪深300|^\d{4}/i;
try {
  if (Object.hasOwn(descriptions, sessionStorage.getItem('desk.formula')))
    formula = sessionStorage.getItem('desk.formula');
} catch {}
function deskPool() {
  const box = $('stockPool');
  const y = box.querySelector('.d-list')?.scrollTop || 0;
  const input = el('input', '');
  input.placeholder = '按代码、简称或概念搜索';
  input.value = searchText;
  const tabs = el('div', '', 'd-nav');
  tabs.append(
    ...['沪深非 ST', '我的自选'].map((v, i) =>
      action(
        v,
        () => {
          onlyFav = !!i;
          poolPage = 0;
          deskPool();
        },
        onlyFav === !!i ? 'picked' : '',
      ),
    ),
  );
  const result = el('div', '', 'd-results');
  box.replaceChildren(tabs, input, result);
  function show() {
    const codes = Object.keys(marketResult.stocks).filter(
      (k) =>
        (!onlyFav || watch.has(k)) &&
        (!searchText ||
          [k, marketResult.stocks[k][0], ...(universe[k]?.['概念'] || [])].some((x) =>
            x?.includes(searchText),
          )),
    );
    codes.sort(
      (a, b) =>
        (marketResult.stocks[b][2] ?? -Infinity) - (marketResult.stocks[a][2] ?? -Infinity) ||
        a.localeCompare(b),
    );
    result.replaceChildren(el('small', codes.length + ' 只 · 当日涨幅降序', 'd-meta'));
    pageList(
      result,
      codes,
      poolPage,
      (i) => {
        poolPage = i;
        show();
      },
      (code) => stockLine(code, watch.has(code) ? '★' : ''),
    );
  }
  input.oninput = () => {
    searchText = input.value.trim();
    poolPage = 0;
    show();
  };
  show();
  result.querySelector('.d-list').scrollTop = y;
}
async function deskHot() {
  const name = selectedTabs.right,
    source = { 同花顺: 'ths', 东财: 'em', 通达信: 'tdx' }[name];
  if (!source) return;
  const stamp = source !== 'tdx' && day === data.dates.length - 1 ? nowCN() : dateNow();
  const token = [source, stamp, dateNow()].join();
  if (token === hotKey) {
    highlightDesk('hotPanel');
    return;
  }
  hotKey = token;
  const panel = $('hotPanel');
  panel.replaceChildren(el('small', '正在读取热度快照…'));
  try {
    const reply = await memo(source + '?day=' + stamp, 300000);
    if (token !== hotKey) return;
    const list = el('div', '', 'd-list scroll');
    for (const [code, rank] of reply.data)
      if (marketResult.stocks[code]) list.append(stockLine(code, rank));
    panel.replaceChildren(
      el('small', reply.at + ' · ' + (reply.stale ? '快照' : '热度') + ' · 22:00 截止', 'd-meta'),
      list,
    );
    if (stamp !== dateNow()) panel.firstChild.append('　价格 ' + dateNow().slice(5));
    panel.title = reply.origin + ' · 限观察日有效证券，保留原名次。热度不参与策略。';
  } catch (e) {
    if (token === hotKey) panel.replaceChildren(el('p', e.message));
  }
}
setInterval(() => {
  if (data && marketResult && isStockDB() && document.body.dataset.page==='market') {
    hotKey = '';
    deskHot();
  }
}, 300000);
function deskPeers() {
  const panel = $('peerPanel'),
    code = currentCode();
  const tags = universe[code]?.['概念'] || scanResult?.byCode.get(code)?.tags?.['概念'] || [];
  const names = [...new Set(tags)].sort((a, b) => Number(broad.test(a)) - Number(broad.test(b)));
  if (!names.includes(peerChoice)) peerChoice = names.includes(theme) ? theme : names[0];
  const key = [dateNow(), code, peerChoice, names.length].join();
  if (key === peerKey) return;
  peerKey = key;
  if (!peerChoice) {
    panel.replaceChildren(el('p', '暂无概念标签'));
    return;
  }
  const select = el('select', '');
  select.setAttribute('aria-label', '关联概念');
  for (const name of names) select.append(el('option', name));
  select.value = peerChoice;
  select.onchange = () => {
    peerChoice = select.value;
    deskPeers();
  };
  const peers = Object.keys(marketResult.stocks).filter(
    (k) => k !== code && universe[k]?.['概念']?.includes(peerChoice),
  );
  peers.sort((a, b) => (marketResult.stocks[b][2] ?? -Infinity) - (marketResult.stocks[a][2] ?? -Infinity));
  const title = el('div', '', 'd-nav');
  title.append(el('b', '同概念'), select, el('small', peers.length + ' 只'));
  title.title = '当前静态标签，共 ' + names.length + ' 个概念。逐日观察剔除自身，按当日有效股票统计。';
  const trail = el('div', '', 'd-trail'),
    list = el('div', '', 'd-list scroll');
  let shown = 0;
  function more() {
    const page = peers.slice(shown, shown + 50);
    list.append(...page.map((k, i) => stockLine(k, shown + i + 1)));
    shown += page.length;
    if (shown < peers.length) {
      const next = action('继续显示其余 ' + (peers.length - shown) + ' 只', () => {
        next.remove();
        more();
      });
      list.append(next);
    }
  }
  more();
  panel.replaceChildren(title, trail, list);
  trail.append(el('small', '近五日同伴上涨广度与领涨股…'));
  memo('peers?day=' + dateNow() + '&code=' + code + '&label=' + encodeURIComponent(peerChoice))
    .then((rows) => {
      if (key !== peerKey) return;
      trail.replaceChildren(
        ...rows.map((x) => {
          const item = action('', () => move(data.dates.indexOf(x.day)));
          item.disabled = !data.dates.includes(x.day);
          item.append(
            el('small', x.day.slice(5)),
            el(
              'b',
              x.n ? fmt((x.up * 100) / x.n, 0) + '%' : '—',
              x.n ? (x.up * 2 >= x.n ? 'up' : 'down') : '',
            ),
            el('small', x.lead || '—'),
          );
          item.title =
            '上涨 ' + x.up + '/' + x.n + ' · 同伴成交占比 ' + fmt(x.share) + '% · 下方为当日涨幅排序';
          return item;
        }),
      );
    })
    .catch((e) => {
      if (key === peerKey) trail.replaceChildren(el('small', e.message));
    });
}
async function deskLadder() {
  const stamp = dateNow(),
    panel = $('ladder');
  if (ladderKey === stamp) {
    highlightDesk('ladder');
    return;
  }
  ladderKey = stamp;
  panel.replaceChildren(el('p', '正在核对收盘池及本地日线…'));
  try {
    const result = await memo('ladder?day=' + stamp);
    if (stamp !== ladderKey) return;
    const tabs = el('div', '', 'd-nav');
    const threshold = el('select', '');
    threshold.setAttribute('aria-label', '五日命中下限');
    for (let i = 2; i <= 5; i++) {
      const op = el('option', '五日 ≥ ' + i + ' 板');
      op.value = i;
      threshold.append(op);
    }
    threshold.value = ladderN;
    const info = el('details', '');
    info.append(
      el('summary', '逐日取证与缺口'),
      ...result.days.map((d) =>
        el(
          'p',
          d.day +
            ' ' +
            (d.error || d.count + ' 只 · 原榜异常 ' + d.conflicts + ' · 排除 ' + d.excluded +
            (d.secondAt ? ' · 倒序补核 ' + d.recovered + ' 只 / 倒序异常 ' + d.secondConflicts + ' · ' + d.secondAt : d.retryError || '')) +
            ' ' +
            (d.at || '') +
            ' ' +
            d.origin,
        ),
      ),
      ...result.notes.map((t) => el('p', t)),
    );
    function show() {
      tabs.replaceChildren(
        ...['当日', '多板', '全部'].map((k) =>
          action(
            k,
            () => {
              ladderKind = k;
              show();
            },
            ladderKind === k ? 'picked' : '',
          ),
        ),
        threshold,
      );
      const list = el('div', '', 'd-list scroll');
      const rows = result.rows.filter((x) =>
        ladderKind === '当日' ? x.pattern.at(-1) : ladderKind === '多板' ? x.hits >= ladderN : true,
      );
      const stamp = el('div', '', 'ladder-grid ladder-top');
      stamp.append(el('span', rows.length+' 只'), ...result.days.map(d=>el('span',d.day.slice(5))),
        el('span','核对'),el('span','连板'));
      for (const x of rows) {
        const btn = action('',()=>viewStock(x.code),'ladder-grid'+(x.code===currentCode()?' picked':''));
        btn.disabled = !marketResult.stocks[x.code];
        btn.dataset.code=x.code;
        const name=el('span',x.name);
        name.append(el('small',x.code));
        btn.append(name);
        for (const [i,c] of x.cells.entries()) {
          const text = c.kind==='verified'?'板':c.kind==='conflict'?'冲突':
            c.kind==='unavailable'?'缺量价':signed(c.change).replace('%','');
          const cell=el('span',text,c.kind==='verified'?'board-hit':c.kind==='conflict'?'study-alert':tone(c.change));
          const why={verified:'收盘池与日线核对相符',conflict:'来源冲突',unavailable:'缺合格日线',
            below_high:'收盘低于最高价',unverified:'未核实涨停，仅展示实际涨跌'}[c.kind];
          cell.title=result.days[i].day+' · '+why+' · 收 '+fmt(c.close)+' · '+signed(c.change);
          btn.append(cell);
        }
        btn.style.setProperty('--days',result.days.length);
        stamp.style.setProperty('--days',result.days.length);
        btn.append(el('b',x.hits+'板'),el('b',x.streak?x.streak+'连':'—'));
        btn.title = x.name+' · 首封 '+(x.first||'—')+' · 末封 '+(x.last||'—')+' · 开板 '+(x.breaks??'—')+' 次';
        list.append(btn);
      }
      if (!rows.length)
        list.append(
          el('p', result.days.some((d) => d.error) ? '取证不完整，展开上方明细' : '当前筛选暂无可核记录'),
        );
      const note = el('small','板 = 逐日核对相符　数字 = 涨跌幅 %，未认证涨停　连板 = 东财当日值','d-meta');
      info.firstChild.textContent='取证明细 · 倒序补核 '+result.days.reduce((n,d)=>n+(d.recovered||0),0)+' 条';
      panel.replaceChildren(tabs, note, info, stamp, list);
    }
    threshold.onchange = () => {
      ladderN = +threshold.value;
      ladderKind = '多板';
      show();
    };
    show();
  } catch (e) {
    if (stamp === ladderKey) {
      ladderKey = '';
      panel.replaceChildren(el('p', e.message));
    }
  }
}

// Keep a tab's initial load light on reload. Only the local default grouping is saved.
// Manual refresh always bypasses this cache. Never cache user-imported files.
function deskDB() {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open('webtrade.history', 1);
    db.onupgradeneeded = () => db.result.createObjectStore('daily');
    db.onsuccess = () => resolve(db.result);
    db.onerror = () => reject(db.error);
    db.onblocked = () => reject(new Error('页面缓存被占用'));
  });
}
async function deskHistory(csv) {
  try {
    const db = await deskDB();
    const saved = await new Promise((resolve, reject) => {
      const request = db.transaction('daily').objectStore('daily').get('v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      db.close();
    });
    if (
      !saved ||
      saved.csv !== csv ||
      saved.day !== nowCN() ||
      Date.now() - saved.at > 900000 ||
      saved.at > Date.now()
    )
      return false;
    const next = Market.dataset(Market.parseGroups([['groups.csv', csv]]), saved.calendar, 'StockDB');
    for (const id of next.union) next.add(id, saved.rows.get(id) || new Map());
    if (!next.dates.length || next.union.size !== saved.rows.size) return false;
    loadedGroups = csv;
    loadedSummary = saved.summary;
    $('sort').value = 'amount';
    init(next);
    stockInfo.textContent = loadedSummary + ' · 本机 15 分钟快照，可手动刷新';
    stockBtn.textContent = '刷新 StockDB';
    return true;
  } catch {
    return false;
  }
}
async function deskStore(csv, summary, rows, calendar) {
  if (!csv || !rows.size || !calendar.size) return;
  try {
    const db = await deskDB();
    db.transaction('daily', 'readwrite')
      .objectStore('daily')
      .put({ csv, summary, rows, calendar, at: Date.now(), day: nowCN() }, 'v1');
    db.close();
  } catch {}
}
