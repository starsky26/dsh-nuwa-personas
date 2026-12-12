/**
 * 注册表：所有「非自带人物」的画像、当前生效人物与操作日志都落在
 * `<DSH_HOME>/storages/dsh-nuwa-personas/registry.json`。
 *
 * 为什么要有注册表：
 *  - 女娲随时可能「更新/升级」一个人物（SKILL.md 变了），画像不能跟着被悄悄覆盖；
 *  - 用户手工改过的画像必须能留痕（revision + 操作日志）；
 *  - 自带人物是只读的，谁都改不掉。
 *
 * @module dsh-nuwa-personas/registry
 */
import { asArray, clamp, nowIso, readJsonFile, registryPath, slugify, truncate, writeJsonAtomic } from './util.js'
import { normalizeScoped } from './scope.js'

export const STATE_VERSION = 2
export const LOG_LIMIT = 200
/** 工作区档上限：防止长期使用后 cwd→人物 的映射无限膨胀。 */
export const WORKSPACE_LIMIT = 100

export function defaultState() {
  return {
    version: STATE_VERSION,
    active: { id: null, at: null, reason: null },
    // workspacePersonas：工作区档（cwd → { id | null, at, reason }）。会话档只存进程内存，不落盘。
    settings: { extraRoots: [], cwds: [], includeMissing: true, workspacePersonas: {} },
    entries: {},
    log: [],
  }
}

/** 读注册表（文件不存在/损坏都回落成空注册表，并把损坏原因带出来）。 */
export function loadState(file = registryPath()) {
  const read = readJsonFile(file)
  if (!read.ok) {
    return { state: defaultState(), file, issue: read.reason === 'missing' ? undefined : `注册表读取失败（${read.reason}），已按空库启动` }
  }
  return { state: normalizeState(read.value), file }
}

export function normalizeState(raw) {
  const state = defaultState()
  if (!raw || typeof raw !== 'object') return state
  // 旧版注册表（version 1）没有版本迁移钩子：这里记下来源版本，
  // 下一次 saveState 会按当前 STATE_VERSION 落盘，字段本身保持向后兼容。
  const from = Number(raw.version)
  if (Number.isFinite(from) && from < STATE_VERSION) state.migratedFrom = Math.floor(from)
  if (raw.active && typeof raw.active === 'object') {
    state.active = {
      id: typeof raw.active.id === 'string' && raw.active.id.length > 0 ? raw.active.id : null,
      at: typeof raw.active.at === 'string' ? raw.active.at : null,
      reason: typeof raw.active.reason === 'string' ? raw.active.reason : null,
    }
  }
  if (raw.settings && typeof raw.settings === 'object') {
    state.settings = {
      extraRoots: asArray(raw.settings.extraRoots, { max: 16, itemMax: 500 }),
      cwds: asArray(raw.settings.cwds, { max: 16, itemMax: 500 }),
      includeMissing: raw.settings.includeMissing !== false,
      workspacePersonas: normalizeWorkspaceMap(raw.settings.workspacePersonas),
    }
  }
  if (raw.entries && typeof raw.entries === 'object') {
    for (const [id, entry] of Object.entries(raw.entries)) {
      const normalized = normalizeEntry(id, entry)
      if (normalized) state.entries[id] = normalized
    }
  }
  if (Array.isArray(raw.log)) {
    state.log = raw.log
      .filter((item) => item && typeof item === 'object')
      .slice(0, LOG_LIMIT)
      .map((item) => ({
        at: typeof item.at === 'string' ? item.at : nowIso(),
        action: typeof item.action === 'string' ? item.action : 'unknown',
        id: typeof item.id === 'string' ? item.id : undefined,
        detail: typeof item.detail === 'string' ? item.detail : undefined,
      }))
  }
  return state
}

function normalizeWorkspaceMap(raw) {
  if (!raw || typeof raw !== 'object') return {}
  const byCwd = new Map()
  for (const [key, value] of Object.entries(raw)) {
    const cwd = typeof key === 'string' ? key.trim() : ''
    if (cwd.length === 0) continue
    const scoped = normalizeScoped(value)
    if (scoped === undefined) continue
    byCwd.set(cwd, { id: scoped.id, at: scoped.at ?? null, reason: scoped.reason ?? null })
  }
  // 只保留最近用过的 N 条（at 缺失的排最后），防止 workspacePersonas 无限增长。
  const rows = [...byCwd.entries()].sort((a, b) => String(b[1].at ?? '').localeCompare(String(a[1].at ?? ''))).slice(0, WORKSPACE_LIMIT)
  const out = {}
  for (const [cwd, scoped] of rows) out[cwd] = scoped
  return out
}

function normalizeEntry(id, raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const profile = normalizeProfile(raw.profile ?? raw, id)
  return {
    id,
    kind: raw.kind === 'bundled' ? 'bundled' : 'generated',
    profile,
    profileSource: raw.profileSource === 'registry' || raw.profileSource === 'derived' ? raw.profileSource : 'registry',
    source:
      raw.source && typeof raw.source === 'object'
        ? {
            path: typeof raw.source.path === 'string' ? raw.source.path : undefined,
            root: typeof raw.source.root === 'string' ? raw.source.root : undefined,
            fingerprint: typeof raw.source.fingerprint === 'string' ? raw.source.fingerprint : undefined,
            mtimeMs: typeof raw.source.mtimeMs === 'number' ? raw.source.mtimeMs : undefined,
            bytes: typeof raw.source.bytes === 'number' ? raw.source.bytes : undefined,
          }
        : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
    revision: Number.isFinite(raw.revision) ? Math.max(1, Math.floor(raw.revision)) : 1,
    archived: raw.archived === true,
    stale: raw.stale === true,
    warnings: asArray(raw.warnings, { max: 8, itemMax: 200 }),
  }
}

export function normalizeProfile(raw, id = 'unknown') {
  const source = raw && typeof raw === 'object' ? raw : {}
  const displayName =
    typeof source.displayName === 'string' && source.displayName.trim().length > 0
      ? truncate(source.displayName.trim(), 60)
      : id
  return {
    displayName,
    summary: truncate(typeof source.summary === 'string' ? source.summary.trim() : '', 240),
    traits: asArray(source.traits, { max: 10, itemMax: 120 }),
    scenarios: asArray(source.scenarios, { max: 10, itemMax: 120 }),
    strengths: asArray(source.strengths, { max: 10, itemMax: 200 }),
    limits: asArray(source.limits, { max: 10, itemMax: 200 }),
    tags: asArray(source.tags, { max: 10, itemMax: 24 }),
    aliases: asArray(source.aliases, { max: 12, itemMax: 60 }),
    priority: Math.round(clamp(source.priority ?? 50, 0, 100)),
    notes: truncate(typeof source.notes === 'string' ? source.notes.trim() : '', 600),
  }
}

export function saveState(state, file = registryPath(), logger) {
  try {
    writeJsonAtomic(file, state)
    return { ok: true, file }
  } catch (error) {
    logger?.warn?.(`registry 写入失败：${error?.message ?? error}`)
    return { ok: false, error: error?.message ?? String(error) }
  }
}

export function appendLog(state, { action, id, detail }) {
  state.log.unshift({ at: nowIso(), action, id, detail })
  if (state.log.length > LOG_LIMIT) state.log.length = LOG_LIMIT
}

export function touchEntry(entry, detail) {
  entry.updatedAt = nowIso()
  entry.revision = (Number.isFinite(entry.revision) ? entry.revision : 0) + 1
  if (detail) entry.lastChange = detail
  return entry
}

/**
 * 新增 / 更新一个人物画像。
 *
 * @param {object} state
 * @param {object} input { id?, displayName?, summary?, traits?, scenarios?, strengths?, limits?, tags?, priority?, notes?, source?, profileSource? }
 * @param {{ bundledIds?: Set<string>, allowCreate?: boolean }} options
 * @returns {{ ok: true, entry: object, created: boolean } | { ok: false, error: string }}
 */
export function upsertPersona(state, input, { bundledIds = new Set(), allowCreate = true } = {}) {
  const idInput = typeof input?.id === 'string' ? input.id.trim() : ''
  const id = idInput.length > 0 ? slugify(idInput) : slugify(input?.displayName ?? '')
  if (id.length === 0) return { ok: false, error: '需要人物 id（英文/数字/连字符）' }
  if (bundledIds.has(id)) {
    return { ok: false, error: `「${id}」是女娲自带人物，自带人物只读：可以复制成一个新 id 再改` }
  }

  const existing = state.entries[id]
  if (!existing && !allowCreate) return { ok: false, error: `找不到人物「${id}」` }

  const base = existing
    ? { ...existing.profile }
    : { displayName: input?.displayName ?? id, summary: '', traits: [], scenarios: [], strengths: [], limits: [], tags: [], aliases: [], priority: 50, notes: '' }

  const merged = normalizeProfile({ ...base, ...pickProfileFields(input) }, id)
  if (!merged.displayName || merged.displayName === id) {
    if (typeof input?.displayName === 'string' && input.displayName.trim().length > 0) {
      merged.displayName = truncate(input.displayName.trim(), 60)
    }
  }

  const now = nowIso()
  const entry = {
    id,
    kind: 'generated',
    profile: merged,
    profileSource: input?.profileSource === 'derived' ? 'derived' : 'registry',
    source: input?.source && typeof input.source === 'object' ? { ...input.source } : existing?.source,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    revision: existing ? (existing.revision ?? 0) + 1 : 1,
    archived: input?.archived === true ? true : existing?.archived === true,
    stale: false,
    warnings: asArray(input?.warnings, { max: 8, itemMax: 200 }),
  }
  state.entries[id] = entry
  appendLog(state, {
    action: existing ? 'update' : 'create',
    id,
    detail: existing ? `修订 r${entry.revision}` : '新增人物画像',
  })
  return { ok: true, entry, created: !existing }
}

function pickProfileFields(input) {
  const out = {}
  for (const key of ['displayName', 'summary', 'traits', 'scenarios', 'strengths', 'limits', 'tags', 'aliases', 'priority', 'notes']) {
    if (input?.[key] !== undefined) out[key] = input[key]
  }
  return out
}

/**
 * 切换当前人物。「当前人物」只是选择状态，自带人物同样可以被选中
 * （只读指的是不能改它的画像，不是不能挑它）。knownIds 用于识别自带人物 id。
 */
export function setActivePersona(state, id, reason, { knownIds } = {}) {
  const previous = state.active?.id ?? null
  if (id === null || id === undefined || id === '') {
    state.active = { id: null, at: nowIso(), reason: reason ?? null }
    appendLog(state, { action: 'switch', detail: `清除当前人物（原为 ${previous ?? '无'}）` })
    return { ok: true, active: state.active }
  }
  const target = String(id).trim()
  const known = state.entries[target] !== undefined || (knownIds instanceof Set && knownIds.has(target))
  if (!known) {
    return { ok: false, error: `人物库里没有「${target}」：请先 list 确认 id（自带人物可以直接选中，生成人物需要先有画像）` }
  }
  state.active = { id: target, at: nowIso(), reason: typeof reason === 'string' ? truncate(reason, 200) : null }
  appendLog(state, { action: 'switch', id: target, detail: `切换为「${target}」${reason ? `：${reason}` : ''}` })
  return { ok: true, active: state.active }
}

/**
 * 设置**工作区档**：这个 cwd 下的新会话都默认用这个人（会持久化）。
 *
 * id 传 null/'' 表示「这个工作区不启用人设」——这是终止符，不再往全局回落；
 * 想「删掉这一档、让它重新回落全局」用 clearWorkspacePersona。
 */
export function setWorkspacePersona(state, cwd, id, { knownIds, reason } = {}) {
  const dir = typeof cwd === 'string' ? cwd.trim() : ''
  if (dir.length === 0) {
    return { ok: false, error: '工作区档需要先知道会话的工作目录（cwd）：请从会话输入框里选，或打开一次工具调用让它把 cwd 报上来' }
  }
  const now = nowIso()
  const previous = state.settings.workspacePersonas?.[dir]?.id ?? null
  if (id === null || id === undefined || id === '') {
    state.settings.workspacePersonas = state.settings.workspacePersonas ?? {}
    state.settings.workspacePersonas[dir] = { id: null, at: now, reason: typeof reason === 'string' ? truncate(reason, 200) : null }
    appendLog(state, { action: 'scope', detail: `工作区「${dir}」不启用人设（原为 ${previous ?? '无'}）` })
    return { ok: true, workspace: state.settings.workspacePersonas[dir], scope: 'workspace' }
  }
  const target = String(id).trim()
  const known = state.entries[target] !== undefined || (knownIds instanceof Set && knownIds.has(target))
  if (!known) {
    return { ok: false, error: `人物库里没有「${target}」：请先 list 确认 id（自带人物可以直接选中，生成人物需要先有画像）` }
  }
  state.settings.workspacePersonas = state.settings.workspacePersonas ?? {}
  state.settings.workspacePersonas[dir] = { id: target, at: now, reason: typeof reason === 'string' ? truncate(reason, 200) : null }
  appendLog(state, { action: 'scope', id: target, detail: `工作区「${dir}」设为「${target}」${reason ? `：${reason}` : ''}` })
  return { ok: true, workspace: state.settings.workspacePersonas[dir], scope: 'workspace' }
}

/** 删掉工作区档（重新回落全局）。 */
export function clearWorkspacePersona(state, cwd) {
  const dir = typeof cwd === 'string' ? cwd.trim() : ''
  if (dir.length === 0) return { ok: false, error: '需要工作目录（cwd）' }
  const map = state.settings.workspacePersonas ?? {}
  if (map[dir] === undefined) return { ok: false, error: `工作区「${dir}」没有单独设置` }
  delete map[dir]
  state.settings.workspacePersonas = map
  appendLog(state, { action: 'scope', detail: `清除工作区「${dir}」的人设选择（回落全局）` })
  return { ok: true, cwd: dir }
}

export function archivePersona(state, id) {
  const entry = state.entries[id]
  if (!entry) return { ok: false, error: `找不到人物「${id}」` }
  if (entry.kind === 'bundled') return { ok: false, error: '自带人物只读，不能归档' }
  if (entry.archived) return { ok: true, entry }
  entry.archived = true
  touchEntry(entry, 'archived')
  if (state.active?.id === id) state.active = { id: null, at: nowIso(), reason: '当前人物已归档' }
  appendLog(state, { action: 'archive', id, detail: '归档（画像保留，可在面板里恢复）' })
  return { ok: true, entry }
}

export function restorePersona(state, id) {
  const entry = state.entries[id]
  if (!entry) return { ok: false, error: `找不到人物「${id}」` }
  entry.archived = false
  touchEntry(entry, 'restored')
  appendLog(state, { action: 'restore', id, detail: '恢复归档' })
  return { ok: true, entry }
}

export function purgePersona(state, id) {
  const entry = state.entries[id]
  if (!entry) return { ok: false, error: `找不到人物「${id}」` }
  if (entry.kind === 'bundled') return { ok: false, error: '自带人物只读，不能删除' }
  delete state.entries[id]
  if (state.active?.id === id) state.active = { id: null, at: nowIso(), reason: '当前人物已删除' }
  appendLog(state, { action: 'purge', id, detail: '从注册表删除画像（SKILL.md 未动）' })
  return { ok: true, removed: entry }
}

/** 导出：只导「非自带」的人物，附带来源指纹，方便导入端判断是否同源。 */
export function exportPayload(state, { ids, includeSkillText = false, readSkill, generator = {} } = {}) {
  const wanted = Array.isArray(ids) && ids.length > 0 ? ids.map((id) => String(id)) : Object.keys(state.entries)
  const personas = []
  for (const id of wanted) {
    const entry = state.entries[id]
    if (!entry || entry.kind === 'bundled') continue
    const item = {
      id,
      kind: entry.kind,
      profile: entry.profile,
      profileSource: entry.profileSource,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      revision: entry.revision,
      archived: entry.archived,
      source: entry.source,
    }
    if (includeSkillText && typeof readSkill === 'function') {
      const text = readSkill(entry)
      if (typeof text === 'string') item.skill = { text }
    }
    personas.push(item)
  }
  return {
    schema: 'dsh-nuwa-personas/export@1',
    exportedAt: nowIso(),
    generator,
    personas,
  }
}

/**
 * 导入：把 payload 里的画像并进注册表。
 * 规则：自带人物跳过；同 id 已存在则按 revision 取新（并保留旧 id 的备份式改名）。
 */
export function importPayload(state, payload, { bundledIds = new Set(), now } = {}) {
  const items = Array.isArray(payload) ? payload : Array.isArray(payload?.personas) ? payload.personas : undefined
  if (!items) return { ok: false, error: '导入内容需要是 { personas: [...] } 或人物数组' }
  const imported = []
  const skipped = []
  const stamp = now ?? nowIso()
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') {
      skipped.push({ id: '?', reason: '条目不是对象' })
      continue
    }
    const id = slugify(raw.id ?? raw.profile?.displayName ?? '')
    if (id.length === 0) {
      skipped.push({ id: '?', reason: '缺少 id' })
      continue
    }
    if (bundledIds.has(id)) {
      skipped.push({ id, reason: '与女娲自带人物同名，自带人物只读' })
      continue
    }
    const profile = normalizeProfile(raw.profile ?? raw, id)
    const existing = state.entries[id]
    const incomingRevision = Number.isFinite(raw.revision) ? raw.revision : 0
    if (existing && (existing.revision ?? 0) > incomingRevision) {
      skipped.push({ id, reason: `本地已更新（r${existing.revision} > r${incomingRevision}）` })
      continue
    }
    const entry = {
      id,
      kind: 'generated',
      profile,
      profileSource: raw.profileSource === 'derived' ? 'derived' : 'registry',
      source: raw.source && typeof raw.source === 'object' ? { ...raw.source } : existing?.source,
      createdAt: existing?.createdAt ?? (typeof raw.createdAt === 'string' ? raw.createdAt : stamp),
      updatedAt: stamp,
      revision: Math.max(1, incomingRevision || (existing?.revision ?? 0) + 1),
      archived: raw.archived === true,
      stale: false,
      warnings: [],
    }
    state.entries[id] = entry
    imported.push(id)
    appendLog(state, { action: 'import', id, detail: existing ? '覆盖为导入版本' : '从导出包导入' })
  }
  return { ok: true, imported, skipped }
}