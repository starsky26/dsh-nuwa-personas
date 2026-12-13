/**
 * 真跑 hooks 的渲染测试：专盯「选完推荐人物，界面不刷新」这类只在浏览器里发作的错。
 *
 *  - 起始页没有 composer.dock，唯一的「当前人物」指示就是 hero chip；
 *  - 会话页看 dock；
 *  - 打开中的人物选择浮层也要跟着换。
 *
 * 这里用一个会执行 useState / useEffect / useCallback 的迷你 React，
 * 把 lib/client.js 真装进 Node，模拟：输入 → 推荐浮层 → 点一位 → 会话档更新 → 界面重拉。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** 迷你 React：真的保存 hook 状态、真的在渲染后跑 effect、setState 触发重渲染。 */
function makeLiveReact() {
  let current = null
  let hookIndex = 0
  const pending = []

  class Component {
    constructor(props) {
      this.props = props ?? {}
    }
    setState() {}
    forceUpdate() {}
  }

  const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))

  const React = {
    createElement: (type, props, ...children) => ({
      type,
      props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children },
    }),
    Component,
    Fragment: 'Fragment',
    useState(initial) {
      const instance = current
      const index = hookIndex++
      const slot = (instance.hooks[index] ??= { value: typeof initial === 'function' ? initial() : initial })
      return [
        slot.value,
        (next) => {
          const value = typeof next === 'function' ? next(slot.value) : next
          if (Object.is(value, slot.value)) return
          slot.value = value
          instance.dirty = true
        },
      ]
    },
    useEffect(fn, deps) {
      const index = hookIndex++
      const slot = (current.hooks[index] ??= {})
      if (slot.deps !== undefined && sameDeps(slot.deps, deps)) return
      slot.deps = deps
      slot.next = fn
      pending.push({ instance: current, slot })
    },
    useLayoutEffect(fn, deps) {
      React.useEffect(fn, deps)
    },
    useCallback(fn, deps) {
      const index = hookIndex++
      const slot = (current.hooks[index] ??= { deps: [] })
      if (slot.fn === undefined || !sameDeps(slot.deps, deps)) {
        slot.fn = fn
        slot.deps = deps
      }
      return slot.fn
    },
    useMemo(fn, deps) {
      const index = hookIndex++
      const slot = (current.hooks[index] ??= { deps: [] })
      if (!('value' in slot) || !sameDeps(slot.deps, deps)) {
        slot.value = fn()
        slot.deps = deps
      }
      return slot.value
    },
    useRef(value) {
      const index = hookIndex++
      return (current.hooks[index] ??= { current: value })
    },
  }

  /** 渲染一个组件实例；跑完渲染再执行本次登记的 effect。 */
  function render(instance) {
    current = instance
    hookIndex = 0
    instance.tree = instance.fn(instance.props)
    instance.dirty = false
    let index = 0
    while (index < pending.length) {
      const item = pending[index]
      if (item.instance !== instance) {
        index += 1
        continue
      }
      pending.splice(index, 1)
      const { slot } = item
      if (typeof slot.cleanup === 'function') {
        try {
          slot.cleanup()
        } catch {
          /* 清理函数自己的错，别挡渲染 */
        }
        slot.cleanup = null
      }
      const run = slot.next
      slot.next = null
      if (run !== undefined) {
        const cleanup = run()
        slot.cleanup = typeof cleanup === 'function' ? cleanup : null
      }
    }
    return instance.tree
  }

  return {
    React,
    mount(fn, props) {
      return { fn, props, hooks: [], dirty: true, tree: null }
    },
    render,
    /** 反复渲染到没人 setState 为止；两次渲染之间让微任务（fetch 的 then）落地。 */
    async settle(instances) {
      for (let round = 0; round < 40; round += 1) {
        let rendered = false
        for (const instance of instances) {
          if (!instance.dirty) continue
          render(instance)
          rendered = true
        }
        await new Promise((resolve) => setImmediate(resolve))
        if (!rendered && !instances.some((instance) => instance.dirty)) return
      }
      throw new Error('渲染没有收敛：疑似 effect 里无条件 setState')
    },
  }
}

/** 把 h() 出来的树拍平成文本。 */
function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  return textOf(node.props?.children)
}

/** 找出树里所有某类节点。 */
function nodesOf(node, type, hits = []) {
  if (!node || typeof node !== 'object') return hits
  if (Array.isArray(node)) {
    node.forEach((item) => nodesOf(item, type, hits))
    return hits
  }
  if (node.type === type) hits.push(node)
  nodesOf(node.props?.children, type, hits)
  return hits
}

const PERSONAS = [
  { id: 'buffett-perspective', name: '巴菲特', kind: 'bundled', tags: ['投资'], summary: '看生意' },
  { id: 'munger-perspective', name: '芒格', kind: 'bundled', tags: ['商业'], summary: '多元思维' },
]

function jsonResponse(payload) {
  return {
    status: 200,
    ok: true,
    async json() {
      return payload
    },
  }
}

/** 假后端：/status 看 server.effective；/session 写它。 */
function makeServer() {
  const server = { effective: null, off: false, sessions: new Map() }
  globalThis.fetch = async (url, init = {}) => {
    const pathname = String(url)
    const method = (init.method ?? 'GET').toUpperCase()
    if (pathname.startsWith('/dsh-nuwa-personas/status')) {
      return jsonResponse({
        ok: true,
        value: {
          ok: true,
          basePath: '/dsh-nuwa-personas',
          sessionId: 's1',
          noSession: false,
          off: server.off,
          effective: server.effective,
          personas: PERSONAS,
        },
      })
    }
    if (pathname.startsWith('/dsh-nuwa-personas/session') && method === 'POST') {
      const body = JSON.parse(init.body)
      server.effective = body.id === null ? null : PERSONAS.find((persona) => persona.id === body.id) ?? null
      server.sessions.set(body.sessionId, body.id)
      return jsonResponse({ ok: true, value: { ok: true, scope: 'session', id: body.id, sessionId: body.sessionId } })
    }
    if (pathname.startsWith('/dsh-nuwa-personas/recommend') && method === 'POST') {
      return jsonResponse({ ok: true, value: { matched: true, best: PERSONAS[0], alternatives: [PERSONAS[1]], note: '' } })
    }
    return jsonResponse({ ok: false, error: `未模拟的接口：${method} ${pathname}` })
  }
  return server
}

/** 真装 lib/client.js；注入会跑 hooks 的 React。 */
function loadClient(react) {
  let captured = null
  globalThis.window = {
    __ModuleLoader__: {
      load(config) {
        captured = config
      },
    },
  }
  globalThis.document = { createElement: () => ({}), body: { appendChild() {}, removeChild() {} } }
  const source = readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  new Function('window', 'document', 'fetch', source)(globalThis.window, globalThis.document, globalThis.fetch)
  assert.ok(captured, 'bundle 应该调用一次 window.__ModuleLoader__.load')
  return captured.factory(() => react)
}

test('起始页 hero chip：推荐浮层里选完人，必须实时刷新', async () => {
  const runtime = makeLiveReact()
  const server = makeServer()
  const client = loadClient(runtime.React)

  const chip = runtime.mount(client.PersonaHeroChip, { sessionId: 's1' })
  const overlay = runtime.mount(client.PersonaRecommendOverlay, {
    sessionId: 's1',
    useInput: (selector) => selector({ draft: '帮我找个合适的人物来回答这个问题', phase: 'plain' }),
  })

  runtime.render(chip)
  runtime.render(overlay)
  await runtime.settle([chip, overlay])
  assert.match(textOf(chip.tree), /人物：选个人物/)

  // 600ms 防抖后出现推荐浮层
  await sleep(700)
  await runtime.settle([chip, overlay])
  const buttons = nodesOf(overlay.tree, 'button')
  assert.ok(buttons.length >= 1, '推荐浮层应该可点')
  assert.match(String(buttons[0].props['aria-label'] ?? ''), /选用/)

  buttons[0].props.onClick()
  await sleep(80)
  await runtime.settle([chip, overlay])

  assert.equal(server.sessions.get('s1'), 'buffett-perspective', '点一位应该写会话档')
  assert.match(textOf(chip.tree), /人物：巴菲特/, '起始页 chip 必须立刻显示刚选的人')
  assert.equal(textOf(overlay.tree).trim(), '', '选完推荐浮层应该收起')
})

test('会话页 dock：推荐浮层里选完人，小条必须实时刷新', async () => {
  const runtime = makeLiveReact()
  const server = makeServer()
  const client = loadClient(runtime.React)

  const dock = runtime.mount(client.PersonaDock, {
    sessionId: 's1',
    useSessions: (selector) => selector({ byId: { s1: { cwd: 'E:/work' } } }),
    useInput: (selector) => selector({ draft: '', phase: 'plain' }),
  })
  const overlay = runtime.mount(client.PersonaRecommendOverlay, {
    sessionId: 's1',
    useInput: (selector) => selector({ draft: '这一轮该请谁来说比较合适？', phase: 'plain' }),
  })

  runtime.render(dock)
  runtime.render(overlay)
  await runtime.settle([dock, overlay])
  assert.match(textOf(dock.tree), /未选人物/)

  await sleep(700)
  await runtime.settle([dock, overlay])
  const buttons = nodesOf(overlay.tree, 'button')
  assert.ok(buttons.length >= 1, '推荐浮层应该可点')
  buttons[0].props.onClick()
  await sleep(80)
  await runtime.settle([dock, overlay])

  assert.equal(server.sessions.get('s1'), 'buffett-perspective')
  assert.match(textOf(dock.tree), /巴菲特 ▾/, '小条必须立刻换成刚选的人')
})

test('打开中的人物选择浮层：推荐浮层里选完人，它也要显示「当前」', async () => {
  const runtime = makeLiveReact()
  makeServer()
  const client = loadClient(runtime.React)

  // 打开时快照还是「没人」——这正是用户复现的那一帧。
  client.pickerStore.set({
    open: true,
    sessionId: 's1',
    value: {
      ok: true,
      basePath: '/dsh-nuwa-personas',
      sessionId: 's1',
      noSession: false,
      off: false,
      effective: null,
      personas: PERSONAS,
    },
  })
  const picker = runtime.mount(client.PersonaPickerOverlay, {})
  const overlay = runtime.mount(client.PersonaRecommendOverlay, {
    sessionId: 's1',
    useInput: (selector) => selector({ draft: '这名问题应该让谁来回答？', phase: 'plain' }),
  })
  runtime.render(picker)
  runtime.render(overlay)
  await runtime.settle([picker, overlay])
  assert.match(textOf(picker.tree), /巴菲特/)
  assert.doesNotMatch(textOf(picker.tree), /当前/)

  await sleep(700)
  await runtime.settle([picker, overlay])
  nodesOf(overlay.tree, 'button')[0].props.onClick()
  await sleep(80)
  await runtime.settle([picker, overlay])

  assert.match(textOf(picker.tree), /当前/, '打开着的小窗口必须实时显示新选的人')
})
