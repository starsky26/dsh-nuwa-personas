/**
 * SKILL.md 的 frontmatter 解析器（够用的 YAML 子集）。
 *
 * huashu-nuwa 生成的产物 frontmatter 只有 `name` / `description`，
 * 女娲自带的 SKILL.md 可能还有 `metadata:` 嵌套。这里都按「一层嵌套 + 块标量」处理，
 * 不引入 YAML 依赖；解析失败不抛错，交给上层降级。
 *
 * @module dsh-nuwa-personas/frontmatter
 */

/**
 * @param {string} text SKILL.md 全文
 * @returns {{data: Record<string, any>, body: string, raw: string, ok: boolean, reason?: string}}
 */
export function parseFrontmatter(text) {
  const source = String(text ?? '').replace(/^\uFEFF/, '')
  if (!source.startsWith('---')) {
    return { data: {}, body: source, raw: '', ok: false, reason: 'no-frontmatter' }
  }
  const rest = source.slice(3)
  const closing = findClosing(rest)
  if (closing === null) {
    return { data: {}, body: source, raw: '', ok: false, reason: 'unterminated-frontmatter' }
  }
  const raw = rest.slice(0, closing.index)
  // 关闭行是 `\r?\n---[ \t]*(?:\r?\n|$)`：整个匹配都要跳过，不能只加 3。
  // 旧实现留下 `-\n` 残片，既污染正文也污染注入。
  const body = rest.slice(closing.index + closing[0].length).replace(/^\r?\n/, '')
  return { data: parseBlock(raw), body, raw, ok: true }
}

function findClosing(rest) {
  const matcher = /\r?\n---[ \t]*(?:\r?\n|$)/g
  return matcher.exec(rest)
}

function parseBlock(raw) {
  const data = {}
  const lines = raw.split(/\r?\n/)
  let openKey = null
  let blockKey = null
  let blockLines = []

  const flushBlock = () => {
    if (blockKey !== null) {
      data[blockKey] = blockLines.join('\n').trim()
      blockKey = null
      blockLines = []
    }
  }

  for (const line of lines) {
    if (/^\s*(#|$)/.test(line)) continue
    const blockScalar = line.match(/^([A-Za-z0-9_.-]+):[ \t]*[|>][-+]?[ \t]*$/)
    if (blockScalar) {
      flushBlock()
      blockKey = blockScalar[1]
      openKey = null
      continue
    }
    if (blockKey !== null) {
      if (/^\s+\S/.test(line)) {
        blockLines.push(line.trim())
        continue
      }
      flushBlock()
    }
    const top = line.match(/^([A-Za-z0-9_.-]+):[ \t]*(.*)$/)
    if (top) {
      const [, key, value] = top
      if (value.trim().length === 0) {
        // 先不决定是「嵌套对象」还是「块序列」，等后续行：`- x` 变数组，`k: v` 变对象。
        data[key] = null
        openKey = key
      } else {
        data[key] = unquote(value.trim())
        openKey = null
      }
      continue
    }
    const listItem = line.match(/^\s*-\s+(.*)$/)
    if (listItem && openKey !== null) {
      if (!Array.isArray(data[openKey])) data[openKey] = []
      const item = unquote(listItem[1].trim())
      if (item.length > 0) data[openKey].push(item)
      continue
    }
    const nested = line.match(/^\s+([A-Za-z0-9_.-]+):[ \t]*(.*)$/)
    if (nested && openKey !== null) {
      if (Array.isArray(data[openKey])) data[openKey] = {}
      if (data[openKey] === null) data[openKey] = {}
      data[openKey][nested[1]] = unquote(nested[2].trim())
      // 只支持一层：嵌套键之后的行属于嵌套对象，不再当作顶层块序列。
      openKey = null
    }
  }
  flushBlock()
  for (const key of Object.keys(data)) {
    if (data[key] === null) data[key] = {}
  }
  return data
}

function unquote(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    const inner = trimmed.slice(1, -1)
    return trimmed.startsWith('"') ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n') : inner.replace(/''/g, "'")
  }
  return trimmed
}

/** 从 frontmatter 里抽出 name / description / tags（缺了就给 undefined / 空数组）。 */
export function frontmatterBasics(parsed) {
  const data = parsed?.data ?? {}
  const name = typeof data.name === 'string' && data.name.trim().length > 0 ? data.name.trim() : undefined
  const description =
    typeof data.description === 'string' && data.description.trim().length > 0 ? data.description.trim() : undefined
  const metadata = data.metadata && typeof data.metadata === 'object' ? data.metadata : {}
  // 允许作者显式声明领域标签（`tags: 工程, 硬件, 商业`），优先于关键词自动推断：
  // 蒸馏人物时「这个人到底算哪个领域」是作者最清楚的事，不该由词频决定。
  const rawTags = data.tags ?? metadata.tags
  const tags = (Array.isArray(rawTags) ? rawTags : typeof rawTags === 'string' ? rawTags.split(/[，,、\s]+/) : [])
    .map((tag) => String(tag ?? '').trim())
    .filter((tag) => tag.length > 0 && tag.length <= 12)
    .slice(0, 6)
  return { name, description, tags, metadata }
}