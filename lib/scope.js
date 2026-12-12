/**
 * 三档选择范围：会话 → 工作区 → 全局。
 *
 * 为什么单独一个模块：界面显示的「这一句到底用谁」和系统提示词里真正注入的
 * 必须是**同一个函数**算出来的，否则一定会漂移（一边显示彭志辉、一边注入巴菲特）。
 * 这里只做纯计算，不读文件、不碰注册表，方便单测把优先级钉死。
 *
 * 每一档的取值有且只有三种语义：
 *   - 未设置（undefined / null）：这一档没意见，往下一档回落；
 *   - 显式关闭（{ id: null }）：「这一档就不用人物」——**终止符**，不再回落；
 *   - 选中（{ id: 'pengzhihui-perspective' }）：这一档就是这个人。
 *
 * 「不启用」必须是终止符而不是「清除选择」：清除了就会继续往工作区/全局回落，
 * 用户点了「不启用」却看见别人在答，这种「点了没反应」是最伤的体验。
 *
 * @module dsh-nuwa-personas/scope
 */

/** 从高到低：越靠前越强势。 */
export const SCOPE_ORDER = ['session', 'workspace', 'global']

/** 界面上的中文名字。 */
export const SCOPE_LABEL = { session: '会话', workspace: '工作区', global: '全局' }

/**
 * 把任意来源的一档取值收敛成 { id: string | null } / undefined。
 *
 * 认的形状：`{ id, at, reason }`、字符串 id、null。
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
  if (idRaw === null) return { id: null, at: typeof value.at === 'string' ? value.at : undefined, reason: typeof value.reason === 'string' ? value.reason : undefined }
  if (typeof idRaw !== 'string' || idRaw.trim().length === 0) return undefined
  return {
    id: idRaw.trim(),
    at: typeof value.at === 'string' ? value.at : undefined,
    reason: typeof value.reason === 'string' ? value.reason : undefined,
  }
}

/**
 * 按「会话 → 工作区 → 全局」算出最终生效的人选。
 *
 * `usable(id)` 用来做**临时回落**：某一档指的人被归档/文件缺失时，跳过这一档继续
 * 往下找，但**不改写**注册表里的选择（否则用户点一次刷新，自己的选择就永久没了）。
 *
 * @param {{ session?: unknown, workspace?: unknown, global?: unknown }} tiers
 * @param {{ usable?: (id: string) => boolean }} [options]
 * @returns {{ id: string | null, scope: 'session' | 'workspace' | 'global' | null, off: boolean, skipped: Array<{ scope: string, id: string }> }}
 *   `scope` 表示这个结论来自哪一档（null = 三档都没设置，或全被跳过了）；
 *   `off` 表示这是「显式不启用」而不是「没设置」；
 *   `skipped` 是「本来该用它、但它当前不可用」的档位，给界面解释用。
 */
export function resolveScoped({ session, workspace, global } = {}, { usable } = {}) {
  const raw = { session, workspace, global }
  const skipped = []
  for (const scope of SCOPE_ORDER) {
    const value = normalizeScoped(raw[scope])
    if (value === undefined) continue
    if (value.id === null) return { id: null, scope, off: true, skipped }
    if (typeof usable === 'function' && !usable(value.id)) {
      skipped.push({ scope, id: value.id })
      continue
    }
    return { id: value.id, scope, off: false, skipped }
  }
  return { id: null, scope: null, off: false, skipped }
}

/**
 * 把三档原始值摊平成给界面看的快照（界面只读元数据，不读正文）。
 *
 * @param {{ session?: unknown, workspace?: unknown, global?: unknown }} tiers
 */
export function describeTiers({ session, workspace, global } = {}) {
  const out = {}
  for (const scope of SCOPE_ORDER) {
    const value = normalizeScoped(scope === 'session' ? session : scope === 'workspace' ? workspace : global)
    out[scope] = value === undefined ? null : { id: value.id, at: value.at ?? null, reason: value.reason ?? null }
  }
  return out
}