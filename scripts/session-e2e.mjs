/**
 * 会话档端到端校验：新会话默认没人设、写入即生效、换会话就是没设置、
 * 终止符与清档的区别、缺 sessionId / 未知 id 必须报错、提示词小节注入（compact / full）。
 *
 * 全程用临时 DSH_HOME + 临时工作区（现造两个人物），不读本机的任何真实目录，
 * 也不碰你正在用的注册表，换台机器跑结果一样。
 *
 * 运行：node scripts/session-e2e.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createService, normalizeConfig } from '../lib/index.js'

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-e2e-'))
const home = path.join(base, 'home')
const workspace = path.join(base, 'workspace')

function writePersona(id, name, keyword) {
  const dir = path.join(workspace, 'skills', id)
  fs.mkdirSync(dir, { recursive: true })
  const body = [
    '## 心智模型',
    '',
    `这是 ${name} 的测试正文：${keyword}`,
    '把问题拆成可验证的小步，先找反例，再决定要不要下注；结论要能说清边界。',
    '如果证据不足，就明确说「不知道」，并写清下一步去查什么；不要用语气填空。',
    '以上内容仅用于端到端测试，不包含任何真实人物的观点。',
  ].join('\n')
  fs.writeFileSync(
    path.join(dir, 'SKILL.md'),
    ['---', `name: ${name}`, `description: 用${name}的视角看事情`, '---', '', body].join('\n'),
    'utf8',
  )
}

writePersona('alpha-perspective', '阿尔法', '先看长期结构')
writePersona('beta-perspective', '贝塔', '先看当下证据')

process.env.DSH_HOME = home
process.env.HUASHU_NUWA_DIR = path.join(base, 'no-nuwa-package')

const ctx = {
  logger: { info() {}, warn() {}, error() {} },
  effect: (fn) => (typeof fn() === 'function' ? fn() : () => {}),
  inject() {},
  tools: { register: () => () => {} },
  systemPrompt: { section: () => () => {} },
}
const cfg = normalizeConfig({ cwds: [workspace], extraRoots: [], discoverCwd: false, discoverWorkspaces: false })
const service = createService({ ctx, cfg, logger: ctx.logger })
let failed = 0
const check = (label, ok, extra = '') => {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? `  ${extra}` : ''}`)
}

// ── 起点：新会话什么都不选 ──
const s1 = await service.statusFor({ sessionId: 's1' })
check(
  '全新会话：没人设、也不算「被关掉」',
  s1.effective === null && s1.off === false && s1.mode === 'none',
  `mode=${s1.mode} count=${s1.personas.length}`,
)
check('人物清单带 summary（浮层要用）', s1.personas.every((p) => typeof p.summary === 'string'))
const listedIds = new Set(s1.personas.map((p) => p.id))
check(
  '临时工作区里能看到两个生成人物',
  listedIds.has('alpha-perspective') && listedIds.has('beta-perspective'),
  `count=${s1.personas.length}`,
)

// ── 写入即生效；换会话就是没设置 ──
const setOne = await service.setSession({ id: 'beta-perspective', sessionId: 's1', reason: 'e2e' })
check('写入会话档', setOne.ok === true, setOne.error ?? '')
const s1b = await service.statusFor({ sessionId: 's1' })
check('本会话立即生效', s1b.effective?.id === 'beta-perspective' && s1b.mode === 'session', `name=${s1b.effective?.name}`)
const s2 = await service.statusFor({ sessionId: 's2' })
check('换一个会话就是没人设', s2.effective === null && s2.mode === 'none', `mode=${s2.mode}`)

// ── 终止符：明确「这个会话不要人设」 ──
const off = await service.setSession({ id: null, sessionId: 's1', reason: 'e2e off' })
check('写入终止符', off.ok === true, off.error ?? '')
const s1c = await service.statusFor({ sessionId: 's1' })
check('终止符：不启用人设', s1c.effective === null && s1c.off === true, `mode=${s1c.mode}`)

// ── 清档：恢复成「从没选过」 ──
const cleared = await service.clearSession({ sessionId: 's1' })
const s1d = await service.statusFor({ sessionId: 's1' })
check('清掉后回到「没设置」', cleared.ok === true && s1d.mode === 'none', `mode=${s1d.mode}`)
const clearAgain = await service.clearSession({ sessionId: 's1' })
check('重复清同一个会话不报错', clearAgain.ok === true && clearAgain.cleared === false)

// ── 该报错的地方必须报错（不静默） ──
const unknownId = await service.setSession({ id: 'no-such-persona', sessionId: 's1' })
check('未知 id 被拒', unknownId.ok === false, unknownId.error ?? '')
const noSid = await service.setSession({ id: 'alpha-perspective', sessionId: '' })
check('写入缺 sessionId 被拒', noSid.ok === false, noSid.error ?? '')
const clearNoSid = await service.clearSession({ sessionId: '' })
check('清档缺 sessionId 被拒', clearNoSid.ok === false, clearNoSid.error ?? '')
const noSidStatus = await service.statusFor({})
check(
  '读状态缺 sessionId 明确标记 noSession',
  noSidStatus.noSession === true && noSidStatus.mode === 'no-session' && noSidStatus.effective === null,
  `mode=${noSidStatus.mode}`,
)

// ── 提示词注入：compact / full ──
await service.setSession({ id: 'beta-perspective', sessionId: 's1', reason: 'e2e' })
const text = service.activePromptText({ sessionId: 's1' })
check('注入「当前人物」小节', text.includes('当前人物') && text.includes('贝塔'), `len=${text.length}`)

const fullCfg = normalizeConfig({ ...cfg, injectBody: 'full', injectBodyChars: 1200 })
const serviceFull = createService({ ctx, cfg: fullCfg, logger: ctx.logger })
await serviceFull.setSession({ id: 'beta-perspective', sessionId: 's1', reason: 'e2e full' })
const fullText = serviceFull.activePromptText({ sessionId: 's1' })
check('full 档注入正文', fullText.length > text.length, `compact=${text.length} full=${fullText.length}`)

const detail = service.personaDetail('beta-perspective')
check('画像正文可读', detail.ok === true && detail.body.length > 100)

fs.rmSync(base, { recursive: true, force: true })
if (failed > 0) {
  console.error(`\n${failed} 项失败`)
  process.exit(1)
}
console.log('\n全部通过')
