/**
 * HTTP 桥：给浏览器端的「人物库」面板提供同源、只读回环的 JSON 接口。
 *
 * 放在主进程插件里而不是前端 bundle 里，是因为要真正读写 SKILL.md 与注册表：
 * 浏览器端点不到文件系统，也不该拿到读写能力。
 *
 * @module dsh-nuwa-personas/http
 */

// 单个导入包可能含多份 SKILL.md 正文；512KB 很容易在正常导入时误报。
// 4MB 足够覆盖常用导出包，同时仍给本地接口留出上限。
const BODY_LIMIT = 4 * 1024 * 1024

/**
 * @param {object} input
 * @param {object} input.webServer `ctx.webServer`（可选：没有它就不注册路由）
 * @param {string} input.basePath 例如 `/dsh-nuwa-personas`
 * @param {object} input.service 见 index.js 的 createService
 * @param {object} input.logger
 * @param {Array<{scope: string, dispose(): void}>} input.disposers
 */
export function registerRoutes({ webServer, basePath, aliasBasePath, service, logger, disposers = [] }) {
  if (!webServer || typeof webServer.register !== 'function') {
    logger?.warn?.('webServer 不可用：人物库面板的数据接口未注册（工具仍可用）')
    return { registered: 0, basePath }
  }

  const routes = ROUTES.map((route) => ({
    ...route,
    path: `${basePath}${route.path}`,
  }))

  for (const route of routes) {
    const dispose = webServer.register({
      kind: 'exact',
      path: route.path,
      handler: (request, response) => handleRoute({ route, request, response, service, logger }),
    })
    if (typeof dispose === 'function') disposers.push({ scope: route.path, dispose })
  }

  // 自定义 basePath 时，在默认路径额外挂一个只读的 /status 作为发现入口：
  // 客户端 bundle 里的默认常量无法在运行时被替换，靠它拿到真实 basePath 后再访问主路由。
  // 只暴露只读状态，不复制写接口；默认路径已有主路由时不重复注册。
  let alias
  if (typeof aliasBasePath === 'string' && aliasBasePath.length > 0 && aliasBasePath !== basePath) {
    const status = ROUTES.find((route) => route.path === '/status')
    const aliasRoute = { ...status, path: `${aliasBasePath}/status` }
    const dispose = webServer.register({
      kind: 'exact',
      path: aliasRoute.path,
      handler: (request, response) => handleRoute({ route: aliasRoute, request, response, service, logger }),
    })
    if (typeof dispose === 'function') disposers.push({ scope: aliasRoute.path, dispose })
    alias = aliasRoute.path
  }

  logger?.info?.(`人物库数据接口已注册：${routes.length} 条（${basePath}）${alias ? `；发现入口 ${alias}` : ''}`)
  return {
    registered: routes.length,
    basePath,
    alias,
    routes: [...routes.map((route) => `${route.method ?? 'GET'} ${route.path}`), ...(alias ? [`GET ${alias}`] : [])],
  }
}

/** 路由表：path 相对 basePath，method 不写就只接受 GET。 */
const ROUTES = [
  {
    path: '/list',
    async handle(query, body, service) {
      return service.list(queryOf(query))
    },
  },
  {
    path: '/detail',
    async handle(query, body, service) {
      return service.detail(String(query.get('id') ?? ''))
    },
  },
  { path: '/guide', method: 'GET', async handle(_query, _body, service) { return service.guide() } },
  {
    path: '/status',
    async handle(query, _body, service) {
      return service.status({ sessionId: textOf(query, 'sessionId') })
    },
  },
  {
    path: '/persona',
    async handle(query, _body, service) {
      return service.personaDetail(String(query.get('id') ?? ''))
    },
  },
  { path: '/export', async handle(query, _body, service) { return service.exportAll({ ids: idsOf(query) }) } },
  {
    path: '/session',
    method: 'POST',
    async handle(_query, body, service) {
      const input = body ?? {}
      // clear: true 是「恢复成没设置」；id: null 是「这个会话不启用人设」——两件事，分开入口。
      if (input.clear === true) return service.clearSession(input)
      return service.setSession(input)
    },
  },
  { path: '/save', method: 'POST', async handle(_query, body, service) { return service.save(body) } },
  { path: '/delete', method: 'POST', async handle(_query, body, service) { return service.removePersona(body ?? {}) } },
  { path: '/archive', method: 'POST', async handle(_query, body, service) { return service.setArchived(body ?? {}) } },
  { path: '/recommend', method: 'POST', async handle(_query, body, service) { return service.recommend(body) } },
  { path: '/import', method: 'POST', async handle(_query, body, service) { return service.importAll(body, { restrictFile: true }) } },
  { path: '/refresh', method: 'POST', async handle(_query, _body, service) { return service.refresh() } },
]

async function handleRoute({ route, request, response, service, logger }) {
  const method = String(request.method ?? 'GET').toUpperCase()
  if (method !== 'OPTIONS' && method !== (route.method ?? 'GET')) {
    return writeJson(response, 405, { ok: false, error: `只接受 ${route.method ?? 'GET'} 请求` })
  }
  if (method === 'OPTIONS') return writeJson(response, 204, {})
  if (!isLoopbackRequest(request)) {
    return writeJson(response, 403, { ok: false, error: '只允许本机回环访问' })
  }
  if (method === 'POST') {
    // 只收 application/json：浏览器跨站无法在不触发 CORS 预检的情况下发这个 Content-Type，
    // 再叠加 Origin 校验，堵住「任意网页用表单/text-plain POST 打本机端口」的 CSRF。
    if (!isJsonContentType(request)) {
      return writeJson(response, 415, { ok: false, error: 'POST 需要 Content-Type: application/json' })
    }
    const originError = originErrorOf(request)
    if (originError !== undefined) {
      return writeJson(response, 403, { ok: false, error: originError })
    }
  }
  try {
    const url = new URL(String(request.url ?? '/'), 'http://127.0.0.1')
    const body = method === 'POST' ? await readJsonBody(request, BODY_LIMIT) : undefined
    if (method === 'POST' && body === undefined) {
      return writeJson(response, 400, { ok: false, error: '请求体不是合法 JSON（或超过 4MB）' })
    }
    const value = await route.handle(url.searchParams, body, service)
    return writeJson(response, 200, { ok: true, value })
  } catch (error) {
    const status = Number(error?.status) >= 400 ? Number(error.status) : 500
    if (status >= 500) logger?.warn?.(`人物库接口失败（${route.path}）：${error?.stack ?? error}`)
    return writeJson(response, status, { ok: false, error: error?.message ?? String(error) })
  }
}

function queryOf(searchParams) {
  const result = {}
  for (const [key, value] of searchParams) result[key] = value
  return result
}

/** 读一个查询参数，空串归一成 undefined（宿主 agent 的 cwd 可能故意不传）。 */
function textOf(searchParams, key) {
  const raw = searchParams.get(key)
  if (typeof raw !== 'string') return undefined
  const value = raw.trim()
  return value.length > 0 ? value : undefined
}

function idsOf(searchParams) {
  const raw = searchParams.get('ids')
  if (!raw) return undefined
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function isLoopbackRequest(request) {
  const address = request?.socket?.remoteAddress ?? ''
  const normalized = String(address).replace(/^::ffff:/, '')
  if (normalized !== '127.0.0.1' && normalized !== '::1') return false
  const host = String(request?.headers?.host ?? '').trim().toLowerCase()
  if (host.length === 0) return true
  // Host 可能是 IPv6 字面量 `[::1]:port`，不能按冒号切（会把 hostname 切成一个 `[`）。
  let hostname
  if (host.startsWith('[')) {
    const close = host.indexOf(']')
    hostname = close === -1 ? host : host.slice(0, close + 1)
  } else {
    hostname = host.split(':')[0]
  }
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]'
}

/** Content-Type 必须是 application/json（允许带 charset 等参数，但不能是 application/json-patch 之类的别的类型）。 */
export function isJsonContentType(request) {
  const raw = request?.headers?.['content-type']
  const values = Array.isArray(raw) ? raw : [raw]
  return values.some((value) => typeof value === 'string' && value.split(';', 1)[0].trim().toLowerCase() === 'application/json')
}

/**
 * 校验 Origin：同源（与 Host 完全一致）或本机回环地址放行；
 * 跨站 Origin 一律拒绝。浏览器发起的跨站 POST 一定带 Origin，这是 CSRF 的关键一环。
 */
export function originErrorOf(request) {
  const headers = request?.headers ?? {}
  const site = String(headers['sec-fetch-site'] ?? '').toLowerCase()
  if (site === 'cross-site') return '跨站请求被拒绝（Sec-Fetch-Site: cross-site）'
  const raw = headers.origin
  if (typeof raw !== 'string' || raw.trim().length === 0) return undefined
  let parsed
  try {
    parsed = new URL(raw.trim())
  } catch {
    return `Origin 不合法：${raw}`
  }
  const host = String(headers.host ?? '').toLowerCase()
  const originHost = parsed.host.toLowerCase()
  if (host.length > 0 && originHost === host) return undefined
  // 反向代理（cpolar/cloudflared 等）可能把 Host 改写成回环地址，但会带 X-Forwarded-Host；
  // 只认它而不是无条件信任，避免跨站请求借代理解除限制。
  const forwarded = String(headers['x-forwarded-host'] ?? '').toLowerCase()
  if (forwarded.length > 0 && originHost === forwarded) return undefined
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '')
  if (hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1') return undefined
  return `跨站请求被拒绝（Origin: ${raw}）`
}

export function writeJson(response, status, payload) {
  const text = JSON.stringify(payload)
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  }
  if (status === 204) {
    response.writeHead?.(204, headers)
    response.end?.()
    return
  }
  response.writeHead?.(status, headers)
  response.end?.(text)
}

export function readJsonBody(request, limit = BODY_LIMIT) {
  return new Promise((resolve) => {
    if (typeof request.on !== 'function') {
      resolve(undefined)
      return
    }
    let size = 0
    const chunks = []
    const finish = (value) => {
      request.removeListener?.('data', onData)
      request.removeListener?.('end', onEnd)
      request.removeListener?.('error', onError)
      resolve(value)
    }
    const onData = (chunk) => {
      size += chunk.length
      if (size > limit) {
        finish(undefined)
        return
      }
      chunks.push(chunk)
    }
    const onEnd = () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text.length === 0) {
        finish({})
        return
      }
      try {
        const parsed = JSON.parse(text)
        finish(parsed !== null && typeof parsed === 'object' ? parsed : undefined)
      } catch {
        finish(undefined)
      }
    }
    const onError = () => finish(undefined)
    request.on('data', onData)
    request.on('end', onEnd)
    request.on('error', onError)
  })
}

/** 给 service 抛业务错误用：带上 HTTP 状态码。 */
export function httpError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

export { BODY_LIMIT }