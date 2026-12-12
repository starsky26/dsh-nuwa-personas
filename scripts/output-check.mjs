/**
 * 输出合法性检查：宿主要求工具输出必须是「无损 JSON」——不能有 undefined / NaN / Infinity /
 * BigInt / 函数 / 循环引用。这里把每个工具的所有主要分支跑一遍，递归扫描返回值。
 *
 * 运行：node scripts/output-check.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../lib/index.js'

const workspace = path.resolve(import.meta.dirname, '..', '..')
const nuwaRoot = path.join(workspace, 'nuwa-skill')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-out-'))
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
apply(ctx, { cwds: [workspace], extraRoots: [nuwaRoot] })

const problems = []
function scan(value, at) {
  if (value === null) return
  const type = typeof value
  if (type === 'undefined') return problems.push(`${at} = undefined`)
  if (type === 'number' && !Number.isFinite(value)) return problems.push(`${at} = ${value}`)
  if (type === 'bigint') return problems.push(`${at} = BigInt`)
  if (type === 'function') return problems.push(`${at} = function`)
  if (type === 'symbol') return problems.push(`${at} = symbol`)
  if (Array.isArray(value)) return value.forEach((item, i) => scan(item, `${at}[${i}]`))
  if (type === 'object') {
    if (value instanceof Date) return
    for (const [key, item] of Object.entries(value)) scan(item, `${at}.${key}`)
  }
}

const call = async (name, args) => {
  const tool = registered.find((item) => item.name === name)
  const result = await tool.execute(args, {})
  const at = `${name}(${JSON.stringify(args)})`
  scan(result, at)
  try {
    const round = JSON.parse(JSON.stringify(result))
    if (JSON.stringify(round) !== JSON.stringify(result)) problems.push(`${at}: JSON 往返不一致`)
  } catch (error) {
    problems.push(`${at}: 不能序列化（${error.message}）`)
  }
  return result
}

const list = await call('nuwa_personas', { action: 'list' })
const generated = list.personas.find((item) => item.kind === 'generated')
const id = generated?.id

await call('nuwa_personas', { action: 'list', query: '投资', kind: 'generated' })
await call('nuwa_personas', { action: 'list', status: 'corrupt', limit: 3 })
await call('nuwa_personas', { action: 'detail', id })
await call('nuwa_personas', { action: 'guide' })
await call('nuwa_persona_recommend', { question: '长期持有的好生意要不要卖' })
await call('nuwa_persona_recommend', { question: '今天吃什么' })
await call('nuwa_persona_recommend', { question: '做硬件原型' })
await call('nuwa_persona_manage', { action: 'save', id, summary: '测试摘要' })
await call('nuwa_persona_manage', { action: 'export' })
await call('nuwa_persona_manage', { action: 'switch', id })
await call('nuwa_persona_manage', { action: 'archive', id })
await call('nuwa_persona_manage', { action: 'restore', id })

// 再跑一遍「只有损坏的自带人物、没有任何生成人物」的极端场景：
// 宿主里没有注册表、工作区没登记时就是这个样子，之前它曾在真机上被判定为「非无损 JSON」。
const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-out-empty-'))
process.env.DSH_HOME = emptyHome
const bare = []
const dryCtx = {
  logger: { info: () => {}, warn: () => {}, error: () => {} },
  effect: (fn) => fn() ?? (() => {}),
  inject: (names, callback) => {
    if (names.includes('webServer')) callback({ webServer: { register: () => () => {} }, effect: (fn) => fn() })
  },
  systemPrompt: { section: () => () => {} },
  tools: { register: (tool) => (bare.push(tool), () => {}) },
}
apply(dryCtx, { extraRoots: [nuwaRoot], cwds: [path.join(workspace, 'no-such-workspace')] })
const bareCall = async (name, args) => {
  const tool = bare.find((item) => item.name === name)
  const result = await tool.execute(args, {})
  const at = `[空库] ${name}(${JSON.stringify(args)})`
  try {
    const round = JSON.parse(JSON.stringify(result))
    if (JSON.stringify(round) !== JSON.stringify(result)) problems.push(`${at}: JSON 往返不一致`)
  } catch (error) {
    problems.push(`${at}: 不能序列化（${error.message}）`)
  }
  scan(result, at)
  return result
}
await bareCall('nuwa_personas', { action: 'list' })
await bareCall('nuwa_personas', { action: 'detail', id: 'not-there' })
await bareCall('nuwa_persona_recommend', { question: '随便问点什么' })
await bareCall('nuwa_personas', { action: 'guide' })
fs.rmSync(emptyHome, { recursive: true, force: true })

fs.rmSync(home, { recursive: true, force: true })
if (problems.length > 0) {
  console.error('发现非无损 JSON 输出：')
  for (const problem of problems) console.error(` - ${problem}`)
  process.exit(1)
}
console.log('OK：所有工具输出都是无损 JSON')