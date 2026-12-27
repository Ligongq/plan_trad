"use strict";
const CandleStudies = (() => {
  function validBar(b) {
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

  // One swing can spend several sessions at the same edge. Count only
  // alternating visits, and require the close to support each intraday test.
  function repeatedEdges(bars, low, width) {
    let edge = 0, visits = 0
    for (const b of bars) {
      const close = (b.c - low) / width
      const next = close >= .6 - 1e-9 && b.h >= low + .8 * width - 1e-9 ? 1
        : close <= .4 + 1e-9 && b.l <= low + .2 * width + 1e-9 ? -1 : 0
      if (next && next !== edge) {
        edge = next
        visits++
      }
    }
    return visits >= 4
  }

  // Only use completed bars preceding the observation. Suppress directional moves
  // even if a slow trend remains within the width cap. Freeze each level until exit.
  function rangeAt(bars, config) {
    const { high, low } = bounds(bars)
    const width = high - low
    if (width <= 0 || width > low * config.boxWidth / 100 + 1e-9) return null
    let distance = 0, slopeNum = 0, slopeDen = 0
    for (let i = 0; i < bars.length; i++) {
      if (i) distance += Math.abs(bars[i].c - bars[i - 1].c)
      const dx = i - (bars.length - 1) / 2
      slopeNum += dx * bars[i].c
      slopeDen += dx ** 2
    }
    if (!distance || Math.abs(bars.at(-1).c - bars[0].c) > config.boxEfficiency / 100 * distance + 1e-9 ||
        Math.abs(slopeNum / slopeDen) * (bars.length - 1) > config.boxSlope / 100 * width + 1e-9) return null
    if (config.boxVersion !== 1 && !repeatedEdges(bars, low, width)) return null
    return { high, low }
  }

  function settings(params = {}) {
    const valid = (value, fallback, min, max) =>
      Number.isFinite(+value) && +value >= min && +value <= max ? +value : fallback
    return {
      boxVersion: params.boxVersion === 1 ? 1 : 2,
      boxDays: Math.round(valid(params.boxDays, 20, 2, 260)),
      boxWidth: valid(params.boxWidth, 18, 0, 1000),
      boxEfficiency: valid(params.boxEfficiency, 40, 0, 100),
      boxSlope: valid(params.boxSlope, 50, 0, 1000),
    }
  }

  // Indicators are causal; a missing session restarts the warm-up.
  function chartData(values, params) {
    const config = settings(params)
    const nDays = config.boxDays
    let streak = 0, box = null, nextBox = nDays, fast, slow, dea, k, d, gains, losses, obv
    return values.map((b, i) => {
      if (!validBar(b)) {
        streak = 0
        box = null
        return {}
      }
      const out = { c: b.c }
      const delta = streak ? b.c - values[i - 1].c : 0
      if (streak >= nDays && i >= nextBox) {
        if (!box) {
          const range = rangeAt(values.slice(i - nDays, i), config)
          if (range) box = { ...range, since: i }
        }
        if (box) {
          out.box = box
          if (b.c > box.high || b.c < box.low) {
            out.exit = b.c > box.high ? '上破' : '下破'
            // Do not recycle the broken structure into a shifted range.
            // The breakout session belongs to the old box, not the new one.
            if (config.boxVersion !== 1) nextBox = i + 1 + nDays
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

  const panels = {
    macd: { title: "MACD 12/26/9", lines: ["DIF", "DEA"], hint: "快慢均线之差与信号线，柱值为 2 × (DIF − DEA)，连续 26 日起显示。" },
    kdj: { title: "KDJ 9/3/3", lines: ["K", "D", "J"], hint: "收盘在 9 日高低区间中的相对位置，J 可能超出 0 到 100。" },
    rsi: { title: "RSI 14", lines: ["RSI"], hint: "近 14 个涨跌差的上涨幅度占比，用 Wilder 方法平滑。无波动时留空。" },
    obv: { title: "OBV / 万股", lines: ["OBV"], hint: "本段首日为零，涨日加量，跌日减量，平盘不变。不能据此认定资金流入。" }
  }
  return { settings, chartData, panels, validBar }
})()
if (typeof module !== "undefined") module.exports = CandleStudies;

