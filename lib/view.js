/**
 * 视图合并：把「扫描结果（文件是事实）」与「注册表（用户的画像/编辑）」合成
 * 前端和工具都使用的人物列表。
 *
 * 状态含义：
 *  - ok       文件在、画像可用
 *  - updated  SKILL.md 内容变了（指纹不一致），画像需要复核
 *  - missing  登记过但文件不在了（例如人物目录被删/被移动）
 *  - corrupt  文件在但不是人物内容（本机真出现过：GitHub API 报错残留）
 *  - archived 已归档（画像保留，默认不参与推荐）
 *
 * @module dsh-nuwa-personas/view
 */
import { deriveProfile } from './profile.js'
import { nowIso } from './util.js'

const MISSING_SUMMARY = '（人物文件缺失，无法读取画像；画像来自注册表）'

/**
 * @param {object} input
 * @param {object} input.state 注册表状态
 * @param {object} [input.nuwa] resolveNuwaPackage 的结果
 * @param {Array<{path: string, kind: string}>} [input.roots] 已扫描的根目录
 * @param {Array<object>} [input.docs] scanRoot 产出的生成人物文档
 * @param {Array<object>} [input.bundled] readNuwaExamples 产出的自带人物条目
 * @param {Date} [input.now]
 */
export function buildView({ state, nuwa, roots = [], docs = [], bundled = [], now = new Date() }) {
  const personas = []
  const conflicts = []
  const pendingRefreshes = []

  const bundledById = new Map(bundled.map((item) => [item.id, item]))
  const generatedById = new Map(docs.map((doc) => [doc.id, doc]))
  const seen = new Set()

  const addPersona = (persona, extra) => {
    personas.push(persona)
    seen.add(persona.id)
    if (extra?.refresh) pendingRefreshes.push(extra.refresh)
  }

  // 1) 自带人物：永远以文件为准，注册表里的同 id 条目被遮蔽。
  for (const item of bundled) {
    if (seen.has(item.id)) continue
    const entry = state.entries[item.id]
    const doc = item.state === 'ok' ? item : undefined
    const base = doc
      ? deriveProfile({
          id: item.id,
          frontmatter: doc.frontmatter,
          body: doc.body,
          hasFidelity: doc.hasFidelity,
          hasResearch: doc.hasResearch,
        })
      : undefined
    const profile = base
      ? {
          displayName: base.displayName,
          summary: base.summary,
          traits: base.traits,
          scenarios: base.scenarios,
          strengths: base.strengths,
          limits: base.limits,
          tags: base.tags,
          aliases: base.aliases,
          priority: base.priority,
          notes: '',
        }
      : {
          displayName: cleanIdName(item.id),
          summary: item.state === 'missing' ? MISSING_SUMMARY : '（自带人物文件损坏，无法读取画像）',
          traits: [],
          scenarios: [],
          strengths: [],
          limits: [],
          tags: [],
          aliases: [cleanIdName(item.id)],
          priority: 0,
          notes: '',
        }
    if (entry !== undefined) {
      conflicts.push({
        id: item.id,
        reason: '自带人物与注册表里的同 id 生成人物冲突，已以自带人物为准（自带人物只读）',
      })
    }
    addPersona(
      finalize({
        id: item.id,
        kind: 'bundled',
        origin: item.origin ?? 'nuwa',
        status: item.state === 'ok' ? 'ok' : item.state,
        statusReason: item.reason,
        profile,
        profileSource: 'derived',
        skillName: item.frontmatter?.name ?? item.id,
        sourcePath: item.skillPath,
        root: item.dir,
        fingerprint: item.fingerprint,
        bytes: item.bytes,
        hasFidelity: item.hasFidelity === true,
        markers: base?.markers ?? [],
        revision: 0,
        updatedAt: undefined,
        archived: false,
        stale: false,
        warnings: base?.warnings ?? [],
        canEdit: false,
        canDelete: false,
        now,
      }),
    )
  }

  // 2) 生成人物：注册表里有画像的按注册表；只有文件没有画像的，派生一份「临时画像」。
  for (const [id, entry] of Object.entries(state.entries)) {
    if (bundledById.has(id)) continue
    const doc = generatedById.get(id)
    const docUsable = doc !== undefined && doc.state === 'ok'
    const docCorrupt = doc !== undefined && doc.state === 'corrupt'
    const changed = docUsable && entry.source?.fingerprint !== undefined && entry.source.fingerprint !== doc.fingerprint
    const status = entry.archived ? 'archived' : docCorrupt ? 'corrupt' : !docUsable ? 'missing' : changed ? 'updated' : 'ok'
    const warnings = [...(entry.warnings ?? [])]
    if (!docUsable) {
      warnings.push(
        docCorrupt
          ? `人物文件损坏：${doc.reason ?? 'SKILL.md 无法解析'}。画像仍可编辑/导出，但不能代表当前内容`
          : '人物文件已不在扫描范围内：画像仍可编辑/导出，但不能代表当前内容',
      )
    }
    if (changed && entry.profileSource === 'registry') warnings.push('SKILL.md 已变化：这是你手工维护的画像，请复核是否仍准确')
    if (changed && entry.profileSource === 'derived') warnings.push('SKILL.md 已变化：自动画像已重新提炼')

    let profile = entry.profile
    let refresh
    if (changed && entry.profileSource === 'derived' && doc) {
      profile = { ...entry.profile, ...derivedProfileOf(doc) }
      refresh = { id, profile, source: sourceOf(doc) }
    }

    addPersona(
      finalize({
        id,
        kind: 'generated',
        status,
        statusReason: docUsable ? undefined : docCorrupt ? `人物文件损坏：${doc.reason ?? 'SKILL.md 无法解析'}` : '扫描范围内找不到这份 SKILL.md',
        profile,
        profileSource: entry.profileSource,
        skillName: docUsable ? doc.frontmatter?.name ?? id : undefined,
        sourcePath: docUsable ? doc.skillPath : entry.source?.path,
        root: docUsable ? doc.root : entry.source?.root,
        fingerprint: docUsable ? doc.fingerprint : entry.source?.fingerprint,
        bytes: docUsable ? doc.bytes : entry.source?.bytes,
        hasFidelity: docUsable ? doc.hasFidelity : false,
        markers: docUsable ? doc.markers : [],
        revision: entry.revision,
        updatedAt: entry.updatedAt,
        createdAt: entry.createdAt,
        archived: entry.archived,
        stale: changed,
        warnings,
        canEdit: true,
        canDelete: true,
        now,
      }),
      refresh ? { refresh } : undefined,
    )
  }

  // 3) 只有文件、还没进过注册表的生成人物：给出「自动提炼」的临时画像（第一次编辑时落库）。
  for (const doc of docs) {
    if (seen.has(doc.id) || doc.state !== 'ok') continue
    const derived = deriveProfile({
      id: doc.id,
      frontmatter: doc.frontmatter,
      body: doc.body,
      hasFidelity: doc.hasFidelity,
      hasResearch: doc.hasResearch,
    })
    addPersona(
      finalize({
        id: doc.id,
        kind: 'generated',
        status: 'ok',
        profile: {
          displayName: derived.displayName,
          summary: derived.summary,
          traits: derived.traits,
          scenarios: derived.scenarios,
          strengths: derived.strengths,
          limits: derived.limits,
          tags: derived.tags,
          aliases: derived.aliases,
          priority: derived.priority,
          notes: '',
        },
        profileSource: 'derived',
        skillName: doc.frontmatter?.name ?? doc.id,
        sourcePath: doc.skillPath,
        root: doc.root,
        fingerprint: doc.fingerprint,
        bytes: doc.bytes,
        hasFidelity: doc.hasFidelity,
        markers: doc.markers,
        revision: 0,
        updatedAt: undefined,
        archived: false,
        stale: false,
        warnings: derived.warnings,
        canEdit: true,
        canDelete: false,
        now,
      }),
    )
  }

  personas.sort(comparePersonas)

  const counts = countPersonas(personas)

  return {
    personas,
    counts,
    conflicts,
    pendingRefreshes,
    roots,
    nuwa: nuwaReport(nuwa, bundled),
    generatedAt: now.toISOString(),
    log: state.log,
    settings: state.settings,
  }
}

/** 工具输出会被宿主按「无损 JSON」校验：undefined 一律换成 null，不要留悬空字段。 */
const NULLABLE_TEXT = [
  'statusReason',
  'skillName',
  'sourcePath',
  'root',
  'fingerprint',
  'updatedAt',
  'createdAt',
  'updatedAtLabel',
]

function finalize(input) {
  const { now, ...persona } = input
  const status = persona.status
  const finalized = {
    ...persona,
    available: status === 'ok' || status === 'updated',
    name: persona.profile.displayName || persona.id,
    statusLabel: STATUS_LABEL[status] ?? status,
    updatedAtLabel: persona.updatedAt,
    scannedAt: now.toISOString(),
  }
  for (const key of NULLABLE_TEXT) {
    if (finalized[key] === undefined) finalized[key] = null
  }
  if (finalized.bytes === undefined) finalized.bytes = null
  return finalized
}

const STATUS_LABEL = {
  ok: '可用',
  updated: '内容已更新',
  missing: '文件缺失',
  corrupt: '文件损坏',
  archived: '已归档',
}

function comparePersonas(a, b) {
  const rank = (persona) => {
    if (persona.status === 'archived') return 4
    if (persona.status === 'missing' || persona.status === 'corrupt') return 3
    if (persona.status === 'updated') return 1
    return 0
  }
  const byRank = rank(a) - rank(b)
  if (byRank !== 0) return byRank
  if (b.profile.priority !== a.profile.priority) return b.profile.priority - a.profile.priority
  return a.name.localeCompare(b.name, 'zh-Hans-CN')
}

function countPersonas(personas) {
  const counts = {
    total: personas.length,
    available: 0,
    ok: 0,
    updated: 0,
    missing: 0,
    corrupt: 0,
    archived: 0,
    bundled: 0,
    generated: 0,
    editable: 0,
  }
  for (const persona of personas) {
    if (counts[persona.status] !== undefined) counts[persona.status] += 1
    if (persona.available) counts.available += 1
    if (persona.kind === 'bundled') counts.bundled += 1
    else counts.generated += 1
    if (persona.canEdit) counts.editable += 1
  }
  return counts
}

function derivedProfileOf(doc) {
  const derived = deriveProfile({
    id: doc.id,
    frontmatter: doc.frontmatter,
    body: doc.body,
    hasFidelity: doc.hasFidelity,
    hasResearch: doc.hasResearch,
  })
  return {
    displayName: derived.displayName,
    summary: derived.summary,
    traits: derived.traits,
    scenarios: derived.scenarios,
    strengths: derived.strengths,
    limits: derived.limits,
    tags: derived.tags,
    aliases: derived.aliases,
    priority: derived.priority,
  }
}

function sourceOf(doc) {
  return {
    path: doc.skillPath,
    root: doc.root,
    fingerprint: doc.fingerprint,
    mtimeMs: doc.mtimeMs,
    bytes: doc.bytes,
  }
}

function cleanIdName(id) {
  return String(id)
    .replace(/-(perspective|mastery-mentor)$/i, '')
    .replace(/[-_]+/g, ' ')
}

function nuwaReport(nuwa, bundled) {
  // 自带人物现在有两个来源：插件随包发布的默认库（origin: 'plugin'）与 huashu-nuwa examples。
  // 默认库不依赖女娲是否安装，所以即使 nuwa 不存在也要如实报告它。
  const libraryItems = bundled.filter((item) => item.origin === 'plugin')
  const nuwaItems = bundled.filter((item) => item.origin !== 'plugin')
  const count = (items, state) => items.filter((item) => item.state === state).length
  const library = {
    total: libraryItems.length,
    ok: count(libraryItems, 'ok'),
    corrupt: count(libraryItems, 'corrupt'),
  }
  if (!nuwa) {
    return {
      found: false,
      library,
      note:
        library.ok > 0
          ? '没找到 huashu-nuwa 包：随插件内置的默认人物库照常可用；生成人物仍按 .dsh/skills 扫描'
          : '没找到 huashu-nuwa 包：自带人物无法枚举；生成人物仍按 .dsh/skills 扫描',
    }
  }
  const ok = count(nuwaItems, 'ok')
  return {
    found: true,
    root: nuwa.root,
    version: nuwa.version,
    skillVersion: nuwa.skillVersion,
    examplesDir: nuwa.examplesDir,
    examples: {
      total: nuwaItems.length,
      ok,
      corrupt: count(nuwaItems, 'corrupt'),
      missing: count(nuwaItems, 'missing'),
    },
    library,
    note:
      nuwaItems.length > 0 && ok === 0
        ? '女娲自带人物文件全部不可用（缺失/损坏）：插件如实标注，不猜测人物特征；建议重装 huashu-nuwa 或从仓库重新拉取 examples'
        : undefined,
  }
}

export { STATUS_LABEL }