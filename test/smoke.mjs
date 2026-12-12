/**
 * 冒烟测试：用假 ctx 把插件跑起来，在临时目录里现造「自带 + 生成」两组人物，
 * 走一遍三个工具的全部分支、系统提示词小节与路由注册。
 * 运行：node test/smoke.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/index.js'

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-personas-smoke-'))
const home = path.join(base, 'home')
const workspace = path.join(base, 'workspace')
const nuwaRoot = path.join(base, 'nuwa-skill')

function writeSkill(root, id, { name, description, body }) {
  const dir = path.join(root, id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    ['---', `name: ${id}`, `description: ${description}`, '---', '', body, ''].join('\n'),
    'utf8',
  )
}

// 女娲自带（examples/，只读）—— 顺手造一个最小「女娲包」，让自检能报出包版本
fs.mkdirSync(nuwaRoot, { recursive: true })
fs.writeFileSync(path.join(nuwaRoot, 'package.json'), JSON.stringify({ name: 'huashu-nuwa', version: '2.0.1' }, null, 2), 'utf8')
fs.writeFileSync(
  path.join(nuwaRoot, 'SKILL.md'),
  ['---', 'name: huashu-nuwa', 'description: 女娲造人（测试用最小包）', 'metadata:', '  version: 2.0.1', '---', '', '# 女娲造人', ''].join('\n'),
  'utf8',
)

writeSkill(path.join(nuwaRoot, 'examples'), 'buffett-perspective', {
  name: '沃伦·巴菲特',
  description: '用沃伦·巴菲特的投资视角看问题：先看下行风险与能力圈，再谈收益与持有期。',
  body: '## 心智模型\n\n先问最坏情况，再问收益；好生意的持有期是永久。\n\n## 边界\n\n短线交易、看不懂的科技股不碰。',
})
writeSkill(path.join(nuwaRoot, 'examples'), 'steve-jobs', {
  name: '史蒂夫·乔布斯',
  description: '用史蒂夫·乔布斯的产品视角看问题：先砍到只剩一个真正的重点，再谈实现。',
  body: '## 心智模型\n\n做减法；把复杂度留给工程，把简单留给用户。\n\n## 边界\n\n不讨论财务模型与组织流程。',
})

// 工作区里生成的人物
writeSkill(path.join(workspace, 'skills'), 'pengzhihui-perspective', {
  name: '彭志辉（稚晖君）',
  description: '用彭志辉的工程师视角看问题：先问物理与人的硬约束，再拆系统、排工期。',
  body: '## 心智模型\n\n先问物理允不允许，再问工程排期；把系统拆成器官，一次只讲一个。\n\n## 边界\n\n不讨论纯商业与融资话题。',
})

process.env.DSH_HOME = home
process.env.HUASHU_NUWA_DIR = nuwaRoot

const registered = []
const recorded = { sections: [], routes: [] }
const ctx = {
  logger: { info: (msg) => console.log('[info]', msg), warn: (msg) => console.log('[warn]', msg), error: (msg) => console.log('[error]', msg) },
  effect(fn, label) {
    const disposer = fn()
    return typeof disposer === 'function' ? disposer : () => {}
  },
  inject(names, callback) {
    if (names.includes('webServer')) {
      callback({
        webServer: {
          register(route) {
            recorded.routes.push(route)
            return () => {}
          },
        },
        effect: (fn) => fn(),
      })
    }
  },
  systemPrompt: {
    section(section) {
      recorded.sections.push(section)
      return () => {}
    },
  },
  tools: {
    register(tool) {
      registered.push(tool)
      return () => {}
    },
  },
}

apply(ctx, {
  cwds: [workspace],
  extraRoots: [nuwaRoot],
  discoverCwd: false,
  discoverWorkspaces: false,
})

const tool = (name) => registered.find((item) => item.name === name)
const show = (label, value) => {
  console.log(`\n===== ${label} =====`)
  const text = value?.markdown ?? JSON.stringify(value, null, 2)
  console.log(String(text).slice(0, 2400))
}

const personasTool = tool('nuwa_personas')
const manageTool = tool('nuwa_persona_manage')
const recommendTool = tool('nuwa_persona_recommend')

show('list（全部）', await personasTool.execute({ action: 'list', limit: 8 }))
show('list（生成 + 搜「工程」）', await personasTool.execute({ action: 'list', kind: 'generated', query: '工程' }))
show('detail', await personasTool.execute({ action: 'detail', id: 'buffett-perspective' }))
show('recommend 长期持有', await recommendTool.execute({ question: '这笔钱该不该买这家公司，我打算拿十年', context: '个人投资决策' }))
show('recommend 硬件', await recommendTool.execute({ question: '机器人关节的驱动选型怎么做' }))
show('recommend 无对应', await recommendTool.execute({ question: '今天天气怎么样' }))
show('guide', await personasTool.execute({ action: 'guide' }))

show(
  'save（编辑生成人物画像）',
  await manageTool.execute({
    action: 'save',
    id: 'pengzhihui-perspective',
    displayName: '彭志辉（稚晖君）',
    summary: '先问物理允不允许，再问工程排期。',
    traits: ['先看物理硬约束', '把系统拆成器官', '按硬件到软件的顺序推进'],
    scenarios: ['硬件与机器人方案', '系统架构选型'],
    strengths: ['把复杂工程问题压回物理与量产'],
    limits: ['纯商业与融资话题'],
    tags: ['工程', '硬件'],
    priority: 90,
  }),
)
show('save 自带人物（应被拒绝）', await manageTool.execute({ action: 'save', id: 'steve-jobs', displayName: 'x' }))
show('switch', await manageTool.execute({ action: 'switch', id: 'pengzhihui-perspective', reason: '测试' }))
show('export', await manageTool.execute({ action: 'export' }))
show('archive', await manageTool.execute({ action: 'archive', id: 'pengzhihui-perspective' }))
show('list（归档）', await personasTool.execute({ action: 'list', status: 'archived' }))
show('restore', await manageTool.execute({ action: 'restore', id: 'pengzhihui-perspective' }))
show('status', await personasTool.execute({ action: 'list', limit: 1 }))

const exported = await manageTool.execute({ action: 'export' })
show('import（回灌自己）', await manageTool.execute({ action: 'import', payload: JSON.stringify(exported.payload) }))

console.log('\n===== 系统提示词小节 =====')
const section = recorded.sections[0]
console.log('name/order:', section?.name, section?.order, 'interpolate:', section?.interpolate)
console.log(String(section?.text?.({}) ?? '').slice(0, 1800))

console.log('\n===== 注册了的路由 =====')
for (const route of recorded.routes) console.log(route.kind, route.path)
console.log('\n工具:', registered.map((item) => item.name).join(', '))
console.log('存储目录:', process.env.DSH_HOME)
console.log('registry 存在:', fs.existsSync(path.join(home, 'storages', 'dsh-nuwa-personas', 'registry.json')))
