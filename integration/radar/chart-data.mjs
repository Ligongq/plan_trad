// Rolling observations on raw bars. Gaps restart every stateful indicator.
export function alignDays(rows, sessions) {
  if (!rows.length || !Array.isArray(sessions) || !sessions.length) return rows
  const byDate = new Map(rows)
  const dates = new Set(rows.map(([d]) => d))
  for (const day of sessions) {
    if (day >= rows[0][0] && day <= rows.at(-1)[0]) dates.add(day)
  }
  return [...dates].sort().map(day => [day, byDate.get(day) || { status: '缺行情' }])
}

export function validBar(b) {
  return b?.status === 'ok' &&
    [b.o, b.h, b.l, b.c, b.volume].every(v => Number.isFinite(v) && v > 0) &&
    b.h >= Math.max(b.o, b.c) && b.l <= Math.min(b.o, b.c)
}

function bounds(series) {
  return {
    high: Math.max(...series.map(b => b.h)),
    low: Math.min(...series.map(b => b.l)),
  }
}

// Recognise a flat range only after 20 completed bars. Suppress directional moves
// even if a slow trend remains within the width cap. Freeze each level until exit.
function rangeAt(bars) {
  const { high, low } = bounds(bars)
  const width = high - low
  if (width <= 0 || width > low * 0.18) return null
  let distance = 0, slopeNum = 0, slopeDen = 0
  for (let i = 0; i < bars.length; i++) {
    if (i) distance += Math.abs(bars[i].c - bars[i - 1].c)
    const dx = i - (bars.length - 1) / 2
    slopeNum += dx * bars[i].c
    slopeDen += dx ** 2
  }
  if (!distance || Math.abs(bars.at(-1).c - bars[0].c) > 0.4 * distance ||
      Math.abs(slopeNum / slopeDen) * (bars.length - 1) > 0.5 * width) return null
  return { high, low }
}

export const maDays = [5, 10, 20]
export function maState(series, i, n) {
  const avg = series[i]?.['MA' + n], prev = series[i - 1], before = prev?.['MA' + n]
  if (!Number.isFinite(avg)) return '待补'
  if (series[i].c + 1e-9 >= avg) return '线上'
  if (before == null) return '线下'
  return prev.c + 1e-9 < before ? '连破' : '初破'
}

export function chartData(values) {
  let streak = 0, box = null, fast, slow, dea, k, d, gains, losses, obv
  return values.map((b, i) => {
    if (!validBar(b)) {
      streak = 0
      box = null
      return {}
    }
    const out = { c: b.c }
    const delta = streak ? b.c - values[i - 1].c : 0
    if (streak >= 20) {
      if (!box) {
        const range = rangeAt(values.slice(i - 20, i))
        if (range) box = { ...range, since: i }
      }
      if (box) {
        out.box = box
        if (b.c > box.high || b.c < box.low) {
          out.exit = b.c > box.high ? '上破' : '下破'
          box = null
        }
      }
    }
    if (!streak) {
      fast = slow = b.c
      dea = gains = losses = obv = 0
      k = d = 50
    }
    streak++
    for (const n of maDays) {
      if (streak >= n) out['MA' + n] = values.slice(i + 1 - n, i + 1).reduce((s, x) => s + x.c, 0) / n
    }
    fast += (b.c - fast) * 2 / 13
    slow += (b.c - slow) * 2 / 27
    const diff = fast - slow
    dea += (diff - dea) * 2 / 10
    if (streak >= 26) Object.assign(out, { DIF: diff, DEA: dea, MACD: 2 * (diff - dea) })
    if (streak >= 9) {
      const { high, low } = bounds(values.slice(i - 8, i + 1))
      if (high > low) {
        const rsv = 100 * (b.c - low) / (high - low)
        k = (2 * k + rsv) / 3
        d = (2 * d + k) / 3
        Object.assign(out, { K: k, D: d, J: 3 * k - 2 * d })
      } else k = d = 50
    }
    if (streak > 1) {
      const n = Math.min(14, streak - 1)
      gains += (Math.max(delta, 0) - gains) / n
      losses += (Math.max(-delta, 0) - losses) / n
      if (n === 14 && gains + losses > 0) out.RSI = 100 * gains / (gains + losses)
      obv += Math.sign(delta) * b.volume / 1e4
    }
    out.OBV = obv
    return out
  })
}
