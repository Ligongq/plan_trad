import React, { useRef, useEffect, useState } from 'react'
import * as ec from 'echarts/core.js'
import { LineChart, BarChart, CandlestickChart, TreemapChart } from 'echarts/charts.js'
import {
  TooltipComponent,
  GridComponent,
  DataZoomComponent,
  AxisPointerComponent,
  MarkAreaComponent,
  MarkLineComponent,
} from 'echarts/components.js'
import { CanvasRenderer } from 'echarts/renderers.js'
import { num, pct, histogram, formulaNames } from './model.mjs'
import { alignDays, chartData, maDays, maState, validBar } from './chart-data.mjs'
import './chart-visual.css'
ec.use([
  LineChart,
  BarChart,
  CandlestickChart,
  TreemapChart,
  TooltipComponent,
  GridComponent,
  DataZoomComponent,
  AxisPointerComponent,
  MarkAreaComponent,
  MarkLineComponent,
  CanvasRenderer,
])

const blue = '#315ff4',
  red = '#e64b54',
  green = '#05a47e',
  muted = '#79889f'
const label = { color: muted, fontSize: 11, margin: 12, hideOverlap: true }
const axis = { axisLine: { show: false }, axisTick: { show: false }, axisLabel: label }
const yAxis = {
  ...axis,
  type: 'value',
  splitNumber: 4,
  splitLine: { lineStyle: { color: '#e8edf4', type: 'dashed' } },
}
const tooltip = {
  trigger: 'axis',
  confine: true,
  renderMode: 'richText',
  borderWidth: 0,
  backgroundColor: '#16233cef',
  textStyle: { color: 'white', fontSize: 12 },
  padding: 12,
}
const fade = (color) =>
  new ec.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: color + '50' },
    { offset: 1, color: color + '02' },
  ])

function Chart({ options, click, height = 226, title, zoomKey }) {
  const el = useRef(null),
    chart = useRef(),
    action = useRef(click)
  const lastKey = useRef()
  action.current = click
  useEffect(() => {
    const instance = ec.init(el.current)
    chart.current = instance
    instance.on('click', (e) => action.current?.(e))
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(el.current)
    return () => {
      observer.disconnect()
      instance.dispose()
    }
  }, [])
  useEffect(() => {
    const prev = zoomKey && zoomKey === lastKey.current && chart.current.getOption()?.dataZoom?.[0]
    if (prev) Object.assign(options.dataZoom[0], { startValue:prev.startValue, endValue:prev.endValue })
    chart.current.setOption(options, { notMerge: true })
    lastKey.current = zoomKey
  }, [options, zoomKey])
  return <div role="img" aria-label={title} ref={el} style={{ height, minWidth: 0, width: '100%' }} />
}

export function Spark({ values, id, color }) {
  if (values.length < 2) return null
  const lo = Math.min(...values),
    hi = Math.max(...values)
  const path = values
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        (1 + (i * 106) / (values.length - 1)) +
        ',' +
        (37 - (32 * (v - lo)) / (hi - lo || 1)),
    )
    .join(' ')
  return (
    <svg className="spark" viewBox="0 0 110 46" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={color} stopOpacity=".24" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={'url(#' + id + ')'} d={path + ' L107,46 L1,46Z'} />
      <path d={path} stroke={color} strokeWidth="1.9" strokeLinejoin="round" fill="none" />
    </svg>
  )
}

export function Trend({ rows, metric, onPick }) {
  const amounts = metric === '成交额'
  const values = rows.map((x) =>
    amounts ? +(x[1] / 1e8).toFixed(1) : x[4] ? +((100 * x[2]) / x[4]).toFixed(2) : null,
  )
  const avg = values.map((v, i) =>
    i < 4 || values.slice(i - 4, i + 1).includes(null)
      ? null
      : +(values.slice(i - 4, i + 1).reduce((a, b) => a + b, 0) / 5).toFixed(2),
  )
  return (
    <Chart
      title={metric + '及五日均线'}
      click={(e) => onPick(rows[e.dataIndex][0])}
      options={{
        animationDuration: 350,
        tooltip,
        grid: { left: 5, right: 19, top: 16, bottom: 4, containLabel: true },
        xAxis: {
          ...axis,
          type: 'category',
          boundaryGap: false,
          data: rows.map((x) => x[0].slice(5)),
          axisLabel: { ...label, interval: Math.max(0, Math.floor(rows.length / 6) - 1) },
        },
        yAxis: { ...yAxis, scale: amounts, max: amounts ? undefined : 100 },
        series: [
          {
            type: 'line',
            name: metric,
            data: values,
            smooth: 0.19,
            symbol: 'circle',
            symbolSize: 7,
            showSymbol: false,
            lineStyle: { width: 2.5, color: blue },
            itemStyle: { color: blue },
            areaStyle: { color: fade(blue) },
          },
          {
            type: 'line',
            name: '5 日均线',
            data: avg,
            showSymbol: false,
            smooth: 0.18,
            lineStyle: { color: '#f5a039', width: 1.8, type: 'dashed' },
            itemStyle: { color: '#f5a039' },
          },
        ],
      }}
    />
  )
}

export const buckets = ['≤−9', '−9~−7', '−7~−5', '−5~−3', '−3~0', '平盘', '0~3', '3~5', '5~7', '7~9', '≥9']
export function Distribution({ rows, onPick }) {
  return (
    <Chart
      title="个股当日涨跌幅分布"
      height={195}
      click={(e) => onPick(e.dataIndex)}
      options={{
        tooltip: { ...tooltip, axisPointer: { type: 'shadow' } },
        grid: { left: 0, right: 0, top: 32, bottom: 4 },
        xAxis: {
          ...axis,
          type: 'category',
          data: buckets,
          axisLabel: { ...label, interval: 0, fontSize: 10, hideOverlap: true },
          axisLine: { show: true, lineStyle: { color: '#e7eaf0' } },
        },
        yAxis: { ...yAxis, show: false },
        series: [
          {
            type: 'bar',
            name: '股票数',
            barWidth: '65%',
            barMinHeight: 2,
            label: { show: true, position: 'top', color: '#41516a', fontSize: 11 },
            itemStyle: { borderRadius: [4, 4, 0, 0] },
            data: histogram(rows).map((value, i) => ({
              value,
              itemStyle: { color: i < 5 ? green : i > 5 ? red : '#a2adc1' },
            })),
          },
        ],
      }}
    />
  )
}

export function Heat({ groups, onPick }) {
  return (
    <Chart
      title="行业成交额和涨跌幅热力图"
      height={292}
      click={(e) => onPick(e.name)}
      options={{
        animation: false,
        tooltip: {
          ...tooltip,
          trigger: 'item',
          formatter: (p) =>
            p.name + '\n涨跌幅   ' + pct(p.data.pct) + '\n成交额   ' + num(p.value / 1e8, 1) + ' 亿',
        },
        series: [
          {
            type: 'treemap',
            leafDepth: 1,
            nodeClick: false,
            roam: false,
            visibleMin: 1,
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            breadcrumb: { show: false },
            label: {
              show: true,
              align: 'center',
              verticalAlign: 'middle',
              position: 'inside',
              color: '#fff',
              fontSize: 12,
              lineHeight: 19,
              formatter: (p) => p.name + '\n' + pct(p.data.pct),
            },
            itemStyle: { gapWidth: 3, borderWidth: 0, borderColor: '#fff', borderRadius: 4 },
            data: groups.map((g) => ({
              name: g.name,
              value: g.amount,
              pct: g.pct,
              itemStyle: {
                color:
                  g.pct > 0
                    ? 'hsl(355,68%,' + (73 - Math.min(4, g.pct) * 6) + '%)'
                    : 'hsl(165,57%,' + (57 - Math.min(4, -g.pct) * 6) + '%)',
              },
            })),
          },
        ],
      }}
    />
  )
}

export function Strength({ days, trend }) {
  const palette = [blue, '#ed992a', green, '#8956d3']
  return (
    <>
      <div className="legend">
        {[20, 50, 120, 250].map((period, i) => (
          <React.Fragment key={period}>
            <i style={{ background: palette[i] }} />
            RPS {period}
          </React.Fragment>
        ))}
      </div>
      <Chart
        title="四周期 RPS 历史横截面排名"
        height={200}
        options={{
          tooltip,
          grid: { top: 12, left: 34, right: 16, bottom: 32 },
          xAxis: { ...axis, type: 'category', data: days.map((x) => x.slice(5)), boundaryGap: false },
          yAxis: { ...yAxis, max: 100, min: 0 },
          series: [20, 50, 120, 250].map((n, i) => ({
            type: 'line',
            name: 'RPS ' + n,
            showSymbol: false,
            itemStyle: { color: palette[i] },
            lineStyle: { width: 1.7 },
            data: trend.map((x) => (x?.[i] == null ? null : x[i] / 10)),
          })),
        }}
      />
    </>
  )
}

const maColors = [blue, '#c57b11', '#9563dc']
const studies = {
  MACD: { lines: ['DIF', 'DEA'], text: 'MACD (12,26,9) · 柱为两倍快慢差与信号线之差，观察动量变化。连续 26 根后显示。' },
  KDJ: { lines: ['K','D','J'], text: 'KDJ (9,3,3) · 收盘在九日区间中的相对位置。J 线更敏感，可超出 0–100。' },
  RSI: { lines: ['RSI'], text: 'RSI (14) · 对上涨、下跌幅度分别做 Wilder 平滑。连续 14 个涨跌差后显示。' },
  OBV: { lines: ['OBV'], text: 'OBV（万股）· 涨日累加、跌日扣除成交量，平盘不变。以本段首日为零，不能识别资金来源。' },
}
const maClass = { 初破: 'chart-warn', 连破: 'chart-breach' }
const priceNum = n => num(n, 2)
const fixed = (n, digits = 2) => Number.isFinite(n) ? +n.toFixed(digits) : null

function frozenRanges(names, series) {
  const ranges = []
  series.forEach(({ box }, i) => {
    if (!box) return
    if (box.since === i) ranges.push([{ xAxis: names[i], yAxis: box.low }, { xAxis: names[i], yAxis: box.high }])
    else ranges.at(-1)[1].xAxis = names[i]
  })
  return ranges
}

export function Candles({ rows, marks, levels = [], sessions, code = '' }) {
  const [study, setStudy] = useState('')
  const [boxOn, setBoxOn] = useState(true)
  const [span, setSpan] = useState(72)
  const [reset, setReset] = useState(0)
  const aligned = alignDays(rows, sessions)
  const names = aligned.map(([d]) => d), values = aligned.map(([, bar]) => bar)
  const len = names.length
  const series = chartData(values)
  const last = series.at(-1)
  if (!last) return null
  const prices = levels.filter(l => Number.isFinite(l.value) && l.value > 0)
  const price = values.map(b => validBar(b) ? [b.o, b.c, b.l, b.h] : '-')
  const grids = [
    { left: 55, right: 15, top: 14, height: 270 },
    { left: 55, right: 15, top: 305, height: 63 },
  ]
  if (study) grids.push({ left: 55, right: 15, top: 393, height: 88 })
  const axes = grids.map((_, i) => i)
  function line(name, color, grid = 0) {
    return {
      type: 'line', name, xAxisIndex: grid, yAxisIndex: grid, showSymbol: false, smooth: false,
      lineStyle: { width: 1.4, color }, itemStyle: { color },
      data: series.map(v => fixed(v[name], 4)),
    }
  }
  const extra = study ? studies[study].lines.map((n, i) => line(n, maColors[i], 2)) : []
  if (study === 'MACD') {
    extra.push({
      type: 'bar', name: 'MACD', xAxisIndex: 2, yAxisIndex: 2,
      data: series.map(v => ({ value: fixed(v.MACD, 4), itemStyle: { color: v.MACD >= 0 ? red : green }})),
    })
  }
  const options = {
    animation: false,
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    tooltip: {
      ...tooltip, axisPointer: { type: 'cross' },
      formatter(params) {
        const i = params[0]?.dataIndex
        if (i == null) return ''
        const bar = values[i], row = series[i]
        if (!validBar(bar)) return names[i] + '  ' + (bar?.status || '缺行情')
        const out = [names[i],
          '开 ' + priceNum(bar.o) + '    高 ' + priceNum(bar.h) + '    低 ' + priceNum(bar.l) + '    收 ' + priceNum(bar.c),
          '成交量 ' + priceNum(bar.volume / 1e4) + ' 万股    换手 ' + (bar.turnover == null ? '—' : priceNum(bar.turnover) + '%'),
          maDays.map(n => 'MA' + n + ' ' + priceNum(row['MA' + n])).join('   ')]
        if (boxOn && row.box) out.push('箱体 ' + priceNum(row.box.low) + ' – ' + priceNum(row.box.high) + '  ' + (row.exit || ''))
        if (study) out.push(extra.map(l => l.name + ' ' + num(row[l.name], study === 'MACD' ? 4 : 2)).join('   '))
        if (marks?.[names[i]]?.length) out.push('◆ ' + marks[names[i]].map(k => formulaNames[k] || k).join('、'))
        return out.join('\n')
      },
    },
    grid: grids,
    xAxis: axes.map(i => ({ ...axis, type: 'category', boundaryGap: true, gridIndex: i, data: names,
      axisLabel: i === axes.at(-1) ? { ...label, interval: 'auto', formatter: v => v.slice(5) } : {show: false} })),
    yAxis: axes.map(i => ({
      ...yAxis, gridIndex: i, scale: i !== 1, splitNumber: i ? 2 : 4,
      ...(i === 2 && study === 'RSI' ? { min: 0, max: 100 } : {}),
      axisLabel: { ...label, formatter: v => Math.abs(v) >= 10000 ? +(v / 10000).toFixed(2) + '万' : v },
    })),
    dataZoom: [
      { type: 'inside', xAxisIndex: axes, startValue: Math.max(0,len-span), endValue: len-1,
        zoomOnMouseWheel: true, moveOnMouseMove: true, moveOnMouseWheel: false,
        minValueSpan: Math.min(9, len-1), preventDefaultMouseMove: true },
      { type: 'slider', height: 17, bottom: 6, xAxisIndex: axes, brushSelect: false },
    ],
    series: [
      {
        type: 'candlestick', name: '日 K', data: price,
        itemStyle: { color: red, color0: green, borderColor: red, borderColor0: green },
        markArea: boxOn ? { silent:true, itemStyle:{ color:'#387bf611', borderColor:'#6b96cf', borderType:'dashed', borderWidth:1 },
          data:frozenRanges(names,series) } : undefined,
        markLine: {
          silent: true, symbol: 'none', precision: 3,
          data: prices.map(({name,value,color}) => ({
            name, yAxis:value, lineStyle: { color: color || blue, type:'dashed', width:1.4 },
            label: { formatter: name + ' ' + priceNum(value), color: color || blue, position:'insideStartTop', fontSize:11 },
          })),
        },
      },
      ...maDays.map((n, i) => line('MA' + n, maColors[i])),
      {
        type:'line', name:'公式命中', lineStyle:{opacity:0}, symbol:'diamond', symbolSize:10,
        itemStyle:{color:blue}, data:values.map((v,i)=>validBar(v) && marks?.[names[i]]?.length ? v.l : null),
      },
      {
        type:'bar',name:'成交量（万股）',xAxisIndex:1,yAxisIndex:1,
        data:values.map(x => ({ value:validBar(x)?fixed(x.volume/1e4):null, itemStyle:{ color:x.c>=x.o?red:green } })),
      },
      ...extra,
    ],
  }
  return (
    <>
      <div className="chart-controls">
        <div className="chart-options" role="group" aria-label="日线图层">
          <button aria-pressed={boxOn} onClick={()=>setBoxOn(!boxOn)}>横盘箱体</button>
          {Object.keys(studies).map(n => (
            <button key={n} title={studies[n].text} aria-pressed={study===n} onClick={()=>setStudy(study===n?'':n)}>{n}</button>
          ))}
        </div>
        <div className="chart-options chart-preset" role="group" aria-label="重置可见交易日">
          {[30,72,120,Infinity].map(n => <button key={n} onClick={()=>{setSpan(n);setReset(v=>v+1)}}>{Number.isFinite(n)?n+'日':'全部'}</button>)}
        </div>
      </div>
      <div className="chart-states">
        <span>未复权 · {names.at(-1).slice(5)}</span>
        {maDays.map((n,i) => {
          const state=maState(series,len-1,n)
          return <span key={n}><b style={{color:maColors[i]}}>MA{n} {priceNum(last['MA'+n])}</b><em className={maClass[state]}>{state}</em></span>
        })}
        {boxOn && <span>{last.box?'箱体 '+priceNum(last.box.low)+'–'+priceNum(last.box.high)+' '+(last.exit||''):'暂无横盘箱体'}</span>}
        {prices.map(({ name, value, color },i)=><span key={i} style={{color}}>{name} {priceNum(value)}</span>)}
      </div>
      <Chart title="日 K、均线、成交量（万股）及可选技术指标" height={study?545:432}
        options={options} zoomKey={[code,names[0],names.at(-1),len,reset].join('/')} />
      {study && <div className="chart-states">
        {extra.map((l,i)=><b key={l.name} style={{color:l.name==='MACD'?(last.MACD>=0?red:green):maColors[i]}}>{l.name} {num(last[l.name],study==='MACD'?4:2)}{study==='OBV'?' 万股':''}</b>)}
        <span>{studies[study].text}</span>
      </div>}
      <details className="chart-guide">
        <summary>成交量（万股） · 滚轮缩放、拖拽平移 · 箱体与破位口径</summary>
        <p>只看前 20 根连续日线。高低差不超过最低价的 18%，首尾收盘差不超过累计绝对变动的 40%，且拟合趋势位移不超过区间高度的一半。达标后固定上下沿，收盘出界当天结束。均线「初破」为收盘从线上转到线下，「连破」为连续两次收在各自均线下。缺口重算，提示仅作日线复盘。</p>
      </details>
    </>
  )
}

