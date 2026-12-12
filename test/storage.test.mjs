/**
 * 存储层测试：注册表 schema 迁移/上限、跨进程文件锁、扫描缓存、面板新建人物落盘。
 *
 * 这些用例都只碰临时目录：DSH_HOME 会临时指向 `.tmp/...`，结束后恢复。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { WORKSPACE_LIMIT, normalizeState, STATE_VERSION } from '../lib/registry.js'
import { withFileLock, tryWithFileLockSync } from '../lib/util.js'
import { clearScanCache, scanCacheStats, scanRoot } from '../lib/scan.js'
import { DEFAULT_CONFIG, createService } from '../lib/index.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmpBase = path.join(root, '.tmp')
fs.mkdirSync(tmpBase, { recursive: true })

function tempDir(tag) {
  return fs.mkdtempSync(path.join(tmpBase, `${tag}-`))
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true })
  } catch {
    /* Windows 上偶发占用：留给 .tmp 清理即可 */
  }
}

test('注册表：v1 → v2 记录迁移来源，字段保持兼容', () => {
  const state = normalizeState({ version: 1, entries: {}, log: [] })
  assert.equal(state.version, STATE_VERSION)
  assert.equal(state.migratedFrom, 1)
  // 已经是 v2 的注册表不会重复标记
  const fresh = normalizeState({ version: 2, entries: {} })
  assert.equal(fresh.migratedFrom, undefined)
})

test('注册表：工作区档超过上限时只保留最近使用的 N 条', () => {
  const map = {}
  for (let i = 0; i < WORKSPACE_LIMIT + 5; i += 1) {
    map[`W:\\workspace-${String(i).padStart(3, '0')}`] = {
      id: 'buffett-perspective',
      at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    }
  }
  const state = normalizeState({ version: 2, settings: { workspacePersonas: map } })
  const keys = Object.keys(state.settings.workspacePersonas)
  assert.equal(keys.length, WORKSPACE_LIMIT)
  assert.equal(keys.includes('W:\\workspace-104'), true, '最新的 cwd 应该保留')
  assert.equal(keys.includes('W:\\workspace-000'), false, '最旧的 cwd 应该被裁掉')
})

test('文件锁：两个写任务串行，且结束后不残留 .lock', async () => {
  const dir = tempDir('lock')
  const file = path.join(dir, 'registry.json')
  const order = []
  let active = 0
  let maxActive = 0
  const task = (name) =>
    withFileLock(file, async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 40))
      order.push(name)
      active -= 1
      return name
    })
  const results = await Promise.all([task('a'), task('b')])
  assert.deepEqual([...results].sort(), ['a', 'b'])
  assert.equal(maxActive, 1, '两个任务不能同时进入临界区')
  // 串行保证的是「不同时进入」，进入先后取决于谁先拿到锁，不能写死顺序
  assert.deepEqual([...order].sort(), ['a', 'b'])
  assert.equal(fs.existsSync(`${file}.lock`), false)
  cleanup(dir)
})

test('文件锁：陈旧锁会被清理，超时会报可读错误', async () => {
  const dir = tempDir('lock-stale')
  const file = path.join(dir, 'registry.json')
  const lock = `${file}.lock`
  fs.writeFileSync(lock, '999999 old\n', 'utf8')
  const old = new Date(Date.now() - 60_000)
  fs.utimesSync(lock, old, old)
  const value = await withFileLock(file, async () => 'ok', { staleMs: 1000, timeoutMs: 500 })
  assert.equal(value, 'ok')
  assert.equal(fs.existsSync(lock), false)

  // 持锁 200ms，另一个调用 40ms 超时
  const holder = withFileLock(file, () => new Promise((resolve) => setTimeout(resolve, 200)))
  await new Promise((resolve) => setTimeout(resolve, 30))
  await assert.rejects(() => withFileLock(file, async () => 'never', { timeoutMs: 40, retryMs: 10 }), /等待注册表锁超时/)
  await holder
  cleanup(dir)
})

test('非阻塞锁：锁被占用时直接返回 busy，不等待', async () => {
  const dir = tempDir('lock-sync')
  const file = path.join(dir, 'registry.json')
  let busy
  await withFileLock(file, async () => {
    busy = tryWithFileLockSync(file, () => 'should-not-run')
    await new Promise((resolve) => setTimeout(resolve, 30))
  })
  assert.deepEqual(busy, { ok: false, busy: true })
  assert.equal(tryWithFileLockSync(file, () => 'free').ok, true)
  cleanup(dir)
})

test('扫描缓存：同一文件第二次读取命中，文件变化后失效', () => {
  const dir = tempDir('scan-cache')
  const personaDir = path.join(dir, 'cache-persona')
  fs.mkdirSync(personaDir, { recursive: true })
  const file = path.join(personaDir, 'SKILL.md')
  const make = (description) => `---\nname: cache-persona\ndescription: ${description}\n---\n\n${'正文'.repeat(40)}\n`
  fs.writeFileSync(file, make('第一版'), 'utf8')
  clearScanCache()

  const first = scanRoot({ path: dir, kind: 'workspace' })
  assert.equal(first.length, 1)
  assert.equal(scanCacheStats().misses, 1)

  const second = scanRoot({ path: dir, kind: 'workspace' })
  assert.equal(second.length, 1)
  assert.equal(scanCacheStats().hits, 1, '第二次扫描应命中缓存')

  fs.writeFileSync(file, make('第二版'), 'utf8')
  const future = new Date(Date.now() + 5000)
  fs.utimesSync(file, future, future)
  const third = scanRoot({ path: dir, kind: 'workspace' })
  assert.equal(third[0].frontmatter.description, '第二版', 'mtime 变化后必须重新读')
  assert.equal(scanCacheStats().misses, 2)
  cleanup(dir)
})

test('面板新建人物：允许没有 SKILL.md 时创建，并落一份可扫描正文', async () => {
  const previousHome = process.env.DSH_HOME
  const home = tempDir('home')
  const workspace = tempDir('workspace')
  process.env.DSH_HOME = home
  try {
    const logger = { info() {}, warn() {}, error() {} }
    const service = createService({ ctx: {}, cfg: { ...DEFAULT_CONFIG, cwds: [workspace] }, logger })
    const saved = await service.save({ id: 'fresh-persona', displayName: '新建人物', summary: '测试新建', allowCreate: true })
    assert.equal(saved.ok, true, saved.error)
    assert.equal(saved.action, 'created')
    const skillFile = path.join(home, 'storages', 'dsh-nuwa-personas', 'imported-skills', 'fresh-persona', 'SKILL.md')
    assert.equal(fs.existsSync(skillFile), true)
    const detail = service.detail('fresh-persona')
    assert.equal(detail.ok, true)
    assert.equal(detail.persona.available, true)
    assert.equal(detail.persona.profileSource, 'registry')

    // 不带 allowCreate 的老路径仍然拒绝「凭空新建」
    const denied = await service.save({ id: 'another-fresh', displayName: '不该成功' })
    assert.equal(denied.ok, false)
  } finally {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    cleanup(home)
    cleanup(workspace)
  }
})