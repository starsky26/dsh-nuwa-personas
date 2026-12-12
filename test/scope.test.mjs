/**
 * 三档范围（会话 / 工作区 / 全局）的回归测试。
 * 这里守两条底线：档位优先级不能被悄悄改掉；「不启用人设」必须真的挡住回落。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_CONFIG, normalizeConfig } from '../lib/index.js'
import { clearWorkspacePersona, defaultState, setWorkspacePersona } from '../lib/registry.js'
import { describeTiers, normalizeScoped, resolveScoped, SCOPE_LABEL, SCOPE_ORDER } from '../lib/scope.js'

const USABLE = new Set(['feynman', 'buffett', 'zhang-san'])
const usable = (id) => USABLE.has(id)

test('档位顺序：会话 > 工作区 > 全局', () => {
  assert.deepEqual(SCOPE_ORDER, ['session', 'workspace', 'global'])
  assert.equal(SCOPE_LABEL.session, '会话')
  assert.equal(SCOPE_LABEL.workspace, '工作区')
  assert.equal(SCOPE_LABEL.global, '全局')
})

test('三档都有值时取最具体的那一档', () => {
  const resolved = resolveScoped(
    {
      session: { id: 'zhang-san', at: 't1' },
      workspace: { id: 'buffett', at: 't2' },
      global: { id: 'feynman', at: 't3' },
    },
    { usable },
  )
  assert.equal(resolved.id, 'zhang-san')
  assert.equal(resolved.scope, 'session')
  assert.equal(resolved.off, false)
  assert.deepEqual(resolved.skipped, [])
})

test('只填了工作区档时，会话档不挡路，直接落到工作区', () => {
  const resolved = resolveScoped({ session: undefined, workspace: { id: 'buffett' }, global: { id: 'feynman' } }, { usable })
  assert.equal(resolved.id, 'buffett')
  assert.equal(resolved.scope, 'workspace')
})

test('「不启用人设」是终止符：会话档写 null 时不回落到工作区/全局', () => {
  const resolved = resolveScoped(
    {
      session: { id: null, reason: '用户手动关掉' },
      workspace: { id: 'buffett' },
      global: { id: 'feynman' },
    },
    { usable },
  )
  assert.equal(resolved.id, null)
  assert.equal(resolved.off, true)
  assert.equal(resolved.scope, 'session')
})

test('人物被删/改名后临时回落，并明确记下跳过了哪一档（不改注册表）', () => {
  const state = {
    session: { id: 'gone-persona' },
    workspace: { id: 'buffett' },
    global: undefined,
  }
  const resolved = resolveScoped(state, { usable })
  assert.equal(resolved.id, 'buffett')
  assert.equal(resolved.scope, 'workspace')
  assert.equal(resolved.skipped.length, 1)
  assert.equal(resolved.skipped[0].scope, 'session')
  assert.equal(resolved.skipped[0].id, 'gone-persona')
  // 关键：注册表里那一档还是原样，用户修好后不用重新选。
  assert.equal(state.session.id, 'gone-persona')
})

test('三档都没填 / 都不可用 → 无人物可用（off 为 false，不是「关闭」）', () => {
  const empty = resolveScoped({}, { usable })
  assert.equal(empty.id, null)
  assert.equal(empty.off, false)

  const allGone = resolveScoped({ session: { id: 'x1' }, workspace: { id: 'x2' }, global: { id: 'x3' } }, { usable })
  assert.equal(allGone.id, null)
  assert.equal(allGone.off, false)
  assert.equal(allGone.skipped.length, 3)

  const allOff = resolveScoped({ session: { id: null }, workspace: { id: null }, global: { id: null } }, { usable })
  assert.equal(allOff.id, null)
  assert.equal(allOff.off, true)
})

test('normalizeScoped 认字符串 / 对象 / 空值，脏数据不炸', () => {
  assert.deepEqual(normalizeScoped({ id: 'buffett', at: 't', reason: 'r' }), { id: 'buffett', at: 't', reason: 'r' })
  assert.equal(normalizeScoped('buffett').id, 'buffett')
  assert.equal(normalizeScoped('   '), undefined)
  assert.equal(normalizeScoped({ id: '' }), undefined)
  assert.equal(normalizeScoped(null), undefined)
  assert.equal(normalizeScoped({ id: 42 }), undefined)
})

test('describeTiers 三档齐全（没设置的给 null），键集合固定', () => {
  const view = describeTiers({ global: { id: 'feynman' }, session: null, workspace: { id: 'buffett' } })
  assert.equal(view.session, null)
  assert.equal(view.workspace.id, 'buffett')
  assert.equal(view.global.id, 'feynman')
  assert.equal(view.workspace.at, null)
  assert.deepEqual(Object.keys(view).sort(), ['global', 'session', 'workspace'])
})

test('工作区档写入：需要 cwd、需要已知 id、能给终止符、能清空回落', () => {
  const state = defaultState()
  const knownIds = new Set(['feynman', 'buffett'])

  const noCwd = setWorkspacePersona(state, '', 'buffett', { knownIds })
  assert.equal(noCwd.ok, false)
  assert.match(noCwd.error, /cwd/)

  const unknown = setWorkspacePersona(state, 'D:/proj-a', 'nobody', { knownIds })
  assert.equal(unknown.ok, false)
  assert.match(unknown.error, /人物库里没有/)

  const ok = setWorkspacePersona(state, 'D:/proj-a', 'buffett', { knownIds, reason: '这个仓库看投资' })
  assert.equal(ok.ok, true)
  assert.equal(state.settings.workspacePersonas['D:/proj-a'].id, 'buffett')

  // 终止符：这一档明确「不用人物」，和「清空」是两件事。
  const off = setWorkspacePersona(state, 'D:/proj-a', null, { knownIds, reason: '临时关掉' })
  assert.equal(off.ok, true)
  assert.equal(state.settings.workspacePersonas['D:/proj-a'].id, null)

  const cleared = clearWorkspacePersona(state, 'D:/proj-a')
  assert.equal(cleared.ok, true)
  assert.equal(state.settings.workspacePersonas['D:/proj-a'], undefined)
  assert.equal(resolveScoped({ workspace: state.settings.workspacePersonas['D:/proj-a'] }, { usable }).id, null)
})

test('normalizeConfig：injectBody 默认 compact，未知值退回 compact，字符数夹在 400–64000', () => {
  assert.equal(DEFAULT_CONFIG.injectBody, 'compact')
  assert.equal(normalizeConfig({}).injectBody, 'compact')
  assert.equal(normalizeConfig({ injectBody: 'full' }).injectBody, 'full')
  assert.equal(normalizeConfig({ injectBody: 'none' }).injectBody, 'none')
  assert.equal(normalizeConfig({ injectBody: 'FULL' }).injectBody, 'full')
  assert.equal(normalizeConfig({ injectBody: 'nonsense' }).injectBody, 'compact')
  assert.equal(normalizeConfig({ injectBodyChars: 1 }).injectBodyChars, 400)
  assert.equal(normalizeConfig({ injectBodyChars: 999999 }).injectBodyChars, 64000)
  assert.equal(normalizeConfig({ injectBodyChars: '2000' }).injectBodyChars, 2000)
})