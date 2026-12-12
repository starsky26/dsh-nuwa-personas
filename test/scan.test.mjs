/**
 * 扫描回归测试：huashu-nuwa 的自带人物可能缺失、可能是 API 残留文件。
 * 插件的职责是如实报出来（missing / corrupt），而不是把坏文件当人物展示。
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { detectBrokenSkill, readBundledLibrary, readKnownWorkspaces, readNuwaExamples, scanRoot } from '../lib/scan.js'

const GOOD = `---
name: demo-perspective
description: 用 Demo 的视角看问题。
---

# Demo · 思维操作系统

## 怎么用我

需要 Demo 风格的回答时用我。

## 招式

### 招式一：先定义问题

把问题问清楚再动手。
`

test('识别 GitHub API 残留内容，不冒充人物', () => {
  const rateLimit = JSON.stringify({
    message: 'API rate limit exceeded. Enable cookies to increase your limits.',
    documentation_url: 'https://docs.github.com/rest',
  })
  assert.match(detectBrokenSkill(rateLimit), /API 残留/)
  assert.match(detectBrokenSkill('[{"name":"a.txt","path":"examples/a.txt","type":"file"}]'), /目录列表/)

  const html = '<!DOCTYPE html><html><body>404</body></html>'
  assert.match(detectBrokenSkill(html), /缺少 frontmatter/)
  assert.match(detectBrokenSkill(''), /空文件/)
  assert.match(detectBrokenSkill('---\nname: x\n---\n内容'), /过短/)
  assert.equal(detectBrokenSkill(GOOD), undefined)
})

test('自带人物：目录缺 SKILL.md 记 missing，坏文件记 corrupt，好文件记 ok', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-examples-'))
  fs.mkdirSync(path.join(root, 'good'))
  fs.writeFileSync(path.join(root, 'good', 'SKILL.md'), GOOD, 'utf8')
  fs.mkdirSync(path.join(root, 'hollow'))
  fs.writeFileSync(path.join(root, 'hollow', 'readme.md'), 'hello', 'utf8')
  fs.writeFileSync(path.join(root, 'broken.md'), JSON.stringify({ message: 'API rate limit exceeded' }), 'utf8')

  const docs = readNuwaExamples({ examplesDir: root })
  const byId = Object.fromEntries(docs.map((doc) => [doc.id, doc]))
  assert.equal(byId.good.state, 'ok')
  assert.equal(byId.good.kind, 'bundled')
  assert.equal(byId.good.frontmatter.name, 'demo-perspective')
  assert.equal(typeof byId.good.fingerprint, 'string')
  assert.equal(byId.hollow.state, 'missing')
  assert.equal(byId.broken.state, 'corrupt')
  assert.match(byId.broken.reason, /API 残留/)
})

test('从 DSH 的 workspace 索引里发现工作区，跳过不存在的路径', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-ws-'))
  const live = path.join(root, 'live-workspace')
  fs.mkdirSync(live)
  const file = path.join(root, 'workspace.json')
  fs.writeFileSync(
    file,
    JSON.stringify({
      unit: { name: 'workspace', version: 2 },
      tables: {
        workspaces: {
          a: { path: live, title: 'live' },
          b: { path: path.join(root, 'gone'), title: 'gone' },
          c: { title: 'no path' },
        },
      },
    }),
    'utf8',
  )
  assert.deepEqual(readKnownWorkspaces({ file }), [live])

  // 坏文件/不存在都当「没有工作区」，不能让面板因此报错。
  assert.deepEqual(readKnownWorkspaces({ file: path.join(root, 'missing.json') }), [])
  fs.writeFileSync(path.join(root, 'bad.json'), '{oops', 'utf8')
  assert.deepEqual(readKnownWorkspaces({ file: path.join(root, 'bad.json') }), [])
})

test('scanRoot 跳过不像人物的目录，保留人物指纹', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nuwa-skills-'))
  fs.mkdirSync(path.join(root, 'demo-perspective'))
  fs.writeFileSync(path.join(root, 'demo-perspective', 'SKILL.md'), GOOD, 'utf8')
  fs.mkdirSync(path.join(root, 'not-a-persona'))
  fs.writeFileSync(path.join(root, 'not-a-persona', 'SKILL.md'), '---\nname: x\n---\n短', 'utf8')

  const docs = scanRoot({ path: root, kind: 'workspace' })
  assert.equal(docs.length, 1)
  assert.equal(docs[0].id, 'demo-perspective')
  assert.equal(docs[0].kind, 'generated')
  assert.ok(docs[0].personaScore >= 3)
  assert.ok(docs[0].fingerprint.length === 64)
})

test('插件内置的默认人物库：8 个人物全部可读、全部 ok', () => {
  const docs = readBundledLibrary()
  const ids = docs.map((doc) => doc.id).sort()
  assert.deepEqual(ids, [
    'charlie-munger-perspective',
    'dafeiyu-perspective',
    'elon-musk-perspective',
    'luo-xiang-perspective',
    'naval-perspective',
    'richard-feynman-perspective',
    'steve-jobs-perspective',
    'zhangxuefeng-perspective',
  ])
  for (const doc of docs) {
    assert.equal(doc.state, 'ok', `${doc.id} 应该是 ok：${doc.reason ?? ''}`)
    assert.equal(doc.kind, 'bundled')
    assert.ok(doc.body.length > 200, `${doc.id} 正文应该足够长`)
    assert.ok(doc.frontmatter.description.length > 0, `${doc.id} 需要 description`)
  }
})