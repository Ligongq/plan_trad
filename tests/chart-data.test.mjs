import test from 'node:test'
import assert from 'node:assert/strict'
import { alignDays, chartData, maState, validBar } from '../integration/radar/chart-data.mjs'

const bar = (c) => ({ o:c, h:c+0.1, l:c-0.1, c, volume:10000, status:'ok' })
const sample = (n, value) => Array.from({length:n}, (_,i) => bar(value(i)))

test('箱体排除缓升与缓跌，确认后冻结直到收盘突破，不重画历史', () => {
  for (const slope of [0.02,-0.02]) {
    assert.ok(chartData(sample(50, i=>10+slope*i)).every(v=>!v.box))
  }
  const bars = sample(21,i=>10+(i%2)*0.3)
  const initial = chartData(bars)
  assert.equal(initial[19].box, undefined)
  assert.equal(initial[20].box.since, 20)
  const out = chartData([...bars,{...bar(10),h:10.8},bar(10.75)])
  assert.deepEqual(out.slice(0,21),initial)
  assert.equal(out[21].exit,undefined)
  assert.deepEqual(out[22].box,initial[20].box)
  assert.equal(out[22].exit,'上破')
  assert.equal(chartData([...bars,bar(9.8)]).at(-1).exit,'下破')
})

test('均线与初破、连破，RSI、OBV、KDJ、MACD 独立校验', () => {
  const out = chartData([...sample(30,i=>10+i),bar(14),bar(14)])
  assert.equal(out[29].MA5,37)
  assert.equal(out[29].MA10,34.5)
  assert.equal(out[29].MA20,29.5)
  for (const n of [5,10,20]) assert.deepEqual([29,30,31].map(i=>maState(out,i,n)),['线上','初破','连破'])
  assert.equal(out[13].RSI,undefined)
  assert.equal(out[14].RSI,100)
  assert.equal(out[29].OBV,29)
  assert.equal(out[31].OBV,28)
  assert.equal(out[7].K,undefined)
  assert.ok(Math.abs(out[8].K-(100+100*8.1/8.2)/3)<1e-9)
  assert.equal(out[24].MACD,undefined)
  const ema = (n,i)=>10+i-(n-1)/2*(1-((n-1)/(n+1))**i)
  const diff = i=>ema(12,i)-ema(26,i)
  const sig = Array.from({length:30},(_,i)=>diff(i)*0.2*(0.8**(29-i))).reduce((a,b)=>a+b)
  assert.ok(Math.abs(out[29].MACD-2*(diff(29)-sig))<1e-9)
})

test('已知缺口隔离，重启指标，未使用回放截止日之后的交易日', () => {
  const src = sample(40, i=>10+i).map((v,i)=>[String(i+10),v])
  const dates = [...src.map(([d])=>d),'50']
  const aligned = alignDays(src.filter(([d])=>d!=='40'),dates)
  assert.equal(aligned.length,40)
  const out = chartData(aligned.map(([,v])=>v))
  assert.deepEqual(out[30],{})
  assert.equal(out[31].OBV,0)
  assert.equal(out[39].MA10,undefined)
  assert.equal(out[39].MACD,undefined)
  assert.equal(maState(out,39,20),'待补')
  assert.equal(validBar({...bar(12),volume:0}),false)
  assert.equal(validBar({...bar(12),h:11}),false)
})

test('平价不计算零分母，成交量累计保持零', () => {
  const out = chartData(sample(40,()=>12).map(b=>({...b,h:12,l:12}))).at(-1)
  assert.equal(out.K,undefined)
  assert.equal(out.RSI,undefined)
  assert.equal(out.OBV,0)
  assert.equal(out.box,undefined)
})

