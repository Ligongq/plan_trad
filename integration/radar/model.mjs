export const formulaNames = {
  daily: '每日观察',
  pocket: '口袋支点',
  reversal: '月线反转',
  train: '顺向火车轨',
  gap: '净利润断层',
}
export const sources = { em: '东方财富', baidu: '百度热搜', ths: '同花顺' }
export const num = (v, digits = 0) =>
  v == null
    ? '—'
    : v.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const pct = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + num(v, 2) + '%')
export const tone = (v) => (v > 0 ? 'gain' : v < 0 ? 'loss' : 'muted')
export const fields = ['code', 'name', 'price', 'pct', 'amount', 'turn', 'industry', 'themes']
export function stocks(board) {
  return (board?.rows || []).map((row) => Object.fromEntries(fields.map((k, i) => [k, row[i]])))
}
export function groups(rows, category) {
  const result = new Map()
  for (const x of rows) {
    const labels = category === '行业' ? [x.industry] : x.themes
    for (const name of new Set(labels)) {
      if (
        !name ||
        /融资融券|沪股通|深股通|MSCI|富时|标普|^昨日|^上证|^中证|^深证|同花顺|^沪深300|^\d{4}/i.test(name)
      )
        continue
      if (!result.has(name)) result.set(name, { name, items: [], amount: 0, n: 0, up: 0, total: 0 })
      const g = result.get(name)
      g.items.push(x)
      g.amount += x.amount
      if (x.pct != null) {
        g.total += x.pct
        g.n++
        if (x.pct > 0) g.up++
      }
    }
  }
  return [...result.values()]
    .filter((g) => g.n >= 3)
    .map((g) => ({ ...g, pct: g.total / g.n, breadth: (g.up / g.n) * 100 }))
}
export function agg(feeds, lookup) {
  const byCode = new Map()
  for (const [source, list] of Object.entries(feeds)) {
    for (const [code, rank] of list || []) {
      const x = lookup.get(code)
      if (!x || rank > 20) continue
      if (!byCode.has(code)) byCode.set(code, { ...x, ranks: {}, score: 0, count: 0 })
      const r = byCode.get(code)
      if (r.ranks[source]) continue
      r.ranks[source] = rank
      r.score += 1 / rank
      r.count++
    }
  }
  return [...byCode.values()].sort(
    (a, b) => b.count - a.count || b.score - a.score || a.code.localeCompare(b.code),
  )
}
export function histogram(rows) {
  const bins = Array(11).fill(0)
  for (const x of rows) {
    if (x.pct == null) continue
    const n = Math.abs(x.pct)
    bins[5 + Math.sign(x.pct) * (n >= 9 ? 5 : n >= 7 ? 4 : n >= 5 ? 3 : n >= 3 ? 2 : 1)]++
  }
  return bins
}
export function mentions(text, items) {
  return items.filter(
    (x) => text.includes(x.code) || (x.name.length > 1 && x.name !== '机器人' && text.includes(x.name)),
  )
}
export function visiblePosts(posts, day, latest) {
  return posts.filter((p) => latest || (p.date.slice(0, 10) <= day && p.seen && p.seen.slice(0, 10) <= day))
}
export function link(url) {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href
  } catch {}
  return ''
}
