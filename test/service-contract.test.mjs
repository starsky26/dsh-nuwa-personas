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
import { isJsonContentType, isLoopbackRequest } from '../lib/http.js'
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

function setup(configExtra = {}) {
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

  const cfg = normalizeConfig({ cwds: [workspace], discoverCwd: false, discoverWorkspaces: false, ...configExtra })
  apply(ctx, cfg)
  const service = createService({ ctx, cfg, logger: ctx.logger })

  const manage = registered.find((tool) => tool.name === 'nuwa_persona_manage')
  const personas = registered.find((tool) => tool.name === 'nuwa_personas')
  return {
    home,
    workspace,
    ctx,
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

async function callRouteRaw(routes, routePath, body, options = {}) {
  const route = routes.find((item) => item.path === routePath || item.path.endsWith(routePath))
  assert.ok(route, `路由 ${routePath} 没有注册`)
  const response = fakeResponse()
  await route.handler(fakeRequest({ url: routePath, body, ...options }), response)
  return response
}

test('POST 只收 application/json：text/plain 被 415 拒绝（CSRF 第一道）', async () => {
  const app = setup()
  try {
    const response = await callRouteRaw(
      app.routes,
      '/session',
      { id: 'test-advisor', sessionId: 's-http' },
      { headers: { 'content-type': 'text/plain' } },
    )
    assert.equal(response.status, 415)
    assert.match(response.json().error, /application\/json/)
  } finally {
    app.restore()
  }
})

test('跨站 Origin 被 403 拒绝，同源/回环 Origin 放行', async () => {
  const app = setup()
  try {
    await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })

    const evil = await callRouteRaw(app.routes, '/session', { id: 'test-advisor', sessionId: 's-http' }, { headers: { origin: 'https://evil.example' } })
    assert.equal(evil.status, 403)
    assert.match(evil.json().error, /跨站|Origin/)

    const sameOrigin = await callRouteRaw(
      app.routes,
      '/session',
      { id: 'test-advisor', sessionId: 's-http' },
      { headers: { origin: 'http://127.0.0.1:4321' } },
    )
    assert.equal(sameOrigin.status, 200, sameOrigin.text)

    const loopback = await callRouteRaw(
      app.routes,
      '/session',
      { id: 'test-advisor', sessionId: 's-http' },
      { headers: { origin: 'http://localhost:5173' } },
    )
    assert.equal(loopback.status, 200, loopback.text)
  } finally {
    app.restore()
  }
})

test('export 的 writeTo 收敛在 DSH 数据目录/工作区内，越界被拒绝', async () => {
  const app = setup()
  try {
    await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })
    const outside = app.service.exportAll({ writeTo: path.join(os.tmpdir(), `nuwa-outside-${Date.now()}.json`) })
    assert.equal(outside.ok, false)
    assert.match(outside.error, /只允许/)

    const insidePath = path.join(app.service.status().exportsDir, 'ok.json')
    const inside = app.service.exportAll({ writeTo: insidePath })
    assert.equal(inside.ok, true, inside.error)
    assert.ok(fs.existsSync(insidePath))

    const wrongExt = app.service.exportAll({ writeTo: path.join(app.home, 'exports', 'ok.txt') })
    assert.equal(wrongExt.ok, false)
    assert.match(wrongExt.error, /\.json/)
  } finally {
    app.restore()
  }
})

test('import 只接受 .json 导出包', async () => {
  const app = setup()
  try {
    const txt = path.join(app.home, 'not-a-package.txt')
    fs.writeFileSync(txt, '{}', 'utf8')
    const result = await app.manage.execute({ action: 'import', file: txt })
    assert.equal(result.ok, false)
    assert.match(result.error, /\.json/)
  } finally {
    app.restore()
  }
})

test('import 带 skill.text 时写入 imported-skills/SKILL.md，人物直接可用', async () => {
  const app = setup()
  try {
    const skillText = [
      '---',
      'name: carried-skill',
      'description: 用携带正文的测试视角看问题。',
      '---',
      '',
      '# 携带正文的测试人物',
      '',
      '## 心智模型',
      '',
      '先看约束，再看激励，最后给可验证的下一步。',
    ].join('\n')
    const payload = {
      schema: 'dsh-nuwa-personas/export@1',
      personas: [
        {
          id: 'carried-skill',
          kind: 'generated',
          profile: {
            displayName: '携带正文',
            summary: '用测试视角看问题',
            tags: ['测试'],
            scenarios: ['做测试'],
            traits: ['先看约束'],
            priority: 50,
          },
          revision: 1,
          source: { path: path.join(os.tmpdir(), 'does-not-exist', 'SKILL.md') },
          skill: { text: skillText },
        },
      ],
    }
    const result = await app.service.importAll({ payload })
    assert.equal(result.ok, true, result.error)
    assert.ok(result.written.includes('carried-skill'), JSON.stringify(result.written))
    const file = path.join(app.home, 'storages', 'dsh-nuwa-personas', 'imported-skills', 'carried-skill', 'SKILL.md')
    assert.ok(fs.existsSync(file), '应该把正文写到 imported-skills')
    assert.match(fs.readFileSync(file, 'utf8'), /先看约束/)

    const detail = app.service.detail('carried-skill')
    assert.equal(detail.ok, true, detail.error)
    assert.equal(detail.persona.available, true)
    assert.equal(detail.persona.status, 'ok')
  } finally {
    app.restore()
  }
})

test('import 只有画像没有正文时生成降级 SKILL.md，不让人物静默消失', async () => {
  const app = setup()
  try {
    const result = await app.service.importAll({
      payload: {
        personas: [
          {
            id: 'no-skill-text',
            profile: { displayName: '没带正文', summary: '只有画像', tags: ['测试'], priority: 50 },
            revision: 1,
            source: { path: path.join(os.tmpdir(), 'missing-skill-text', 'SKILL.md') },
          },
        ],
      },
    })
    assert.equal(result.ok, true, result.error)
    assert.ok(result.warnings?.some((line) => line.includes('降级正文')), JSON.stringify(result.warnings))
    const detail = app.service.detail('no-skill-text')
    assert.equal(detail.ok, true, detail.error)
    assert.equal(detail.persona.available, true)
  } finally {
    app.restore()
  }
})

test('会话档写盘：重建 service 后同一 sessionId 仍然生效，换会话就是没设置', async () => {
  const app = setup()
  try {
    const chosen = await app.service.setSession({ id: 'test-advisor', sessionId: 's-persist', reason: '测试持久化' })
    assert.equal(chosen.ok, true, chosen.error)

    // 模拟 DSH 重启：数据目录不变，只重建 service。
    const cfg = normalizeConfig({ cwds: [app.workspace], discoverCwd: false, discoverWorkspaces: false })
    const restarted = createService({ ctx: {}, cfg, logger: { warn() {}, info() {}, error() {} } })
    const status = restarted.statusFor({ sessionId: 's-persist' })
    assert.equal(status.effective?.id, 'test-advisor')
    assert.equal(status.mode, 'session')

    // 新会话必须是「没设置」：不许从别的会话继承，这正是「以为生效、实际没生效」的反面。
    const other = restarted.statusFor({ sessionId: 's-brand-new' })
    assert.equal(other.effective, null)
    assert.equal(other.mode, 'none')
    assert.equal(other.sessionId, 's-brand-new')

    const cleared = restarted.clearSession({ sessionId: 's-persist' })
    assert.equal(cleared.ok, true, cleared.error)
    const after = restarted.statusFor({ sessionId: 's-persist' })
    assert.equal(after.effective, null)
    assert.equal(after.mode, 'none', 'clear 就是回到「没设置」，和「明确关掉」不是一回事')
  } finally {
    app.restore()
  }
})

test('拿不到 sessionId 的入口必须报错，不能静默当成成功', async () => {
  const app = setup()
  try {
    const set = await app.service.setSession({ id: 'test-advisor' })
    assert.equal(set.ok, false)
    assert.match(String(set.error), /会话|sessionId/)

    const clear = app.service.clearSession({})
    assert.equal(clear.ok, false)
    assert.match(String(clear.error), /会话|sessionId/)

    // 状态查询不能报错（它是只读的），但必须把 noSession 说出来，让界面能提示。
    const status = app.service.statusFor({})
    assert.equal(status.noSession, true)
    assert.equal(status.mode, 'no-session')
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

test('已登记的生成人物文件损坏时状态是 corrupt，且「问题」筛选能找到它', async () => {
  const app = setup()
  try {
    const saved = await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })
    assert.equal(saved.ok, true, saved.error)
    const skillFile = path.join(app.workspace, 'skills', 'test-advisor', 'SKILL.md')
    fs.writeFileSync(skillFile, '---\nname: test-advisor\n---\n短', 'utf8')
    app.service.refresh()

    const detail = app.service.detail('test-advisor')
    assert.equal(detail.persona.status, 'corrupt')
    assert.match(String(detail.persona.statusReason), /损坏|短|无法解析|不像/)
    const list = app.service.list({ status: 'problem' })
    assert.equal(list.ok, true)
    assert.deepEqual(list.personas.map((item) => item.id), ['test-advisor'])
  } finally {
    app.restore()
  }
})

test('HTTP /recommend 的 apply 只认请求体 sessionId，不借用最后一次工具调用会话', async () => {
  const app = setup()
  try {
    app.ctx.agent = { session: { header: { id: 's-tool', cwd: app.workspace } } }
    const result = await callRoute(app.routes, '/recommend', { question: '这笔投资该不该长期持有？', apply: true })
    assert.equal(result.ok, false)
    assert.match(String(result.error), /sessionId/)
    const noSwitch = app.service.statusFor({ sessionId: 's-tool' })
    assert.equal(noSwitch.effective, null)
  } finally {
    app.restore()
  }
})

test('HTTP /import 的 file 只能读导出目录或工作区，工具入口保持原行为', async () => {
  const app = setup()
  try {
    await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })
    const exported = await app.manage.execute({ action: 'export' })
    const outside = path.join(app.home, 'outside-export.json')
    fs.writeFileSync(outside, JSON.stringify(exported.payload), 'utf8')

    const blocked = await callRoute(app.routes, '/import', { file: outside })
    assert.equal(blocked.ok, false)
    assert.match(String(blocked.error), /只允许/)
    // 工具入口是用户明确给路径：仍然能读。
    const viaTool = await app.manage.execute({ action: 'import', file: outside })
    assert.equal(viaTool.ok, true, viaTool.error)
  } finally {
    app.restore()
  }
})

test('自定义 basePath 时默认路径保留只读 /status 发现入口', async () => {
  const app = setup({ basePath: '/custom-nuwa' })
  try {
    assert.ok(app.routes.some((route) => route.path === '/custom-nuwa/status'))
    assert.ok(app.routes.some((route) => route.path === '/dsh-nuwa-personas/status'))
    assert.ok(!app.routes.some((route) => route.path === '/dsh-nuwa-personas/import'))
    const route = app.routes.find((item) => item.path === '/dsh-nuwa-personas/status')
    const response = fakeResponse()
    await route.handler(fakeRequest({ method: 'GET', url: route.path, headers: { host: '127.0.0.1:4321' } }), response)
    assert.equal(response.status, 200, response.text)
    const status = response.json().value
    assert.equal(status.ok, true)
    assert.equal(status.basePath, '/custom-nuwa')
  } finally {
    app.restore()
  }
})

test('Origin/Host 校验认 IPv6 字面量，Content-Type 只认 application/json', () => {
  const ipv6 = { socket: { remoteAddress: '::1' }, headers: { host: '[::1]:4321' } }
  assert.equal(isLoopbackRequest(ipv6), true)
  const lookalike = { socket: { remoteAddress: '127.0.0.1' }, headers: { host: 'localhost.evil.com' } }
  assert.equal(isLoopbackRequest(lookalike), false)
  assert.equal(isJsonContentType({ headers: { 'content-type': 'application/json; charset=utf-8' } }), true)
  assert.equal(isJsonContentType({ headers: { 'content-type': 'application/json-patch+json' } }), false)
})

test('frontmatter 正文不残留关闭行的残片', () => {
  const parsed = parseFrontmatter('---\nname: demo\ndescription: x\n---\n\n## 标题\n\n正文')
  assert.equal(parsed.ok, true)
  assert.equal(parsed.body, '## 标题\n\n正文')
  const crlf = parseFrontmatter('---\r\nname: demo\r\n---\r\n正文')
  assert.equal(crlf.body, '正文')
})

test('HTTP 的 GET 也限定回环访问', async () => {
  const app = setup()
  try {
    const route = app.routes.find((item) => item.path === '/dsh-nuwa-personas/list')
    const response = fakeResponse()
    await route.handler(
      fakeRequest({ method: 'GET', url: route.path, remote: '10.0.0.2', headers: { host: '10.0.0.2:4321' } }),
      response,
    )
    assert.equal(response.status, 403, response.text)
    assert.match(response.json().error, /回环/)
  } finally {
    app.restore()
  }
})

test('注册表损坏时拒绝写入，不把原文件覆盖成空库', async () => {
  const app = setup()
  try {
    const saved = await app.manage.execute({ action: 'save', id: 'test-advisor', displayName: '测试顾问' })
    assert.equal(saved.ok, true, saved.error)
    const registryFile = app.service.status().registryFile
    fs.writeFileSync(registryFile, '{broken json', 'utf8')
    const second = await app.manage.execute({
      action: 'import',
      payload: { personas: [{ id: 'another', revision: 1, profile: { displayName: '另一个人' } }] },
    })
    assert.equal(second.ok, false)
    assert.match(String(second.error), /注册表损坏|注册表读取失败/)
    assert.equal(fs.readFileSync(registryFile, 'utf8'), '{broken json')
  } finally {
    app.restore()
  }
})

test('导入包里的 source.path 不会被当成正文来源（不能读包外本机文件）', async () => {
  const app = setup()
  try {
    const target = path.join(app.workspace, 'secret.txt')
    fs.writeFileSync(target, 'TOP SECRET 包外文件', 'utf8')
    const payload = {
      schema: 'dsh-nuwa-personas/export@1',
      personas: [
        {
          id: 'untrusted-source',
          revision: 1,
          profile: { displayName: '不受信任来源' },
          source: { path: target, root: 'workspace', pathKind: 'skill' },
          skill: { text: '## 心智模型\n\n这是导出包自带的正文，长度足够通过最小校验，用来替换不可信的来源路径。' },
        },
      ],
    }
    const imported = await app.manage.execute({ action: 'import', payload })
    assert.equal(imported.ok, true, imported.error)
    const exported = await app.manage.execute({ action: 'export', ids: ['untrusted-source'] })
    assert.equal(exported.ok, true, exported.error)
    const persona = exported.payload.personas.find((item) => item.id === 'untrusted-source')
    assert.ok(String(persona.source?.path ?? '').includes('imported-skills'))
    assert.ok(!String(persona.skill?.text ?? '').includes('TOP SECRET'))
  } finally {
    app.restore()
  }
})

test('HTTP 导入可以带超过 512KB 的正文（上限已放宽到 4MB）', async () => {
  const app = setup()
  try {
    const text = `## 心智模型\n\n${'长正文。'.repeat(100 * 1024)}`
    const result = await callRoute(app.routes, '/import', {
      payload: {
        schema: 'dsh-nuwa-personas/export@1',
        personas: [{ id: 'big-import', revision: 1, profile: { displayName: '大包' }, skill: { text } }],
      },
    })
    assert.equal(result.ok, true, result.error)
  } finally {
    app.restore()
  }
})
