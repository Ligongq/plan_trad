import React, { useEffect, useMemo, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChartNoAxesCombined,
  LayoutGrid,
  Layers,
  Flame,
  Newspaper,
  ChartCandlestick,
  Search,
  Star,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  CalendarDays,
  ArrowUpRight,
  ArrowRight,
  Plus,
  X,
  ChartPie,
  TrendingUp,
  TrendingDown,
  ExternalLink,
  Info,
  Bookmark,
  BookOpen,
  SlidersHorizontal,
  Trash2,
  Database,
} from 'lucide-react'
import {
  num,
  pct,
  tone,
  stocks,
  groups,
  agg,
  histogram,
  formulaNames,
  sources,
  mentions,
  visiblePosts,
  link,
} from './model.mjs'
import { Spark, Trend, Distribution, Heat, Candles, Strength, buckets } from './charts.jsx'
import './style.css'

const defaultProfile = { key: '4df747be1bf143a998171ef03559b517', name: '盘前纪要' }
const tabs = [
  ['market', '市场看板', LayoutGrid],
  ['themes', '热门题材', Layers],
  ['hot', '平台热股', Flame],
  ['posts', '博主情报', Newspaper],
  ['chart', '个股验证', ChartCandlestick],
]
const full = location.port === '8902' ? 'http://127.0.0.1:8901' : ''
const readURL = () => new URLSearchParams(location.search)
const compact = (t) => t?.slice(5, 16) || ''
const eastTime = () => new Date(Date.now() + 28800000).toISOString().slice(0, 19).replace('T', ' ')
async function get(path) {
  const response = await fetch('/local/' + path, {
    headers: { 'X-WebTrade': 'daily' },
    cache: 'no-store',
    signal: AbortSignal.timeout(path.startsWith('market/screen') ? 180000 : 60000),
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.detail || data.error || '请求未完成')
  return data
}
function useData(path, version = 0) {
  const [result, set] = useState({})
  const key = path + '#' + version
  useEffect(() => {
    if (!path) return
    let active = true
    get(path)
      .then((data) => {
        if (active) set({ key, data })
      })
      .catch((e) => {
        if (active) set({ key, error: e.message })
      })
    return () => {
      active = false
    }
  }, [key])
  return key === result.key
    ? result
    : { busy: !!path, data: path === 'radar/dates' ? result.data : undefined }
}
function useStored(key) {
  const [v, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || []
    } catch {
      return []
    }
  })
  function save(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      set(next)
    } catch {
      alert('浏览器未允许本地保存，请检查存储权限。')
    }
  }
  return [v, save]
}
function Button({ children, onClick, title, cls = '', ...props }) {
  return (
    <button className={'btn ' + cls} title={title} aria-label={title} onClick={onClick} {...props}>
      {children}
    </button>
  )
}
function Switch({ options, value, onChange }) {
  return (
    <div className="switch">
      {options.map((o) => (
        <button key={o} aria-pressed={value === o} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  )
}
function Panel({ title, extra, children, cls = '', hint }) {
  return (
    <section className={'panel ' + cls}>
      <div className="panelTop">
        <h2>
          {title}
          {hint && (
            <span title={hint} tabIndex="0" aria-label={hint}>
              <Info size={14} />
            </span>
          )}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  )
}
function Empty({ children, retry }) {
  return (
    <div className="empty">
      {children}
      {retry && (
        <Button onClick={retry}>
          <RefreshCw />
          重试
        </Button>
      )}
    </div>
  )
}
function Loading({ children }) {
  return (
    <div className="empty">
      <i className="spin" />
      {children}
    </div>
  )
}
function More({ to, c }) {
  return (
    <button className="more" onClick={() => c.go(to)}>
      查看全部 <ArrowRight />
    </button>
  )
}
function Fav({ c, code }) {
  const fav = c.favs.includes(code)
  return (
    <button
      className={'ico ' + (fav ? 'gold' : '')}
      title={fav ? '取消自选' : '加入自选'}
      aria-pressed={fav}
      onClick={() => c.saveFavs(fav ? c.favs.filter((x) => x !== code) : [...c.favs, code])}
    >
      <Star fill={fav ? 'currentColor' : 'none'} />
    </button>
  )
}
function Name({ x, c }) {
  return (
    <button className="name" onClick={() => c.go('chart', { code: x.code })}>
      {x.name}
      <small>{x.code}</small>
    </button>
  )
}
function KPI({ c }) {
  const { board: b, history: h } = c
  const flat = b.paired - b.up - b.down
  const changes = (x, i) => (h.length > 1 ? x - h.at(-2)[i] : null)
  const upRatio = b.paired ? (100 * b.up) / b.paired : null
  const values = [
    [
      '成交总额',
      num(b.amount / 1e8, 1),
      '亿',
      b.priorAmount ? (b.amount / b.priorAmount - 1) * 100 : null,
      ChartNoAxesCombined,
      '#315ff4',
      (x) => x[1],
    ],
    ['上涨家数', num(b.up), '家', changes(b.up, 2), TrendingUp, '#e34852', (x) => x[2]],
    ['下跌家数', num(b.down), '家', changes(b.down, 3), TrendingDown, '#05a47e', (x) => x[3]],
    ['上涨占比', num(upRatio, 2), '%', null, ChartPie, '#8455e4', (x) => (x[4] ? x[2] / x[4] : 0)],
  ]
  return (
    <div className="kpis">
      {values.map(([name, value, unit, delta, Icon, color, point], i) => (
        <section className="kpi" key={name}>
          <div className="kpiLabel">
            <Icon color={color} />
            {name}
          </div>
          <strong>{value}</strong>
          <span className="unit">{unit}</span>
          <div className="mini">
            {i === 3 ? (
              <>
                平盘 {flat} 家 · 可比 {num(b.paired)} 家
              </>
            ) : (
              <>
                较前日{' '}
                <b className={tone(delta)}>
                  {delta == null ? '—' : i === 0 ? pct(delta) : (delta > 0 ? '+' : '') + num(delta) + ' 家'}
                </b>
              </>
            )}
          </div>
          <Spark values={h.slice(-20).map(point)} id={'s' + i} color={color} />
        </section>
      ))}
    </div>
  )
}
function Dashboard({ c }) {
  const { board: b, history, industries } = c
  const [metric, setMetric] = useState('成交额')
  const [range, setRange] = useState(30)
  const [mode, setMode] = useState('行业')
  const [bin, setBin] = useState(null)
  const flat = b.paired - b.up - b.down
  return (
    <>
      <KPI c={c} />
      <div className="grid">
        <Panel
          title="市场趋势"
          extra={
            <div className="row">
              <Switch options={['成交额', '上涨占比']} value={metric} onChange={setMetric} />
              <select aria-label="趋势周期" value={range} onChange={(e) => setRange(+e.target.value)}>
                {[10, 20, 30].map((n) => (
                  <option value={n} key={n}>
                    近 {n} 日
                  </option>
                ))}
              </select>
            </div>
          }
        >
          <div className="legend">
            <i />
            {metric}（{metric === '成交额' ? '亿' : '%'}）<i className="dash" />5 日均线
          </div>
          {history.length ? (
            <Trend rows={history.slice(-range)} metric={metric} onPick={c.date} />
          ) : c.series.busy ? (
            <Loading>计算历史行情…</Loading>
          ) : (
            <Empty retry={c.refresh}>{c.series.error || '历史样本不足'}</Empty>
          )}
        </Panel>
        <Panel
          title="涨跌分布"
          extra={<span className="mini">单位　% / 家</span>}
          hint="按日涨跌幅分组，分界值归入绝对涨跌幅更大的一档。点击柱形查看股票。"
        >
          <div className="split">
            <span className="loss">跌 {num(b.down)}</span>
            <span>平 {flat}</span>
            <span className="gain">涨 {num(b.up)}</span>
          </div>
          <div className="breadth">
            <i style={{ flex: b.down }} />
            <i style={{ flex: flat }} />
            <i style={{ flex: b.up }} />
          </div>
          <Distribution rows={c.items} onPick={setBin} />
        </Panel>
        <Panel
          title={mode + '热力图'}
          hint="面积代表成交额，颜色代表成分股等权平均涨跌幅。点击查看成分股。题材显示成交额前 24 名。"
          extra={
            <div className="row">
              <Switch options={['行业', '题材']} value={mode} onChange={setMode} />
              <More to="themes" c={c} />
            </div>
          }
        >
          <div className="heatCaption">
            面积 · 成交额　颜色 · 平均涨跌幅
            <span>
              跌 <b /> 涨
            </span>
          </div>
          {industries.length ? (
            <Heat
              groups={
                mode === '行业' ? industries : [...c.themes].sort((a, b) => b.amount - a.amount).slice(0, 24)
              }
              onPick={(group) => c.go('themes', { group, cat: mode })}
            />
          ) : (
            <Empty>暂无板块标签</Empty>
          )}
        </Panel>
        <Panel title="平台热股" extra={<More to="hot" c={c} />}>
          <HotList c={c} mini />
        </Panel>
      </div>
      <Panel title="博主动态" extra={<More to="posts" c={c} />}>
        {c.posts.slice(0, 3).map((p) => (
          <button key={p.url || p.id} className="brief" onClick={() => c.go('posts', { q: p.title })}>
            <span>{compact(p.date)}</span>
            <b>{p.author}</b>
            {p.title}
            <ArrowRight />
          </button>
        ))}
        {!c.posts.length && (
          <Empty>{c.jy.busy ? '正在读取公开动态…' : '暂无当时可见动态，可在博主情报添加笔记'}</Empty>
        )}
      </Panel>
      {bin != null && (
        <Modal title={'涨跌分布 · ' + buckets[bin] + (bin === 5 ? '' : '%')} close={() => setBin(null)}>
          <StockList c={c} rows={c.items.filter((x) => histogram([x])[bin])} />
        </Modal>
      )}
    </>
  )
}

function StockList({ rows, c }) {
  const [sort, setSort] = useState('pct'),
    [desc, setDesc] = useState(true)
  const [limit, setLimit] = useState(40)
  const sorted = [...rows].sort((a, b) =>
    a[sort] == null ? 1 : b[sort] == null ? -1 : (desc ? -1 : 1) * (a[sort] - b[sort]),
  )
  if (!rows.length) return <Empty>暂无符合条件的股票</Empty>
  return (
    <>
      <div className="stockRow head">
        <span>股票 · {rows.length}</span>
        {[
          ['price', '收盘'],
          ['pct', '涨跌幅'],
          ['amount', '成交额 / 亿'],
        ].map(([key, t]) => (
          <button
            key={key}
            onClick={() => {
              setDesc(key === sort ? !desc : true)
              setSort(key)
            }}
          >
            {t}
            {key === sort ? (desc ? ' ↓' : ' ↑') : ''}
          </button>
        ))}
        <span />
      </div>
      {sorted.slice(0, limit).map((x) => (
        <div className="stockRow" key={x.code}>
          <Name x={x} c={c} />
          <span>{num(x.price, 2)}</span>
          <b className={tone(x.pct)}>{pct(x.pct)}</b>
          <span>{num(x.amount / 1e8, 2)}</span>
          <Fav c={c} code={x.code} />
        </div>
      ))}
      {sorted.length > limit && (
        <Button cls="wide" onClick={() => setLimit(limit + 50)}>
          显示更多
        </Button>
      )}
    </>
  )
}

function Themes({ c }) {
  const cat = c.params.get('cat') || '题材'
  const [sort, setSort] = useState('涨跌幅')
  const [filter, setFilter] = useState('')
  const key = { 涨跌幅: 'pct', 成交额: 'amount', 上涨占比: 'breadth' }[sort]
  const [min, setMin] = useState(c.params.has('group') ? 3 : 10)
  const pool = cat === '行业' ? c.industries : c.themes
  const chosen = c.params.get('group')
  const list = pool
    .filter((g) => g.n >= min && g.name.includes(filter.trim()))
    .sort((a, b) => b[key] - a[key])
  const g = list.find((x) => x.name === chosen) || list[0]
  return (
    <div className="splitPage">
      <Panel
        title={cat + '排行'}
        extra={
          <Switch
            options={['题材', '行业']}
            value={cat}
            onChange={(v) => {
              setFilter('')
              c.go('themes', { cat: v })
            }}
          />
        }
      >
        <div className="filters">
          <label className="search">
            <Search />
            <input placeholder={'搜索' + cat} value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <select aria-label="最少可比股票" value={min} onChange={(e) => setMin(+e.target.value)}>
            {[3, 10, 30, 50].map((n) => (
              <option key={n} value={n}>
                至少 {n} 只
              </option>
            ))}
          </select>
        </div>
        <div className="themeRow head">
          <span>
            {cat} · {num(list.length)}
          </span>
          {['涨跌幅', '成交额', '上涨占比'].map((x) => (
            <button key={x} onClick={() => setSort(x)} className={x === sort ? 'active' : ''}>
              {x}
              {x === sort ? ' ↓' : ''}
            </button>
          ))}
        </div>
        <div className="scrollList">
          {list.map((x) => (
            <button
              key={x.name}
              className={'themeRow ' + (g === x ? 'selected' : '')}
              onClick={() => c.go('themes', { cat, group: x.name }, true)}
            >
              <strong>{x.name}</strong>
              <b className={tone(x.pct)}>{pct(x.pct)}</b>
              <span>{num(x.amount / 1e8, 1)} 亿</span>
              <span>{num(x.breadth, 1)}%</span>
            </button>
          ))}
        </div>
        <p className="mini">按当前静态分组回看 · 涨跌幅等权平均 · 至少 3 只可比股票</p>
      </Panel>
      {g ? (
        <Panel
          title={g.name}
          extra={
            <Button cls="light" onClick={() => c.go('hot', { group: g.name, cat })}>
              查看上榜股 <ArrowRight />
            </Button>
          }
        >
          <div className="stats">
            {[
              ['平均涨跌', pct(g.pct)],
              ['成交额', num(g.amount / 1e8, 1) + ' 亿'],
              ['上涨 / 可比', g.up + ' / ' + g.n],
              ['上榜股', c.ranked.filter((x) => g.items.includes(c.lookup.get(x.code))).length],
            ].map(([a, b]) => (
              <div key={a}>
                {a}
                <strong>{b}</strong>
              </div>
            ))}
          </div>
          <StockList key={g.name} c={c} rows={g.items} />
        </Panel>
      ) : (
        <Panel title="成分股">
          <Empty>没有匹配的分组</Empty>
        </Panel>
      )}
    </div>
  )
}

function HotList({ c, mini = false }) {
  const [view, setView] = useState('综合')
  const [cross, setCross] = useState(false)
  const source = Object.keys(sources).find((k) => sources[k] === view)
  const group = mini ? null : c.params.get('group')
  const cat = c.params.get('cat')
  const { feeds, lookup } = c
  const single = source
    ? (feeds[source].data?.data || [])
        .map(([code, rank]) => (lookup.has(code) ? { ...lookup.get(code), ranks: { [source]: rank } } : null))
        .filter(Boolean)
    : null
  const rows = (single || c.ranked).filter(
    (x) =>
      (!group || (cat === '行业' ? x.industry === group : x.themes.includes(group))) &&
      (source || !cross || x.count >= 2),
  )
  const busy = source ? feeds[source].busy : Object.values(feeds).some((x) => x.busy)
  return (
    <>
      <div className="filters">
        <Switch
          options={['综合', ...Object.values(sources)]}
          value={view}
          onChange={(v) => {
            setView(v)
            if (v === '同花顺') c.loadThs()
          }}
        />
        {!mini && !source && (
          <label className="mini">
            <input type="checkbox" checked={cross} onChange={(e) => setCross(e.target.checked)} />{' '}
            至少两个平台
          </label>
        )}
        {group && (
          <Button onClick={() => c.go('hot')}>
            {group} <X />
          </Button>
        )}
      </div>
      {!mini && (
        <p className="mini">
          {source
            ? '按原榜名次，过滤不在观察日股票池的证券。'
            : '取各榜前 20 名，按上榜平台数、名次倒数之和排序。仅统计观察日股票池内的证券。'}
          {c.latest ? ' 榜单采集时间见数据来源。' : ' 回放仅查询指定日的同花顺排名。'}
        </p>
      )}
      <div className={'hotRow head ' + (mini ? '' : 'fullHot')}>
        <span>排名</span>
        <span>股票</span>
        <span>平台排名</span>
        <span>涨跌幅</span>
        {!mini && <span>相关讨论</span>}
        <span />
      </div>
      {rows.slice(0, mini ? 5 : 100).map((x, i) => (
        <div className={'hotRow ' + (mini ? '' : 'fullHot')} key={x.code}>
          <strong className={'rank r' + (source ? x.ranks[source] : i + 1)}>
            {source ? x.ranks[source] : i + 1}
          </strong>
          <Name c={c} x={x} />
          <div className="badges">
            {Object.entries(x.ranks).map(([k, n]) => (
              <span key={k} className={k}>
                {{ em: '东财', baidu: '百度', ths: '同花顺' }[k]} {n}
              </span>
            ))}
          </div>
          <b className={tone(x.pct)}>{pct(x.pct)}</b>
          {!mini && (
            <button
              className="discuss"
              title={'查看' + x.name + '相关讨论'}
              onClick={() => c.go('posts', { q: x.name === '机器人' ? x.code : x.name, code: x.code })}
            >
              <Newspaper />
              {c.posts.filter((p) => mentions(p.title + ' ' + p.text, [x]).length).length}
            </button>
          )}
          <Fav c={c} code={x.code} />
        </div>
      ))}
      {!rows.length &&
        (busy ? (
          <Loading>正在获取榜单…</Loading>
        ) : (
          <Empty retry={!c.latest || source === 'ths' ? c.loadThs : group ? null : c.refresh}>
            {group
              ? '该分组暂无上榜股'
              : !c.latest
                ? '当前日期暂未载入历史热榜，点击同花顺查询'
                : '暂无匹配结果'}
          </Empty>
        ))}
      {mini && (
        <div className="mini stamp">
          {Object.entries(feeds)
            .filter(([k, f]) => f.data)
            .map(([k, f]) => (
              <span key={k}>
                {sources[k]} {f.data.stale ? '旧快照 ' : ''}
                {k === 'ths' ? c.day.slice(5) : compact(f.data.at)}
              </span>
            ))}
        </div>
      )}
    </>
  )
}

function Hot({ c }) {
  return (
    <div className="sidePage">
      <Panel title="人气排行" extra={<span className="mini">行情 · {c.day}</span>}>
        <HotList c={c} />
      </Panel>
      <div className="stack">
        <Panel title="数据来源">
          {Object.entries(c.feeds).map(([k, f]) => (
            <div className="provider" key={k}>
              <div>
                <strong>{sources[k]}</strong>
                <small>
                  {f.busy
                    ? '更新中…'
                    : f.error
                      ? '暂不可用'
                      : f.data
                        ? (f.data.stale ? '旧快照 · ' : '') +
                          f.data.data.length +
                          ' 条 · ' +
                          compact(f.data.at)
                        : k === 'ths'
                          ? '按观察日查询 · 使用本机 iFinD'
                          : '历史模式不显示当前榜单'}
                </small>
              </div>
              {k === 'ths' ? (
                <Button disabled={f.busy} onClick={c.loadThs}>
                  {f.data ? '重新查询' : '查询'}
                </Button>
              ) : (
                c.latest && (
                  <Button onClick={c.refresh} title="刷新来源">
                    <RefreshCw />
                  </Button>
                )
              )}
            </div>
          ))}
          <p className="mini">
            东财、百度按采集时间显示。同花顺按观察日查询。跨日交集仅供当下观察，讨论数来自所选作者和本地笔记。
          </p>
        </Panel>
        <Panel title="上榜股的行业分布">
          {[...c.industries]
            .map((g) => [g.name, c.ranked.filter((x) => x.industry === g.name).length])
            .filter((x) => x[1])
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([name, n]) => (
              <button
                key={name}
                className="sideRow"
                onClick={() => c.go('themes', { cat: '行业', group: name })}
              >
                {name}
                <b>
                  {n} 只 <ChevronRight />
                </b>
              </button>
            ))}
          {!c.ranked.length && <Empty>等待榜单数据</Empty>}
        </Panel>
      </div>
    </div>
  )
}

function Modal({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
    return () => ref.current?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalBody">
        <div className="panelTop">
          <h2>{title}</h2>
          <Button title="关闭" onClick={close}>
            <X />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Notes({ c }) {
  const [authorForm, toggleAuthor] = useState(false)
  const [authorError, setAuthorError] = useState('')
  function addAuthor(e) {
    e.preventDefault()
    const form = new FormData(e.target)
    const name = form.get('name').trim()
    const key = form
      .get('url')
      .trim()
      .match(/^https:\/\/(?:www\.)?jiuyangongshe\.com\/u\/([A-Za-z0-9]{6,48})(?:[/?#].*)?$/)?.[1]
    if (!name || !key) return setAuthorError('请填写名称及韭研公社个人主页链接')
    if (!c.profiles.some((p) => p.key === key)) c.saveAuthors([...c.profiles.slice(1), { key, name }])
    c.setAuthor(key)
    setSource('全部')
    setFilter('')
    toggleAuthor(false)
  }
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState(c.params.get('q') || '')
  const [source, setSource] = useState('全部')
  const [error, setError] = useState('')
  const [pinned, savePins] = useStored('gl.pinned')
  const focus = c.lookup.get(c.params.get('code'))
  const posts = c.posts.filter(
    (p) =>
      (source === '全部' ||
        (source === '我的笔记' ? p.id : source === '收藏' ? pinned.includes(p.url || p.id) : !p.id)) &&
      ([p.author, p.title, p.text].join(' ').includes(filter.trim()) ||
        (focus && filter === c.params.get('q') && p.text.includes(focus.code))),
  )
  function add(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    if (data.url && !link(data.url)) return setError('请输入 HTTPS 链接')
    if (!data.title.trim() || !data.text.trim()) return setError('请填写标题和内容')
    const date = eastTime()
    c.saveNotes([
      { ...data, author: data.author.trim() || '我', date, seen: date, id: crypto.randomUUID() },
      ...c.notes,
    ])
    setSource('我的笔记')
    setFilter('')
    setAdding(false)
  }
  return (
    <div className="sidePage">
      <Panel
        title="观点时间线"
        extra={
          <Button cls="primary" onClick={() => setAdding(true)}>
            <Plus />
            添加笔记
          </Button>
        }
      >
        <div className="filters">
          <Switch options={['全部', '韭研公社', '我的笔记', '收藏']} value={source} onChange={setSource} />
          <label className="search">
            <Search />
            <input
              placeholder="搜索作者、股票、题材"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        </div>
        {focus && (
          <div className="provider">
            <b>
              {focus.name} · {focus.code}
            </b>
            <Button cls="light" onClick={() => c.go('chart', { code: focus.code })}>
              查看 K 线 <ArrowRight />
            </Button>
          </div>
        )}
        {posts.map((p) => {
          const id = p.id || p.url
          const pin = pinned.includes(id)
          const found = mentions(p.title + ' ' + p.text, c.items)
          return (
            <article key={id}>
              <div className="author">
                <div className="avatar">{p.author[0]}</div>
                <b>{p.author}</b>
                <span>
                  {p.date.slice(0, 16)} · {p.id ? '本地记录' : '韭研公社'}
                </span>
                <button
                  className={'ico ' + (pin ? 'gold' : '')}
                  title={pin ? '取消收藏' : '收藏'}
                  onClick={() => savePins(pin ? pinned.filter((k) => k !== id) : [...pinned, id])}
                >
                  <Bookmark fill={pin ? 'currentColor' : 'none'} />
                </button>
              </div>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
              <div className="tags">
                {found.map((x) => (
                  <button key={x.code} onClick={() => c.go('chart', { code: x.code })}>
                    {x.name} {x.code}
                  </button>
                ))}
              </div>
              <div className="articleFoot">
                <span>
                  {p.id ? '仅此浏览器可见' : '摘要 · ' + compact(p.seen) + ' 收录'}
                  {found.length ? '　名称匹配，需核对原意' : ''}
                </span>
                {link(p.url) && (
                  <a href={link(p.url)} rel="noopener noreferrer" target="_blank">
                    原文 <ExternalLink />
                  </a>
                )}
                {p.id && (
                  <button
                    className="ico"
                    title="删除笔记"
                    onClick={() => {
                      if (confirm('删除这条本地笔记？')) c.saveNotes(c.notes.filter((x) => x.id !== p.id))
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            </article>
          )
        })}
        {!posts.length &&
          (c.jy.busy ? (
            <Loading>正在读取公开文章…</Loading>
          ) : (
            <Empty>
              {c.latest ? '暂无符合条件的内容' : '历史回放隐藏后来收录的内容。新笔记按实际记录时间保存。'}
            </Empty>
          ))}
      </Panel>
      <div className="stack">
        <Panel
          title="关注来源"
          extra={
            <Button onClick={() => toggleAuthor(true)}>
              <Plus />
              添加作者
            </Button>
          }
        >
          {c.profiles.map((p) => (
            <div className="provider" key={p.key}>
              <div>
                <button
                  className={p.key === c.author ? 'active' : ''}
                  onClick={() => {
                    c.setAuthor(p.key)
                    setFilter('')
                    setSource('全部')
                  }}
                >
                  {p.name}
                </button>{' '}
                <a
                  title="访问原站"
                  href={'https://www.jiuyangongshe.com/u/' + p.key}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink />
                </a>
                <small>
                  韭研公社 ·{' '}
                  {p.key !== c.author
                    ? '点击切换'
                    : c.jy.data
                      ? (c.jy.data.stale ? '旧快照 · ' : '') + c.jy.data.data.length + ' 条公开摘要'
                      : c.jy.busy
                        ? '更新中'
                        : c.latest
                          ? '暂不可用'
                          : '回放已隐藏'}
                </small>
              </div>
              {p.key === c.author && (
                <Button title="刷新来源" onClick={c.refresh}>
                  <RefreshCw />
                </Button>
              )}
              {p.key !== defaultProfile.key && (
                <button
                  className="ico"
                  title="移除作者"
                  onClick={() => {
                    if (confirm('从关注列表移除此作者？')) {
                      c.saveAuthors(c.profiles.slice(1).filter((o) => o.key !== p.key))
                      if (c.author === p.key) c.setAuthor(defaultProfile.key)
                    }
                  }}
                >
                  <X />
                </button>
              )}
            </div>
          ))}
          {authorForm && (
            <Modal title="关注韭研公社作者" close={() => toggleAuthor(false)}>
              <form onSubmit={addAuthor}>
                <input required name="name" placeholder="作者名称" maxLength="40" />
                <input required name="url" placeholder="https://www.jiuyangongshe.com/u/…" type="url" />
                <p className="mini">
                  {authorError || '仅在切换到该作者时读取公开页面。无法读取的作者仍可从原站查看。'}
                </p>
                <Button cls="primary">保存并查看</Button>
              </form>
            </Modal>
          )}
          <div className="provider">
            <div>
              <a href="https://www.tgb.cn/blog/8808042" target="_blank" rel="noreferrer">
                洛飞超短笔记 <ExternalLink />
              </a>
              <small>淘股吧 · 仅原站查看</small>
            </div>
          </div>
          <p className="mini">公开摘要仅供研究。个股标签来自本地名称匹配，不表示作者看好该股。</p>
        </Panel>
        <Panel title="近期提及">
          <Mentions c={c} posts={posts} />
        </Panel>
      </div>
      {adding && (
        <Modal title="添加本地笔记" close={() => setAdding(false)}>
          <form onSubmit={add}>
            <input name="author" placeholder="作者（默认本人）" maxLength="40" />
            <input name="title" placeholder="标题" required maxLength="100" />
            <textarea
              name="text"
              placeholder="记录观点、相关股票或需要验证的条件…"
              required
              rows="6"
              maxLength="5000"
            />
            <input name="url" type="url" placeholder="原文链接（可选，HTTPS）" />
            <p className="mini">{error || '记录时间取现在，仅保存在当前浏览器。'}</p>
            <Button cls="primary">保存笔记</Button>
          </form>
        </Modal>
      )}
    </div>
  )
}
function Mentions({ c, posts }) {
  const items = useMemo(() => {
    const count = new Map()
    for (const p of posts)
      for (const x of mentions(p.title + ' ' + p.text, c.items)) count.set(x, (count.get(x) || 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1]).slice(0, 10)
  }, [posts, c.items])
  return items.length ? (
    items.map(([x, n]) => (
      <button key={x.code} className="sideRow" onClick={() => c.go('chart', { code: x.code })}>
        {x.name}
        <b>
          {n} 篇 <ChevronRight />
        </b>
      </button>
    ))
  ) : (
    <Empty>暂无可匹配的提及</Empty>
  )
}

function Validate({ c }) {
  const code =
    c.params.get('code') || c.favs.find((k) => c.lookup.has(k)) || c.ranked[0]?.code || c.items[0]?.code
  const x = c.lookup.get(code)
  const k = useData(x ? 'daily/' + code : null, c.version)
  const rows = (k.data?.rows || []).filter(([d]) => d <= c.day)
  const { scan } = c
  const result = scan.data?.rows.find((r) => r.code === code)
  const ranked = c.ranked.find((r) => r.code === code)
  const matches = c.posts.filter(
    (p) => p.text.includes(code) || (x && x.name !== '机器人' && (p.title + p.text).includes(x.name)),
  )
  const [which, setWhich] = useState('multi')
  const hits = (scan.data?.rows || [])
    .filter((x) =>
      which === 'multi' ? Object.values(x.flags).filter((v) => v === true).length > 1 : x.flags[which],
    )
    .map((x) => c.lookup.get(x.code))
    .filter(Boolean)
  if (!x)
    return (
      <Panel title="个股验证">
        <Empty>
          此股不在观察日有效股票池中。<Button onClick={() => c.modal('search')}>选择其他股票</Button>
        </Empty>
      </Panel>
    )
  return (
    <div className="sidePage">
      <div className="stack">
        <Panel
          title={
            <>
              {x.name} <small>{code}</small>
              <Fav c={c} code={code} />
            </>
          }
          extra={
            <Button onClick={() => c.modal('search')}>
              <Search />
              切换股票
            </Button>
          }
        >
          <div className="quote">
            <strong>{num(x.price, 2)}</strong>
            <b className={tone(x.pct)}>{pct(x.pct)}</b>
            <span>成交额 {num(x.amount / 1e8, 2)} 亿</span>
            <span>换手率 {x.turn == null ? '—' : num(x.turn, 2) + '%'}</span>
          </div>
          <div className="legend">
            日 K · 未复权
            <i />
            MA5
            <i style={{ background: '#ec9727' }} />
            MA10
            <i style={{ background: '#9563dc' }} />
            MA20
          </div>
          {k.busy ? (
            <Loading>读取日线…</Loading>
          ) : rows.length && rows.at(-1)[0] === c.day ? (
            <Candles rows={rows} marks={result?.marks} />
          ) : (
            <Empty retry={c.refresh}>{k.error || '观察日缺少有效日线'}</Empty>
          )}
          <p className="mini">
            滚轮缩放 · 拖拽平移 · 成交量单位万股{result ? ' · ◆ 近八日命中技术条件' : ''}
          </p>
        </Panel>
        <Panel
          title="五组公式筛选"
          extra={
            <Button disabled={scan.busy} cls="primary" onClick={c.runScan}>
              <SlidersHorizontal />
              {scan.busy ? '计算中…' : scan.data ? '重新计算' : '运行筛选'}
            </Button>
          }
        >
          {scan.busy ? (
            <Loading>按观察日计算沪深股票的 RPS 和五组公式，通常需要约半分钟，可先查看其他页面。</Loading>
          ) : scan.error ? (
            <Empty retry={c.runScan}>{scan.error}</Empty>
          ) : result ? (
            <>
              <div className="stats">
                {[20, 50, 120, 250].map((n) => (
                  <div key={n}>
                    RPS {n}
                    <strong>{num(result.ranks[n], 1)}</strong>
                  </div>
                ))}
              </div>
              {result.trend && <Strength days={scan.data.chartDays} trend={result.trend} />}
              <div className="filters">
                <select aria-label="筛选条件" value={which} onChange={(e) => setWhich(e.target.value)}>
                  {Object.entries({ multi: '多公式命中', ...formulaNames }).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <span className="mini">
                  本股 ·{' '}
                  {Object.entries(result.flags)
                    .filter(([, v]) => v)
                    .map(([k]) => formulaNames[k])
                    .join(' / ') || '无已确认命中'}
                  {Object.values(result.flags).includes(null) ? ' · 部分未判定' : ''}
                </span>
              </div>
              <StockList c={c} rows={hits} />
            </>
          ) : (
            <p className="explain">
              使用本地 StockDB 重新计算当日
              RPS、每日观察、口袋支点、月线反转、顺向火车轨与净利润断层。公式仅作形态观察。
            </p>
          )}
        </Panel>
      </div>
      <div className="stack">
        <Panel title="题材归属">
          <div className="tags">
            {[...new Set([x.industry, ...x.themes])]
              .filter((n) => [...c.industries, ...c.themes].some((g) => g.name === n))
              .slice(0, 14)
              .map((n) => (
                <button
                  key={n}
                  onClick={() => c.go('themes', { group: n, cat: n === x.industry ? '行业' : '题材' })}
                >
                  {n}
                </button>
              ))}
          </div>
          <p className="mini">当前静态分组，仅供对照</p>
        </Panel>
        <Panel title="平台与讨论" extra={<More to="hot" c={c} />}>
          {ranked ? (
            Object.entries(ranked.ranks).map(([s, n]) => (
              <div className="sideRow" key={s}>
                {sources[s]} · {s === 'ths' ? c.day.slice(5) : compact(c.feeds[s].data?.at)}
                <b>第 {n} 名</b>
              </div>
            ))
          ) : (
            <p className="mini">已加载榜单前 20 暂无记录</p>
          )}
          {matches.map((p) => (
            <button className="sideRow" key={p.id || p.url} onClick={() => c.go('posts', { q: p.title })}>
              {p.title}
              <ChevronRight />
            </button>
          ))}
        </Panel>
        <Panel title="研究工具">
          <a className="sideRow" href={full + '/reports'}>
            回测报告 <ArrowUpRight />
          </a>
          <a className="sideRow" href={full + '/research-lab'}>
            策略实验室 <ArrowUpRight />
          </a>
        </Panel>
      </div>
    </div>
  )
}
function Finder({ c, fav }) {
  const [q, setQ] = useState('')
  const rows = c.items.filter((x) =>
    fav ? c.favs.includes(x.code) : x.name.includes(q.trim()) || x.code.includes(q.trim()),
  )
  const gs = c.themes.filter((g) => q.trim() && g.name.includes(q.trim())).slice(0, 8)
  return (
    <Modal title={fav ? '我的自选' : '搜索股票或题材'} close={() => c.modal('')}>
      {!fav && (
        <>
          <label className="search find">
            <Search />
            <input
              autoFocus
              placeholder="股票简称、代码或题材"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  if (rows.length)
                    c.go('chart', {
                      code: [...rows].sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity))[0].code,
                    })
                  else if (gs.length) c.go('themes', { group: gs[0].name })
                }
              }}
            />
          </label>
          <div className="tags">
            {gs.map((g) => (
              <button key={g.name} onClick={() => c.go('themes', { group: g.name })}>
                {g.name}
              </button>
            ))}
          </div>
        </>
      )}
      {fav && !rows.length ? (
        <Empty>观察日暂无有效自选，点击股票旁的星标即可添加。</Empty>
      ) : (
        <StockList c={c} rows={rows} />
      )}
    </Modal>
  )
}

function App() {
  const [params, setParams] = useState(readURL)
  const [version, update] = useState(0)
  const [modal, setModal] = useState('')
  const [favs, saveFavs] = useStored('gl.favorites')
  const [notes, saveNotes] = useStored('gl.notes')
  const [authors, saveAuthors] = useStored('gl.authors')
  const [author, setAuthor] = useState(defaultProfile.key)
  const [thsDay, setThsDay] = useState({})
  const [scanKey, setScanKey] = useState({})
  const page = tabs.find((t) => t[0] === params.get('page')) || tabs[0]
  const dates = useData('radar/dates', version)
  const list = dates.data || []
  const day = list.includes(params.get('day')) ? params.get('day') : list.at(-1)
  const latest = !!day && list.at(-1) === day
  const index = list.indexOf(day)
  const board = useData(day ? 'radar/board?day=' + day : null, version)
  const series = useData(day ? 'radar/series?day=' + day : null, version)
  const em = useData(latest ? 'radar/em' : null, version)
  const baidu = useData(latest ? 'radar/baidu' : null, version)
  const jy = useData(latest || dates.error ? 'radar/jy?author=' + author : null, version)
  const ths = useData(day && thsDay.date === day ? 'radar/ths?day=' + day : null, thsDay.key)
  const scan = useData(day && scanKey.day === day ? 'market/screen/' + day : null, scanKey.n)
  const items = useMemo(() => stocks(board.data), [board.data])
  const lookup = useMemo(() => new Map(items.map((x) => [x.code, x])), [items])
  const industries = useMemo(() => groups(items, '行业'), [items])
  const themes = useMemo(() => groups(items, '题材'), [items])
  const ranked = useMemo(
    () => agg({ em: em.data?.data, baidu: baidu.data?.data, ths: ths.data?.data }, lookup),
    [lookup, em.data, baidu.data, ths.data],
  )
  const posts = useMemo(
    () =>
      visiblePosts(
        [...notes, ...(jy.data?.data || []).map((p) => ({ ...p, seen: jy.data.at }))],
        day,
        latest || !!dates.error,
      ).sort((a, b) => b.date.localeCompare(a.date)),
    [notes, jy.data, day, dates.error],
  )
  function navigate(next, replace = false) {
    if (replace) window.history.replaceState(null, '', '?' + next)
    else window.history.pushState(null, '', '?' + next)
    setParams(next)
    setModal('')
    if (!replace) window.scrollTo(0, 0)
  }
  function go(to, args = {}, replace = false) {
    const next = new URLSearchParams({ page: to, ...args })
    if (day && !latest) next.set('day', day)
    if (to === 'chart' && args.code) sessionStorage.setItem('gl.lastCode', args.code)
    if (to === 'chart' && !args.code) {
      const cached = sessionStorage.getItem('gl.lastCode')
      const target = lookup.has(cached)
        ? cached
        : favs.find((k) => lookup.has(k)) || ranked[0]?.code || items[0]?.code
      if (target) next.set('code', target)
    }
    navigate(next, replace)
  }
  function date(value) {
    const next = new URLSearchParams(params)
    if (value === list.at(-1)) next.delete('day')
    else next.set('day', value)
    setScanKey({})
    setThsDay({})
    navigate(next)
  }
  useEffect(() => {
    function back() {
      setParams(readURL())
      setModal('')
    }
    function key(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setModal('search')
      }
    }
    addEventListener('popstate', back)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('popstate', back)
      removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    document.title = page[1] + ' · 观澜复盘'
  }, [page])
  const refresh = () => update((x) => x + 1)
  const c = {
    profiles: [defaultProfile, ...authors],
    author,
    setAuthor,
    saveAuthors,
    params,
    day,
    date,
    latest,
    go,
    version,
    refresh,
    modal: setModal,
    board: board.data,
    series,
    history: series.data || [],
    items,
    lookup,
    industries,
    themes,
    ranked,
    feeds: { em, baidu, ths },
    loadThs: () => setThsDay({ date: day, key: Date.now() }),
    posts,
    jy,
    notes,
    saveNotes,
    favs,
    saveFavs,
    scan,
    runScan: () => setScanKey({ day, n: Date.now() }),
  }
  const Page = { market: Dashboard, themes: Themes, hot: Hot, posts: Notes, chart: Validate }[page[0]]
  return (
    <>
      <header>
        <div className="shell topbar">
          <button className="brand" onClick={() => go('market')}>
            <svg width="36" height="36" viewBox="0 0 36 36">
              <rect width="36" height="36" rx="10" fill="#315ff4" />
              <path
                d="M6 22L14 11L21 21L29 10M9 28L14 21L19 28L28 19"
                fill="none"
                stroke="white"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            观澜<span>复盘</span>
          </button>
          <nav>
            {tabs.map(([id, name, Icon]) => (
              <button key={id} aria-current={page[0] === id ? 'page' : undefined} onClick={() => go(id)}>
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button className="search" title="搜索股票 / 题材" onClick={() => setModal('search')}>
              <Search />
              <span>搜索股票 / 题材</span>
              <kbd>Ctrl K</kbd>
            </button>
            <Button onClick={() => setModal('fav')}>
              <Star />
              自选{favs.length ? ' ' + favs.length : ''}
            </Button>
            <a className="report" href={full + '/reports'} title="回测报告">
              <BookOpen />
              回测
            </a>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="title">
          <div className="row">
            <h1>{page[1]}</h1>
            <span className="status">
              <i />
              {!day ? '连接中' : latest ? '最新日线' : '历史回放'}
            </span>
            {board.data && <span className="context">沪深 A 股 · 非 ST · {num(items.length)} 只</span>}
          </div>
          <div className="row">
            <div className="dates">
              <button title="上一交易日" disabled={index < 1} onClick={() => date(list[index - 1])}>
                <ChevronLeft />
              </button>
              <label>
                <CalendarDays />
                {day || '选择日期'}
                <ChevronDown />
                <select aria-label="观察日" value={day || ''} onChange={(e) => date(e.target.value)}>
                  {[...list].reverse().map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
              <button title="下一交易日" disabled={!day || latest} onClick={() => date(list[index + 1])}>
                <ChevronRight />
              </button>
            </div>
            {day && !latest && <Button onClick={() => date(list.at(-1))}>最新</Button>}
            <Button title="刷新数据" onClick={refresh}>
              <RefreshCw className={dates.busy || board.busy ? 'rotating' : ''} />
            </Button>
          </div>
        </div>
        {(dates.error || board.error) && <Empty retry={refresh}>{dates.error || board.error}</Empty>}
        {page[0] !== 'posts' && (dates.error || board.error) ? null : !board.data && page[0] !== 'posts' ? (
          <div className="panel">
            <Loading>正在读取本机行情…</Loading>
          </div>
        ) : (
          <Page c={c} key={page[0] + day + (page[0] === 'posts' ? params.get('q') : '')} />
        )}
        <footer>
          <span>
            <Database />
            StockDB · 日线未复权 · 当前板块成分回看
          </span>
          <a href={full + '/agent'}>
            研究助手 <ArrowUpRight />
          </a>
          <a href={full + '/reports'}>
            回测报告 <ArrowUpRight />
          </a>
        </footer>
      </main>
      {modal && <Finder fav={modal === 'fav'} c={c} />}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
