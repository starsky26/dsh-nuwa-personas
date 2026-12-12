/**
 * HTTP 桥：给浏览器端的「人物库」面板提供同源、只读回环的 JSON 接口。
 *
 * 放在主进程插件里而不是前端 bundle 里，是因为要真正读写 SKILL.md 与注册表：
 * 浏览器端点不到文件系统，也不该拿到读写能力。
 *
 * @module dsh-nuwa-personas/http
 */

const BODY_LIMIT = 512 * 1024

/**
 * @param {object} input
 * @param {object} input.webServer `ctx.webServer`（可选：没有它就不注册路由）
 * @param {string} input.basePath 例如 `/dsh-nuwa-personas`
 * @param {object} input.service 见 index.js 的 createService
 * @param {object} input.logger
 * @param {Array<{scope: string, dispose(): void}>} input.disposers
 */
export function registerRoutes({ webServer, basePath, service, logger, disposers = [] }) {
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

  logger?.info?.(`人物库数据接口已注册：${routes.length} 条（${basePath}）`)
  return { registered: routes.length, basePath, routes: routes.map((route) => `${route.method} ${route.path}`) }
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
      return service.status({ sessionId: textOf(query, 'sessionId'), cwd: textOf(query, 'cwd') })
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
    path: '/mutate',
    method: 'POST',
    async handle(_query, body, service) {
      return service.setScoped(body ?? {})
    },
  },
  { path: '/save', method: 'POST', async handle(_query, body, service) { return service.save(body) } },
  { path: '/delete', method: 'POST', async handle(_query, body, service) { return service.removePersona(body ?? {}) } },
  { path: '/archive', method: 'POST', async handle(_query, body, service) { return service.setArchived(body ?? {}) } },
  { path: '/active', method: 'POST', async handle(_query, body, service) { return service.setActive(body) } },
  { path: '/recommend', method: 'POST', async handle(_query, body, service) { return service.recommend(body) } },
  { path: '/import', method: 'POST', async handle(_query, body, service) { return service.importAll(body) } },
  { path: '/refresh', method: 'POST', async handle(_query, _body, service) { return service.refresh() } },
]

async function handleRoute({ route, request, response, service, logger }) {
  const method = String(request.method ?? 'GET').toUpperCase()
  if (method !== 'OPTIONS' && method !== (route.method ?? 'GET')) {
    return writeJson(response, 405, { ok: false, error: `只接受 ${route.method ?? 'GET'} 请求` })
  }
  if (method === 'OPTIONS') return writeJson(response, 204, {})
  if (route.method === 'POST' && !isLoopbackRequest(request)) {
    return writeJson(response, 403, { ok: false, error: '只允许本机回环访问' })
  }
  try {
    const url = new URL(String(request.url ?? '/'), 'http://127.0.0.1')
    const body = method === 'POST' ? await readJsonBody(request, BODY_LIMIT) : undefined
    if (method === 'POST' && body === undefined) {
      return writeJson(response, 400, { ok: false, error: '请求体不是合法 JSON（或超过 512KB）' })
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
  const host = String(request?.headers?.host ?? '')
  const hostname = host.split(':')[0]
  return hostname === '' || hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]'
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