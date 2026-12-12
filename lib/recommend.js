/**
 * 推荐引擎：根据问题与上下文，选出最合适的人物，并给出**可核对**的理由。
 *
 * 设计取向：宁可说「置信度低」，也不要给一个看着很像但没依据的答案。
 * 因此打分只有一种来源——问题里真的出现了画像里的词（标签/场景/特点/别名/领域词）。
 * 每个命中都回填到 reasons 里，用户可以逐条对照。
 *
 * @module dsh-nuwa-personas/recommend
 */
import { DOMAINS, domainsOfTags } from './lexicon.js'
import { clamp, normalizeForMatch } from './util.js'

/** 没有合适人选时给用户看的那一句话（面板/浮层/工具共用，保证文案一致）。 */
export const NO_MATCH_REASON = '暂时人物库中没有符合的人物推荐'

const FIELD_WEIGHT = {
  name: 3.0,
  tag: 2.6,
  scenario: 2.2,
  trait: 1.8,
  strength: 1.4,
  domain: 1.6,
  limit: -1.6,
}

const FIELD_LABEL = {
  name: '名号',
  tag: '标签',
  scenario: '场景',
  trait: '特点',
  strength: '优势',
  domain: '领域词',
  focus: '领域聚焦',
  limit: '边界',
}

/**
 * @param {object} view buildView 的结果
 * @param {object} options
 * @param {string} options.question 用户问题原文
 * @param {string} [options.context] 补充上下文（不是用户原话也行：目的、领域、约束）
 * @param {number} [options.topN] 备选数量，默认 3
 * @param {string[]} [options.only] 限定候选人 id
 * @param {string} [options.force] 手动指定人物 id（覆盖算法结果）
 * @param {boolean} [options.includeArchived]
 */
export function recommendPersona(view, options = {}) {
  const question = String(options.question ?? '').trim()
  if (question.length === 0) {
    return { ok: false, error: '需要一个要回答的问题（question）' }
  }
  const context = String(options.context ?? '').trim()
  const haystack = normalizeForMatch([question, context].filter(Boolean).join('\n'))
  const topN = Math.min(6, Math.max(1, Number(options.topN) || 3))
  const includeArchived = options.includeArchived === true

  let candidates = (view.personas ?? []).filter((persona) => {
    if (!includeArchived && persona.status === 'archived') return false
    if (!persona.available) return false
    return true
  })
  if (Array.isArray(options.only) && options.only.length > 0) {
    const wanted = new Set(options.only.map((id) => String(id)))
    candidates = candidates.filter((persona) => wanted.has(persona.id))
  }
  if (candidates.length === 0) {
    return {
      ok: false,
      error: '没有可用人物参与推荐（生成人物文件缺失时会这样）：请先在人物库里补人物，或直接用普通助手回答',
      available: view.counts?.available ?? 0,
    }
  }

  const scored = candidates
    .map((persona) => {
      const { score, hits } = scorePersona(persona, haystack)
      return { persona, score, hits }
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      // 分数并列时也要给出固定的先后：先看人物画像的完整度（FIDELITY 派生过的人数优先级更高…），
      // 再看 id，避免结果随扫描顺序漂移（同分在 UI 里会显示为「并列」）。
      const pa = Number(a.persona.profile?.priority) || 0
      const pb = Number(b.persona.profile?.priority) || 0
      if (pb !== pa) return pb - pa
      const sa = Number(a.persona.profile?.personaScore) || 0
      const sb = Number(b.persona.profile?.personaScore) || 0
      if (sb !== sa) return sb - sa
      return String(a.persona.id).localeCompare(String(b.persona.id))
    })

  const forced = typeof options.force === 'string' && options.force.length > 0 ? options.force.trim() : undefined
  if (forced !== undefined) {
    const target = scored.find((item) => item.persona.id === forced) ?? scoredForId(view, forced)
    if (!target) {
      return { ok: false, error: `找不到可推荐的人物「${forced}」` }
    }
    const others = scored.filter((item) => item.persona.id !== target.persona.id).slice(0, topN)
    return {
      ok: true,
      mode: 'forced',
      matched: true,
      question,
      best: present(target, { confidence: 1, forced: true }),
      confidence: 1,
      confidenceLabel: '手动指定',
      alternatives: others.filter((item) => item.score > 0).map((item) => alternativeOf(item, target.score)),
      note: '这是调用方/用户手动指定的人物，没有经过打分排序。',
      crossDomain: [],
    }
  }

  const top = scored[0]
  const runnerUp = scored[1]
  // 「有意义的匹配」要求至少一次强命中（权重 1.4 以上，例如标签/场景/名号），
  // 只靠 1 个领域泛词命中不算——否则任何问题都会被硬塞一个人物。
  const meaningful = top !== undefined && top.score >= 1.4

  if (!meaningful) {
    // 兜底只在「确实有命中、但强度不够」时给一个人；全部 0 命中就明确说没有，
    // 不再按 priority 随便推一个——那等于把「优先级」当成「匹配度」。
    const best = scored.find((item) => item.score > 0)
    if (!best) {
      return {
        ok: false,
        mode: 'fallback',
        matched: false,
        noneReason: NO_MATCH_REASON,
        question,
        error: NO_MATCH_REASON,
        available: candidates.length,
      }
    }
    return {
      ok: true,
      mode: 'fallback',
      matched: false,
      noneReason: NO_MATCH_REASON,
      question,
      best: present(best, { confidence: 0.15, forced: false, fallback: true }),
      confidence: 0.15,
      confidenceLabel: '低',
      alternatives: scored
        .filter((item) => item.persona.id !== best.persona.id && item.score > 0.2)
        .slice(0, topN)
        .map((item) => alternativeOf(item, best.score)),
      note: '问题里命中的关键词很弱，不足以判定该用谁；这是分数最高的人选，不保证对口。建议直接用普通助手回答，或让女娲（huashu-nuwa）新造一个对口人物。',
      crossDomain: [],
    }
  }

  // 置信度：分差只在「确实有第二名」时才作数。
  // 旧公式在只有 1 个候选时 margin 恒为 1，会把「只有一个人物」误报成高置信度；
  // 这里对单人候选封顶 0.55，并让总分与分差各占一部分。
  const secondScore = runnerUp?.score ?? 0
  const hasRival = secondScore >= 1.4
  const margin = hasRival ? clamp((top.score - secondScore) / Math.max(top.score, 0.001), 0, 1) : 0
  let confidence = 0.08 + 0.42 * (top.score / (top.score + 3)) + (hasRival ? 0.42 * margin : 0.06)
  if (!hasRival) confidence = Math.min(confidence, 0.55)
  confidence = clamp(confidence, 0, 1)
  const alternatives = scored
    .slice(1)
    .filter((item) => item.score > 0.2)
    .slice(0, topN)
    .map((item) => alternativeOf(item, top.score))

  const crossDomain = detectCrossDomain(scored)

  return {
    ok: true,
    mode: 'auto',
    matched: true,
    question,
    best: present(top, { confidence, forced: false }),
    confidence: Number(confidence.toFixed(3)),
    confidenceLabel: confidenceLabel(confidence),
    alternatives,
    note: buildNote({ top, runnerUp, confidence, crossDomain, hasRival, considered: scored.length }),
    crossDomain,
    considered: scored.length,
  }
}

function scoredForId(view, id) {
  const persona = (view.personas ?? []).find((item) => item.id === id && item.available)
  if (!persona) return undefined
  const { score, hits } = scorePersona(persona, '')
  return { persona, score, hits }
}

/** 单人打分：每个命中只算一次，权重按字段。 */
export function scorePersona(persona, normalizedHaystack) {
  const haystack = String(normalizedHaystack ?? '')
  const hits = []
  const seen = new Set()
  let score = 0

  const add = (field, item, weightOverride) => {
    if (typeof item !== 'string') return
    const weight = weightOverride ?? FIELD_WEIGHT[field] ?? 1
    const norm = normalizeForMatch(item)
    if (norm.length < 2) return
    const key = `${field}|${norm}`
    if (seen.has(key)) return
    if (!haystack.includes(norm)) return
    seen.add(key)
    score += weight
    hits.push({ field, item, weight })
  }

  /**
   * 长句字段（场景/特点/优势/边界）按「整句 → 分句 → 3–4 字片段」逐级降权匹配。
   * 画像里的场景通常写成「写公众号/做选题，把复杂概念讲清楚」，整句几乎不可能
   * 原样出现在问题里；旧实现因此把场景这条线索整体浪费掉了。
   */
  const addPhrase = (field, item) => {
    if (typeof item !== 'string') return
    const norm = normalizeForMatch(item)
    if (norm.length < 2) return
    const key = `${field}|${norm}`
    if (seen.has(key)) return
    const weight = phraseWeight(field, item, haystack)
    if (weight === 0) return
    seen.add(key)
    score += weight
    hits.push({ field, item, weight })
  }

  const profile = persona.profile ?? {}
  const nameKeys = [profile.displayName, persona.id, persona.skillName, ...(profile.aliases ?? [])]
  for (const key of nameKeys) add('name', key)
  for (const tag of profile.tags ?? []) add('tag', tag)
  for (const scenario of profile.scenarios ?? []) addPhrase('scenario', scenario)
  for (const trait of profile.traits ?? []) addPhrase('trait', trait)
  for (const strength of profile.strengths ?? []) addPhrase('strength', strength)
  for (const limit of profile.limits ?? []) addPhrase('limit', limit)

  for (const domain of domainsOfTags(profile.tags)) {
    let domainHits = 0
    for (const keyword of domain.keywords) {
      if (domainHits >= 3) break
      const before = score
      add('domain', keyword)
      if (score !== before) domainHits += 1
    }
  }

  const personaDomains = domainsOfTags(profile.tags)
  let matchedDomains = 0
  for (const domain of personaDomains) {
    const hit = hits.some(
      (item) =>
        item.field === 'domain' &&
        domain.keywords.some((keyword) => normalizeForMatch(keyword) === normalizeForMatch(item.item)),
    )
    if (hit) matchedDomains += 1
  }
  // 领域聚焦度：一个只写「管理」的人物，在管理问题上应当压过一个「内容/管理」的通才。
  // 命中领域占比越高，说明这个人物的标签越贴题，给一点确定的小加权（最多 1.1 分）。
  if (personaDomains.length > 0 && matchedDomains > 0) {
    const focus = matchedDomains / personaDomains.length
    const bonus = Number((1.1 * focus).toFixed(3))
    score += bonus
    hits.push({
      field: 'focus',
      item: `${matchedDomains}/${personaDomains.length} 个标签领域命中`,
      weight: bonus,
    })
  }

  // priority 只在同分排序时做 tie-break（见 recommendPersona 的 sort），
  // 不再叠加进匹配分：否则「优先级高」会被误当成「更匹配」。
  return { score: Number(score.toFixed(3)), hits }
}

/** 长句匹配的降权系数：整句 1、分句 0.7、3–4 字片段 0.45。 */
const PHRASE_SEGMENT_FACTOR = 0.7
const PHRASE_FRAGMENT_FACTOR = 0.45
/** 太常见的 3–4 字片段不参与匹配，避免「怎么/可以」这类词把所有人都拉进来。 */
const GENERIC_FRAGMENTS = new Set([
  '怎么', '如何', '什么', '可以', '需要', '我们', '你们', '他们', '这个', '那个',
  '一个', '没有', '就是', '还是', '不是', '因为', '所以', '如果', '但是', '然后',
])

function phraseWeight(field, item, haystack) {
  const base = FIELD_WEIGHT[field] ?? 1
  const norm = normalizeForMatch(item)
  if (haystack.includes(norm)) return base
  const segments = String(item)
    .split(/[\s，,。；;、/|]+/u)
    .map((part) => normalizeForMatch(part))
    .filter((part) => part.length >= 2)
  if (segments.some((segment) => haystack.includes(segment))) {
    return Number((base * PHRASE_SEGMENT_FACTOR).toFixed(3))
  }
  for (const segment of segments) {
    for (let length = 4; length >= 3; length -= 1) {
      for (let start = 0; start + length <= segment.length; start += 1) {
        const fragment = segment.slice(start, start + length)
        if (GENERIC_FRAGMENTS.has(fragment)) continue
        if (haystack.includes(fragment)) return Number((base * PHRASE_FRAGMENT_FACTOR).toFixed(3))
      }
    }
  }
  return 0
}

function present(item, { confidence, forced, fallback = false }) {
  const persona = item.persona
  const { positives, negatives } = splitHits(item.hits)
  const reasons = buildReasons(positives)
  if (fallback) reasons.unshift('没有命中具体领域词，按人物优先级兜底')
  if (forced) reasons.unshift('调用方手动指定了这个人物')
  return {
    id: persona.id,
    name: persona.name,
    kind: persona.kind,
    status: persona.status,
    summary: persona.profile.summary,
    tags: persona.profile.tags,
    scenarios: persona.profile.scenarios,
    limits: persona.profile.limits,
    priority: persona.profile.priority,
    skillName: persona.skillName,
    score: item.score,
    confidence: Number(confidence.toFixed(3)),
    confidenceLabel: forced ? '手动指定' : confidenceLabel(confidence),
    reasons,
    matches: positives.slice(0, 12),
    risks: negatives.map((hit) => ({
      limit: hit.item,
      risk: `问题落在这个人物的边界上：${hit.item}`,
    })),
  }
}

function alternativeOf(item, topScore) {
  const { positives } = splitHits(item.hits)
  const reasons = buildReasons(positives)
  return {
    id: item.persona.id,
    name: item.persona.name,
    kind: item.persona.kind,
    score: item.score,
    gap: Number(Math.max(0, topScore - item.score).toFixed(2)),
    why: reasons.length > 0 ? reasons.join('；') : '命中较弱，仅作备选',
    reasons,
  }
}

function splitHits(hits) {
  const positives = []
  const negatives = []
  for (const hit of hits) {
    if (hit.weight < 0) negatives.push(hit)
    else positives.push(hit)
  }
  return { positives, negatives }
}

function buildReasons(hits) {
  const groups = new Map()
  for (const hit of hits) {
    const label = FIELD_LABEL[hit.field] ?? hit.field
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(hit.item)
  }
  const reasons = []
  for (const [label, items] of groups) {
    const unique = [...new Set(items)].slice(0, 4)
    reasons.push(`${label}命中：${unique.join('、')}`)
  }
  return reasons
}

function confidenceLabel(confidence) {
  if (confidence >= 0.66) return '高'
  if (confidence >= 0.4) return '中'
  return '低'
}

/**
 * 跨领域判定：只看前两名，且备选分数要接近主推荐（≥ 主推荐 60%）。
 * 早先版本按「人物的全部标签」统计，任何问题都会列出 8-9 个「领域」——纯噪声。
 */
function detectCrossDomain(scored) {
  const strong = scored.filter((item) => item.score >= 1.4).slice(0, 2)
  if (strong.length < 2) return []
  const [first, second] = strong
  if (second.score < first.score * 0.6) return []
  const a = primaryDomainOf(first)
  const b = primaryDomainOf(second)
  if (!a || !b || a.label === b.label) return []
  return [
    { label: a.label, title: a.title, personas: [first.persona.name] },
    { label: b.label, title: b.title, personas: [second.persona.name] },
  ]
}

/** 一个人物命中的第一个领域词对应的领域，就是它的「主领域」。 */
function primaryDomainOf(item) {
  for (const hit of item.hits) {
    if (hit.field !== 'domain') continue
    const domain = domainByKeyword(hit.item)
    if (domain) return domain
  }
  return undefined
}

/** 关键词组 → 领域（用于把命中还原成领域标签）。 */
function domainByKeyword(keyword) {
  const target = normalizeForMatch(keyword)
  for (const domain of DOMAINS) {
    for (const word of [domain.label, domain.title, ...domain.keywords]) {
      if (normalizeForMatch(word) === target) return domain
    }
  }
  return undefined
}

function buildNote({ top, runnerUp, confidence, crossDomain, hasRival, considered }) {
  const parts = []
  if (confidence < 0.4) parts.push('置信度低：匹配到的词很少，推荐只作参考，回答时不必强行切人物。')
  if (!hasRival) {
    parts.push(`候选里没有第二个达到匹配线的人物（共 ${considered ?? 0} 个候选），置信度按单人上限收敛。`)
  }
  if (runnerUp && top.score - runnerUp.score < 0.8 && runnerUp.score >= 1.4) {
    parts.push(`与「${runnerUp.persona.name}」分差很小，可以按场景细选或让用户挑。`)
  }
  if (crossDomain.length > 1) {
    const first = crossDomain[0].personas[0]
    const second = crossDomain.find((group) => group.personas[0] !== first)?.personas[0]
    if (first && second) {
      parts.push(`问题跨了 ${crossDomain.map((item) => item.title).join(' / ')}：可以先用${first}把主线定下来，关键处再用${second}补一刀。`)
    } else {
      parts.push(`问题跨了 ${crossDomain.map((item) => item.title).join(' / ')}：建议选主领域那个人物，另一个人物只在关键处补一刀。`)
    }
  }
  if (top.hits.some((hit) => hit.weight < 0)) parts.push('注意：问题碰到了该人物的边界说明，回答时要主动交底。')
  return parts.join(' ')
}