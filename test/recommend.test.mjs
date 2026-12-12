/**
 * 推荐引擎的回归测试：过拟合与欠拟合两条线都要盯住。
 *  - 该匹配时必须匹配（投资问题 → 巴菲特），并且理由可核对；
 *  - 不该匹配时必须承认「没命中」，不能硬塞一个人物；
 *  - 问题踩到边界时，风险和置信度要跟着变。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { recommendPersona, scorePersona } from '../lib/recommend.js'

function persona(overrides) {
  return {
    kind: 'generated',
    status: 'ok',
    available: true,
    skillName: `${overrides.id}`,
    profile: {
      displayName: overrides.id,
      summary: '',
      traits: [],
      scenarios: [],
      strengths: [],
      limits: [],
      tags: [],
      aliases: [],
      priority: 50,
      ...overrides.profile,
    },
    ...overrides,
  }
}

const view = {
  counts: { available: 2 },
  personas: [
    persona({
      id: 'buffett-perspective',
      name: '沃伦·巴菲特',
      profile: {
        displayName: '沃伦·巴菲特',
        summary: '先问最坏情况能不能承受，再看能赚多少。',
        tags: ['投资', '商业'],
        scenarios: ['长期持有好生意', '资本配置'],
        traits: ['安全边际', '能力圈'],
        strengths: ['看商业模式'],
        limits: ['短线交易', '看不懂的科技股'],
        aliases: ['巴菲特'],
        priority: 80,
      },
    }),
    persona({
      id: 'tim-perspective',
      name: '影视飓风Tim',
      profile: {
        displayName: '影视飓风Tim',
        summary: '先给内容定位象限，再摊开成本与指标。',
        tags: ['内容', '影视'],
        scenarios: ['视频选题', '器材评测'],
        traits: ['先定象限'],
        limits: ['与内容无关的财务测算'],
        priority: 40,
      },
    }),
  ],
}

test('投资问题优先推荐巴菲特，并给出可核对理由', () => {
  const result = recommendPersona(view, { question: '这笔投资该长期持有吗？' })
  assert.equal(result.ok, true)
  assert.equal(result.mode, 'auto')
  assert.equal(result.best.id, 'buffett-perspective')
  assert.ok(result.confidence > 0.15, `置信度应高于兜底值：${result.confidence}`)
  assert.equal(result.best.confidence, result.confidence)
  assert.ok(result.best.reasons.length > 0, '必须给出理由')
  assert.ok(result.best.reasons.every((line) => typeof line === 'string' && line.length > 0))
  assert.ok(result.alternatives.every((item) => item.id !== result.best.id))
})

test('问题无关时不硬塞人物：明确返回没有匹配', () => {
  const result = recommendPersona(view, { question: '今天晚饭吃点什么' })
  assert.equal(result.ok, false)
  assert.equal(result.mode, 'fallback')
  assert.equal(result.matched, false)
  assert.equal(result.noneReason, '暂时人物库中没有符合的人物推荐')
  assert.match(result.error, /没有符合的人物/)
  assert.equal(result.best, undefined)
})

test('问题踩到边界时，风险被显式列出', () => {
  const result = recommendPersona(view, { question: '这周做短线交易能赚吗？', context: '投资' })
  assert.equal(result.ok, true)
  assert.equal(result.best.id, 'buffett-perspective')
  assert.ok(result.best.risks.some((item) => item.limit.includes('短线交易')), JSON.stringify(result.best.risks))
  assert.match(result.note, /边界/)
})

test('手动指定（force）时不走打分，置信度为 1', () => {
  const result = recommendPersona(view, { question: '随便什么', force: 'tim-perspective' })
  assert.equal(result.ok, true)
  assert.equal(result.mode, 'forced')
  assert.equal(result.best.id, 'tim-perspective')
  assert.equal(result.confidence, 1)
  assert.equal(result.confidenceLabel, '手动指定')
})

test('没有可用人物时返回可读错误，而不是空推荐', () => {
  const result = recommendPersona({ personas: [], counts: { available: 0 } }, { question: '投资' })
  assert.equal(result.ok, false)
  assert.match(result.error, /没有可用人物/)
})

test('空问题被拒绝', () => {
  const result = recommendPersona(view, { question: '   ' })
  assert.equal(result.ok, false)
  assert.match(result.error, /question/)
})

test('领域聚焦：同等问题下，标签更贴题的人物压过「通才」', () => {
  const focused = persona({
    id: 'munger-perspective',
    name: '查理·芒格',
    profile: { tags: ['管理'], priority: 55 },
  })
  const generalist = persona({
    id: 'tim-perspective',
    name: '影视飓风Tim',
    profile: { tags: ['内容', '管理'], priority: 55 },
  })
  const question = '团队里有人一直拖后腿，绩效怎么谈'
  const a = scorePersona(focused, question)
  const b = scorePersona(generalist, question)
  // 两者领域词命中相同（团队、绩效），差别应当来自「聚焦」这一项。
  assert.ok(a.hits.some((hit) => hit.field === 'focus'), JSON.stringify(a.hits))
  assert.ok(a.score > b.score, `聚焦人物应更高：${a.score} vs ${b.score}`)
})

// matched 是给浮动选人浮层用的硬信号：命中才算推荐，兜底一律说「没有符合的人物」。
test('优先级不再污染匹配分：同内容不同 priority 分数一致', () => {
  const low = persona({ id: 'low-priority', name: '低优先', profile: { tags: ['投资'], priority: 0 } })
  const high = persona({ id: 'high-priority', name: '高优先', profile: { tags: ['投资'], priority: 100 } })
  const question = '这笔投资要不要卖'
  assert.equal(scorePersona(low, question).score, scorePersona(high, question).score)
})

test('单人候选的置信度封顶，不再把「只有一个人」当成高置信度', () => {
  const only = {
    counts: { available: 1 },
    personas: [
      persona({
        id: 'solo-perspective',
        name: '独苗',
        profile: { tags: ['投资'], scenarios: ['长期持有'], priority: 100 },
      }),
    ],
  }
  const result = recommendPersona(only, { question: '这笔投资该长期持有吗？' })
  assert.equal(result.ok, true)
  assert.equal(result.mode, 'auto')
  assert.ok(result.confidence <= 0.55, `单人置信度应封顶 0.55，实际 ${result.confidence}`)
  assert.match(result.note, /单人上限|第二个/)
})

test('长场景按分句/片段降权命中，不再因为整句对不上而完全失配', () => {
  const scorer = persona({
    id: 'writer-perspective',
    name: '写作者',
    profile: { scenarios: ['写公众号，把复杂概念讲清楚'], tags: [], priority: 50 },
  })
  const hit = scorePersona(scorer, '帮我把这个概念写清楚，发公众号')
  assert.ok(hit.hits.some((item) => item.field === 'scenario'), JSON.stringify(hit.hits))
  assert.ok(hit.score > 0)
})

test('全部 0 命中时 fallback 不再按优先级硬推', () => {
  const result = recommendPersona(view, { question: '今天天气怎么样' })
  assert.equal(result.ok, false)
  assert.equal(result.mode, 'fallback')
  assert.equal(result.matched, false)
  assert.equal(result.error, '暂时人物库中没有符合的人物推荐')
})

// matched 是给浮动选人浮层用的硬信号：命中才算推荐，兜底一律说「没有符合的人物」。
test('matched：真命中为 true，无命中为 false，手动指定为 true', () => {
  const hit = recommendPersona(view, { question: '这笔投资该长期持有吗？' })
  assert.equal(hit.matched, true)

  const miss = recommendPersona(view, { question: '今天晚饭吃点什么' })
  assert.equal(miss.ok, false)
  assert.equal(miss.mode, 'fallback')
  assert.equal(miss.matched, false)
  assert.equal(miss.noneReason, '暂时人物库中没有符合的人物推荐')

  const forced = recommendPersona(view, { question: '随便什么', force: 'tim-perspective' })
  assert.equal(forced.matched, true)
})