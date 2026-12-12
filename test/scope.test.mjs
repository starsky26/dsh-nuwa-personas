/**
 * 会话档语义：所有会话共用同一档存储，但**每个会话各管各的**。
 *
 * 记在注册表里的入口只有一个（`sessionPersonas[sessionId]`），
 * 这里的用例锁住三件事：新会话一定是「没设置」、显式关掉不是「没设置」、
 * 选过的人失效后不能静默退化成「没人演」。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { normalizeScoped, resolveSessionChoice, SESSION_SCOPE } from '../lib/scope.js'

const usable = (id) => id !== 'gone-persona'

test('范围只剩会话一档，标签随之前移', () => {
  assert.equal(SESSION_SCOPE, 'session')
})

test('normalizeScoped：旧字符串 / 对象 / 明确关闭 三种形状都认得', () => {
  // v2 之前是裸字符串，读到也不能报错，当作「选了这个人，时间未知」
  assert.deepEqual(normalizeScoped('buffett'), { id: 'buffett' })
  assert.deepEqual(normalizeScoped({ id: 'feynman', at: '2026-01-01T00:00:00.000Z', reason: '问物理' }), {
    id: 'feynman',
    at: '2026-01-01T00:00:00.000Z',
    reason: '问物理',
  })
  const off = normalizeScoped({ id: null })
  assert.equal(off.id, null)
})

test('normalizeScoped：坏形状一律当「没设置」，不猜 id', () => {
  assert.equal(normalizeScoped(undefined), undefined)
  assert.equal(normalizeScoped(null), undefined)
  assert.equal(normalizeScoped({}), undefined)
  assert.equal(normalizeScoped({ id: 42 }), undefined)
  assert.equal(normalizeScoped(''), undefined)
  assert.equal(normalizeScoped([]), undefined)
})

test('新会话没有任何记录 → set=false，绝不从别处继承', () => {
  const choice = resolveSessionChoice(undefined, { usable })
  assert.deepEqual(choice, { id: null, set: false, off: false, unavailable: null })
})

test('显式关掉（id=null）是终止符，不是「没设置」', () => {
  const choice = resolveSessionChoice({ id: null }, { usable })
  assert.equal(choice.set, true)
  assert.equal(choice.off, true)
  assert.equal(choice.id, null)
})

test('选过的人还在 → 直接生效', () => {
  const choice = resolveSessionChoice({ id: 'buffett' }, { usable })
  assert.equal(choice.id, 'buffett')
  assert.equal(choice.set, true)
  assert.equal(choice.off, false)
  assert.equal(choice.unavailable, null)
})

test('选过的人被归档 / SKILL 被删 → 报出 unavailable，不静默退化成没人设', () => {
  const choice = resolveSessionChoice({ id: 'gone-persona' }, { usable })
  assert.equal(choice.id, null)
  assert.equal(choice.set, true)
  assert.equal(choice.unavailable, 'gone-persona')
})
