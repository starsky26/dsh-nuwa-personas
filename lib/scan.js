/**
 * 扫描：找到 huashu-nuwa 本体（版本、自带示例）与所有「人物目录」。
 *
 * 人物目录的候选来源：
 *  1. huashu-nuwa 包内的 `examples/<人物>/SKILL.md`（自带人物，只读）
 *  2. 会话工作区的 `.dsh/skills/<人物>/SKILL.md`（女娲生成的人物）
 *  3. `<DSH_HOME>/skills/...`（全局生成的人物）
 *  4. 配置里的 extraRoots（用户自己放的地方）
 *
 * 本模块只读文件，不写任何东西；缓存与合并交给上层。
 *
 * @module dsh-nuwa-personas/scan
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirExists, dshHome, fileExists, listDirectories, readTextFile, sha256, PLUGIN_ID } from './util.js'
import { frontmatterBasics, parseFrontmatter } from './frontmatter.js'
import { personaScore } from './profile.js'

/**
 * 增量读取缓存：以「路径 + mtime + size」为键，重复扫描（面板每次 /list、每次刷新）
 * 不再把整份 SKILL.md 重新读一遍。文件一改，mtime/size 变化自然失效；refresh 时可整体清空。
 * 上限 256 条，防止长会话里扫到大量临时目录后无限增长。
 */
const READ_CACHE_LIMIT = 256
const readCache = new Map()
let cacheHits = 0
let cacheMisses = 0

export function clearScanCache() {
  readCache.clear()
  cacheHits = 0
  cacheMisses = 0
}

export function scanCacheStats() {
  return { hits: cacheHits, misses: cacheMisses, size: readCache.size }
}

/** 读一份 SKILL.md，命中缓存就直接返回上次结果（含失败结果）。 */
export function readSkillText(file) {
  let stat
  try {
    stat = fs.statSync(file)
  } catch {
    return { ok: false, reason: 'missing' }
  }
  if (!stat.isFile()) return { ok: false, reason: 'not-a-file' }
  const cached = readCache.get(file)
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    cacheHits += 1
    return cached.result
  }
  cacheMisses += 1
  const result = readTextFile(file)
  readCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, result })
  if (readCache.size > READ_CACHE_LIMIT) {
    const oldest = readCache.keys().next().value
    if (oldest !== undefined) readCache.delete(oldest)
  }
  return result
}

/** 找到 huashu-nuwa 包根目录（找不到返回 undefined）。 */
export function resolveNuwaPackage({ roots = [] } = {}) {
  const candidates = []
  const push = (dir) => {
    if (typeof dir !== 'string' || dir.trim().length === 0) return
    candidates.push(path.resolve(dir.trim()))
  }
  push(process.env.HUASHU_NUWA_DIR)
  push(process.env.NUWA_SKILL_DIR)
  for (const root of roots) push(root)
  push(path.join(process.env.DSH_PROFILE_DIR ?? '', 'node_modules', 'huashu-nuwa'))
  push(path.join(dshHome(), 'profiles', 'desktop', 'node_modules', 'huashu-nuwa'))
  for (const profile of listDirectories(path.join(dshHome(), 'profiles'))) {
    push(path.join(dshHome(), 'profiles', profile, 'node_modules', 'huashu-nuwa'))
  }

  for (const dir of candidates) {
    const info = inspectNuwaPackage(dir)
    if (info) return info
  }
  return undefined
}

function inspectNuwaPackage(dir) {
  if (!dirExists(dir)) return undefined
  const packagePath = path.join(dir, 'package.json')
  let version
  let name
  if (fileExists(packagePath)) {
    const read = readTextFile(packagePath, { limit: 64 * 1024 })
    if (read.ok) {
      try {
        const pkg = JSON.parse(read.text)
        name = pkg.name
        version = pkg.version
      } catch {
        /* 坏 package.json 继续看 SKILL.md */
      }
    }
  }
  const skillPath = path.join(dir, 'SKILL.md')
  const skillExists = fileExists(skillPath)
  if (name !== 'huashu-nuwa' && !skillExists) return undefined
  let skillVersion
  if (skillExists) {
    const read = readTextFile(skillPath, { limit: 256 * 1024 })
    if (read.ok) {
      const parsed = parseFrontmatter(read.text)
      skillVersion = parsed.data?.metadata?.version ?? parsed.data?.version
    }
  }
  const examplesDir = path.join(dir, 'examples')
  return {
    root: dir,
    version: typeof version === 'string' ? version : undefined,
    skillVersion: typeof skillVersion === 'string' ? skillVersion : undefined,
    examplesDir: dirExists(examplesDir) ? examplesDir : undefined,
    skillPath: skillExists ? skillPath : undefined,
  }
}

/**
 * 读出 huashu-nuwa 自带的人物示例，并逐条判断可用性。
 * 自带人物可能缺失、也可能是坏文件——这里如实记录，不猜内容。
 */
export function readNuwaExamples(nuwa) {
  if (!nuwa?.examplesDir) return []
  const out = []
  for (const entry of listEntries(nuwa.examplesDir)) {
    // 女娲仓库里的示例有两种形态：`examples/<人物>/SKILL.md` 与 `examples/<人物>.md`。
    // 两种都要认，否则会把「文件形态的自带人物」当成不存在。
    const isFile = entry.isFile
    const id = isFile ? entry.name.replace(/\.md$/i, '') : entry.name
    const dir = isFile ? nuwa.examplesDir : path.join(nuwa.examplesDir, entry.name)
    const skillPath = isFile ? path.join(nuwa.examplesDir, entry.name) : path.join(dir, 'SKILL.md')
    if (!isFile && !fileExists(skillPath)) {
      const files = (() => {
        try {
          return fs.readdirSync(dir).slice(0, 8)
        } catch {
          return []
        }
      })()
      out.push({
        id,
        kind: 'bundled',
        origin: 'nuwa',
        dir,
        skillPath,
        state: 'missing',
        reason: files.length > 0 ? `目录里没有 SKILL.md（现有：${files.join('、')}）` : '目录为空或读不到',
      })
      continue
    }
    const read = readSkillText(skillPath)
    if (!read.ok) {
      out.push({ id, kind: 'bundled', origin: 'nuwa', dir, skillPath, state: 'corrupt', reason: `SKILL.md 读不出来（${read.reason}）` })
      continue
    }
    const broken = detectBrokenSkill(read.text)
    if (broken) {
      out.push({ id, kind: 'bundled', origin: 'nuwa', dir, skillPath, state: 'corrupt', reason: broken, bytes: read.bytes })
      continue
    }
    const parsed = parseFrontmatter(read.text)
    const basics = frontmatterBasics(parsed)
    out.push({
      id,
      kind: 'bundled',
      origin: 'nuwa',
      dir,
      skillPath,
      state: 'ok',
      bytes: read.bytes,
      mtimeMs: read.mtimeMs,
      fingerprint: sha256(read.text),
      frontmatter: { name: basics.name ?? id, description: basics.description, tags: basics.tags },
      body: parsed.body,
      hasFidelity: fileExists(path.join(dir, 'FIDELITY.md')),
      hasResearch: dirExists(path.join(dir, 'references', 'research')),
    })
  }
  return out
}

/**
 * 插件自带的默认人物库目录：随插件发布，**不依赖** huashu-nuwa 是否安装。
 * 目录形如 `<plugin>/personas/<人物>/SKILL.md`，与女娲示例格式一致，因此画像可以自动提炼。
 */
export function pluginPersonasDir() {
  return path.resolve(fileURLToPath(new URL('../personas', import.meta.url)))
}

/**
 * 读出插件自带的默认人物库。
 *
 * 与 `readNuwaExamples` 的区别只有来源标记（origin: 'plugin'）：这些人物是插件自己的，
 * 不随 huashu-nuwa 升级而变；坏文件同样如实标注，不猜内容。
 *
 * @param {string} [dir] 默认库目录（测试可注入临时目录）
 */
export function readBundledLibrary(dir = pluginPersonasDir()) {
  const out = []
  for (const entry of listEntries(dir)) {
    if (entry.isFile) continue
    const id = entry.name
    const personaDir = path.join(dir, entry.name)
    const skillPath = path.join(personaDir, 'SKILL.md')
    if (!fileExists(skillPath)) continue
    const read = readSkillText(skillPath)
    if (!read.ok) {
      out.push({
        id,
        kind: 'bundled',
        origin: 'plugin',
        dir: personaDir,
        skillPath,
        state: 'corrupt',
        reason: `SKILL.md 读不出来（${read.reason}）`,
      })
      continue
    }
    const broken = detectBrokenSkill(read.text)
    if (broken) {
      out.push({ id, kind: 'bundled', origin: 'plugin', dir: personaDir, skillPath, state: 'corrupt', reason: broken, bytes: read.bytes })
      continue
    }
    const parsed = parseFrontmatter(read.text)
    const basics = frontmatterBasics(parsed)
    out.push({
      id,
      kind: 'bundled',
      origin: 'plugin',
      dir: personaDir,
      skillPath,
      state: 'ok',
      bytes: read.bytes,
      mtimeMs: read.mtimeMs,
      fingerprint: sha256(read.text),
      frontmatter: { name: basics.name ?? id, description: basics.description, tags: basics.tags },
      body: parsed.body,
      hasFidelity: fileExists(path.join(personaDir, 'FIDELITY.md')),
      hasResearch: dirExists(path.join(personaDir, 'references', 'research')),
    })
  }
  return out
}

/** 列出目录里的条目（文件与子目录都算，跳过隐藏文件）。 */
function listEntries(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((item) => !item.name.startsWith('.'))
      .map((item) => ({ name: item.name, isFile: item.isFile() }))
  } catch {
    return []
  }
}

/**
 * 识别「不是人物内容」的 SKILL.md：
 * 本机真出现过 huashu-nuwa 的 examples 里躺着 GitHub API 报错 JSON 的情况，
 * 这种文件不能让插件假装它是一份人物。
 */
export function detectBrokenSkill(text) {
  const trimmed = String(text ?? '').trim()
  if (trimmed.length === 0) return 'SKILL.md 是空文件'
  if (!trimmed.startsWith('---')) {
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      let detail = ''
      try {
        const json = JSON.parse(trimmed)
        if (json && typeof json.message === 'string') detail = json.message
        else if (json && Array.isArray(json)) detail = `GitHub API 目录列表（${json.length} 条）`
        else if (json && typeof json === 'object') detail = Object.keys(json).slice(0, 5).join(',')
      } catch {
        detail = '无法解析的 JSON 片段'
      }
      return `不是 SKILL.md，而是 API 残留内容${detail ? `：${detail.slice(0, 80)}` : ''}`
    }
    return '缺少 frontmatter（文件不以 --- 开头）'
  }
  const parsed = parseFrontmatter(trimmed)
  const basics = frontmatterBasics(parsed)
  if (!basics.name) return 'frontmatter 里没有 name 字段'
  if (parsed.body.trim().length < 40) return '正文为空或过短（不像一份人物 Skill）'
  return undefined
}

/** 汇总要扫描的人物根目录。 */
export function discoverSkillRoots({ cwds = [], extraRoots = [], nuwa } = {}) {
  const roots = []
  const seen = new Set()
  const push = (dir, kind) => {
    if (typeof dir !== 'string' || dir.trim().length === 0) return
    const resolved = path.resolve(dir.trim())
    if (!dirExists(resolved)) return
    const key = realpath(resolved)
    if (seen.has(key)) return
    seen.add(key)
    roots.push({ path: resolved, kind })
  }
  for (const root of Array.isArray(extraRoots) ? extraRoots : []) push(root, 'custom')
  // 导入人物没有原始 SKILL.md 时，插件把正文落在自己的数据目录里；这里把它纳入扫描，
  // 否则「导入成功」在库里看不到人。
  push(path.join(dshHome(), 'storages', PLUGIN_ID, 'imported-skills'), 'imported')
  push(path.join(dshHome(), 'skills'), 'global')
  for (const cwd of Array.isArray(cwds) ? cwds : []) {
    if (typeof cwd !== 'string' || cwd.trim().length === 0) continue
    push(path.join(cwd, '.dsh', 'skills'), 'workspace')
    push(path.join(cwd, 'skills'), 'workspace')
  }
  if (nuwa?.examplesDir) push(nuwa.examplesDir, 'bundled')
  return roots
}

function realpath(dir) {
  try {
    return fs.realpathSync(dir)
  } catch {
    return dir
  }
}

/**
 * 扫描一个人物根目录（根目录下每个子目录是一份人物）。
 * 返回原始文档，不判断是否「像人物」。
 */
export function scanRoot(root, { knownIds } = {}) {
  const out = []
  const registered = knownIds instanceof Set ? knownIds : new Set()
  for (const id of listDirectories(root.path)) {
    const dir = path.join(root.path, id)
    const skillPath = path.join(dir, 'SKILL.md')
    if (!fileExists(skillPath)) continue
    const read = readSkillText(skillPath)
    if (!read.ok) {
      // 文件在、但读不出来：已登记的人物要报 corrupt（否则视图里伪装成 missing）；
      // 未登记的坏目录仍跳过，避免把扫描根里的杂项目录当成人物。
      if (!registered.has(id)) continue
      out.push({
        id,
        kind: root.kind === 'bundled' ? 'bundled' : 'generated',
        root: root.path,
        rootKind: root.kind,
        dir,
        skillPath,
        state: 'corrupt',
        reason: `SKILL.md 读不出来（${read.reason}）`,
      })
      continue
    }
    const broken = detectBrokenSkill(read.text)
    if (broken) {
      if (!registered.has(id)) continue
      out.push({
        id,
        kind: root.kind === 'bundled' ? 'bundled' : 'generated',
        root: root.path,
        rootKind: root.kind,
        dir,
        skillPath,
        state: 'corrupt',
        reason: broken,
        bytes: read.bytes,
        mtimeMs: read.mtimeMs,
      })
      continue
    }
    const parsed = parseFrontmatter(read.text)
    const basics = frontmatterBasics(parsed)
    if (!basics.name) continue
    const hasFidelity = fileExists(path.join(dir, 'FIDELITY.md'))
    const hasResearch = dirExists(path.join(dir, 'references', 'research'))
    const score = personaScore({
      id,
      description: basics.description,
      body: parsed.body,
      hasFidelity,
      hasResearch,
    })
    out.push({
      id,
      kind: root.kind === 'bundled' ? 'bundled' : 'generated',
      root: root.path,
      rootKind: root.kind,
      dir,
      skillPath,
      state: 'ok',
      bytes: read.bytes,
      mtimeMs: read.mtimeMs,
      fingerprint: sha256(read.text),
      frontmatter: { name: basics.name, description: basics.description, tags: basics.tags },
      body: parsed.body,
      hasFidelity,
      hasResearch,
      personaScore: score.score,
      markers: score.markers,
    })
  }
  return out
}

/**
 * 从 DSH 自己的 workspace 索引里读出「用户有哪些工作区」。
 *
 * 插件的面板走 HTTP，拿不到会话上下文，`process.cwd()` 也只是宿主进程的目录，
 * 于是工作区里的 `.dsh/skills`（女娲默认生成位置）会被漏掉——本机就漏掉了 4 个
 * 已生成的人物。`<DSH_HOME>/storages/workspace.json` 里存着用户打开过的工作区路径，
 * 读它（只读、best-effort）就能在没有任何会话的情况下把人物找全。
 *
 * @returns {string[]} 存在的工作区目录（最多 20 个）
 */
export function readKnownWorkspaces({ file = path.join(dshHome(), 'storages', 'workspace.json') } = {}) {
  const read = readTextFile(file, { limit: 4 * 1024 * 1024 })
  if (!read.ok) return []
  let json
  try {
    json = JSON.parse(read.text)
  } catch {
    return []
  }
  const table = json?.tables?.workspaces
  if (!table || typeof table !== 'object') return []
  const out = []
  for (const entry of Object.values(table)) {
    const dir = typeof entry?.path === 'string' ? entry.path.trim() : ''
    if (dir.length === 0 || out.includes(dir)) continue
    if (!dirExists(dir)) continue
    out.push(dir)
    if (out.length >= 20) break
  }
  return out
}

/** 把 docs 里真正像人物的挑出来（或已登记在注册表里的一律保留）。 */
export function filterPersonas(docs, { registeredIds = new Set(), threshold = 3 } = {}) {
  return docs.filter((doc) => doc.personaScore >= threshold || registeredIds.has(doc.id))
}