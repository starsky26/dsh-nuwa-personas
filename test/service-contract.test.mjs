/**
 * 第 1 批修复的契约回归：
 *  - /archive、/delete 路由必须调到真实存在的 service 方法；
 *  - save 只更新显式传入的字段，不能把 summary / tags / priority 清空；
 *  - export 必须带 SKILL.md 正文，generator.version 与 package.json 一致；
 *  - import 的 file 参数必须能读文件；
 *  - 注册表写盘失败必须返回 ok:false，不能假装保存成功；
 *  - frontmatter 支持 YAML 块序列 tags。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { apply, createService, normalizeConfig } from '../lib/index.js'
import { frontmatterBasics, parseFrontmatter } from '../lib/frontmatter.js'

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

function writeSkill(root, id, { description = '用测试视角看问题：先看约束条件，再看激励结构，最后才谈方案与取舍。', body = '## 心智模型\n\n先问约束，再看激励；任何结论都要能反过来说一遍，并给出可验证的下一步。\n\n## 边界\n\n不讨论八卦，不做人身评价。' } = {}) {
  const dir = path.join(root, id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    ['---', `name: ${id}`, `description: ${description}`, '---', '', body, ''].join('\n'),
    'utf8',
  )
}

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-contract-'))
  const home = path.join(base, 'home')
  const workspace = path.join(base, 'workspace')
  writeSkill(path.join(workspace, 'skills'), 'test-advisor')
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home

  const registered = []
  const routes = []
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    inject(names, callback) {
      if (names.includes('webServer')) {
        callback({
          webServer: {
            register(route) {
              routes.push(route)
              return () => {}
            },
          },
          effect: (fn) => fn(),
        })
      }
    },
    systemPrompt: { section: () => () => {} },
    tools: { register: (tool) => (registered.push(tool), () => {}) },
  }

  const cfg = normalizeConfig({ cwds: [workspace], discoverCwd: false, discoverWorkspaces: false })
  apply(ctx, cfg)
  const service = createService({ ctx, cfg, logger: ctx.logger })

  const manage = registered.find((tool) => tool.name === 'nuwa_persona_manage')
  const personas = registered.find((tool) => tool.name === 'nuwa_personas')
  return {
    home,
    workspace,
    manage,
    personas,
    service,
    routes,
    restore() {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      fs.rmSync(base, { recursive: true, force: true })
    },
  }
}

function fakeRequest({ method = 'POST', url = '/', body = {}, remote = '127.0.0.1', headers = {} } = {}) {
  const listeners = { data: [], end: [], error: [] }
  const request = {
    method,
    url,
    headers: { host: '127.0.0.1:4321', 'content-type': 'application/json', ...headers },
    socket: { remoteAddress: remote },
    on(event, fn) {
      ;(listeners[event] ??= []).push(fn)
      return request
    },
    removeListener(event, fn) {
      listeners[event] = (listeners[event] ?? []).filter((item) => item !== fn)
      return request
    },
  }
  setImmediate(() => {
    const payload = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body ?? {}), 'utf8')
    for (const fn of listeners.data) fn(payload)
    for (const fn of listeners.end) fn()
  })
  return request
}

function fakeResponse() {
  return {
    status: 0,
    text: '',
    writeHead(status) {
      this.status = status
    },
    end(text) {
      this.text = text ?? ''
    },
    json() {
      return JSON.parse(this.text)
    },
  }
}

async function callRoute(routes, routePath, body, options = {}) {
  const route = routes.find((item) => item.path === routePath || item.path.endsWith(routePath))
  assert.ok(route, `路由 ${routePath} 没有注册`)
  const response = fakeResponse()
  await route.handler(fakeRequest({ url: routePath, body, ...options }), response)
  assert.equal(response.status, 200, `${routePath} 返回 ${response.status}: ${response.text}`)
  return response.json().value
}

test('frontmatter 支持 YAML 块序列 tags（不再静默丢掉）', () => {
  const parsed = parseFrontmatter(
    ['---', 'name: tagger', 'description: 用投资视角看公司。', 'tags:', '  - 投资', '  - 商业', '---', '', '正文正文正文'].join('\n'),
  )
  assert.deepEqual(parsed.data.tags, ['投资', '商业'])
  assert.deepEqual(frontmatterBasics(parsed).tags, ['投资', '商业'])
})

test('HTTP /archive 与 /delete 调到真实 service 方法', async () => {
  const app = setup()
  try {
    const created = await app.manage.execute({
      action: 'save',
      id: 'test-advisor',
      displayName: '测试顾问',
      summary: '先看约束',
      tags: '测试,投资',
    })
    assert.equal(created.ok, true, created.error)

    const archived = await callRoute(app.routes, '/archive', { id: 'test-advisor', archived: true })
    assert.equal(archived.ok, true, archived.error)
    assert.equal(archived.archived, true)

    const restored = await callRoute(app.routes, '/archive', { id: 'test-advisor', archived: false })
    assert.equal(restored.ok, true, restored.error)
    assert.equal(restored.archived, false)

    const purged = await callRoute(app.routes, '/delete', { id: 'test-advisor', purge: true })
    assert.equal(purged.ok, true, purged.error)
    assert.equal(purged.mode, 'purged')
  } finally {
    app.restore()
  }
})

test('save 局部更新只改传入字段，不清空其余画像', async () => {
  const app = setup()
  try {
    const created = await app.manage.execute({
      action: 'save',
      id: 'test-advisor',
      displayName: '测试顾问',
      summary: '先看约束',
      tags: '测试,投资',
      priority: 70,
      scenarios: ['做投资决策'],
    })
    assert.equal(created.ok, true, created.error)

    const updated = await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问（改名）' })
    assert.equal(updated.ok, true, updated.error)
    const detail = app.service.detail('test-advisor')
    assert.equal(detail.ok, true, detail.error)
    assert.equal(detail.persona.summary, '先看约束')
    assert.deepEqual(detail.persona.tags, ['测试', '投资'])
    assert.equal(detail.persona.priority, 70)
    assert.equal(detail.persona.name, '测试顾问（改名）')
  } finally {
    app.restore()
  }
})

test('export 带 SKILL.md 正文，generator.version 与 package.json 一致', async () => {
  const app = setup()
  try {
    await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })
    const exported = await app.manage.execute({ action: 'export' })
    assert.equal(exported.ok, true, exported.error)
    assert.equal(exported.count, 1)
    const item = exported.payload.personas[0]
    assert.equal(typeof item.skill?.text, 'string')
    assert.match(item.skill.text, /先问约束/)
    assert.equal(exported.payload.generator.version, pkg.version)
  } finally {
    app.restore()
  }
})

test('import 的 file 参数能读导出文件（不再 JSON.parse 一个对象）', async () => {
  const app = setup()
  try {
    await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })
    const exported = await app.manage.execute({ action: 'export' })
    const file = path.join(app.home, 'export-for-import.json')
    fs.writeFileSync(file, JSON.stringify(exported.payload), 'utf8')

    const imported = await app.manage.execute({ action: 'import', file })
    assert.equal(imported.ok, true, imported.error)
    assert.deepEqual(imported.imported, ['test-advisor'])
  } finally {
    app.restore()
  }
})

test('注册表写盘失败时 save 返回 ok:false（不再假成功）', async () => {
  const app = setup()
  try {
    const status = await app.manage.execute({ action: 'export' }) // 确保目录已建
    assert.equal(status.ok, true)
    const registryFile = app.service.status().registryFile
    assert.equal(typeof registryFile, 'string')
    // 用目录占住注册表路径：writeJsonAtomic 的 rename 必须失败。
    fs.rmSync(registryFile, { force: true })
    fs.mkdirSync(registryFile, { recursive: true })

    const saved = await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '写盘失败' })
    assert.equal(saved.ok, false)
    assert.match(String(saved.error), /写入失败|EPERM|EISDIR|EACCES|ENOTEMPTY|EEXIST/)
  } finally {
    app.restore()
  }
})
