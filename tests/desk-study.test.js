const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm');
const CandleStudies = require('../workspace/indicators');
const src = fs.readFileSync(__dirname + '/../integration/desk_study.js', 'utf8');
const {
  deskTrial,
  deskObserve,
  deskDefaults: p,
  deskValid,
} = vm.runInNewContext(src + '\n;({deskTrial,deskObserve,deskDefaults,deskValid})', { CandleStudies });
const day = (c, volume = 100) => ({ o: c, h: c + 0.01, l: c - 0.01, c, volume, status: 'ok' });
test('短窗候选和长窗严格突破，历史不足不统计', () => {
  const a = Array.from({ length: 20 }, () => day(10));
  a[2] = day(10.5);
  assert.equal(deskObserve([...a, day(10.5)], p).startup, '短窗候选');
  assert.equal(deskObserve([...a, day(10.51)], p).startup, '长窗突破');
  assert.equal(deskObserve([...a.slice(1), day(11)], p).startup, '待补');
  assert.equal(deskValid({ ...p, shortDays: 20 }), false);
  assert.equal(deskValid({ ...p, warm: 1.5 }), false);
});
test('量比基期不含今日，预警、均线和缺口隔离', () => {
  const a = Array.from({ length: 23 }, () => day(10));
  a[19] = day(10, 300);
  const bar = { ...day(9, 150), o: 10, h: 10.2 };
  assert.equal(deskObserve([...a, bar], { ...p, volumeDays: 3 }).pressure, true);
  assert.equal(deskObserve([...a, bar], p).pressure, false);
  assert.equal(deskObserve([...a, bar], p).maState, '初破');
  assert.equal(deskObserve([...a, bar, bar], p).maState, '连续线下');
  assert.equal(deskObserve([...a, null, bar], p).pressure, null);
});
test('趋势过滤和参数试算不重绘', () => {
  const a = Array.from({ length: 50 }, (_, i) => day(10 + i * 0.02));
  assert.ok(CandleStudies.chartData(a).every((x) => !x.box));
  const b = Array.from({ length: 30 }, (_, i) => day(10 + (i % 2) * 0.5));
  assert.ok(CandleStudies.chartData(b)[20].box);
  assert.ok(!CandleStudies.chartData(b, { boxWidth: 2 })[20].box);
  assert.deepEqual(deskTrial([...b, day(12)], p).slice(0, b.length), deskTrial(b, p));
  for (const k of ['MACD', 'J', 'RSI', 'OBV'])
    assert.ok(Number.isFinite(CandleStudies.chartData(b).at(-1)[k]));
});
test('连续弱收独立于放量，不能跳过缺失日', () => {
  const bars = [10, 10, 10, 9, 8, 7].map((c) => ({ ...day(c), l: c }));
  const result = deskObserve(bars, p);
  assert.equal(result.sliding, true);
  assert.equal(result.pressure, false);
  assert.equal(result.ratio, 1);
  assert.equal(deskObserve(bars, { ...p, weakDays: 4 }).sliding, false);
  bars[3] = null;
  assert.equal(deskObserve(bars, p).sliding, null);
});

test('短窗转长窗只升级一次，连续突破沿用首日，非连续重新计数',()=>{
  const bars=[...Array(20).fill(10),10.5,11.5,12.5,12.4,13.5].map((c,i)=>({...day(c),date:'d'+i}));
  bars[7]={...day(11),date:'d7'};
  const out=deskTrial(bars,p);
  assert.equal(out[20].startup,'短窗候选');
  assert.deepEqual(Array.from(out.slice(20),x=>x.stage),['首次','升级','延续',null,'首次']);
  assert.deepEqual(Array.from(out.slice(20),x=>x.start),['d20','d20','d20',null,'d24']);
  assert.deepEqual(deskTrial(bars.slice(0,21),p),out.slice(0,21));
  assert.equal('stage' in deskTrial(bars,{...p,boxVersion:1})[20],false);
});
