/**
 * 人物画像派生：从一份 SKILL.md（外加可选的 FIDELITY.md / references）里
 * 提炼出「名称、特点、适用场景、优势、局限、标签、优先级」。
 *
 * 原则：**只从文件里能读到的东西提炼**，读不到就留空并在 warnings 里说明，
 * 绝不为人物编造标签或观点。用户可以在面板里编辑，编辑后的画像以注册表为准。
 *
 * @module dsh-nuwa-personas/profile
 */
import { inferTags } from './lexicon.js'
import { asArray, normalizeForMatch, truncate } from './util.js'

const PERSONA_DIR_SUFFIX = /-(perspective|mastery-mentor)$/i

/** 判断一个 skill 目录像不像「女娲造出来的人物」。 */
export function personaScore({ id, description, body, hasFidelity, hasResearch }) {
  let score = 0
  const markers = []
  if (hasFidelity) {
    score += 2
    markers.push('FIDELITY.md')
  }
  if (hasResearch) {
    score += 2
    markers.push('references/research')
  }
  if (/##\s*(招式|心智模型|怎么用我|我是谁|角色概述)/.test(body)) {
    score += 2
    markers.push('人物正文结构')
  }
  if (PERSONA_DIR_SUFFIX.test(String(id ?? ''))) {
    score += 2
    markers.push('目录命名')
  }
  if (/视角|perspective|人格|思维操作/.test(String(description ?? ''))) {
    score += 1
    markers.push('description 视角描述')
  }
  return { score, markers }
}

/** 一级标题里常见的尾部说明词（`# MrBeast · 内容创造操作系统` 这类）。 */
const HEADING_SUFFIX =
  /[\s·•|｜]+(?:[^\s·•|｜]{0,14}操作系统|角色蒸馏|思维框架)$/

/** 从一级标题 / description / 目录名里找一个人物可读名。 */
export function displayNameOf({ id, description, body }) {
  const heading = String(body ?? '').match(/^#\s+(.+)$/m)
  if (heading) {
    const title = heading[1].replace(/^[「『"']|[」』"']$/g, '').trim()
    const cleaned = cleanName(title.replace(HEADING_SUFFIX, '').trim())
    if (cleaned.length >= 2 && cleaned.length <= 24) return cleaned
  }
  const desc = String(description ?? '')
  for (const pattern of [
    /用([^，。；「」]{2,20}?)的(?:视角|眼光|工程人格|表达人格|人格|思维方式|判断方式)/,
    /用([^，。；「」]{2,20}?)(?:来看|去想|怎么想|如何看)/,
  ]) {
    const match = desc.match(pattern)
    const name = match ? cleanName(match[1]) : ''
    if (name.length >= 2 && !/提到|切换|触发|使用|频道/.test(name)) return name
  }
  return cleanName(
    String(id ?? '')
      .replace(PERSONA_DIR_SUFFIX, '')
      .replace(/[-_]+/g, ' '),
  )
}

function cleanName(value) {
  return String(value ?? '')
    .replace(/^[\s「『"']+/, '')
    .replace(/[\s」』"']+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 简介：取 description 的第一句（到「。用户」/「。English」这类触发说明为止），
 * 没有 description 时退到正文第一段。
 */
export function summaryOf({ description, body }) {
  const desc = String(description ?? '').trim()
  if (desc.length > 0) {
    const cut = desc.split(/。\s*(?:用户|English|触发词|Triggers)/)[0]
    return truncate(cut.replace(/\s+/g, ' '), 140)
  }
  const paragraph = String(body ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('>') && !line.startsWith('-'))
  return truncate((paragraph ?? '').replace(/\s+/g, ' '), 140)
}

/** 适用场景：解析 description 里的「只在…上触发」/「在…时使用」，否则按标签兜底。 */
export function scenariosOf({ description, tags }) {
  const desc = String(description ?? '')
  const out = []
  const trigger = desc.match(/只在([^。；;]{2,80}?)上触发/) ?? desc.match(/在([^。；;]{2,80}?)上触发/)
  if (trigger) {
    for (const part of trigger[1].split(/[、,，与和\/]/)) {
      const item = part.trim().replace(/^[\s「『]+|[\s」』]+$/g, '')
      if (item.length >= 2 && item.length <= 24 && !out.includes(item)) out.push(item)
    }
  }
  if (out.length === 0) {
    for (const tag of asArray(tags)) out.push(`${tag}类问题`)
  }
  return out.slice(0, 6)
}

/** 触发词（用户原来的说法），既用于展示，也用于推荐时的别名匹配。 */
export function aliasesOf({ id, displayName, description }) {
  const desc = String(description ?? '')
  const out = []
  const push = (value) => {
    const item = cleanName(value)
    if (item.length >= 2 && item.length <= 20 && !out.includes(item)) out.push(item)
  }
  push(displayName)
  push(String(id ?? '').replace(PERSONA_DIR_SUFFIX, ''))
  for (const match of desc.matchAll(/「([^」]{2,20})」/g)) {
    const phrase = match[1]
      .replace(/^(?:用|切换到|换成)/, '')
      .replace(/(?:的视角|的频道|频道|视角)$/g, '')
    push(phrase)
  }
  return out.slice(0, 12)
}

/** 特点：优先取「招式一：…」「模型一：…」这类三级标题。 */
export function traitsOf(body) {
  const headings = [...String(body ?? '').matchAll(/^###\s+(.+)$/gm)].map((m) => m[1].trim())
  const picked = []
  const fallback = []
  for (const raw of headings) {
    const cleaned = raw
      .replace(/\*\*/g, '')
      .replace(/^(?:招式|模型|矩阵|心法|工序|打法|原则|框架|特征)[一二三四五六七八九十百\d]*[：:.、\s]*/, '')
      .replace(/^\d+[.、)\s]+/, '')
      .replace(/[（(][^）)]*[）)]\s*$/, '')
      .trim()
    if (cleaned.length < 3 || cleaned.length > 40) continue
    const isTrait = /^(?:招式|模型|矩阵|心法|工序|打法|原则|框架)/.test(raw)
    const bucket = isTrait ? picked : fallback
    if (!bucket.some((item) => normalizeForMatch(item) === normalizeForMatch(cleaned))) bucket.push(cleaned)
  }
  return (picked.length > 0 ? picked : fallback).slice(0, 8)
}

/** 收集某个小节下的条目（- 开头的列表项）。 */
function sectionBullets(body, titlePattern) {
  const lines = String(body ?? '').split(/\r?\n/)
  const out = []
  let inSection = false
  let level = 0
  for (const line of lines) {
    const heading = line.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const depth = heading[1].length
      if (inSection && depth <= level) break
      if (!inSection && titlePattern.test(heading[2])) {
        inSection = true
        level = depth
      }
      continue
    }
    if (!inSection) continue
    const bullet = line.match(/^\s*[-*]\s+(.+)$/)
    if (bullet) out.push(bullet[1].trim())
  }
  return out
}

function stripDecoration(text) {
  return text
    .replace(/\*\*/g, '')
    .replace(/^[「『]|[」』]$/g, '')
    .replace(/^[^：:]{1,12}[：:]\s*/, '')
    .trim()
}

/** 优势：优先「核心特征」小节的条目，其次用招式标题。 */
export function strengthsOf({ body, traits }) {
  const bullets = sectionBullets(body, /核心特征|擅长|能力形状|优势/)
    .map(stripDecoration)
    .filter((item) => item.length >= 4)
    .map((item) => truncate(item, 60))
  if (bullets.length > 0) return bullets.slice(0, 4)
  return traits.slice(0, 3)
}

/**
 * 局限：优先「不适用 / 别用 / 误用 / 边界」小节的条目。
 *
 * 注意：很多 SKILL.md 里还有「资料盲区」「研究缺口」这类小节，讲的是**取材是否完整**，
 * 不是「这个人不适合干什么」。把它们当作局限会误导推荐（真踩过：巴菲特被标成
 * 「别用于硬件/团队」，因为抓到了「未取到逐字稿」的说明）。所以这里两件事：
 *  1. 只认适用性相关的小节标题；
 *  2. 丢掉读起来像数据质量说明的条目。
 */
export function limitsOf({ body }) {
  const dataCaveat =
    /未取到|没有取到|取不到|缺失|未覆盖|样本|来源|出处|可信度|付费墙|全文|逐字稿|录音|转录|transcript|资料|取材|调研|核实|无法核实|缺口|截断|偏少|时间线|年表/
  const applicability = (title) => /不适用|别用|什么时候别用|不适合|误用|别做错|边界|局限|不接|踩坑/.test(title)
  const lines = String(body ?? '').split(/\r?\n/)
  const out = []
  let inSection = false
  let level = 0
  for (const line of lines) {
    const heading = line.match(/^(#{1,6})\s+(.+)$/)
    if (heading) {
      const depth = heading[1].length
      if (inSection && depth <= level) inSection = false
      if (!inSection && applicability(heading[2])) {
        inSection = true
        level = depth
      }
      continue
    }
    if (!inSection) continue
    const bullet = line.match(/^\s*[-*]\s+(.+)$/)
    if (!bullet) continue
    const text = truncate(stripDecoration(bullet[1].trim()), 60)
    if (text.length < 4 || dataCaveat.test(text)) continue
    if (!out.some((item) => normalizeForMatch(item) === normalizeForMatch(text))) out.push(text)
  }
  return out.slice(0, 4)
}

/**
 * 派生一个人物画像。
 *
 * @param {object} input
 * @param {string} input.id 人物 id（目录名）
 * @param {{name?: string, description?: string}} input.frontmatter
 * @param {string} input.body SKILL.md 正文
 * @param {boolean} [input.hasFidelity]
 * @param {boolean} [input.hasResearch]
 * @returns {{displayName: string, summary: string, traits: string[], scenarios: string[], strengths: string[], limits: string[], tags: string[], aliases: string[], priority: number, warnings: string[], personaScore: number, markers: string[]}}
 */
export function deriveProfile({ id, frontmatter, body, hasFidelity = false, hasResearch = false }) {
  const description = frontmatter?.description
  const displayName = displayNameOf({ id, description, body })
  // 标签优先用 frontmatter 里显式声明的领域（作者最清楚这个人物属于哪个领域）；
  // 其次从 description 提炼：description 是 SKILL.md 自己声明的适用领域（「只在投资、生意…上触发」），
  // 比从正文全文数关键词可信得多——正文里出现一次「工程」不代表这个人物懂工程。
  const explicitTags = Array.isArray(frontmatter?.tags)
    ? frontmatter.tags.map((tag) => String(tag).trim()).filter((tag) => tag.length > 0).slice(0, 6)
    : []
  const fromDescription = inferTags(String(description ?? ''))
  const tagsResult = fromDescription.tags.length > 0 ? fromDescription : inferTags(String(body ?? '').slice(0, 4000))
  const tags = explicitTags.length > 0 ? explicitTags : tagsResult.tags.length > 0 ? tagsResult.tags : ['通用']
  const traits = traitsOf(body)
  const scenarios = scenariosOf({ description, tags })
  const strengths = strengthsOf({ body, traits })
  const limits = limitsOf({ body })
  const warnings = []
  if (traits.length === 0) warnings.push('未解析到人物特点（正文里没有「招式/模型」类小标题），建议手动补充')
  if (limits.length === 0) warnings.push('未解析到局限/盲区，推荐时无法提示「什么时候别找他」')
  if (!description) warnings.push('SKILL.md 缺少 description，简介来自正文首段')
  const score = personaScore({ id, description, body, hasFidelity, hasResearch })
  return {
    displayName,
    summary: summaryOf({ description, body }),
    traits,
    scenarios,
    strengths,
    limits,
    tags,
    aliases: aliasesOf({ id, displayName, description }),
    priority: hasFidelity ? 55 : 50,
    warnings,
    personaScore: score.score,
    markers: score.markers,
  }
}