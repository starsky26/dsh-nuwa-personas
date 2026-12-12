/**
 * 指导说明：把「什么场景该用谁、为什么」写成可执行的选择规则，
 * 并在当前人物库里把规则落到具体人物上（落不到就明确说「没有对口人物」）。
 *
 * 两部分：
 *  1) SELECTION_RULES：与人物库无关的通用选择规矩（先点名、再看领域、再看跨域、最后兜底）。
 *  2) GUIDE_SCENARIOS：典型场景 → 需要的画像特征 → 由推荐引擎算出场人物。
 *
 * @module dsh-nuwa-personas/guide
 */
import { recommendPersona } from './recommend.js'
import { domainsOfTags } from './lexicon.js'

export const SELECTION_RULES = [
  {
    id: 'named',
    rule: '用户点名了某个人物（「用X的视角」「切换到X」）→ 直接切，不要用算法覆盖用户的显式选择。',
  },
  {
    id: 'single-domain',
    rule: '问题落在单一领域，且该领域只有一个人物命中 → 用它，并在回答开头一句话交代为什么选它。',
  },
  {
    id: 'cross-domain',
    rule: '问题跨两个领域（例如「技术方案 + 商业价值」）→ 选主领域人物定主线，另一位在关键处补一刀，不要两个人格混着说话。',
  },
  {
    id: 'no-match',
    rule: '没有任何人物命中领域词 → 不要硬套人物；用普通助手回答，或让女娲（huashu-nuwa）新造一个对口人物。',
  },
  {
    id: 'boundary',
    rule: '问题正好踩在某人物画像的「局限」上 → 换人，或继续用它但主动交底「这块不是它的强项」。',
  },
  {
    id: 'low-confidence',
    rule: '推荐置信度低（<40%）→ 只把它当参考；回答风格不要夸张模仿，避免为了像而牺牲准确。',
  },
]

export const GUIDE_SCENARIOS = [
  {
    id: 'capital-allocation',
    title: '投资 / 资本配置决策',
    need: '要在不确定下决定钱怎么配，并且能承受最坏情况',
    signals: ['这笔钱该怎么配置', '买入还是等待', '资本配置', '投资决策'],
    tags: ['投资', '商业'],
    tips: ['先问最坏情况能不能承受，再问能赚多少', '要求给出「不投」的理由，而不只是「投」的理由'],
  },
  {
    id: 'long-hold-reputation',
    title: '长期持有与声誉风险',
    need: '判断一件事值不值得长期拿着，会不会毁掉信誉',
    signals: ['长期持有', '声誉风险', '十年后还值不值', '护城河'],
    tags: ['投资'],
    tips: ['把持有期设成「永久」再回头看这笔决策', '声誉是不可逆资产：先排除会毁声誉的做法'],
  },
  {
    id: 'content-strategy',
    title: '内容选题 / 评测 / 表达',
    need: '一条内容怎么定位、怎么取舍、怎么讲得清楚',
    signals: ['这条内容怎么选题', '评测怎么做', '内容创作', '视频表达'],
    tags: ['内容', '视觉'],
    tips: ['先给内容定象限（专业度 × 传播度）再动笔', '好坏都说：只夸的评测没人信'],
  },
  {
    id: 'hardware-system',
    title: '硬件 / 机器人 / 系统设计',
    need: '在物理与人因约束下把系统拆开、定接口、排工期',
    signals: ['硬件方案怎么定', '机器人系统设计', '结构选型', '把系统拆开'],
    tags: ['硬件', '工程'],
    tips: ['先找物理与人因的硬约束，再谈功能', '按「能不能做到 → 能不能量产 → 能不能卖」交卷'],
  },
  {
    id: 'engineering-review',
    title: '技术方案评审 / 挑毛病',
    need: '找出方案里会炸的地方，而不是夸它做得全',
    signals: ['帮我看下这个方案', '评审这个设计', '这个实现有什么风险', '技术选型'],
    tags: ['工程', '编程'],
    tips: ['先问失败模式，再问性能指标', '要求给出最小可验证实验，而不是一整套重构'],
  },
  {
    id: 'team-management',
    title: '团队 / 组织 / 管理',
    need: '人怎么带、目标怎么定、冲突怎么处理',
    signals: ['团队怎么带', '组织效率', '管理问题', '怎么定目标'],
    tags: ['管理', '商业'],
    tips: ['先分清是「人的问题」还是「流程的问题」', '给可执行的下一步，而不是价值观口号'],
  },
  {
    id: 'learning-growth',
    title: '学习路径 / 个人成长',
    need: '在有限时间里决定学什么、怎么练、怎么验证',
    signals: ['我该先学什么', '学习路径', '怎么提升自己', '能力怎么练'],
    tags: ['学习', '哲学'],
    tips: ['先定「学完能做什么」再定课程表', '要可验证的里程碑，不要「多读多看」'],
  },
  {
    id: 'writing-speaking',
    title: '写作 / 演讲 / 表达',
    need: '把想法讲得让人愿意听下去',
    signals: ['这段话怎么讲', '演讲稿怎么写', '表达怎么更有力', '文章怎么开头'],
    tags: ['写作', '喜剧'],
    tips: ['先确定听众要什么，再决定结构', '具体物件比抽象道理更有力'],
  },
  {
    id: 'humor-tone',
    title: '需要幽默 / 调侃 / 降低对抗',
    need: '把尖锐的话说得能听进去，又不伤人',
    signals: ['这段话怎么说得不那么冲', '想幽默一点', '怎么调侃不冒犯', '把话说得轻松些'],
    tags: ['喜剧'],
    tips: ['姿态放低，具体化，结尾顶上去', '好笑但不刺痛具体的人'],
  },
  {
    id: 'product-tradeoff',
    title: '产品取舍 / 需求排序',
    need: '资源有限时决定做什么、砍什么',
    signals: ['需求怎么排优先级', '这个功能要不要做', '产品取舍', 'MVP 做什么'],
    tags: ['产品', '商业'],
    tips: ['先问「不做会怎样」，再问「做了值多少」', '把取舍写成可回滚的实验'],
  },
]

/**
 * 生成当前人物库下的具体场景指南。
 * @param {object} view
 * @param {{topN?: number}} [options]
 */
export function buildGuide(view, options = {}) {
  const topN = Math.min(3, Math.max(1, Number(options.topN) || 2))
  const scenarios = GUIDE_SCENARIOS.map((scenario) => {
    const result = recommendPersona(view, {
      question: scenario.signals.join('，'),
      context: `${scenario.title}：${scenario.need}。需要的画像特征：${scenario.tags.join('、')}`,
      topN: topN,
    })
    const covered = result.ok === true && result.mode === 'auto' && result.best !== undefined
    // 谁明确说过「这块我不接」：画像的边界里提到该场景的领域标签时列出来，避免误用。
    const avoid = covered
      ? (view.personas ?? [])
          .filter(
            (persona) =>
              persona.available &&
              persona.id !== result.best.id &&
              (persona.profile?.limits ?? []).some((limit) =>
                scenario.tags.some((tag) => String(limit).includes(tag)),
              ),
          )
          .slice(0, 3)
          .map((persona) => ({
            id: persona.id,
            name: persona.name,
            why: (persona.profile.limits ?? []).find((limit) => scenario.tags.some((tag) => String(limit).includes(tag))) ?? '',
          }))
      : []
    return {
      id: scenario.id,
      title: scenario.title,
      need: scenario.need,
      signals: scenario.signals,
      tags: scenario.tags,
      coverage: covered ? 'covered' : 'uncovered',
      primary: covered
        ? {
            id: result.best.id,
            name: result.best.name,
            kind: result.best.kind,
            confidence: result.best.confidence,
            confidenceLabel: result.best.confidenceLabel,
            why: result.best.reasons,
            risks: result.best.risks,
          }
        : null,
      alternates: covered
        ? (result.alternatives ?? []).map((item) => ({ id: item.id, name: item.name, why: item.why }))
        : [],
      avoid,
      tips: scenario.tips,
      suggestion: covered
        ? undefined
        : `当前人物库里没有明显对口的人物（找不到画像里带「${scenario.tags.join('、')}」特征的人）。建议用 huashu-nuwa 造一个「${scenario.title}」类人物，或直接用普通助手。`,
    }
  })

  const coveredCount = scenarios.filter((scenario) => scenario.coverage === 'covered').length
  const uncovered = scenarios.filter((scenario) => scenario.coverage === 'uncovered')

  return {
    generatedAt: new Date().toISOString(),
    rules: SELECTION_RULES,
    scenarios,
    summary: {
      scenarios: scenarios.length,
      covered: coveredCount,
      uncovered: uncovered.length,
      uncoveredTitles: uncovered.map((scenario) => scenario.title),
      availablePersonas: view.counts?.available ?? 0,
    },
    note:
      view.counts?.available === 0
        ? '当前没有可用人物（人物文件缺失/损坏）：指南里所有场景都会显示「未覆盖」，这是如实反映，不是 bug。'
        : undefined,
  }
}

/**
 * 单人指导：这个人物该在什么时候用、什么时候别用。
 * @param {object} view
 * @param {string} personaId
 */
export function explainPersona(view, personaId) {
  const persona = (view.personas ?? []).find((item) => item.id === personaId)
  if (!persona) {
    return { ok: false, error: `人物库里没有「${personaId}」` }
  }
  const domains = domainsOfTags(persona.profile?.tags ?? [])
  const scenarioHits = GUIDE_SCENARIOS.filter((scenario) => overlapsTags(persona, scenario.tags))
  return {
    ok: true,
    id: persona.id,
    name: persona.name,
    kind: persona.kind,
    status: persona.status,
    whenToUse: [
      ...(persona.profile?.scenarios ?? []).map((item) => `场景：${item}`),
      ...scenarioHits.map((scenario) => `典型用途：${scenario.title}——${scenario.need}`),
    ],
    whenNotToUse: (persona.profile?.limits ?? []).map((item) => `画像里的边界：${item}`),
    signature: (persona.profile?.traits ?? []).slice(0, 6),
    domains: domains.map((domain) => domain.title),
    lowConfidenceNote:
      persona.profileSource === 'derived'
        ? '这是从 SKILL.md 自动提炼的画像（不是你手写的），指导可能不够准：值得去人物库里补几条场景与局限。'
        : undefined,
  }
}

/**
 * 场景匹配：要求「两个标签里至少两个重合」或「单个标签完全对上」，
 * 短语文本也算——只看一个泛标签会把巴菲特也算进「硬件/工程」场景。
 */
function overlapsTags(persona, tags) {
  const own = new Set((persona.profile?.tags ?? []).map((tag) => String(tag)))
  const need = tags.filter((tag) => own.has(tag)).length
  if (tags.length >= 2) return need >= 2
  return need >= 1
}

/** 给工具输出用的紧凑 Markdown。 */
export function guideToMarkdown(guide, { maxScenarios = 10 } = {}) {
  const lines = ['# 什么时候该用谁（按当前人物库算）', '']
  lines.push(`框架规则：`)
  for (const rule of guide.rules) lines.push(`- ${rule.rule}`)
  lines.push('', `场景对照（覆盖 ${guide.summary.covered}/${guide.summary.scenarios}）：`)
  for (const scenario of guide.scenarios.slice(0, maxScenarios)) {
    if (scenario.coverage === 'covered') {
      const alt = scenario.alternates.length > 0 ? `；备选：${scenario.alternates.map((item) => item.name).join('、')}` : ''
      lines.push(`- **${scenario.title}** → ${scenario.primary.name}（${scenario.primary.confidenceLabel}置信度${alt}）`)
      lines.push(`  - 为什么：${scenario.primary.why.join('；') || '领域匹配'}`)
      lines.push(`  - 怎么做：${scenario.tips.join('；')}`)
      if (scenario.primary.risks.length > 0) lines.push(`  - 注意：${scenario.primary.risks.map((item) => item.risk).join('；')}`)
    } else {
      lines.push(`- **${scenario.title}** → 没有对口人物：${scenario.suggestion}`)
    }
  }
  if (guide.note) lines.push('', guide.note)
  return lines.join('\n')
}