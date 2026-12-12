/**
 * 会话档：**一个会话用谁**。这是唯一的选择范围。
 *
 * 为什么还要单独一个模块：`session-personas.json`、HTTP body、界面状态三处都要判断
 * 「这个会话到底有没有选人、选的是谁、还是明确关掉了」，判定逻辑必须只有一份，
 * 否则「界面显示 A、提示词注入 B」这种漂移迟早发生。
 *
 * 三种语义必须严格区分——混了就会「点了不启用，却看见别人在答」：
 *   - `undefined`：没设置过（新会话，没有人设）
 *   - `{ id: null }`：明确「这个会话不启用人设」（终止符，不是「没设置」）
 *   - `{ id: 'xxx' }`：这个会话就是这个人
 *
 * 没有「全局」「工作区」两个宽档，所以这里**没有回落路径**：一个会话要么自己有
 * 选择，要么就是没人设。新会话永远从干净状态开始。
 *
 * @module dsh-nuwa-personas/scope
 */

export const SESSION_SCOPE = 'session'

/**
 * 把任意来源的一条会话记录收敛成 `{ id: string | null, at?, reason? }` / `undefined`。
 *
 * 认的形状：`{ id, at, reason }`、字符串 id、null。
 * 认不出来（对象里没有合法 id）就当「没设置」，而不是猜一个 id 出来。
 *
 * @param {unknown} raw
 * @returns {{ id: string | null, at?: string, reason?: string } | undefined}
 */
export function normalizeScoped(raw) {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw === 'string') {
    const id = raw.trim()
    return id.length > 0 ? { id } : undefined
  }
  if (typeof raw !== 'object') return undefined
  const value = /** @type {Record<string, unknown>} */ (raw)
  const idRaw = value.id
  if (idRaw === null) {
    return {
      id: null,
      at: typeof value.at === 'string' ? value.at : undefined,
      reason: typeof value.reason === 'string' ? value.reason : undefined,
    }
  }
  if (typeof idRaw !== 'string' || idRaw.trim().length === 0) return undefined
  return {
    id: idRaw.trim(),
    at: typeof value.at === 'string' ? value.at : undefined,
    reason: typeof value.reason === 'string' ? value.reason : undefined,
  }
}

/**
 * 解析「这个会话用谁」。
 *
 * `usable(id)` 是当前可用性判断：选过的人被归档 / SKILL.md 没了，要明确报
 * `unavailable`，**不能**悄悄退化成「没人设」——那正是「以为生效、其实没生效」。
 *
 * @param {unknown} entry session-personas.json 里这个会话的记录
 * @param {{ usable?: (id: string) => boolean }} [options]
 * @returns {{ id: string | null, set: boolean, off: boolean, unavailable: string | null }}
 *   `set` = 这个会话有没有做过选择（含「明确关掉」）；
 *   `off` = 明确关掉；`unavailable` = 选了但当前用不了（带原 id）。
 */
export function resolveSessionChoice(entry, { usable } = {}) {
  const value = normalizeScoped(entry)
  if (value === undefined) return { id: null, set: false, off: false, unavailable: null }
  if (value.id === null) return { id: null, set: true, off: true, unavailable: null }
  if (typeof usable === 'function' && !usable(value.id)) {
    return { id: null, set: true, off: false, unavailable: value.id }
  }
  return { id: value.id, set: true, off: false, unavailable: null }
}
