/**
 * 画像提炼的回归测试：从一份 SKILL.md 正文提炼画像时，
 * 不能把「资料缺口」当成人物局限，也不能把全文关键词都当成标签。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { deriveProfile, displayNameOf } from '../lib/profile.js'
import { parseFrontmatter, frontmatterBasics } from '../lib/frontmatter.js'

const SKILL = `---
name: zhang-san-perspective
description: 用张三的视角看投资与商业决策：先问最坏情况能不能承受，再看能赚多少。
---

# 张三 · 思维操作系统

## 怎么用我

当你要做一笔看得懂、拿得久的投资决策时用我；看不懂的东西我就闭嘴。

## 招式

### 招式一：先看下行风险

先问最坏情况，再问收益。

### 招式二：能力圈

只在自己看得懂的范围内下注。

## 心里模型

- 安全边际
- 慢慢变富

## 什么时候别用

- 短线交易
- 看不懂的科技股
- 资料缺口：未取到完整逐字稿，来源待核实
`

test('deriveProfile 抽出名字、标签、局限与招式', () => {
  const parsed = parseFrontmatter(SKILL)
  const basics = frontmatterBasics(parsed)
  const profile = deriveProfile({
    id: 'zhang-san-perspective',
    frontmatter: { name: basics.name, description: basics.description },
    body: parsed.body,
    hasFidelity: true,
  })

  assert.equal(profile.displayName, '张三')
  assert.match(profile.summary, /最坏情况/)
  assert.ok(profile.traits.length >= 2, `traits 太少：${JSON.stringify(profile.traits)}`)
  assert.ok(profile.traits.some((item) => item.includes('下行风险')))
  // 标签来自 description 声明的领域，而不是全文里出现的每个领域词。
  assert.ok(profile.tags.includes('投资'), `tags 里应有「投资」：${JSON.stringify(profile.tags)}`)
  assert.ok(!profile.tags.includes('工程'), `不该凭空出现「工程」：${JSON.stringify(profile.tags)}`)
  // 局限只收真正的边界，资料缺口要过滤掉。
  assert.ok(profile.limits.some((item) => item.includes('短线交易')), JSON.stringify(profile.limits))
  assert.ok(!profile.limits.some((item) => /逐字稿|待核实|资料缺口/.test(item)), JSON.stringify(profile.limits))
  assert.ok(profile.scenarios.length >= 1)
})

test('缺少 frontmatter 时提炼不会崩，名字退回 id', () => {
  const parsed = parseFrontmatter('就是一段纯文本，没有 frontmatter。')
  const basics = frontmatterBasics(parsed)
  const profile = deriveProfile({ id: 'raw-doc', frontmatter: basics, body: parsed.body })
  assert.equal(profile.displayName.length > 0, true)
  // 没有 description 时不该凭空编出领域标签；最多退到中性的「通用」。
  assert.ok(profile.tags.every((tag) => tag === '通用'), JSON.stringify(profile.tags))
  assert.equal(profile.priority, 50)
})

test('名字优先取一级标题：不吃 description 里引用的触发词，也不把复姓名截断', () => {
  // 女娲自带人物的 description 里常有「用户提到「用MrBeast的视角」时使用」这类原话，
  // 早期实现会从「用」开始截，结果名字变成「户提到「用MrBeast」。
  assert.equal(
    displayNameOf({
      id: 'mrbeast-perspective',
      description: '用户提到「用MrBeast的视角」时使用；不在一般问题上自动触发。',
      body: '# MrBeast · 内容创造操作系统\n\n正文',
    }),
    'MrBeast',
  )
  // 「沃伦·巴菲特」不能因为按「·」切分而只剩「沃伦」。
  assert.equal(
    displayNameOf({
      id: 'buffett-perspective',
      description: '用沃伦·巴菲特的视角看资本配置。',
      body: '# 沃伦·巴菲特 · 思维操作系统\n',
    }),
    '沃伦·巴菲特',
  )
  // 标题没有「·」时，尾部说明词要被剥掉。
  assert.equal(
    displayNameOf({ id: 'andrej-karpathy-perspective', body: '# Andrej Karpathy 思维操作系统\n' }),
    'Andrej Karpathy',
  )
  // 完全没有标题时退回 description / 目录名。
  assert.equal(displayNameOf({ id: 'feynman-perspective', body: '# 费曼\n' }), '费曼')
  assert.equal(displayNameOf({ id: 'some-raw-doc' }), 'some raw doc')
})