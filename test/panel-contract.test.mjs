/**
 * 面板 ↔ 宿主 的接口契约回归测试。
 *
 * 背景：面板曾经显示「共 19 / 可用 19」，列表却是空的，底部提示「没有匹配的人物」。
 * 原因是客户端下拉框把「全部来源 / 全部状态」序列化成 `kind=all&status=all`，
 * 宿主却拿 `'all'` 当具体值去严格比对，19 个人物被整体过滤掉；同时面板读的是
 * `nuwa.installed / nuwa.path`，宿主只给 `found / root`，于是又显示「未检测到」。
 *
 * 这些用例锁的就是这两类「字段名对不上」的契约错误。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { filterPersonas, nuwaPublic } from '../lib/index.js'

function persona({ id, kind = 'generated', status = 'ok', name, tags = [] }) {
  return {
    id,
    kind,
    status,
    name: name ?? id,
    updatedAt: '2026-12-09T00:00:00.000Z',
    profile: { displayName: name ?? id, summary: `${name ?? id} 的简介`, tags, scenarios: [], traits: [], aliases: [], priority: 50 },
  }
}

const personas = [
  persona({ id: 'buffett-perspective', name: '沃伦·巴菲特', tags: ['投资', '商业'] }),
  persona({ id: 'munger-perspective', kind: 'bundled', name: '查理·芒格', tags: ['管理', '投资'] }),
  persona({ id: 'steve-jobs-perspective', kind: 'bundled', status: 'corrupt', name: 'Steve Jobs', tags: ['商业'] }),
]

test('面板传 kind=all&status=all 时不过滤（空列表回归）', () => {
  assert.equal(filterPersonas(personas, { kind: 'all', status: 'all', q: '' }).length, 3)
  assert.equal(filterPersonas(personas, { kind: 'all', status: 'all' }).length, 3)
})

test('all / any / * / 空串 都表示「不筛选」', () => {
  for (const value of ['all', 'any', '*', '', '   ', undefined]) {
    assert.equal(filterPersonas(personas, { kind: value, status: value }).length, 3, `kind=${value}`)
  }
})

test('具体 kind / status 仍然精确过滤', () => {
  assert.deepEqual(filterPersonas(personas, { kind: 'bundled' }).map((p) => p.id), ['munger-perspective', 'steve-jobs-perspective'])
  assert.deepEqual(filterPersonas(personas, { status: 'corrupt' }).map((p) => p.id), ['steve-jobs-perspective'])
})

test('搜索参数 q 与 query 等价（面板用 q，工具参数用 query）', () => {
  assert.deepEqual(filterPersonas(personas, { q: '芒格' }).map((p) => p.id), ['munger-perspective'])
  assert.deepEqual(filterPersonas(personas, { query: '芒格' }).map((p) => p.id), ['munger-perspective'])
  assert.deepEqual(filterPersonas(personas, { q: '投资' }).map((p) => p.id), ['buffett-perspective', 'munger-perspective'])
  assert.deepEqual(filterPersonas(personas, { q: '巴菲特', kind: 'bundled' }), [])
})

test('nuwa 信息同时给出面板字段与服务字段', () => {
  const info = nuwaPublic({ found: true, root: 'D:/x/examples', examples: { total: 15, ok: 15, corrupt: [] }, source: 'skill' })
  assert.equal(info.installed, true)
  assert.equal(info.path, 'D:/x/examples')
  assert.equal(info.examplesCount, 15)
  assert.equal(info.examplesOkCount, 15)
  assert.equal(info.found, true, '服务字段保留，工具输出还要用')
  assert.equal(info.root, 'D:/x/examples')
})

test('女娲未检测到时 installed 明确为 false', () => {
  assert.equal(nuwaPublic({ found: false, examples: undefined }).installed, false)
  assert.equal(nuwaPublic(undefined), undefined)
})