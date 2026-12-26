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

/**
 * v3：删掉 `active`（全局档）与 `settings.workspacePersonas`（工作区档）。
 * 现在只有「会话档」——每个会话各自选人，新会话永远从「没有人设」开始。
 * 选择状态存在 `session-personas.json`，不在这个文件里。
 */
export const STATE_VERSION = 3
export const LOG_LIMIT = 200

export function defaultState() {
  return {
    version: STATE_VERSION,
    settings: { extraRoots: [], cwds: [], includeMissing: true },
    entries: {},
    log: [],
  }
}

/** 读注册表（文件不存在/损坏都回落成空注册表，并把损坏原因带出来）。 */
export function loadState(file = registryPath()) {
  const read = readJsonFile(file)
  if (!read.ok) {
    const corrupt = read.reason !== 'missing'
    return {
      state: defaultState(),
      file,
      corrupt,
      issue: corrupt ? `注册表读取失败（${read.reason}），已按空库启动；为防覆盖原文件，写入已暂停` : undefined,
    }
  }
  return { state: normalizeState(read.value), file, corrupt: false }
}

export function normalizeState(raw) {
  const state = defaultState()
  if (!raw || typeof raw !== 'object') return state
  // 旧版注册表的版本号记下来源，下一次 saveState 按 STATE_VERSION 落盘。
  // v1/v2 里的 `active`（全局档）与 `settings.workspacePersonas`（工作区档）在这里被有意丢弃：
  // 新语义是「每个会话各自选人、新会话从无人设开始」，把旧的全局选择搬过来会让
  // 用户下次开会话时莫名其妙有人设——那是比丢失选择更糟的体验。
  const from = Number(raw.version)
  if (Number.isFinite(from) && from < STATE_VERSION) {
    state.migratedFrom = Math.floor(from)
    state.migrationDropped = []
    if (raw.active && typeof raw.active === 'object' && (raw.active.id !== null || raw.active.at !== null)) {
      state.migrationDropped.push('active')
    }
    if (raw.settings && typeof raw.settings === 'object' && raw.settings.workspacePersonas && Object.keys(raw.settings.workspacePersonas).length > 0) {
      state.migrationDropped.push('workspacePersonas')
    }
  }
  if (raw.settings && typeof raw.settings === 'object') {
    state.settings = {
      extraRoots: asArray(raw.settings.extraRoots, { max: 16, itemMax: 500 }),
      cwds: asArray(raw.settings.cwds, { max: 16, itemMax: 500 }),
      includeMissing: raw.settings.includeMissing !== false,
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

export function archivePersona(state, id) {
  const entry = state.entries[id]
  if (!entry) return { ok: false, error: `找不到人物「${id}」` }
  if (entry.kind === 'bundled') return { ok: false, error: '自带人物只读，不能归档' }
  if (entry.archived) return { ok: true, entry }
  entry.archived = true
  touchEntry(entry, 'archived')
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
    const source = raw.source && typeof raw.source === 'object' ? { ...raw.source } : undefined
    // 导出包来自外部：其中的本机路径不能直接信。去掉 path/root，由导入端在写入自己的
    // imported-skills/ 正文后再绑定；即使正文写入失败，也不会留下指向任意本机文件的来源。
    if (source) {
      delete source.path
      delete source.root
    }
    const entry = {
      id,
      kind: 'generated',
      profile,
      profileSource: raw.profileSource === 'derived' ? 'derived' : 'registry',
      source: source ?? existing?.source,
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