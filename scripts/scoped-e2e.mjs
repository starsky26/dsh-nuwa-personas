/**
 * 三档范围的端到端校验：会话 → 工作区 → 全局的优先级、终止符、缺 sessionId 的拒绝、
 * 以及「当前人物」提示词小节的注入（compact / full 两档）。
 *
 * 全程用临时 DSH_HOME + 临时工作区（现造两个人物），不读本机的任何真实目录，
 * 也不碰你正在用的注册表，换台机器跑结果一样。
 *
 * 运行：node scripts/scoped-e2e.mjs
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

const s1 = await service.statusFor({ sessionId: 's1', cwd: workspace })
check(
  '全新注册表：没有人物、也不算「被关掉」',
  s1.effective === null && s1.sessionOff === false && s1.mode === 'none',
  `mode=${s1.mode} count=${s1.personas.length}`,
)
check('人物清单带 summary（浮层要用）', s1.personas.every((p) => typeof p.summary === 'string'))
const listedIds = new Set(s1.personas.map((p) => p.id))
check(
  '临时工作区里能看到两个生成人物',
  listedIds.has('alpha-perspective') && listedIds.has('beta-perspective'),
  `count=${s1.personas.length}`,
)

const setSession = await service.setScoped({
  scope: 'session',
  id: 'beta-perspective',
  sessionId: 's1',
  reason: 'e2e',
})
check('会话档写入', setSession.ok === true, setSession.error ?? '')
const s1b = await service.statusFor({ sessionId: 's1', cwd: workspace })
check(
  '会话档生效',
  s1b.effective?.id === 'beta-perspective' && s1b.mode === 'session',
  `name=${s1b.effective?.name}`,
)

const setWs = await service.setScoped({
  scope: 'workspace',
  id: 'alpha-perspective',
  cwd: workspace,
  reason: 'e2e',
})
check('工作区档写入', setWs.ok === true, setWs.error ?? '')
const s2 = await service.statusFor({ sessionId: 's2', cwd: workspace })
check('新会话落到工作区档', s2.effective?.id === 'alpha-perspective' && s2.mode === 'workspace')
check(
  '会话档优先级更高',
  (await service.statusFor({ sessionId: 's1', cwd: workspace })).effective?.id === 'beta-perspective',
)

const off = await service.setScoped({ scope: 'session', id: null, sessionId: 's1', reason: 'e2e off' })
check('会话档写终止符', off.ok === true, off.error ?? '')
const s1c = await service.statusFor({ sessionId: 's1', cwd: workspace })
check('终止符挡住工作区回落', s1c.effective === null && s1c.sessionOff === true, `mode=${s1c.mode}`)

const bad = await service.setScoped({ scope: 'session', id: 'no-such-persona', sessionId: 's1' })
check('未知 id 被拒', bad.ok === false, bad.error ?? '')
const noSid = await service.setScoped({ scope: 'session', id: 'alpha-perspective', sessionId: '' })
check('会话档缺 sessionId 被拒', noSid.ok === false, noSid.error ?? '')

// ── 清档：清掉最窄的档才会回落；「清档」与「终止符」是两件事 ──
const clearSession = await service.setScoped({ scope: 'session', clear: true, sessionId: 's1' })
const afterClear = await service.statusFor({ sessionId: 's1', cwd: workspace })
check(
  '清掉会话档（含终止符）后回落到工作区档',
  clearSession.ok === true && afterClear.mode === 'workspace',
  `mode=${afterClear.mode}`,
)
const clearAgain = await service.setScoped({ scope: 'session', clear: true, sessionId: 's1' })
check('重复清同一档不报错', clearAgain.ok === true && clearAgain.cleared === false)
const clearWs = await service.setScoped({ scope: 'workspace', clear: true, cwd: workspace })
const afterClearWs = await service.statusFor({ sessionId: 's1', cwd: workspace })
check('清掉工作区档后谁都不选', clearWs.ok === true && afterClearWs.mode === 'none', `mode=${afterClearWs.mode}`)
const clearNoCwd = await service.setScoped({ scope: 'workspace', clear: true })
check('清工作区档缺 cwd 被拒', clearNoCwd.ok === false, clearNoCwd.error ?? '')

await service.setScoped({ scope: 'session', id: 'beta-perspective', sessionId: 's1', reason: 'e2e' })
const text = service.activePromptText({ sessionId: 's1', cwd: workspace })
check('注入「当前人物」小节', text.includes('当前人物') && text.includes('贝塔'), `len=${text.length}`)
check('注入小节说明生效档位', text.includes('会话'))
const fullCfg = normalizeConfig({ ...cfg, injectBody: 'full', injectBodyChars: 1200 })
const serviceFull = createService({ ctx, cfg: fullCfg, logger: ctx.logger })
// 会话档只存进程内存：新实例不会继承上面那个 service 的会话选择，得自己再选一次。
await serviceFull.setScoped({ scope: 'session', id: 'beta-perspective', sessionId: 's1', reason: 'e2e full' })
const fullText = serviceFull.activePromptText({ sessionId: 's1', cwd: workspace })
check('full 档注入正文', fullText.length > text.length, `compact=${text.length} full=${fullText.length}`)

const detail = service.personaDetail('beta-perspective')
check('画像正文可读', detail.ok === true && detail.body.length > 100)

fs.rmSync(base, { recursive: true, force: true })
if (failed > 0) {
  console.error(`\n${failed} 项失败`)
  process.exit(1)
}
console.log('\n全部通过')