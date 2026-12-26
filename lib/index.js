/**
 * dsh-nuwa-personas —— huashu-nuwa（女娲造人）的配套人物库插件。
 *
 * 它不造人（那是女娲的事），它管人：
 *  - 把女娲自带的 15 个示例人物 + 你生成的人物放在一个库里（明确标识自带/生成）
 *  - 给每个人物一份可编辑的画像（特点/场景/优势/局限/标签/优先级）
 *  - 按问题推荐最合适的人物，并给出可核对的理由与置信度
 *  - 给出一张「什么场景该用谁」的对照表
 *
 * 事实来源只有两处：磁盘上的 SKILL.md（文件是事实）与注册表里的画像（你的编辑是事实）。
 * 两者不一致时如实标出来（updated/missing/corrupt），绝不猜。
 *
 * @module dsh-nuwa-personas
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import * as pathModule from 'node:path'
import { registerRoutes } from './http.js'
import { parseFrontmatter } from './frontmatter.js'
import { buildGuide, explainPersona, guideToMarkdown } from './guide.js'
import { recommendPersona } from './recommend.js'
import { clearScanCache, discoverSkillRoots, readBundledLibrary, readKnownWorkspaces, readNuwaExamples, resolveNuwaPackage, scanRoot } from './scan.js'
import {
  appendLog,
  archivePersona,
  defaultState,
  exportPayload,
  importPayload,
  loadState,
  purgePersona,
  restorePersona,
  saveState,
  STATE_VERSION,
  upsertPersona,
} from './registry.js'
import { normalizeScoped, resolveSessionChoice, SESSION_SCOPE } from './scope.js'
import { buildView } from './view.js'
import {
  asArray,
  createLogger,
  dataDir,
  dshHome,
  ensureDirSync,
  exportsDir,
  fileExists,
  readJsonFile,
  readTextFile,
  registryPath,
  slugify,
  toLosslessJson,
  truncate,
  tryWithFileLockSync,
  withFileLock,
  writeJsonAtomic,
} from './util.js'

export const name = 'dsh-nuwa-personas'

/** 版本号只从 package.json 读，避免 index.js / 导出包 / 状态接口三处各写一个。 */
const PLUGIN_VERSION = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    return typeof pkg.version === 'string' && pkg.version.length > 0 ? pkg.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
})()
/** systemPrompt / tools 是必需依赖；webServer 走 ctx.inject，缺失时面板接口自动跳过。 */
export const inject = ['systemPrompt', 'tools']

export const DEFAULT_CONFIG = {
  /** 总开关：关掉后不注册工具、不注入提示词（面板数据接口也一并关闭）。 */
  enabled: true,
  /** 附加的人物根目录（不传则自动扫描 DSH_HOME/skills、工作区 .dsh/skills、女娲 examples）。 */
  extraRoots: [],
  /** 额外的工作区目录（每个目录会尝试 <cwd>/.dsh/skills）。 */
  cwds: [],
  /** 提示词小节顺序。 */
  order: 24,
  /** 是否注入「人物库」提示词小节。 */
  includeSystemPrompt: true,
  /** 是否把自带人物（examples）纳入库。 */
  includeBundled: true,
  /** 是否从 DSH 的 workspace 索引里发现工作区（面板拿不到会话 cwd 时靠它）。 */
  discoverWorkspaces: true,
  /** 是否把宿主进程的 cwd 也当成工作区扫描（测试里关掉，避免读到仓库里碰巧存在的 skills/）。 */
  discoverCwd: true,
  /** 视图缓存毫秒数（每次读最多扫一遍文件）。 */
  cacheTtlMs: 5000,
  /** 提示词里最多列几个人物。 */
  maxPromptPersonas: 12,
  /** 「当前人物」硬指令小节的 order（默认压在人物库目录小节前面）。 */
  activeOrder: 23,
  /**
   * 选中人物时往提示词里注入多少内容：
   *  - 'compact'：指令 + 画像摘要（默认，省钱且够用）
   *  - 'full'：指令 + SKILL.md 正文（截断到 injectBodyChars）
   *  - 'none'：只注入「谁被选中了」这一句，不注入正文
   */
  injectBody: 'compact',
  /** 'full' 时正文最多注入多少个字符。 */
  injectBodyChars: 8000,
  /** HTTP 面板数据接口前缀。 */
  basePath: '/dsh-nuwa-personas',
}

export function apply(ctx, config = {}) {
  const cfg = normalizeConfig(config)
  const logger = createLogger(ctx)
  if (!cfg.enabled) {
    logger.info?.('已禁用（enabled=false）：不注册工具与人物库接口')
    return
  }
  ensureDirSync(dataDir())

  const service = createService({ ctx, cfg, logger })

  // ── 工具 ──────────────────────────────────────────────────────────
  const tools = createTools(service).map((tool) => {
    const execute = tool.execute
    return {
      ...tool,
      async execute(args, context) {
        // 工具调用是唯一能拿到「当前会话工作目录」的入口：顺手记下来，后面的扫描才看得见工作区人物。
        service.noteSession?.(context)
        // 宿主按「无损 JSON」校验返回值：undefined/NaN 一律收敛成 null，别让一条悬空字段废掉整次调用。
        return toLosslessJson(await execute(args, context))
      },
    }
  })
  for (const tool of tools) {
    ctx.effect(() => ctx.tools.register(tool), `${name} ${tool.name}`)
  }

  // ── 提示词：只给「怎么选人」，不替模型预设立场 ────────────────────
  if (cfg.includeSystemPrompt) {
    ctx.effect(
      () =>
        ctx.systemPrompt.section({
          name: 'nuwa-personas',
          order: cfg.order,
          text: (context) => service.promptText(context),
          interpolate: false,
        }),
      `${name} system prompt section`,
    )
    // 「当前人物」硬指令：用户选了谁，就照谁演——不再让模型自己再判一次。
    // 放在目录小节前面（order 更小），因为它不是建议，是这一轮的事实前提。
    ctx.effect(
      () =>
        ctx.systemPrompt.section({
          name: 'nuwa-personas:active',
          order: cfg.activeOrder,
          text: (context) => service.activePromptText(context),
          interpolate: false,
        }),
      `${name} active persona section`,
    )
  }

  // ── 面板数据接口（同源、只回环） ─────────────────────────────────
  ctx.inject(['webServer'], (scope) => {
    const disposers = []
    scope.effect(
      () =>
        registerRoutes({
          webServer: scope.webServer,
          basePath: cfg.basePath,
          aliasBasePath: cfg.basePath === DEFAULT_CONFIG.basePath ? undefined : DEFAULT_CONFIG.basePath,
          service,
          logger,
          disposers,
        }),
      `${name} http routes`,
    )
    scope.effect(() => () => {
      for (const item of disposers.splice(0)) {
        try {
          item.dispose()
        } catch {
          /* 单个路由释放失败不影响其余 */
        }
      }
    }, `${name} http routes dispose`)
  })

  logger.info?.(
    `已加载：数据目录 ${dataDir()}；人物根目录 ${cfg.extraRoots.length} 个附加（其余自动扫描）；` +
      `工具 3 个、提示词小节 ${cfg.includeSystemPrompt ? '开' : '关'}`,
  )
}

/**
 * 注入档位容错：写 FULL / Full 也算 full（配置是手写的，大小写不该变成静默回落）。
 * @param {unknown} value
 * @returns {'full' | 'compact' | 'none'}
 */
function normalizeInjectBody(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return text === 'full' || text === 'compact' || text === 'none' ? text : DEFAULT_CONFIG.injectBody
}

export function normalizeConfig(config = {}) {
  const merged = { ...DEFAULT_CONFIG, ...(config ?? {}) }
  return {
    ...merged,
    extraRoots: asArray(merged.extraRoots, { max: 20, itemMax: 400 }),
    cwds: asArray(merged.cwds, { max: 20, itemMax: 400 }),
    order: Number.isFinite(merged.order) ? merged.order : DEFAULT_CONFIG.order,
    cacheTtlMs: Number.isFinite(merged.cacheTtlMs) ? Math.max(0, merged.cacheTtlMs) : DEFAULT_CONFIG.cacheTtlMs,
    maxPromptPersonas: Number.isFinite(merged.maxPromptPersonas)
      ? Math.max(0, Math.min(40, merged.maxPromptPersonas))
      : DEFAULT_CONFIG.maxPromptPersonas,
    activeOrder: Number.isFinite(merged.activeOrder) ? merged.activeOrder : DEFAULT_CONFIG.activeOrder,
    injectBody: normalizeInjectBody(merged.injectBody),
    injectBodyChars: Number.isFinite(Number(merged.injectBodyChars))
      ? Math.max(400, Math.min(64000, Math.floor(Number(merged.injectBodyChars))))
      : DEFAULT_CONFIG.injectBodyChars,
    basePath: String(merged.basePath ?? DEFAULT_CONFIG.basePath).replace(/\/+$/, '') || DEFAULT_CONFIG.basePath,
  }
}

/** 会话档上限：超过就按 at 淘汰最旧的一条。 */
const SESSION_LIMIT = 500

/**
 * 读会话档（session-personas.json）。
 * 坏文件/坏条目直接当没有，绝不因为一条记录让整个插件起不来。
 *
 * @param {string} file
 * @returns {Map<string, { id: string | null, at: string | null, reason: string | null }>}
 */
function loadSessionPersonas(file) {
  const map = new Map()
  const read = readJsonFile(file)
  if (!read.ok || read.value === null || typeof read.value !== 'object' || Array.isArray(read.value)) return map
  for (const [sessionId, entry] of Object.entries(read.value)) {
    if (typeof sessionId !== 'string' || sessionId.trim().length === 0) continue
    // 形状收敛只认 scope.js 那一份实现：坏条目当「没设置」，不猜 id。
    const scoped = normalizeScoped(entry)
    if (scoped === undefined) continue
    map.set(sessionId.trim(), {
      id: scoped.id,
      at: scoped.at ?? null,
      reason: scoped.reason ?? null,
    })
  }
  if (map.size > SESSION_LIMIT) {
    const ordered = [...map.entries()].sort((a, b) => String(a[1].at ?? '').localeCompare(String(b[1].at ?? '')))
    for (const [sessionId] of ordered.slice(0, ordered.length - SESSION_LIMIT)) map.delete(sessionId)
  }
  return map
}

// ────────────────────────────────────────────────────────────────────
// Service：工具与 HTTP 共用的唯一事实入口
// ────────────────────────────────────────────────────────────────────
export function createService({ ctx, cfg, logger }) {
  const storeFile = registryPath()
  let cache = { at: 0, value: undefined }
  const invalidate = () => {
    cache = { at: 0, value: undefined }
  }
  /** 本次进程里从会话上下文学到的 cwd（工具调用/提示词渲染时记录）。 */
  const learnedCwds = []
  /**
   * 会话档：sessionId → { id: string | null, at: string }。
   * 落盘到 session-personas.json：选了人物后，刷新页面/重启 DSH 仍在这个会话里生效，
   * 直到用户手动换人或选「不启用人设」。
   */
  const sessionStoreFile = pathModule.join(dataDir(), 'session-personas.json')
  let sessionPersonas = loadSessionPersonas(sessionStoreFile)
  const sessionFileMtime = () => {
    try {
      return statSync(sessionStoreFile).mtimeMs
    } catch {
      return 0
    }
  }
  let sessionMtimeMs = sessionFileMtime()
  /** 别的 DSH 进程改过会话档时，读路径跟着重载，避免一直用启动时的旧快照。 */
  const reloadSessionPersonasIfChanged = () => {
    const mtimeMs = sessionFileMtime()
    if (mtimeMs === sessionMtimeMs) return
    sessionPersonas = loadSessionPersonas(sessionStoreFile)
    sessionMtimeMs = mtimeMs
  }
  /** 把会话档写盘；失败就把错误交给调用方，别假装选上了。 */
  const persistSessionPersonas = (map = sessionPersonas) => {
    try {
      writeJsonAtomic(sessionStoreFile, Object.fromEntries(map))
      sessionMtimeMs = sessionFileMtime()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }
  /** 会话档是「读盘→改→写回」，与注册表一样必须跨进程串行，进程内也要排队。 */
  let sessionQueue = Promise.resolve()
  function mutateSession(task) {
    const run = sessionQueue.then(async () => {
      try {
        return await withFileLock(sessionStoreFile, async () => {
          // 锁内重读：另一个进程可能刚改过，不能拿内存里的旧 Map 覆盖它。
          sessionPersonas = loadSessionPersonas(sessionStoreFile)
          const result = await task(sessionPersonas)
          return result
        })
      } catch (error) {
        return { ok: false, error: `会话人设写入失败：${error instanceof Error ? error.message : String(error)}` }
      }
    })
    sessionQueue = run.catch(() => {})
    return run
  }
  /** SKILL.md 正文缓存（key = 路径 + 字节数），避免每轮都读盘。 */
  const bodyCache = new Map()

  /**
   * 汇总要扫描的工作区目录。
   * 顺序：配置 → 会话里学到的 → DSH 的 workspace 索引 → 宿主进程 cwd。
   * 面板走 HTTP 时前两项可能为空，靠 workspace 索引兜住「已生成的人物」。
   */
  function collectCwds(state) {
    const out = []
    const push = (dir) => {
      if (typeof dir !== 'string' || dir.trim().length === 0) return
      const value = dir.trim()
      if (!out.includes(value)) out.push(value)
    }
    for (const dir of cfg.cwds) push(dir)
    for (const dir of state?.settings?.cwds ?? []) push(dir)
    for (const dir of learnedCwds) push(dir)
    if (cfg.discoverWorkspaces !== false) {
      for (const dir of readKnownWorkspaces()) push(dir)
    }
    if (cfg.discoverCwd !== false) push(process.cwd())
    return out
  }

  /** 从任意上下文里捞出会话工作目录；拿不到就返回 undefined（不猜）。 */
  function sessionCwdOf(context) {
    const candidates = [
      context?.agent?.session?.header?.cwd,
      context?.session?.header?.cwd,
      context?.cwd,
      () => ctx.agent?.session?.header?.cwd,
    ]
    for (const candidate of candidates) {
      let value
      try {
        value = typeof candidate === 'function' ? candidate() : candidate
      } catch {
        value = undefined
      }
      if (typeof value === 'string' && value.trim().length > 0) return value.trim()
    }
    return undefined
  }

  /** 记录会话 cwd：新出现的工作区会让缓存失效，下一次扫描就能看到它的人物。 */
  function noteSession(context) {
    const cwd = sessionCwdOf(context)
    if (!cwd || learnedCwds.includes(cwd)) return
    learnedCwds.push(cwd)
    invalidate()
  }

  /** 从上下文里捞出会话 id；拿不到就返回 undefined（会话档自动跳过）。 */
  function sessionIdOf(context) {
    const candidates = [
      context?.agent?.session?.header?.id,
      context?.session?.header?.id,
      context?.sessionId,
      context?.agent?.sessionId,
      () => ctx.agent?.session?.header?.id,
    ]
    for (const candidate of candidates) {
      let value
      try {
        value = typeof candidate === 'function' ? candidate() : candidate
      } catch {
        value = undefined
      }
      if (typeof value === 'string' && value.trim().length > 0) return value.trim()
    }
    return undefined
  }

  /**
   * **唯一的人选解析入口**：界面显示的 effective 与提示词注入必须都走这里。
   *
   * 只有一个档：**会话**。新会话没有记录 = 没有人设，不存在任何跨会话的默认人物。
   * 这是产品决定（每个会话从干净状态开始），不是遗漏——所以这里没有「回落」路径，
   * 只有三种结论：没人选、明确不启用、选了但当前不可用。
   *
   * @param {{ sessionId?: string }} input
   */
  function resolvePersona({ sessionId } = {}) {
    reloadSessionPersonasIfChanged()
    const view = loadView()
    const sid = typeof sessionId === 'string' && sessionId.trim().length > 0 ? sessionId.trim() : undefined
    const base = {
      id: null,
      persona: undefined,
      sessionId: sid,
      scope: SESSION_SCOPE,
      set: false,
      // 拿不到 sessionId = 不知道这是哪个会话。界面必须把这件事说出来（noSession），
      // 不能假装「没人选」——那正是「以为生效、实际没生效」的典型。
      noSession: sid === undefined,
      off: false,
      unavailable: /** @type {string | null} */ (null),
      view,
    }
    if (sid === undefined) return base
    const byId = new Map(view.personas.map((persona) => [persona.id, persona]))
    const choice = resolveSessionChoice(sessionPersonas.get(sid), {
      usable: (id) => byId.get(id)?.available === true,
    })
    const persona = choice.id === null ? undefined : byId.get(choice.id)
    return {
      ...base,
      id: choice.id,
      persona,
      set: choice.set,
      off: choice.off,
      unavailable: choice.unavailable,
    }
  }

  /** 读一个人的 SKILL.md 正文（去掉 frontmatter），带按字节数失效的缓存。 */
  function bodyOf(persona) {
    const file = persona?.sourcePath
    if (typeof file !== 'string' || file.length === 0) return ''
    const key = `${file}:${persona.bytes ?? ''}`
    if (bodyCache.has(key)) return bodyCache.get(key)
    const read = readTextFile(file, { limit: 256 * 1024 })
    if (!read.ok) return ''
    const parsed = parseFrontmatter(read.text)
    const body = typeof parsed?.body === 'string' ? parsed.body.trim() : ''
    bodyCache.set(key, body)
    if (bodyCache.size > 64) {
      const oldest = bodyCache.keys().next().value
      if (oldest !== undefined) bodyCache.delete(oldest)
    }
    return body
  }

  /** 选中人物时注入的「正文部分」：按 cfg.injectBody 决定给多少。 */
  function injectedBodyOf(persona) {
    if (cfg.injectBody === 'none') return ''
    if (cfg.injectBody === 'full') {
      const text = bodyOf(persona)
      return text.length > cfg.injectBodyChars ? `${text.slice(0, cfg.injectBodyChars)}\n\n（正文过长，已截断）` : text
    }
    const profile = persona?.profile ?? {}
    const lines = []
    if (profile.summary) lines.push(profile.summary)
    const row = (label, items) => {
      const list = Array.isArray(items) ? items.filter((item) => typeof item === 'string' && item.length > 0) : []
      if (list.length > 0) lines.push(`${label}：${list.join('、')}`)
    }
    row('特点', profile.traits)
    row('适用场景', profile.scenarios)
    row('优势', profile.strengths)
    row('局限', profile.limits)
    return lines.join('\n')
  }

  /**
   * 「当前人物」硬指令小节：用户选了谁就照谁演。
   * 这是「切了真的会演」的唯一保障——不靠模型自己再判断一次。
   */
  function activePromptText(context) {
    try {
      // includeSystemPrompt=false 是「别往提示词里加东西」的总开关；injectBody='none' 只表示不加正文，
      // 「这一轮是谁」还是要说的，否则界面上选了人、模型却完全不知道。
      if (cfg.includeSystemPrompt === false) return ''
      const sessionId = sessionIdOf(context)
      const cwd = sessionCwdOf(context)
      if (cwd) noteSession(context)
      const resolved = resolvePersona({ sessionId, cwd })
      const persona = resolved.persona
      if (persona === undefined) return ''
      const body = injectedBodyOf(persona)
      const lines = [
        `## 当前人物：${persona.name}`,
        `用户在这个会话里选定了「${persona.name}」（id: ${persona.id}，skill: ${persona.skillName ?? persona.id}）。`,
        body.length > 0
          ? cfg.injectBody === 'compact'
            ? '上面是人物画像摘要（compact 模式，未注入 SKILL.md 全文）：直接按它的视角与口吻作答；需要完整方法论时再加载该技能，不要凭想象补造细节。'
            : '人物正文已注入在下面：直接用它的视角与口吻作答，不必再读一遍 SKILL.md。'
          : `回答前先调用 skill 工具加载该技能全文（若该技能没注册，直接用 Read 读取 ${persona.sourcePath ?? persona.skillName ?? persona.id} 的 SKILL.md），然后全程用其视角与口吻作答。`,
        '不要再调用 nuwa_persona_recommend 判断该用谁；除用户明确要求切换，本会话不自行更换人物。',
        '人物只影响「怎么想、怎么讲」，不影响事实准确性：不要为模仿语气而编造事实。',
      ]
      if (body.length > 0) lines.push('', body)
      return lines.join('\n')
    } catch (error) {
      logger.warn?.(`当前人物提示词生成失败：${error?.stack ?? error}`)
      return ''
    }
  }

  /**
   * 设置**这个会话**的人设。这是唯一的选择入口。
   *
   * `id: null` 是「这个会话不启用人设」——终止符，不是「清除」（那会让界面显示
   * 和别人不一样的东西）。想回到「没设置」用 clearSession。
   *
   * @param {{ sessionId?: string, id?: string | null, reason?: string }} input
   */
  async function setSession(input = {}) {
    const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
    if (sessionId.length === 0) {
      // 没有 sessionId 就没有任何地方可落。旧版这里会悄悄回落「全局」，
      // 用户以为只改了当前会话，实际改的是所有会话——典型的假成功，现在直接报错。
      return {
        ok: false,
        error: '这个入口拿不到会话 id，无法设置人设：请从聊天输入框上方的小条 / 推荐卡片里选（那里带着 sessionId），或在请求体里补上 sessionId',
      }
    }
    const id = input.id === null || input.id === undefined || input.id === '' ? null : String(input.id).trim()
    const view = loadView()
    if (id !== null) {
      const target = view.personas.find((persona) => persona.id === id)
      if (target === undefined) {
        return { ok: false, error: `人物库里没有「${id}」：请先 list 确认 id` }
      }
      // 选一个不可用的人 = 界面显示已选中、提示词里却没有它。宁可选不上，也不要假选中。
      if (target.available !== true) {
        return {
          ok: false,
          error: `「${id}」当前不可用（${target.archived === true ? '已归档' : 'SKILL.md 缺失'}）：先恢复它，或换一个人`,
        }
      }
    }
    return mutateSession((map) => {
      const previous = map.get(sessionId)
      map.set(sessionId, {
        id,
        at: new Date().toISOString(),
        reason: typeof input.reason === 'string' ? truncate(input.reason, 200) : null,
      })
      if (map.size > SESSION_LIMIT) {
        // 按 at 淘汰最旧的，且不能淘汰刚选中的这条；Map 的插入顺序不是时间顺序。
        const ordered = [...map.entries()]
          .filter(([key]) => key !== sessionId)
          .sort((a, b) => String(a[1].at ?? '').localeCompare(String(b[1].at ?? '')))
        while (map.size > SESSION_LIMIT && ordered.length > 0) {
          map.delete(ordered.shift()[0])
        }
      }
      const persisted = persistSessionPersonas(map)
      if (!persisted.ok) {
        // 写盘失败就把内存退回到磁盘上的真实内容，避免「界面选上了、重启又没了」。
        sessionPersonas = loadSessionPersonas(sessionStoreFile)
        sessionMtimeMs = sessionFileMtime()
        return { ok: false, error: `会话人设写入失败：${persisted.error}` }
      }
      return { ok: true, scope: 'session', id, sessionId, previous: previous?.id ?? null }
    })
  }

  /**
   * 把会话恢复成「从没选过」。已清过也算成功：界面重放一次不该报错。
   * 保留同步签名（调用方有同步用法）；与 setSession 共用同一把跨进程文件锁。
   *
   * @param {{ sessionId?: string }} input
   */
  function clearSession(input = {}) {
    const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
    if (sessionId.length === 0) return { ok: false, error: '清除会话人设需要一个 sessionId' }
    try {
      const locked = tryWithFileLockSync(sessionStoreFile, () => {
        sessionPersonas = loadSessionPersonas(sessionStoreFile)
        const existed = sessionPersonas.get(sessionId)
        if (existed !== undefined) {
          sessionPersonas.delete(sessionId)
          const persisted = persistSessionPersonas(sessionPersonas)
          if (!persisted.ok) {
            // 清档也要落盘成功才算数，否则刷新后人物又回来了。
            sessionPersonas = loadSessionPersonas(sessionStoreFile)
            return { ok: false, error: `会话人设写入失败：${persisted.error}` }
          }
        }
        return { ok: true, scope: 'session', cleared: existed !== undefined, sessionId }
      })
      if (!locked.ok) {
        return { ok: false, error: `清除会话人设失败：会话档正被另一个写入占用，请稍后重试` }
      }
      return locked.value
    } catch (error) {
      sessionPersonas = loadSessionPersonas(sessionStoreFile)
      return { ok: false, error: `清除会话人设失败：${error instanceof Error ? error.message : String(error)}` }
    }
  }

  /** 给输入框上方小条用的状态：只回元数据（正文走 /persona?id=）。 */
  function statusFor({ sessionId } = {}) {
    const resolved = resolvePersona({ sessionId })
    const view = resolved.view
    const persona = resolved.persona
    return {
      ok: true,
      plugin: name,
      version: PLUGIN_VERSION,
      // 让客户端用**真实** basePath，不再依赖编译进 bundle 的硬编码常量：
      // 用户改了配置里的 basePath，面板/小条会跟着走，而不是静默 404。
      basePath: cfg.basePath,
      sessionId: resolved.sessionId ?? null,
      // 拿不到 sessionId = 这个界面上任何「选人」都会失败。把这个事实回给界面，
      // 而不是显示一个看起来正常、点了却没反应的「未选人物」。
      noSession: resolved.noSession === true,
      mode: resolved.noSession ? 'no-session' : resolved.off ? 'off' : persona === undefined ? 'none' : 'session',
      effective: persona === undefined ? null : compactPersonaForDock(persona),
      off: resolved.off === true,
      // 选过、但现在不可用（归档 / SKILL.md 没了）。界面要明说，不能悄悄变回「没人设」。
      unavailable: resolved.unavailable,
      counts: view.counts,
      personas: view.personas
        .filter((item) => item.available === true)
        .map((item) => compactPersonaForDock(item)),
      nuwa: nuwaPublic(view.nuwa),
      injectBody: cfg.injectBody,
    }
  }

  /** 单个人物的正文（浮层预览 / 调试用；正文不进 /status）。 */
  function personaDetail(id) {
    const view = loadView()
    const persona = view.personas.find((item) => item.id === id)
    if (!persona) return { ok: false, error: `人物库里没有「${id}」` }
    return {
      ok: true,
      persona: compactPersonaForDock(persona),
      body: bodyOf(persona).slice(0, 4000),
      bodyBytes: bodyOf(persona).length,
    }
  }

  function loadView({ force = false } = {}) {
    const fresh = cache.value !== undefined && Date.now() - cache.at < cfg.cacheTtlMs
    if (fresh && !force) return cache.value
    const { state, issue, corrupt } = loadState(storeFile)
    if (issue) logger.warn?.(issue)
    const nuwa = resolveNuwaPackage({ roots: cfg.extraRoots })
    const roots = discoverSkillRoots({
      cwds: collectCwds(state),
      extraRoots: cfg.extraRoots,
      nuwa: cfg.includeBundled ? nuwa : undefined,
    })
    const bundled = cfg.includeBundled ? mergeBundled(readBundledLibrary(), readNuwaExamples(nuwa)) : []
    const docs = []
    const knownIds = new Set(Object.keys(state.entries ?? {}))
    for (const root of roots) {
      if (root.kind === 'bundled') continue
      docs.push(...scanRoot(root, { knownIds }))
    }
    const view = buildView({ state, nuwa, roots, docs, bundled, now: new Date() })
    if (!corrupt && Array.isArray(view.pendingRefreshes) && view.pendingRefreshes.length > 0) {
      applyPendingRefreshes(state, view.pendingRefreshes, storeFile, logger)
      Object.assign(view, { pendingRefreshes: [] })
    } else if (corrupt) {
      Object.assign(view, { pendingRefreshes: [] })
    }
    cache = { at: Date.now(), value: view }
    return view
  }

  async function mutate(fn) {
    try {
      return await withFileLock(storeFile, async () => {
        const { state, issue, corrupt } = loadState(storeFile)
        if (issue) logger.warn?.(issue)
        // 损坏的注册表不能被「读成空库后照常保存」静默覆盖：那是用户唯一的一份索引。
        if (corrupt) {
          return { ok: false, error: `注册表写入失败：${issue}。请修复/恢复注册表文件后再写入。` }
        }
        const result = fn(state)
        if (result?.ok) {
          // 写盘前统一按当前 schema 落版本号：旧注册表在 normalizeState 时已补默认字段，
          // saveState 之后就是 v2，不需要额外的迁移脚本。
          state.version = STATE_VERSION
          const saved = saveState(state, storeFile, logger)
          if (!saved?.ok) {
            // 写盘失败绝不能报成功：此时内存里已改，但缓存仍是旧视图，下次读到的也是旧数据。
            return { ok: false, error: `注册表写入失败：${saved?.error ?? '未知错误'}`, detail: result }
          }
          invalidate()
        }
        return result
      })
    } catch (error) {
      return { ok: false, error: `注册表写入失败：${error instanceof Error ? error.message : String(error)}` }
    }
  }

  function bundledIds() {
    const view = loadView()
    return new Set(view.personas.filter((persona) => persona.kind === 'bundled').map((persona) => persona.id))
  }

  function list(query = {}) {
    const view = loadView()
    const items = filterPersonas(view.personas, query)
    const limit = clampLimit(query.limit, 60)
    return {
      ok: true,
      counts: view.counts,
      nuwa: nuwaPublic(view.nuwa),
      roots: view.roots.map((root) => ({ path: root.path, kind: root.kind })),
      total: items.length,
      personas: items.slice(0, limit).map((persona) => compactPersona(persona)),
      truncated: items.length > limit,
      conflicts: view.conflicts,
      settings: view.settings,
    }
  }

  function detail(id) {
    const view = loadView()
    const persona = view.personas.find((item) => item.id === id)
    if (!persona) return { ok: false, error: `人物库里没有「${id}」` }
    return {
      ok: true,
      persona: fullPersona(persona),
      guidance: explainPersona(view, id),
      aliasesNote:
        persona.profileSource === 'derived'
          ? '画像为自动提炼（来自 SKILL.md），可在面板或 save 工具里补写场景/局限/优先级。'
          : undefined,
    }
  }

  function guide() {
    const view = loadView()
    const guideData = buildGuide(view)
    return { ok: true, guide: guideData, markdown: guideToMarkdown(guideData) }
  }

  async function recommend(body = {}, { useContextSession = false, contextSessionId } = {}) {
    const view = loadView()
    const result = recommendPersona(view, {
      question: body.question,
      context: body.context,
      topN: body.topN,
      only: body.only,
      force: body.force,
      includeArchived: body.includeArchived === true,
    })
    if (!result.ok) return { ok: false, error: result.error, available: view.counts.available }
    let switched
    if (body.apply === true && result.best) {
      // 采纳推荐必须落到某个会话。HTTP 入口只能信请求体里的 sessionId：
      // 不能拿 ctx.agent 兜底，否则设置页的请求会改到「最后一次工具调用」的会话。
      // 工具入口由 createTools 显式传 useContextSession=true 保留原来的上下文解析。
      const sessionId =
        (typeof body.sessionId === 'string' ? body.sessionId.trim() : '') ||
        (useContextSession
          ? (typeof contextSessionId === 'string' && contextSessionId.trim().length > 0 ? contextSessionId.trim() : sessionIdOf()) || ''
          : '')
      if (sessionId.length === 0) {
        // 没有 sessionId 时旧版会写到「全局」——用户以为只换了这一句，其实换了所有会话。
        // 现在直接拒绝，不假装成功。
        return { ok: false, error: 'apply=true 拿不到会话 id：从聊天框小条 / 浮层发起（那里带 sessionId），或在请求体里补 sessionId' }
      }
      switched = await setSession({ sessionId, id: result.best.id, reason: `推荐采纳：${truncate(String(body.question ?? ''), 60)}` })
      if (!switched.ok) return switched
    }
    return { ok: true, ...result, switched: switched ?? undefined, selectedId: switched?.ok ? result.best.id : null, markdown: recommendToMarkdown(result) }
  }

  async function save(body = {}) {
    const view = loadView()
    const viewIds = new Set(view.personas.map((persona) => persona.id))
    const docById = new Map(
      view.personas.filter((persona) => persona.kind === 'generated' && persona.sourcePath).map((persona) => [persona.id, persona]),
    )
    const rawId = String(body.id ?? '').trim()
    if (rawId.length === 0) {
      return {
        ok: false,
        error: 'save 需要 id：新增画像请给出既有生成人物的 id（目录名），编辑请给出人物 id',
      }
    }
    const id = slugify(rawId)
    if (id !== rawId) {
      return { ok: false, error: `id 只能用小写字母、数字与连字符：「${rawId}」→ 建议用「${id}」` }
    }
    const bare = body.profile && typeof body.profile === 'object' ? body.profile : body
    const patch = profilePatchFromArgs(bare, id)
    if (samePersonaIdIsBundled(view, id)) {
      return {
        ok: false,
        error: `「${id}」是女娲自带人物：自带人物只读，不会被覆盖。要改请换一个 id（例如 ${id}-mine）新建一份生成人物画像`,
      }
    }
    const existingDoc = docById.get(id)
    const existingEntry = view.personas.find((persona) => persona.id === id)
    const allowCreate = body.allowCreate === true
    // 已有注册表条目时只合并补丁；还没有注册表条目（例如第一次编辑 derived 画像）时，
    // 用视图里的画像兜底，避免「只改一个字段」把自动提炼的其余字段清空。
    const registered = loadState(storeFile).state.entries?.[id]
    const profile = registered ? patch : { ...(existingEntry?.profile ?? {}), ...patch }
    if (!existingDoc && !existingEntry && !allowCreate) {
      return {
        ok: false,
        error: `没有找到「${id}」对应的 SKILL.md（扫描范围：${view.roots.map((root) => root.path).join('、') || '无'}）。本插件管理的是已有生成人物的画像；要新造人物请用 huashu-nuwa，或先用 import 导入一份导出包。`,
      }
    }
    if (!allowCreate && !viewIds.has(id) && !bundledIds().has(id)) {
      return { ok: false, error: `「${id}」不在当前人物库视图里` }
    }
    let source = existingDoc
      ? {
          path: existingDoc.sourcePath,
          root: existingDoc.root,
          fingerprint: existingDoc.fingerprint,
          bytes: existingDoc.bytes,
          pathKind: 'skill',
        }
      : existingEntry?.source
    // 面板「新建人物」：注册表和磁盘都没有这份人物时，先在 imported-skills 下落一份
    // 可扫描的 SKILL.md（与导入时的兜底正文同源），否则新条目在视图里永远是「缺失/不可用」。
    let createdSkill
    if (!existingDoc && !existingEntry) {
      const dir = pathModule.join(dataDir(), 'imported-skills', id)
      const skillFile = pathModule.join(dir, 'SKILL.md')
      try {
        if (!fileExists(skillFile)) {
          ensureDirSync(dir)
          const text = importedFallbackSkill({ profile }, id)
          writeFileSync(skillFile, text.endsWith('\n') ? text : `${text}\n`, 'utf8')
        }
        createdSkill = skillFile
        source = { path: skillFile, root: 'imported', pathKind: 'skill' }
      } catch (error) {
        return { ok: false, error: `创建人物正文失败：${error instanceof Error ? error.message : String(error)}` }
      }
    }
    const result = await mutate((state) => {
      // 锁内再看一次注册表：校验阶段到拿到写锁之间，另一个进程可能已经建了同一条目；
      // 此时必须只合并 patch，不能拿校验时的整份 profile 覆盖掉刚写入的字段。
      const activeProfile = state.entries?.[id] ? patch : { ...(existingEntry?.profile ?? {}), ...patch }
      return upsertPersona(
        state,
        { id, kind: 'generated', ...activeProfile, profileSource: 'registry', source },
        { bundledIds: bundledIds(), allowCreate: true },
      )
    })
    if (!result.ok) return result
    return {
      ok: true,
      action: result.created ? 'created' : 'updated',
      id,
      persona: detail(id),
      note:
        result.created === true
          ? createdSkill
            ? '已新建人物：画像写进注册表，并生成了 imported-skills/SKILL.md，可以直接选用'
            : '已新建画像（只写进插件注册表，不动 SKILL.md）'
          : `已更新画像（revision r${result.entry?.revision ?? '?'}，旧版本作为备份保留在 backups/）`,
    }
  }

  async function setArchived(body = {}) {
    const id = slugify(String(body.id ?? ''))
    if (id.length === 0) return { ok: false, error: '需要 id' }
    const desired = body.archived === true
    const result = await mutate((state) => (desired ? archivePersona(state, id) : restorePersona(state, id)))
    if (!result.ok) return result
    return { ok: true, id, archived: desired, persona: detail(id) }
  }

  async function removePersona(body = {}) {
    const id = slugify(String(body.id ?? ''))
    if (id.length === 0) return { ok: false, error: '需要 id' }
    const purge = body.purge === true
    const result = await mutate((state) => (purge ? purgePersona(state, id) : archivePersona(state, id)))
    if (!result.ok) return result
    return {
      ok: true,
      id,
      mode: purge ? 'purged' : 'archived',
      note: purge
        ? '已从注册表删除画像（SKILL.md 与推导人物不受影响）'
        : '已归档：画像保留、默认不参与推荐，可 restore 恢复；要彻底删除请传 purge=true',
    }
  }

  function exportAll(body = {}) {
    const view = loadView()
    const ids = Array.isArray(body.ids) ? body.ids.map((id) => slugify(String(id))) : undefined
    const { state } = loadState(storeFile)
    const payload = exportPayload(state, {
      ids,
      includeSkillText: body.includeSkillText !== false,
      readSkill: (entry) => {
        const path = entry?.source?.path
        if (typeof path !== 'string') return undefined
        try {
          // readTextFile 返回 { ok, text, ... }，这里必须给 exportPayload 一个字符串。
          const read = readTextFile(path, { limit: 96 * 1024 })
          return read.ok ? read.text : undefined
        } catch {
          return undefined
        }
      },
      generator: { plugin: name, version: PLUGIN_VERSION, at: new Date().toISOString() },
    })
    let file
    if (typeof body.writeTo === 'string' && body.writeTo.trim().length > 0) {
      const target = body.writeTo.trim()
      if (pathModule.extname(target).toLowerCase() !== '.json') {
        return { ok: false, error: 'writeTo 需要 .json 后缀（导出包是 JSON）' }
      }
      const guard = guardExportPath(target, cfg)
      if (guard !== undefined) return { ok: false, error: guard }
      file = writeExportFile(target, payload)
    }
    return {
      ok: true,
      payload,
      count: payload.personas.length,
      file,
      candidates: view.personas.filter((persona) => persona.canEdit).map((persona) => persona.id),
      note:
        payload.personas.length === 0
          ? '当前没有可导出的生成人物画像：自带人物永远不导出（只读、随包分发）'
          : undefined,
    }
  }

  async function importAll(body = {}, { restrictFile = false } = {}) {
    const view = loadView()
    let payload = body.payload
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload)
      } catch {
        return { ok: false, error: 'payload 不是合法 JSON' }
      }
    }
    if (payload === undefined && typeof body.file === 'string' && body.file.trim().length > 0) {
      const file = body.file.trim()
      if (pathModule.extname(file).toLowerCase() !== '.json') {
        return { ok: false, error: '导入文件需要 .json 后缀（只读取导出包）' }
      }
      // HTTP 入口只允许读插件导出目录 / 已配置与已发现的工作区；
      // 工具入口（nuwa_persona_manage import）保持原行为，用户明确给了路径就按路径读。
      if (restrictFile) {
        const guard = guardAllowedPath(file, cfg, collectCwds(loadState(storeFile).state), '导入文件')
        if (guard !== undefined) return { ok: false, error: guard }
      }
      const read = readTextFile(file, { limit: 4 * 1024 * 1024 })
      if (!read.ok) return { ok: false, error: `读不了导入文件：${read.reason ?? 'unknown'}` }
      try {
        payload = JSON.parse(read.text)
      } catch (error) {
        return { ok: false, error: `导入文件不是合法 JSON：${error?.message ?? error}` }
      }
    }
    const result = await mutate((state) => importPayload(state, payload, { bundledIds: bundledIds() }))
    if (!result.ok) return result
    // 导出包可能带 skill.text，也可能只带画像。这里把正文落到插件自己的
    // imported-skills/ 下并绑定来源，避免「导入成功但人物永远不可用」。
    const written = []
    const warnings = []
    const items = Array.isArray(payload) ? payload : Array.isArray(payload?.personas) ? payload.personas : []
    for (const id of result.imported) {
      const raw = items.find((item) => slugify(String(item?.id ?? item?.profile?.displayName ?? '')) === id)
      if (!raw) continue
      // 导出包里的 source.path 不可信：绝不把包声明的本机路径直接绑定成正文来源。
      // 正文一律落到插件自己的 imported-skills/ 下（有 skill.text 用正文，否则生成降级稿）。
      const dir = pathModule.join(dataDir(), 'imported-skills', id)
      const skillFile = pathModule.join(dir, 'SKILL.md')
      if (fileExists(skillFile)) {
        written.push(id)
        warnings.push(`${id}：imported-skills 里已有 SKILL.md，未覆盖，直接复用`)
        continue
      }
      const text = typeof raw.skill?.text === 'string' ? raw.skill.text.trim() : ''
      const body = text.length >= 40 ? text : importedFallbackSkill(raw, id)
      try {
        ensureDirSync(dir)
        writeFileSync(skillFile, body.endsWith('\n') ? body : `${body}\n`, 'utf8')
        written.push(id)
        if (text.length < 40) {
          warnings.push(`${id}：导出包没带 SKILL.md 正文，已按画像生成降级正文；建议补写后再长期选用`)
        }
      } catch (error) {
        warnings.push(`${id}：写 SKILL.md 失败（${error?.message ?? error}），人物暂时无法选用`)
      }
    }
    if (written.length > 0) {
      const bound = await mutate((state) => {
        for (const id of written) {
          const entry = state.entries?.[id]
          if (!entry) continue
          entry.source = {
            path: pathModule.join(dataDir(), 'imported-skills', id, 'SKILL.md'),
            root: 'imported',
            pathKind: 'skill',
          }
          appendLog(state, { action: 'import', id, detail: '写入 imported-skills/SKILL.md 并绑定为正文来源' })
        }
        return { ok: true }
      })
      if (!bound?.ok) warnings.push('绑定导入正文失败：注册表写入出错，人物下次扫描可能仍显示缺失')
    }
    const after = loadView({ force: true })
    return {
      ok: true,
      imported: result.imported,
      skipped: result.skipped,
      written,
      warnings: warnings.length > 0 ? warnings : undefined,
      counts: after.counts,
      note:
        result.imported.length === 0
          ? '没有导入任何人物：看 skipped 里的原因（与自带人物同名 / 本地版本更新）'
          : written.length > 0
            ? `已导入 ${result.imported.length} 个人物，其中 ${written.length} 个写入了 imported-skills/SKILL.md，可以直接选用。`
            : undefined,
    }
  }

  function status({ sessionId, cwd } = {}) {
    const view = loadView()
    const scoped = statusFor({ sessionId, cwd })
    return {
      ok: true,
      plugin: name,
      version: PLUGIN_VERSION,
      registryFile: storeFile,
      dataDir: dataDir(),
      exportsDir: exportsDir(),
      cacheAgeMs: cache.value === undefined ? null : Date.now() - cache.at,
      counts: view.counts,
      nuwa: nuwaPublic(view.nuwa),
      roots: view.roots.map((root) => ({ path: root.path, kind: root.kind })),
      settings: view.settings,
      logSize: Array.isArray(view.log) ? view.log.length : 0,
      // ── 「这一句到底用谁」：界面读这里，注入走同一个 resolvePersona ──
      basePath: scoped.basePath,
      sessionId: scoped.sessionId,
      noSession: scoped.noSession,
      mode: scoped.mode,
      effective: scoped.effective,
      off: scoped.off,
      unavailable: scoped.unavailable,
      personas: scoped.personas,
      injectBody: cfg.injectBody,
    }
  }

  function refresh() {
    clearScanCache()
    invalidate()
    const view = loadView({ force: true })
    return { ok: true, counts: view.counts, nuwa: nuwaPublic(view.nuwa), conflicts: view.conflicts }
  }

  /** 给系统提示词用的短文本：当前库里有什么人、怎么选、去哪查。 */
  function promptText(context) {
    try {
      noteSession(context)
      const view = loadView()
      const resolved = resolvePersona({ sessionId: sessionIdOf(context), cwd: sessionCwdOf(context) })
      const selectedId = resolved.id
      const available = view.personas.filter((persona) => persona.available)
      const list = available.slice(0, cfg.maxPromptPersonas).map((persona) => {
        const tags = (persona.profile.tags ?? []).slice(0, 3).join('/')
        const kind = persona.kind === 'bundled' ? '自带' : '生成'
        const marker = persona.id === selectedId ? ' ← 当前选中（本会话）' : ''
        return `- ${persona.name}（${kind}${tags ? `·${tags}` : ''}）${marker}`
      })
      const lines = [
        '## 人物库（huashu-nuwa 配套）',
        `当前可用人物 ${available.length} 个（自带 ${view.counts.bundled} / 生成 ${view.counts.generated}）。`,
      ]
      if (resolved.persona !== undefined) {
        lines.push(`用户已经选定当前人物「${resolved.persona.name}」：照它演，不要再自行判断该用谁。`)
      } else if (resolved.off === true) {
        lines.push('用户在这个会话里把人物设成了「不启用人设」：按普通助手回答，不要套用任何人物的口吻。')
      }
      if (available.length > 0) {
        lines.push('可选人物：', ...list)
        if (available.length > list.length) lines.push(`（另有 ${available.length - list.length} 个未列出，用 nuwa_personas 查看）`)
      } else {
        lines.push('当前没有可用人物（自带的 examples 缺失/损坏时会这样）；不要假装自己是某个人物。')
      }
      lines.push(
        '选人规则：已经选定当前人物时直接照用（见上面的「当前人物」小节）；用户在对话里点名了别的人物就按点名；都没提时先判断题目的领域，再用 nuwa_persona_recommend 拿推荐（看它的 reasons 与置信度）；',
        '跨领域时用一个主人物定主线，另一个人物只在关键处补一刀，别混着演；都没有对应人物就别硬套，按普通助手回答。',
        '人物只影响“怎么想、怎么讲”，不影响事实准确性：不要为模仿语气而编造事实。',
        '要列人物/看画像用 nuwa_personas；要改画像/切当前人物用 nuwa_persona_manage；场景对照表用 nuwa_personas 的 guide。',
        '自带人物只读，不能修改或覆盖；只有生成人物可以编辑。',
      )
      return lines.join('\n')
    } catch (error) {
      logger.warn?.(`人物库提示词生成失败：${error?.stack ?? error}`)
      return ''
    }
  }

  return {
    cfg,
    loadView,
    noteSession,
    // 工具入口靠它从调用上下文里捞当前会话 id：拿不到就该报错，不能回落。
    sessionIdOf,
    resolvePersona,
    setSession,
    clearSession,
    statusFor,
    personaDetail,
    activePromptText,
    list,
    detail,
    guide,
    recommend,
    save,
    setArchived,
    removePersona,
    exportAll,
    importAll,
    status,
    refresh,
    promptText,
    saveAs: { name, version: PLUGIN_VERSION },
  }
}

// ────────────────────────────────────────────────────────────────────
// 工具定义
// ────────────────────────────────────────────────────────────────────
function createTools(service) {
  return [
    {
      name: 'nuwa_personas',
      description:
        '女娲人物库：列出/搜索/筛选人物（自带或生成）、查看人物画像详情与「何时用/何时不用」、生成场景对照指南。自带人物只读。当需要知道“有哪些人物可用”“这个人物的特点和边界是什么”“什么场景该用谁”时使用。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'detail', 'guide'],
            description: 'list=列表（可搜索筛选）；detail=单个人物画像+使用指导；guide=场景→人物对照表',
          },
          id: { type: 'string', description: 'detail 用：人物 id（例如 buffett-perspective）' },
          query: { type: 'string', description: 'list 用：按名称/标签/场景/摘要模糊搜索' },
          kind: { type: 'string', enum: ['bundled', 'generated'], description: 'list 用：只要自带/只要生成' },
          status: {
            type: 'string',
            enum: ['ok', 'updated', 'missing', 'corrupt', 'archived'],
            description: 'list 用：按状态筛选（missing/corrupt 表示人物文件缺失或损坏）',
          },
          tag: { type: 'string', description: 'list 用：按画像标签筛选（如 投资、内容、硬件）' },
          limit: { type: 'number', description: 'list 用：最多返回多少条，默认 60，上限 200' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      output: { schema: { type: 'object', additionalProperties: true }, render: renderNuwaPersonas },
      async execute(args = {}) {
        const action = String(args.action ?? 'list')
        if (action === 'list') {
          const result = service.list(args)
          return { ok: true, action, ...result, markdown: listToMarkdown(result) }
        }
        if (action === 'detail') {
          const id = String(args.id ?? '').trim()
          if (id.length === 0) return { ok: false, error: 'detail 需要 id' }
          const result = service.detail(id)
          if (!result.ok) return result
          return { ok: true, action, ...result, markdown: detailToMarkdown(result) }
        }
        if (action === 'guide') {
          const result = service.guide()
          return { ok: true, action, ...result }
        }
        return { ok: false, error: `未知 action：${action}` }
      },
      presentCall(args = {}) {
        return { card: 'generic', title: `人物库 · ${args.action ?? 'list'}`, kind: 'read', rawInput: args }
      },
    },
    {
      name: 'nuwa_persona_manage',
      description:
        '女娲人物库管理：编辑/新建生成人物的画像（名称、特点、适用场景、优势、局限、标签、优先级）、归档或删除生成人物、导入/导出生成人物、切换本会话人物。自带人物只读，任何写入都会被拒绝。只写插件注册表，不改 SKILL.md。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['save', 'archive', 'restore', 'delete', 'import', 'export', 'switch'],
            description: 'save=保存画像；archive/restore=归档/恢复；delete=删除（默认归档，purge=true 彻底删）；import/export=导入导出；switch=切换本会话人物',
          },
          id: { type: 'string', description: 'save/archive/restore/delete/switch 用：人物 id（小写字母数字连字符）' },
          displayName: { type: 'string', description: 'save 用：显示名' },
          summary: { type: 'string', description: 'save 用：一句话画像摘要' },
          traits: { description: 'save 用：特点，数组或逗号分隔字符串' },
          scenarios: { description: 'save 用：适用场景，数组或逗号分隔字符串' },
          strengths: { description: 'save 用：优势' },
          limits: { description: 'save 用：局限/边界（推荐时会作为风险提示）' },
          tags: { description: 'save 用：标签（建议用现有领域词，如 投资、内容、硬件）' },
          aliases: { description: 'save 用：别名/触发词' },
          priority: { type: 'number', description: 'save 用：优先级 0-100，越大越容易被兜底推荐' },
          notes: { type: 'string', description: 'save 用：备注' },
          archived: { type: 'boolean', description: 'archive 用：true 归档，false 等价 restore' },
          purge: { type: 'boolean', description: 'delete 用：true 彻底从注册表删除（SKILL.md 不动）' },
          payload: { description: 'import 用：导出包对象或 JSON 字符串 { personas: [...] }' },
          file: { type: 'string', description: 'import 用：导出包文件路径' },
          ids: { description: 'export 用：只导出这些 id（默认全部生成人物）' },
          writeTo: { type: 'string', description: 'export 用：写出的文件路径（默认不写盘，只在返回值里给 JSON）' },
          reason: { type: 'string', description: 'switch 用：切换原因（会记进操作日志）' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      output: { schema: { type: 'object', additionalProperties: true }, render: renderManage },
      async execute(args = {}, context) {
        const action = String(args.action ?? '')
        switch (action) {
          case 'save':
            return service.save(args)
          case 'archive':
            return service.setArchived({ id: args.id, archived: true })
          case 'restore':
            return service.setArchived({ id: args.id, archived: false })
          case 'delete':
            return service.removePersona({ id: args.id, purge: args.purge === true })
          case 'import':
            return service.importAll({ payload: args.payload, file: args.file })
          case 'export':
            return service.exportAll({ ids: args.ids, writeTo: args.writeTo })
          case 'switch':
            // 工具调用没有请求体：从调用上下文里取当前会话。拿不到就交给 setSession 报错，
            // 绝不再回落到「全局」——那是旧版最典型的「以为生效、实际没生效」。
            return service.setSession({ id: args.id ?? null, sessionId: service.sessionIdOf(context), reason: args.reason })
          default:
            return { ok: false, error: `未知 action：${action}` }
        }
      },
      presentCall(args = {}) {
        const kind = args.action === 'save' || args.action === 'delete' || args.action === 'import' ? 'edit' : 'read'
        return { card: 'generic', title: `人物库管理 · ${args.action ?? ''}`, kind, rawInput: args }
      },
    },
    {
      name: 'nuwa_persona_recommend',
      description:
        '按用户问题与上下文从人物库里推荐最合适的人物：返回推荐理由（问题里命中了画像的哪些标签/场景/特点）、置信度、备选人物与风险提示。apply=true 时同时把推荐人物设为当前人物。',
      parameters: {
        type: 'object',
        properties: {
          question: { type: 'string', description: '用户的原问题（不要改写，原样传入）' },
          context: { type: 'string', description: '补充上下文：目的、领域、约束、对话主题' },
          topN: { type: 'number', description: '备选人物数量，默认 3，上限 6' },
          only: { type: 'array', items: { type: 'string' }, description: '只在这些人里挑（id 列表）' },
          force: { type: 'string', description: '手动指定人物 id，跳过打分' },
          apply: { type: 'boolean', description: 'true 时把结果设为当前人物（会写进操作日志）' },
        },
        required: ['question'],
        additionalProperties: false,
      },
      output: { schema: { type: 'object', additionalProperties: true }, render: renderRecommend },
      async execute(args = {}, context) {
        return service.recommend(args, { useContextSession: true, contextSessionId: service.sessionIdOf(context) })
      },
      presentCall(args = {}) {
        return { card: 'generic', title: '人物推荐', kind: 'read', rawInput: args }
      },
    },
  ]
}

// ────────────────────────────────────────────────────────────────────
// 渲染 & 小工具
// ────────────────────────────────────────────────────────────────────
function renderNuwaPersonas(_args, value) {
  const text = typeof value?.markdown === 'string' && value.markdown.length > 0 ? value.markdown : JSON.stringify(value, null, 2)
  return [{ type: 'text', text }]
}

function renderManage(_args, value) {
  if (!value?.ok) return [{ type: 'text', text: `失败：${value?.error ?? '未知错误'}` }]
  const lines = [`结果：${value.action ?? 'ok'}`]
  if (value.note) lines.push(value.note)
  if (Array.isArray(value.imported)) lines.push(`导入 ${value.imported.length} 个：${value.imported.join('、') || '无'}`)
  if (Array.isArray(value.skipped) && value.skipped.length > 0) {
    lines.push('跳过：', ...value.skipped.map((item) => `- ${item.id}：${item.reason}`))
  }
  if (value.persona?.persona) lines.push(`画像：${value.persona.persona.name}（r${value.persona.persona.revision}）`)
  if (value.count !== undefined) lines.push(`导出 ${value.count} 个人物${value.file ? ` → ${value.file}` : ''}`)
  return [{ type: 'text', text: lines.join('\n') }]
}

function renderRecommend(_args, value) {
  if (!value?.ok) return [{ type: 'text', text: `无法推荐：${value?.error ?? '未知错误'}` }]
  return [{ type: 'text', text: value.markdown ?? JSON.stringify(value, null, 2) }]
}

function listToMarkdown(result) {
  const lines = [`人物库：${result.counts.total} 个（可用 ${result.counts.available}，自带 ${result.counts.bundled}，生成 ${result.counts.generated}）`]
  if (result.nuwa?.found === false) lines.push(`注意：${result.nuwa.note}`)
  if (result.nuwa?.examples && result.nuwa.examples.ok === 0 && result.nuwa.examples.total > 0) {
    lines.push(`注意：${result.nuwa.note ?? '自带人物文件不可用'}`)
  }
  for (const persona of result.personas) {
    const kind = persona.kind === 'bundled' ? '自带' : '生成'
    const tags = persona.tags.length > 0 ? `｜${persona.tags.slice(0, 4).join('/')}` : ''
    const state = persona.status === 'ok' ? '' : `（${persona.statusLabel}）`
    lines.push(`- ${persona.name} [${persona.id}] ${kind}${state}${tags}｜优先级 ${persona.priority}`)
    if (persona.summary) lines.push(`  ${truncate(persona.summary, 100)}`)
  }
  if (result.truncated) lines.push(`（只显示前 ${result.personas.length} 个，共 ${result.total} 个：调大 limit）`)
  return lines.join('\n')
}

function detailToMarkdown(result) {
  const persona = result.persona
  const lines = [
    `## ${persona.name}（${persona.id}）`,
    `类型：${persona.kind === 'bundled' ? '女娲自带（只读）' : '生成'}｜状态：${persona.statusLabel}｜优先级 ${persona.priority}｜画像来源：${persona.profileSource === 'registry' ? '手工维护' : '自动提炼'}`,
  ]
  if (persona.skillName) lines.push(`Skill：${persona.skillName}`)
  if (persona.sourcePath) lines.push(`文件：${persona.sourcePath}`)
  if (persona.summary) lines.push('', persona.summary)
  if (persona.traits.length > 0) lines.push('', `特点：${persona.traits.join('、')}`)
  if (persona.scenarios.length > 0) lines.push(`适用场景：${persona.scenarios.join('、')}`)
  if (persona.strengths.length > 0) lines.push(`优势：${persona.strengths.join('、')}`)
  if (persona.limits.length > 0) lines.push(`局限：${persona.limits.join('、')}`)
  if (persona.tags.length > 0) lines.push(`标签：${persona.tags.join('、')}`)
  lines.push('', '### 什么时候用')
  for (const item of result.guidance.whenToUse ?? []) lines.push(`- ${item}`)
  if ((result.guidance.whenNotToUse ?? []).length > 0) {
    lines.push('', '### 什么时候别用')
    for (const item of result.guidance.whenNotToUse) lines.push(`- ${item}`)
  }
  if (result.guidance.lowConfidenceNote) lines.push('', result.guidance.lowConfidenceNote)
  return lines.join('\n')
}

export function recommendToMarkdown(result) {
  if (!result.ok) return `无法推荐：${result.error}`
  const lines = [`推荐：${result.best.name}（置信度 ${Math.round(result.best.confidence * 100)}% · ${result.best.confidenceLabel}）`]
  if (result.best.reasons.length > 0) lines.push(`理由：${result.best.reasons.join('；')}`)
  if (result.best.risks.length > 0) lines.push(`风险：${result.best.risks.map((item) => item.risk).join('；')}`)
  if (result.note) lines.push(`说明：${result.note}`)
  if (result.alternatives.length > 0) {
    lines.push('备选：', ...result.alternatives.map((item) => `- ${item.name}（${item.why}）`))
  }
  if (result.crossDomain?.length > 1) {
    lines.push('跨领域：', ...result.crossDomain.map((item) => `- ${item.title}：${item.personas.join('、')}`))
  }
  return lines.join('\n')
}

function compactPersona(persona) {
  return {
    id: persona.id,
    name: persona.name,
    kind: persona.kind,
    status: persona.status,
    statusLabel: persona.statusLabel,
    available: persona.available,
    priority: persona.profile.priority,
    profileSource: persona.profileSource,
    summary: truncate(persona.profile.summary, 120),
    tags: persona.profile.tags,
    scenarios: persona.profile.scenarios.slice(0, 3),
    limits: persona.profile.limits.slice(0, 2),
    skillName: persona.skillName,
    sourcePath: persona.sourcePath,
    revision: persona.revision,
    updatedAt: persona.updatedAt,
    canEdit: persona.canEdit,
    canDelete: persona.canDelete,
    warningCount: persona.warnings.length,
    active: false,
  }
}

/** 给输入框小条/浮层用的极简元数据：够显示与挑人，不含正文与路径。 */
function compactPersonaForDock(persona) {
  return {
    id: persona.id,
    name: persona.name,
    kind: persona.kind,
    available: persona.available,
    tags: persona.profile.tags.slice(0, 3),
    summary: truncate(persona.profile.summary, 90),
    scenarios: persona.profile.scenarios.slice(0, 2),
  }
}

function fullPersona(persona) {
  return {
    id: persona.id,
    name: persona.name,
    kind: persona.kind,
    status: persona.status,
    statusLabel: persona.statusLabel,
    statusReason: persona.statusReason,
    available: persona.available,
    priority: persona.profile.priority,
    summary: persona.profile.summary,
    traits: persona.profile.traits,
    scenarios: persona.profile.scenarios,
    strengths: persona.profile.strengths,
    limits: persona.profile.limits,
    tags: persona.profile.tags,
    aliases: persona.profile.aliases,
    notes: persona.profile.notes,
    profileSource: persona.profileSource,
    skillName: persona.skillName,
    sourcePath: persona.sourcePath,
    root: persona.root,
    fingerprint: persona.fingerprint,
    hasFidelity: persona.hasFidelity,
    markers: persona.markers,
    revision: persona.revision,
    updatedAt: persona.updatedAt,
    createdAt: persona.createdAt,
    archived: persona.archived,
    stale: persona.stale,
    warnings: persona.warnings,
    canEdit: persona.canEdit,
    canDelete: persona.canDelete,
  }
}

/**
 * 合并两个自带人物来源：插件默认库优先，huashu-nuwa examples 里的同名 id 被跳过。
 * 两个库都可能出现同一个 id（例如都蒸馏过马斯克），以插件默认库为准并保留一条记录，
 * 避免浮层里出现两个同名人物、也避免注册表冲突判断被重复条目干扰。
 */
function mergeBundled(pluginItems = [], nuwaItems = []) {
  const seen = new Set()
  const out = []
  for (const item of [...pluginItems, ...nuwaItems]) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

/**
 * 女娲信息的对外形状。
 *
 * 前端面板读的是 `installed / path / examplesCount`，服务内部用的是 `found / root / examples`；
 * 两边都要给，省得面板显示「未检测到」而实际已经找到（曾经就是这个 bug）。
 * `libraryCount` 是插件自带默认人物库的数量——它不依赖 huashu-nuwa 是否安装。
 */
function nuwaPublic(nuwa) {
  if (!nuwa) return undefined
  const examples = nuwa.examples
  const library = nuwa.library
  return {
    ...nuwa,
    installed: nuwa.found === true,
    path: nuwa.root,
    examplesCount: Number(examples?.total) || 0,
    examplesOkCount: Number(examples?.ok) || 0,
    libraryCount: Number(library?.total) || 0,
    libraryOkCount: Number(library?.ok) || 0,
  }
}

function filterPersonas(personas, query = {}) {
  // 面板传的是 `q=`，工具参数是 `query=`，两边都认。
  const text = String(query.q ?? query.query ?? '').trim().toLowerCase()
  // 面板下拉框的「全部来源 / 全部状态」传下来是 'all'，不能被当成一个具体的 kind/status 去比对，
  // 否则会把 19 个人物全过滤掉（计数仍然显示 19，列表却是空的）。
  const meaning = (value) => {
    const raw = String(value ?? '').trim()
    return raw.length === 0 || raw === 'all' || raw === 'any' || raw === '*' ? undefined : raw
  }
  const kind = meaning(query.kind)
  const status = meaning(query.status)
  const tag = meaning(query.tag)
  const sort = String(query.sort ?? 'default')
  const filtered = personas.filter((persona) => {
    if (kind && persona.kind !== kind) return false
    if (status === 'problem') {
      // 面板的「缺失/损坏」是一个组合筛选项；view 里的 status 是单值（missing/corrupt），
      // 严格比对 problem 永远得到空列表，这里显式展开。
      if (persona.status !== 'missing' && persona.status !== 'corrupt') return false
    } else if (status && persona.status !== status) return false
    if (tag && !persona.profile.tags.some((item) => item.toLowerCase() === String(tag).toLowerCase())) return false
    if (text.length > 0) {
      const haystack = [
        persona.id,
        persona.name,
        persona.profile.summary,
        ...persona.profile.tags,
        ...persona.profile.scenarios,
        ...persona.profile.traits,
        ...persona.profile.aliases,
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(text)) return false
    }
    return true
  })
  if (sort === 'priority') return [...filtered].sort((a, b) => b.profile.priority - a.profile.priority)
  if (sort === 'name') return [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
  if (sort === 'updated') return [...filtered].sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))
  return filtered
}

const PROFILE_ARRAY_LIMITS = {
  traits: { max: 12, itemMax: 60 },
  scenarios: { max: 12, itemMax: 80 },
  strengths: { max: 8, itemMax: 80 },
  limits: { max: 8, itemMax: 80 },
  tags: { max: 8, itemMax: 40 },
  aliases: { max: 8, itemMax: 60 },
}

/**
 * 只把**显式传入**的字段做成补丁。以前这里会补齐所有字段，导致工具调用
 * `save {id, displayName}` 把 summary / tags / priority 全部重置。
 * 显式传空字符串或空数组仍然表示清空。
 */
function profilePatchFromArgs(args, id) {
  const source = args ?? {}
  const has = (key) => Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined
  const patch = {}
  if (has('displayName') || has('name')) {
    const preferred = has('displayName') && String(source.displayName ?? '').trim().length > 0
      ? source.displayName
      : has('name') && String(source.name ?? '').trim().length > 0
        ? source.name
        : source.displayName ?? source.name
    const value = String(preferred ?? '').trim()
    patch.displayName = value.length > 0 ? value : id
  }
  if (has('summary')) patch.summary = String(source.summary ?? '').trim()
  for (const [key, limits] of Object.entries(PROFILE_ARRAY_LIMITS)) {
    if (has(key)) patch[key] = asArray(source[key], limits)
  }
  if (has('priority')) {
    const value = Number(source.priority)
    patch.priority = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 50
  }
  if (has('notes')) patch.notes = String(source.notes ?? '').trim()
  return patch
}

function samePersonaIdIsBundled(view, id) {
  return view.personas.some((persona) => persona.id === id && persona.kind === 'bundled')
}

function knownIdsOf(view) {
  return new Set(view.personas.map((persona) => persona.id))
}

function applyPendingRefreshes(_snapshot, refreshes, file, logger) {
  // 读路径拿到的 state 可能已经过期。真正回写时必须在锁内重新读一次注册表，
  // 只把 resync 字段合并进最新状态，否则会覆盖另一个进程刚保存的条目或日志。
  const locked = tryWithFileLockSync(file, () => {
    const { state, corrupt } = loadState(file)
    if (corrupt) return { ok: false, error: '注册表损坏，跳过自动画像回写' }
    let changed = false
    for (const refresh of refreshes) {
      const entry = state.entries[refresh.id]
      if (!entry) continue
      entry.profile = { ...entry.profile, ...refresh.profile }
      entry.source = { ...(entry.source ?? {}), ...refresh.source }
      changed = true
    }
    if (!changed) return { ok: true }
    appendLog(state, { action: 'resync', detail: `按 SKILL.md 重新提炼 ${refreshes.length} 个人物的自动画像` })
    state.version = STATE_VERSION
    return saveState(state, file, logger)
  })
  if (!locked.ok) {
    logger.warn?.('自动画像回写跳过：另一个 DSH 进程正在写注册表，下次刷新会重试')
  } else if (!locked.value?.ok) {
    logger.warn?.(`自动画像回写失败（下次读取会重试）：${locked.value?.error ?? 'unknown'}`)
  }
}

/** 路径必须落在插件导出目录或允许的工作区里；用于 writeTo / 面板导入文件。 */
function guardAllowedPath(file, cfg, extraRoots, label) {
  const target = pathModule.resolve(file)
  const roots = [exportsDir(), ...(Array.isArray(cfg?.cwds) ? cfg.cwds : []), ...(Array.isArray(extraRoots) ? extraRoots : [])]
    .filter((root) => typeof root === 'string' && root.trim().length > 0)
    .map((root) => pathModule.resolve(root))
  for (const root of roots) {
    const rel = pathModule.relative(root, target)
    if (rel === '' || (!rel.startsWith('..') && !pathModule.isAbsolute(rel))) return undefined
  }
  return `${label} 只允许位于插件导出目录或配置/已发现的工作区（收到：${target}）；其它位置请改用 payload 或在面板里重新导出`
}

/** writeTo 只能落在插件导出目录或配置的工作区里，防止被当成任意位置写文件（更不能覆盖注册表）。 */
function guardExportPath(file, cfg) {
  return guardAllowedPath(file, cfg, [], 'writeTo')
}

/**
 * 导出包没带 SKILL.md 正文时，按画像生成一份可扫描的降级正文。
 * 目的是让导入的人物「能出现在库里、能被选中」，而不是静默消失；
 * 正文里明确标注是降级产物，避免用户误以为这就是原人物的完整 Skill。
 */
function importedFallbackSkill(raw, id) {
  const profile = raw?.profile && typeof raw.profile === 'object' ? raw.profile : raw ?? {}
  const name =
    typeof profile.displayName === 'string' && profile.displayName.trim().length > 0 ? profile.displayName.trim() : id
  const summary = typeof profile.summary === 'string' ? profile.summary.trim() : ''
  const list = (label, items) => {
    const values = Array.isArray(items) ? items.filter((item) => typeof item === 'string' && item.trim().length > 0) : []
    return values.length > 0 ? `- ${label}：${values.join('、')}` : ''
  }
  const lines = [
    '---',
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(summary || '从导出包导入的人物画像（未携带 SKILL.md 正文）')}`,
    '---',
    '',
    `# ${name}`,
    '',
    '> 这份 SKILL.md 由 dsh-nuwa-personas 在导入时按画像生成：原导出包没有携带正文。',
    '> 它可以让这个人物出现在库里并被选中，但做事风格与流程细节需要人工补写。',
    '',
    '## 画像',
    summary,
    list('特点', profile.traits),
    list('适用场景', profile.scenarios),
    list('优势', profile.strengths),
    list('局限', profile.limits),
  ]
  return lines.filter((line) => typeof line === 'string' && line.length > 0).join('\n')
}

function writeExportFile(file, payload) {
  const { dirname } = pathModule
  ensureDirSync(dirname(file))
  writeJsonAtomic(file, payload, { keepBackups: 0 })
  return file
}

function clampLimit(value, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(200, Math.floor(n))
}

export { defaultState, filterPersonas, nuwaPublic }