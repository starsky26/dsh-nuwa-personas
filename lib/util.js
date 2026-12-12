/**
 * 女娲人物库 — 基础设施（路径、读写、指纹、日志）。
 *
 * 这一层只依赖 Node 内置模块：插件在 profile 里以零依赖方式加载，
 * 不能 import 任何 `@deepseek-ai/*` 运行时包。
 *
 * @module dsh-nuwa-personas/util
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'

/** 插件 id：同时是存储目录名与 HTTP 路由前缀。 */
export const PLUGIN_ID = 'dsh-nuwa-personas'

/** DSH 主目录（可用 DSH_HOME 覆盖）。 */
export function dshHome() {
  const fromEnv = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  if (fromEnv.length > 0) return path.resolve(fromEnv)
  return path.join(os.homedir(), '.dsh')
}

/** 插件自己的数据目录：`<DSH_HOME>/storages/dsh-nuwa-personas`。 */
export function dataDir() {
  return path.join(dshHome(), 'storages', PLUGIN_ID)
}

/** 人物注册表（画像、当前生效人物、操作日志都在这一个文件里）。 */
export function registryPath() {
  return path.join(dataDir(), 'registry.json')
}

/** 导出目录（transfer/export 写文件的地方）。 */
export function exportsDir() {
  return path.join(dataDir(), 'exports')
}

/** 写入前的历史备份目录。 */
export function backupsDir() {
  return path.join(dataDir(), 'backups')
}

export function nowIso() {
  return new Date().toISOString()
}

export function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex')
}

/** 把任意输入折成 kebab-case 的稳定 id。 */
export function slugify(input) {
  const raw = String(input ?? '').trim()
  if (raw.length === 0) return ''
  const ascii = raw
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fff-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
  return ascii
}

export function clamp(value, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}

/** 把「字符串 / 逗号分隔字符串 / 数组」统一成去重后的字符串数组。 */
export function asArray(value, { max = 32, itemMax = 240 } = {}) {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[\n,，、;；|]/) : []
  const out = []
  const seen = new Set()
  for (const item of list) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim().replace(/\s+/g, ' ')
    if (trimmed.length === 0) continue
    const text = trimmed.length > itemMax ? trimmed.slice(0, itemMax) : trimmed
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
    if (out.length >= max) break
  }
  return out
}

export function truncate(text, max) {
  const s = String(text ?? '').trim()
  if (s.length <= max) return s
  return `${s.slice(0, Math.max(0, max - 1))}…`
}

/** 匹配用的归一化：小写、去掉空白、全角字符转半角。 */
export function normalizeForMatch(input) {
  return String(input ?? '')
    .replace(/[\u3000\s]+/g, '')
    .replace(/[\uff01-\uff5e]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .toLowerCase()
}

export function ensureDirSync(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

export function fileExists(target) {
  try {
    return fs.statSync(target).isFile()
  } catch {
    return false
  }
}

export function dirExists(target) {
  try {
    return fs.statSync(target).isDirectory()
  } catch {
    return false
  }
}

/** 读 JSON；坏文件返回 `{ ok:false, reason }`，绝不抛。 */
export function readJsonFile(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    if (raw.trim().length === 0) return { ok: false, reason: 'empty file' }
    return { ok: true, value: JSON.parse(raw), raw }
  } catch (error) {
    const code = error?.code === 'ENOENT' ? 'missing' : 'unreadable'
    return { ok: false, reason: code, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * 原子写 JSON：先写临时文件再 rename，旧文件进 backups/ 轮转。
 * 返回 `{ path, backup }`。
 */
export function writeJsonAtomic(file, value, { keepBackups = 5 } = {}) {
  ensureDirSync(path.dirname(file))
  let backup
  if (fileExists(file)) {
    ensureDirSync(backupsDir())
    const stamp = nowIso().replace(/[:.]/g, '-')
    backup = path.join(backupsDir(), `${path.basename(file, '.json')}.${stamp}.json`)
    try {
      fs.copyFileSync(file, backup)
      const entries = fs
        .readdirSync(backupsDir())
        .filter((name) => name.startsWith(`${path.basename(file, '.json')}.`))
        .sort()
      while (entries.length > keepBackups) {
        const oldest = entries.shift()
        try {
          fs.rmSync(path.join(backupsDir(), oldest))
        } catch {
          /* 备份清理失败不影响主流程 */
        }
      }
    } catch {
      backup = undefined
    }
  }
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
  return { path: file, backup }
}

/** 读文本（带体积上限），返回字节数、mtime 与失败原因。 */
export function readTextFile(file, { limit = 512 * 1024 } = {}) {
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile()) return { ok: false, reason: 'not-a-file' }
    if (stat.size > limit) return { ok: false, reason: 'too-large', bytes: stat.size }
    const text = fs.readFileSync(file, 'utf8')
    return { ok: true, text, bytes: stat.size, mtimeMs: stat.mtimeMs }
  } catch (error) {
    return { ok: false, reason: error?.code === 'ENOENT' ? 'missing' : 'unreadable' }
  }
}

export function listDirectories(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => !name.startsWith('.'))
      .sort()
  } catch {
    return []
  }
}

/** 插件日志：有 ctx.logger 就用它，没有就静默。 */
export function createLogger(ctx) {
  const logger = ctx?.logger
  const write = (level, message) => {
    const fn = logger?.[level]
    if (typeof fn === 'function') {
      try {
        fn.call(logger, message)
      } catch {
        /* 日志失败不影响业务 */
      }
    }
  }
  return {
    info: (message) => write('info', message),
    warn: (message) => write('warn', message),
    error: (message) => write('error', message),
  }
}

/** 简单串行队列：所有写操作（画像编辑/导入/切换）排队执行，避免并发覆盖。 */
export function createQueue() {
  let tail = Promise.resolve()
  return (task) => {
    const run = tail.then(task, task)
    tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }
}

/**
 * 跨进程文件锁：以 `<file>.lock` 的独占创建（O_EXCL）做互斥。
 *
 * 为什么需要它：`mutate()` 是「读注册表 → 改 → 写回」，两个 DSH 进程同时写会互相覆盖。
 * 锁文件带 pid/时间，超过 staleMs 视为上一个进程崩溃留下的陈旧锁，自动清理。
 * 进程内并发由调用方保证（单次 mutate 已串行）；这里只解决跨进程。
 */
export async function withFileLock(file, task, { timeoutMs = 5000, staleMs = 30000, retryMs = 25 } = {}) {
  const lock = `${file}.lock`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const startedAt = Date.now()
  let handle
  for (;;) {
    try {
      handle = await fs.promises.open(lock, 'wx')
      break
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      let stale = false
      try {
        const stat = await fs.promises.stat(lock)
        stale = Date.now() - stat.mtimeMs > staleMs
      } catch {
        /* 锁刚好被释放，下一轮重试即可 */
      }
      if (stale) {
        try {
          await fs.promises.unlink(lock)
        } catch {
          /* 别人先清掉了：继续抢 */
        }
        continue
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error(`等待注册表锁超时（${timeoutMs}ms）：${lock}（可检查是否有残留进程）`)
      }
      await new Promise((resolve) => setTimeout(resolve, retryMs))
    }
  }
  try {
    try {
      await handle.writeFile(`${process.pid} ${nowIso()}\n`)
    } catch {
      /* 写锁内容只是诊断信息，失败不影响互斥 */
    }
    return await task()
  } finally {
    try {
      await handle.close()
    } catch {
      /* ignore */
    }
    try {
      await fs.promises.unlink(lock)
    } catch {
      /* ignore */
    }
  }
}

/**
 * 非阻塞版本：拿不到锁就返回 `{ ok:false, busy:true }`，不等待。
 * 给「读路径上的顺带回写」用（例如自动画像回写）：这次跳过，下次刷新再试。
 */
export function tryWithFileLockSync(file, task, { staleMs = 30000 } = {}) {
  const lock = `${file}.lock`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  let fd
  try {
    fd = fs.openSync(lock, 'wx')
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    let stale = false
    try {
      stale = Date.now() - fs.statSync(lock).mtimeMs > staleMs
    } catch {
      /* ignore */
    }
    if (stale) {
      try {
        fs.unlinkSync(lock)
      } catch {
        /* ignore */
      }
      try {
        fd = fs.openSync(lock, 'wx')
      } catch {
        return { ok: false, busy: true }
      }
    } else {
      return { ok: false, busy: true }
    }
  }
  try {
    try {
      fs.writeSync(fd, `${process.pid} ${nowIso()}\n`)
    } catch {
      /* ignore */
    }
    return { ok: true, value: task() }
  } finally {
    try {
      fs.closeSync(fd)
    } catch {
      /* ignore */
    }
    try {
      fs.unlinkSync(lock)
    } catch {
      /* ignore */
    }
  }
}

/**
 * 把返回值收敛成「无损 JSON」：宿主会拒绝含 undefined / NaN / Infinity 的工具输出。
 * undefined → null（数组里保留位置），NaN/Infinity → null，Date → ISO 字符串，循环引用 → null。
 */
export function toLosslessJson(value, seen = new WeakSet()) {
  if (value === undefined || value === null) return null
  const type = typeof value
  if (type === 'number') return Number.isFinite(value) ? value : null
  if (type === 'string' || type === 'boolean') return value
  if (type === 'bigint') return value.toString()
  if (type === 'function' || type === 'symbol') return null
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map((item) => toLosslessJson(item, seen))
  if (type !== 'object') return null
  if (seen.has(value)) return null
  seen.add(value)
  const result = {}
  for (const [key, item] of Object.entries(value)) result[key] = toLosslessJson(item, seen)
  seen.delete(value)
  return result
}