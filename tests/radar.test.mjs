import test from 'node:test'
import assert from 'node:assert/strict'
import { agg, groups, histogram, mentions, visiblePosts, link, stocks } from '../integration/radar/model.mjs'

const items = stocks({
  rows: [
    ['000001', '甲公司', 20, 3, 100, 2, '电子', ['芯片', '芯片', '沪股通']],
    ['000002', '乙公司', 12, -5, 200, 1, '电子', ['芯片']],
    ['000003', '丙公司', 11, 2, 300, 3, '电子', ['芯片']],
    ['000004', '机器人', 10, null, 400, 4, '电子', ['芯片']],
  ],
})
test('aggregate once per source, omit out-of-universe and rank >20', () => {
  const data = agg(
    {
      em: [
        ['000001', 1],
        ['000001', 2],
        ['000002', 4],
        ['000003', 21],
      ],
      baidu: [
        ['000002', 3],
        ['other', 1],
      ],
    },
    new Map(items.map((x) => [x.code, x])),
  )
  assert.deepEqual(
    data.map((x) => [x.code, x.count]),
    [
      ['000002', 2],
      ['000001', 1],
    ],
  )
})
test('theme deduplication, coverage and breadth', () => {
  const [g] = groups(items, '题材')
  assert.equal(g.amount, 1000)
  assert.equal(g.n, 3)
  assert.equal(g.up, 2)
  assert.equal(g.pct, 0)
  assert.equal(g.items.length, 4)
})
test('histogram boundaries and missing prices', () => {
  assert.deepEqual(
    histogram([null, -10, -7, -5, -3, -0.1, 0, 1, 3, 5, 7, 9].map((pct) => ({ pct }))),
    Array(11).fill(1),
  )
})
test('distinguish generic robotics mention, reject non-https source', () => {
  assert.deepEqual(mentions('机器人行业，甲公司', items), [items[0]])
  assert.equal(mentions('000004', items)[0].name, '机器人')
  assert.equal(link('javascript:alert(1)'), '')
})
test('replay hides a post collected after publication', () => {
  const p = { date: '2026-12-25 16:12', seen: '2026-12-27 07:16' }
  assert.deepEqual(visiblePosts([p], '2026-12-25', false), [])
  assert.deepEqual(visiblePosts([p], '2026-12-27', false), [p])
})
