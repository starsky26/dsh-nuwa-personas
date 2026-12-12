/**
 * 场景校验：**面板拿不到会话 cwd 时，也能找到工作区里生成的人物**。
 *
 * 背景：面板走 HTTP，没有会话上下文，`process.cwd()` 又是宿主进程目录；
 * 只靠 cwd 会漏掉「别的工作区里已生成的人物」。修复方式是读
 * `<DSH_HOME>/storages/workspace.json` 的工作区索引。
 *
 * 本脚本现场造一个临时 DSH_HOME + 临时工作区来复现这个场景，
 * 不读也不改你本机的注册表和 workspace.json，任何人 clone 下来都能跑。
 *
 * 运行：node scripts/live-check.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/index.js'

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-live-'))
const home = path.join(base, 'home')
const workspace = path.join(base, 'some-other-workspace')

// 一个别的工作区（不是宿主 cwd），里面有一个女娲生成的人物
const personaDir = path.join(workspace, 'skills', 'demo-perspective')
fs.mkdirSync(personaDir, { recursive: true })
fs.writeFileSync(
  path.join(personaDir, 'SKILL.md'),
  [
    '---',
    'name: 演示人物',
    'description: 用演示人物的视角看事情',
    '---',
    '',
    '## 心智模型',
    '',
    '先看事实，再看解释；解释和事实对不上时，改解释。',
    '这条正文仅用于验证「工作区索引」这条发现路径，不代表任何真实人物。',
  ].join('\n'),
  'utf8',
)

// 工作区索引：只登记这一个工作区
fs.mkdirSync(path.join(home, 'storages'), { recursive: true })
fs.writeFileSync(
  path.join(home, 'storages', 'workspace.json'),
  JSON.stringify(
    {
      unit: { name: 'workspace', version: 2 },
      global: { initialized: true, workspaceIds: ['demo-workspace'] },
      tables: {
        workspaces: {
          'demo-workspace': { path: workspace, title: 'demo', sessionIds: [] },
        },
      },
    },
    null,
    2,
  ),
  'utf8',
)

process.env.DSH_HOME = home
process.env.HUASHU_NUWA_DIR = path.join(base, 'no-nuwa-package')

const registered = []
const ctx = {
  logger: { info: () => {}, warn: (msg) => console.log('[warn]', msg), error: (msg) => console.log('[error]', msg) },
  effect: (fn) => fn() ?? (() => {}),
  inject: (names, callback) => {
    if (names.includes('webServer')) {
      callback({ webServer: { register: () => () => {} }, effect: (fn) => fn() })
    }
  },
  systemPrompt: { section: () => () => {} },
  tools: { register: (tool) => (registered.push(tool), () => {}) },
}

try {
  // 故意不传 cwds（模拟面板/HTTP 场景），也不让宿主 cwd 掺进来。
  apply(ctx, { discoverCwd: false })
  const list = registered.find((item) => item.name === 'nuwa_personas')
  assert.ok(list, '没注册 nuwa_personas 工具')

  const result = await list.execute({ action: 'list', limit: 100 })
  assert.equal(result.ok, true)
  const generated = result.personas.filter((item) => item.kind === 'generated')
  console.log(`扫描到 ${result.counts.total} 人物（生成 ${result.counts.generated} / 自带 ${result.counts.bundled}）`)
  console.log(`扫描根：${result.roots.map((root) => `${root.kind}=${root.path}`).join(' | ')}`)
  console.log(`生成人物：${generated.map((item) => item.id).join(', ') || '（无）'}`)
  assert.ok(result.counts.generated >= 1, '没有通过 workspace 索引找到任何生成人物')
  assert.ok(
    result.roots.some((root) => root.path === path.join(workspace, 'skills')),
    '扫描根里没有 workspace.json 登记的那个工作区',
  )
  console.log('OK：不依赖会话 cwd 也能发现工作区人物')
} finally {
  fs.rmSync(base, { recursive: true, force: true })
  delete process.env.HUASHU_NUWA_DIR
}