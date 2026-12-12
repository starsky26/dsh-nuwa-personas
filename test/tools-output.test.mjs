/**
 * 回归测试：宿主按「无损 JSON」校验工具输出，含 undefined / NaN 会被整条拒收。
 * 这里把每个工具的常用分支都跑一遍并递归扫描（历史上 `updatedAt`、`guide.note`、
 * `export().file` 都曾漏出 undefined，导致真机上 nuwa_personas 直接报
 * "value is not lossless JSON"）。
 *
 * 全部数据都用临时目录现造：测试不读仓库里碰巧存在的 `skills/`，
 * 也不读宿主进程的 cwd（`discoverCwd: false`），换台机器、换个目录跑结果都一样。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { apply } from '../lib/index.js'

function writePersona(root, id, { name, description, body = '' }) {
  const dir = path.join(root, id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    ['---', `name: ${name}`, `description: ${description}`, '---', '', body].join('\n'),
    'utf8',
  )
  return dir
}

/** 造一套完全独立的数据：一个工作区人物、一个坏掉的女娲自带人物。 */
function makeFixtures() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-lossless-fixture-'))

  const workspace = path.join(base, 'workspace')
  writePersona(path.join(workspace, 'skills'), 'harbin-perspective', {
    name: '哈尔滨视角',
    description: '用哈尔滨的视角看事情',
    body:
      '## 心智模型\n\n天冷了就先加衣服，别硬扛。凡事先想「最冷的一天怎么办」，再倒推今天该准备什么。' +
      '这套操作在哈尔滨的冬天验证过：零下三十度时，提前一天把车停进暖库比什么都管用。',
  })

  const nuwaRoot = path.join(base, 'nuwa-skill')
  fs.mkdirSync(nuwaRoot, { recursive: true })
  fs.writeFileSync(
    path.join(nuwaRoot, 'SKILL.md'),
    ['---', 'name: huashu-nuwa', 'metadata:', '  version: 2.0.1', '---', '', '女娲造人（测试桩）'].join('\n'),
    'utf8',
  )
  writePersona(path.join(nuwaRoot, 'examples'), 'broken', {
    name: '',
    description: '',
    body: '',
  })
  fs.writeFileSync(
    path.join(nuwaRoot, 'examples', 'broken', 'SKILL.md'),
    '{ "message": "API rate limit exceeded for 1.2.3.4" }',
    'utf8',
  )

  return { base, workspace, nuwaRoot }
}

function boot({ home, cwds, nuwaRoot }) {
  process.env.DSH_HOME = home
  process.env.HUASHU_NUWA_DIR = nuwaRoot
  const registered = []
  const ctx = {
    logger: { info: () => {}, warn: () => {}, error: () => {} },
    effect: (fn) => fn() ?? (() => {}),
    inject: (names, callback) => {
      if (names.includes('webServer')) callback({ webServer: { register: () => () => {} }, effect: (fn) => fn() })
    },
    systemPrompt: { section: () => () => {} },
    tools: { register: (tool) => (registered.push(tool), () => {}) },
  }
  apply(ctx, {
    cwds,
    extraRoots: [nuwaRoot],
    discoverCwd: false,
    discoverWorkspaces: false,
  })
  return registered
}

function findUndefined(value, at = '$', out = []) {
  if (value === undefined) out.push(at)
  else if (typeof value === 'number' && !Number.isFinite(value)) out.push(`${at} = ${value}`)
  else if (Array.isArray(value)) value.forEach((item, i) => findUndefined(item, `${at}[${i}]`, out))
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) findUndefined(item, `${at}.${key}`, out)
  }
  return out
}

test('工具输出永远是无损 JSON（有生成人物 + 只有损坏自带人物两种场景）', async () => {
  const fixtures = makeFixtures()
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-lossless-'))
  try {
    const tools = boot({ home, cwds: [fixtures.workspace], nuwaRoot: fixtures.nuwaRoot })
    const call = async (name, args) => {
      const tool = tools.find((item) => item.name === name)
      assert.ok(tool, `没注册 ${name}`)
      const result = await tool.execute(args, {})
      const bad = findUndefined(result)
      assert.deepEqual(bad, [], `${name}(${JSON.stringify(args)}) 漏出 undefined：${bad.join(', ')}`)
      assert.deepEqual(JSON.parse(JSON.stringify(result)), result, `${name} 序列化后不一致`)
      return result
    }

    const list = await call('nuwa_personas', { action: 'list' })
    const generated = list.personas.find((item) => item.kind === 'generated')
    assert.ok(generated, '临时工作区里应该有生成人物')
    // 自带人物 = 插件内置默认库 + 女娲 examples：内置库是健康的，坏掉的只有 examples 里那一个。
    assert.ok(list.personas.some((item) => item.kind === 'bundled' && item.id === 'dafeiyu-perspective'), '内置默认人物库应该包含大肥鱼')
    const broken = list.personas.find((item) => item.kind === 'bundled' && item.id === 'broken')
    assert.equal(broken?.status, 'corrupt', '坏掉的自带人物应该如实标 corrupt')
    await call('nuwa_personas', { action: 'detail', id: generated.id })
    await call('nuwa_personas', { action: 'guide' })
    await call('nuwa_persona_recommend', { question: '长期持有的生意要不要卖' })
    await call('nuwa_persona_recommend', { question: '完全无关的问题' })
    await call('nuwa_persona_manage', { action: 'export' })
    await call('nuwa_persona_manage', { action: 'switch', id: generated.id })
    await call('nuwa_persona_manage', { action: 'save', id: generated.id, summary: '回归测试摘要' })
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
    fs.rmSync(fixtures.base, { recursive: true, force: true })
  }

  // 空库场景：只有损坏的自带人物，没有任何注册表条目。
  const bare = makeFixtures()
  const bareHome = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-lossless-bare-'))
  try {
    const tools = boot({
      home: bareHome,
      cwds: [path.join(bare.workspace, 'no-such-workspace')],
      nuwaRoot: bare.nuwaRoot,
    })
    const result = await tools.find((item) => item.name === 'nuwa_personas').execute({ action: 'list' }, {})
    assert.deepEqual(findUndefined(result), [])
    assert.equal(result.counts.generated, 0)
  } finally {
    fs.rmSync(bareHome, { recursive: true, force: true })
    fs.rmSync(bare.base, { recursive: true, force: true })
    delete process.env.HUASHU_NUWA_DIR
  }
})