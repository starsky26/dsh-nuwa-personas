/**
 * 冒烟测试：用假 ctx 把插件跑起来，走一遍真实目录（只读）+ 临时存储（可写）。
 * 运行：node test/smoke.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/index.js'

const workspace = path.resolve(import.meta.dirname, '..', '..')
const nuwaRoot = path.join(workspace, 'nuwa-skill')

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-personas-home-'))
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

apply(ctx, { cwds: [workspace], extraRoots: [nuwaRoot] })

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
show('list（生成 + 搜「投资」）', await personasTool.execute({ action: 'list', kind: 'generated', query: '投资' }))
show('detail', await personasTool.execute({ action: 'detail', id: 'buffett-perspective' }))
show('recommend 长期持有', await recommendTool.execute({ question: '这笔钱该不该买这家公司，我打算拿十年', context: '个人投资决策' }))
show('recommend 硬件', await recommendTool.execute({ question: '机器人关节的驱动选型怎么做' }))
show('recommend 无对应', await recommendTool.execute({ question: '今天天气怎么样' }))
show('guide', await personasTool.execute({ action: 'guide' }))

show(
  'save（编辑生成人物画像）',
  await manageTool.execute({
    action: 'save',
    id: 'buffett-perspective',
    displayName: '沃伦·巴菲特',
    summary: '先问最坏情况再问收益，把好生意的持有期设成永久。',
    traits: ['先看下行风险', '能力圈', '安全边际'],
    scenarios: ['长期持有决策', '资本配置'],
    strengths: ['把复杂投资问题压回生意本质'],
    limits: ['短线交易', '看不懂的科技股'],
    tags: ['投资', '商业'],
    priority: 90,
  }),
)
show('save 自带人物（应被拒绝）', await manageTool.execute({ action: 'save', id: 'steve-jobs', displayName: 'x' }))
show('switch', await manageTool.execute({ action: 'switch', id: 'buffett-perspective', reason: '测试' }))
show('export', await manageTool.execute({ action: 'export' }))
show('archive', await manageTool.execute({ action: 'archive', id: 'buffett-perspective' }))
show('list（归档）', await personasTool.execute({ action: 'list', status: 'archived' }))
show('restore', await manageTool.execute({ action: 'restore', id: 'buffett-perspective' }))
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