/**
 * 注册表回归测试：自带人物只读、修订号递增、归档/恢复、导入导出可回灌。
 * 这些是「操作可追溯」的底线，任何一条松了，用户就会在不知情的情况下丢画像。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  archivePersona,
  defaultState,
  exportPayload,
  importPayload,
  loadState,
  purgePersona,
  restorePersona,
  saveState,
  setActivePersona,
  upsertPersona,
} from '../lib/registry.js'

const BUNDLED = new Set(['feynman', 'jobs'])

function tempFile(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-reg-'))
  return { dir, file: path.join(dir, name) }
}

test('新建 -> 修订 -> 归档 -> 恢复 -> 删除，每一步都留痕', () => {
  const state = defaultState()
  const created = upsertPersona(state, { id: 'zhang-san', displayName: '张三', summary: '先看下行风险' }, { bundledIds: BUNDLED })
  assert.equal(created.ok, true)
  assert.equal(created.created, true)
  assert.equal(created.entry.revision, 1)
  assert.equal(created.entry.kind, 'generated')

  const updated = upsertPersona(state, { id: 'zhang-san', summary: '改了摘要' }, { bundledIds: BUNDLED })
  assert.equal(updated.created, false)
  assert.equal(updated.entry.revision, 2)
  assert.equal(updated.entry.profile.summary, '改了摘要')
  // 没传的字段不能被清空。
  assert.equal(updated.entry.profile.displayName, '张三')

  const archived = archivePersona(state, 'zhang-san')
  assert.equal(archived.ok, true)
  assert.equal(archived.entry.archived, true)
  const restored = restorePersona(state, 'zhang-san')
  assert.equal(restored.entry.archived, false)

  const purged = purgePersona(state, 'zhang-san')
  assert.equal(purged.ok, true)
  assert.equal(state.entries['zhang-san'], undefined)

  const log = state.log.map((item) => item.action)
  for (const action of ['create', 'update', 'archive', 'restore', 'purge']) {
    assert.ok(log.includes(action), `日志里缺少 ${action}：${log.join(',')}`)
  }
})

test('自带人物只读：改不了、删不掉，但可以被选中', () => {
  const state = defaultState()
  const blocked = upsertPersona(state, { id: 'feynman', summary: '想偷偷改' }, { bundledIds: BUNDLED })
  assert.equal(blocked.ok, false)
  assert.match(blocked.error, /自带人物只读/)
  assert.equal(state.entries.feynman, undefined)

  state.entries.feynman = { id: 'feynman', kind: 'bundled', profile: { displayName: '费曼' } }
  assert.equal(purgePersona(state, 'feynman').ok, false)
  assert.equal(archivePersona(state, 'feynman').ok, false)

  const switched = setActivePersona(state, 'feynman', '问物理学习', { knownIds: BUNDLED })
  assert.equal(switched.ok, true)
  assert.equal(state.active.id, 'feynman')
  assert.equal(setActivePersona(state, 'nobody').ok, false)
})

test('导出可回灌到空注册表，且不导出自带人物', () => {
  const state = defaultState()
  upsertPersona(state, { id: 'zhang-san', displayName: '张三', summary: '先看下行风险', revision: 3 }, { bundledIds: BUNDLED })
  state.entries.feynman = { id: 'feynman', kind: 'bundled', profile: { displayName: '费曼' } }

  const payload = exportPayload(state, { generator: { name: 'dsh-nuwa-personas', version: 'test' } })
  assert.equal(payload.schema, 'dsh-nuwa-personas/export@1')
  assert.deepEqual(
    payload.personas.map((item) => item.id),
    ['zhang-san'],
  )

  const fresh = defaultState()
  const result = importPayload(fresh, payload, { bundledIds: BUNDLED })
  assert.equal(result.ok, true)
  assert.equal(result.imported.length, 1)
  assert.equal(fresh.entries['zhang-san'].profile.summary, '先看下行风险')
})

test('导入遇到自带同名与本地更新版本时跳过并说明原因', () => {
  const state = defaultState()
  upsertPersona(state, { id: 'zhang-san', displayName: '张三' }, { bundledIds: BUNDLED })
  // revision 由注册表自己维护，外部传入不算数：直接改本地版本，模拟「本地已改到 r5」。
  state.entries['zhang-san'].revision = 5
  const result = importPayload(
    state,
    {
      personas: [
        { id: 'feynman', profile: { displayName: '费曼' } },
        { id: 'zhang-san', revision: 1, profile: { displayName: '张三', summary: '旧版本' } },
      ],
    },
    { bundledIds: BUNDLED },
  )
  assert.equal(result.ok, true)
  assert.equal(result.imported.length, 0)
  assert.equal(result.skipped.length, 2)
  assert.match(result.skipped[0].reason, /自带人物只读/)
  assert.match(result.skipped[1].reason, /本地已更新/)
  assert.equal(state.entries['zhang-san'].profile.summary === '旧版本', false)
})

test('存档损坏或不存在时读取安全返回默认状态', () => {
  const { dir } = tempFile('registry.json')
  const missing = loadState(path.join(dir, 'nope.json'))
  assert.equal(missing.issue, undefined, '文件不存在算正常首次启动，不该报问题')
  assert.deepEqual(Object.keys(missing.state.entries ?? {}), [])

  const broken = path.join(dir, 'broken.json')
  fs.writeFileSync(broken, '{ 这不是 JSON', 'utf8')
  const loaded = loadState(broken)
  assert.match(String(loaded.issue), /注册表读取失败/)
  assert.ok(loaded.state, '坏存档也要给出可用的空状态，不能抛错')
  assert.deepEqual(Object.keys(loaded.state.entries ?? {}), [])
})

test('写入后能读回来（原子写 + 校验）', () => {
  const { file } = tempFile('registry.json')
  const state = defaultState()
  upsertPersona(state, { id: 'zhang-san', displayName: '张三' }, { bundledIds: BUNDLED })
  const saved = saveState(state, file)
  assert.equal(saved.ok, true)
  const loaded = loadState(file)
  assert.equal(loaded.state.entries['zhang-san'].profile.displayName, '张三')
  assert.equal(loaded.state.version, state.version)
})