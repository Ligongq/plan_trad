'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chartData } = require('../workspace/indicators');
const bar = c => ({ o: c, h: c + .01, l: c - .01, c, volume: 100, status: 'ok' });
const range = () => Array.from({ length: 20 }, (_, i) => bar(10 + (i % 2) * .5));

test('a single swing with clustered touches and a single long wick do not establish a box', () => {
  const swing = Array.from({ length: 20 }, (_, i) => bar(i < 5 || i >= 15 ? 10 : 10.5));
  const wick = range();
  wick[7].h = 11;
  for (const window of [swing, wick]) {
    const data = [...window, bar(10.25)];
    assert.ok(chartData(data, { boxVersion: 1 })[20].box);
    assert.equal(chartData(data)[20].box, undefined);
  }
});

test('edge visits must alternate and have close support even with loose trend filters', () => {
  const values = range();
  for (const bar of values) {
    bar.o = bar.c;
    bar.c = bar.c === 10 ? 10.23 : 10.27;
  }
  assert.ok(!chartData([...values, bar(10.2)], {boxSlope: 100, boxEfficiency: 100})[20].box);
  assert.ok(chartData([...range(), bar(10.2)])[20].box);
});

test('freeze levels until a closing exit, then require a separate full window', () => {
  const wick = {...bar(10.25), h: 11};
  const data = [...range(), bar(10.25), wick, bar(10.8), ...range(), bar(10.4)];
  const series = chartData(data);
  assert.deepEqual(series[20].box, { high: 10.51, low: 9.99, since: 20 });
  assert.equal(series[21].box, series[20].box);
  assert.equal(series[21].exit, undefined);
  assert.equal(series[22].exit, '上破');
  assert.ok(series.slice(23, 43).every(r => !r.box));
  assert.equal(series[43].box.since, 43);
  for (let i = 20; i < data.length; ++i)
    assert.deepEqual(chartData(data.slice(0, i)), series.slice(0, i));
});

test('missing quote forces a new warm-up and an independent retest', () => {
  const series = chartData([...range(), bar(10.25), null, ...range(), bar(9.5)]);
  assert.ok(series[20].box);
  assert.ok(series.slice(21, 42).every(r => !r.box));
  assert.equal(series[42].box.since, 42);
  assert.equal(series[42].exit, '下破');
});
