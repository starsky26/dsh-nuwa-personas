/**
 * 浏览器端 bundle 的最小渲染测试。
 *
 * lib/client.js 是手写的 window.__ModuleLoader__ bundle，没有 JSX、也没接打包器。
 * 这里用一个「不跑 hooks、只跑一次渲染」的假 React 把它装进 Node：
 * 能抓住「组件里引用了不存在的字段/变量」「插槽注册写错」这类只在打开界面时才炸的错，
 * 但抓不住 hooks 次序问题和异步更新——那些要靠真机点一遍。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 极简 React：只实现 createElement / hooks 的静态形态，状态更新一律丢弃。 */
function makeFakeReact() {
  const createElement = (type, props, ...children) => ({
    type,
    props: { ...(props ?? {}), children: children.length <= 1 ? children[0] : children },
  })
  // 设置页那个面板是 class 组件，模块加载期就要 extends React.Component。
  class Component {
    constructor(props) {
      this.props = props ?? {}
    }
    setState() {}
    forceUpdate() {}
  }
  return {
    createElement,
    Component,
    Fragment: 'Fragment',
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
    useLayoutEffect: () => {},
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
  }
}

/** 把 __ModuleLoader__ bundle 装进来，返回它的 exports。 */
function loadClient() {
  let captured = null
  globalThis.window = {
    __ModuleLoader__: {
      load(config) {
        captured = config
      },
    },
  }
  // 组件里点「导出」才会用 document；这里只要别在加载期炸就行。
  globalThis.document = { createElement: () => ({}), body: { appendChild() {}, removeChild() {} } }
  globalThis.fetch = () => new Promise(() => {})

  const source = readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  // 直接在模块作用域里 eval：bundle 本身是 window.__ModuleLoader__.load({...}) 一次调用。
  // eslint-disable-next-line no-new-func
  new Function('window', 'document', 'fetch', source)(globalThis.window, globalThis.document, globalThis.fetch)
  assert.ok(captured, 'bundle 应该调用一次 window.__ModuleLoader__.load')
  assert.equal(captured.id, 'dsh-nuwa-personas')

  const react = makeFakeReact()
  return { exports: captured.factory(() => react), react }
}

/** 把 h() 出来的树拍平成文本，方便断言。 */
function textOf(node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  return textOf(node.props?.children)
}

function nodesOf(node, type) {
  const hits = []
  const walk = (current) => {
    if (!current || typeof current !== 'object') return
    if (Array.isArray(current)) {
      current.forEach(walk)
      return
    }
    if (current.type === type) hits.push(current)
    walk(current.props?.children)
  }
  walk(node)
  return hits
}

const personas = [
  { id: 'buffett-perspective', name: '沃伦·巴菲特', kind: 'bundled', tags: ['投资'], scenarios: ['资本配置'], summary: '看生意质量' },
  { id: 'karpathy', name: 'Andrej Karpathy', kind: 'generated', tags: ['AI'], scenarios: ['工程'], summary: '先跑起来' },
]

test('浮层：打开状态能渲染出标题、终止符与全部人物', () => {
  const { exports } = loadClient()
  assert.equal(typeof exports.PersonaPickerOverlay, 'function')

  exports.pickerStore.set({
    open: true,
    sessionId: 's1',
    cwd: 'D:\\proj',
    value: { personas, effective: { id: 'buffett-perspective', name: '沃伦·巴菲特' }, mode: 'session' },
  })

  const tree = exports.PersonaPickerOverlay()
  const text = textOf(tree)
  assert.match(text, /这一轮用谁回答？/)
  assert.match(text, /人设只在本会话生效/)
  assert.match(text, /此会话不启用人设/)
  assert.match(text, /沃伦·巴菲特/)
  assert.match(text, /Andrej Karpathy/)

  // 0 号是终止符，1 号起是人物；按钮总数 = 终止符 + 人物 + 底部「不知道用谁？」。
  const buttons = nodesOf(tree, 'button')
  assert.equal(buttons.length, 1 + personas.length + 1, '按钮数量应等于终止符 + 人物 + 底部辅助按钮')
  // 分组标题按 kind 分开
  assert.match(text, /自带（1）/)
  assert.match(text, /生成（1）/)
})

test('浮层：没打开时返回 null（不占任何版面）', () => {
  const { exports } = loadClient()
  exports.pickerStore.set({ open: false })
  assert.equal(exports.PersonaPickerOverlay(), null)
})

test('小条：加载中先给「读取中」而不是空白', () => {
  const { exports } = loadClient()
  const tree = exports.PersonaDock({ sessionId: 's1' })
  assert.match(textOf(tree), /人物：读取中/)
})

test('小条：三档选择器已移除（源码守卫，防以后加回来）', () => {
  const { exports } = loadClient()
  const src = readFileSync(path.join(root, 'lib/client.js'), 'utf8')
  assert.ok(!src.includes('/mutate'), 'client 不应再调 POST /mutate：只有 POST /session')
  assert.ok(!src.includes('SCOPE_LABELS'), '三档标签常量应已删除')
  assert.ok(!src.includes('scopeGroup'), '三档按钮组样式应已删除')
  assert.equal(exports.SCOPE_LABELS, undefined)
})

test('起始页 chip：拿不到数据时不渲染（不影响新会话页）', () => {
  const { exports } = loadClient()
  assert.equal(exports.PersonaHeroChip({ sessionId: 's1' }), null)
})

test('apply：六个席位都注册，且 name/id/order 齐全', () => {
  const { exports } = loadClient()
  const registered = []
  const injected = []
  const ctx = {
    slots: {
      inject(slot, make) {
        injected.push(slot)
        const dispose = make()
        registered.push(dispose)
      },
      register(entry) {
        return { entry }
      },
    },
  }
  exports.apply(ctx)
  assert.deepEqual(injected, [
    'sidebar.panellist',
    'main',
    'settings.section',
    'conversation.composer.dock',
    'conversation.input.overlay',
    'shell.overlay',
    'conversation.hero.options',
  ])
  const entries = registered.map((item) => item.entry)
  for (const entry of entries) {
    assert.equal(typeof entry.name, 'string')
    // 侧栏入口带 id + order；主区域那一页只认 key
    assert.ok(typeof entry.id === 'string' || typeof entry.key === 'string')
    if (typeof entry.id === 'string') assert.equal(typeof entry.order, 'number')
  }
  // 侧栏入口：点了要能打开主区域那一页，所以 id 与 main 的 key 必须对得上
  const sidebar = entries[0]
  assert.equal(sidebar.name, 'sidebar.panellist')
  assert.equal(sidebar.label(), '人物库')
  const main = entries[1]
  assert.equal(main.name, 'main')
  assert.equal(main.key, sidebar.id)
  // 设置页小节要带 label，否则导航里是空标题
  const section = entries[2]
  assert.equal(section.name, 'settings.section')
  assert.equal(section.label(), '女娲人物库')
})

test('聊天推荐浮层：无会话时不渲染（返回 null），有导出给宿主注册', () => {
  const { exports } = loadClient()
  assert.equal(typeof exports.PersonaRecommendOverlay, 'function')
  assert.equal(exports.PersonaRecommendOverlay({}), null)
})

test('apply：某个插槽不存在时其它席位仍然注册（老宿主也要能用）', () => {
  const { exports } = loadClient()
  const injected = []
  const ctx = {
    slots: {
      inject(slot) {
        if (slot === 'conversation.hero.options') throw new Error('no such slot')
        injected.push(slot)
        return () => {}
      },
      register(entry) {
        return { entry }
      },
    },
  }
  const warn = console.warn
  console.warn = () => {}
  try {
    exports.apply(ctx)
  } finally {
    console.warn = warn
  }
  assert.deepEqual(injected, ['sidebar.panellist', 'main', 'settings.section', 'conversation.composer.dock', 'conversation.input.overlay', 'shell.overlay'])
})

// ---------------------------------------------------------------- 自动推荐预算

test('推荐预算：第一次没选人，第二次仍自动推荐；两次都没选就停', () => {
  const { exports } = loadClient()
  const budget = exports.recommendBudget
  assert.equal(exports.AUTO_RECOMMEND_LIMIT, 2)
  const sid = 'session-budget-1'
  assert.equal(budget.allow(sid), true, '新会话应该能主动推荐')

  // 第一条消息：发出时还没选人
  budget.observePhase(sid, 'plain')
  budget.observePhase(sid, 'sending')
  assert.equal(budget.allow(sid), true, '第一次没选人后，第二条消息仍应自动推荐')

  // 第二条消息：依旧没选人
  budget.observePhase(sid, 'plain')
  budget.observePhase(sid, 'sending')
  assert.equal(budget.allow(sid), false, '连续两次没选人后，本会话不再主动推荐')
  assert.equal(budget.allow('session-budget-other'), true, '预算按会话隔离，别的会话不受影响')
})

test('推荐预算：同一条消息被小条和浮层同时观察，只计一次', () => {
  const { exports } = loadClient()
  const budget = exports.recommendBudget
  const sid = 'session-budget-dedupe'
  budget.observePhase(sid, 'sending')
  budget.observePhase(sid, 'sending') // 第二个入口看到的是同一次发送
  assert.equal(budget.read(sid), 1, '同一次发送不能记两次')
  budget.observePhase(sid, 'plain')
  budget.observePhase(sid, 'sending')
  assert.equal(budget.read(sid), 2)
  assert.equal(budget.allow(sid), false)
})


test('推荐预算：已经有人设或明确关闭人设时，发送消息不消耗预算', () => {
  const { exports } = loadClient()
  const budget = exports.recommendBudget
  const sid = 'session-budget-persona'
  budget.observePhase(sid, 'sending', { effective: true })
  budget.observePhase(sid, 'plain')
  budget.observePhase(sid, 'sending', { off: true })
  assert.equal(budget.allow(sid), true)
})

test('推荐预算：选人后清零（手动换人不会把「不再推荐」带到新选择上）', () => {
  const { exports } = loadClient()
  const budget = exports.recommendBudget
  const sid = 'session-budget-chosen'
  budget.observePhase(sid, 'sending')
  budget.observePhase(sid, 'plain')
  budget.observePhase(sid, 'sending')
  assert.equal(budget.allow(sid), false)
  budget.markChosen(sid)
  assert.equal(budget.allow(sid), true)
})

test('推荐预算：刷新页面后（模块重新加载）次数还在', () => {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  try {
    const first = loadClient()
    const sid = 'session-budget-persist'
    first.exports.recommendBudget.observePhase(sid, 'sending')
    first.exports.recommendBudget.observePhase(sid, 'plain')
    first.exports.recommendBudget.observePhase(sid, 'sending')

    const second = loadClient() // 模拟刷新页面：新的模块实例
    assert.equal(second.exports.recommendBudget.allow(sid), false, '刷新后不应该又弹两次推荐')
  } finally {
    delete globalThis.localStorage
  }
})

// ---------------------------------------------------------------- 需求源码守卫

test('推荐浮层：整块都是可选的候选（最合适 + 备选），不再只有「点击用 TA 回答」', () => {
  const src = readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  assert.ok(!src.includes('点击用 TA 回答'), '旧文案应已移除')
  assert.ok(src.includes('这几位人物可能合适'), '标题应说明这里有多位候选')
  assert.ok(src.includes('candidates.map'), '应把候选列表渲染成多个可点条目')
  assert.ok(src.includes('rec.alternatives'), '浮层应带上备选人物')
})

test('小窗口：选完推荐人物后会实时刷新（订阅同步总线 + 重拉 /status）', () => {
  const src = readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  assert.ok(src.includes('function subscribeSync('), '同步订阅应同时覆盖模块总线和 DOM 事件')
  assert.ok(src.includes('subscribeSync(() => load())'), '小条和起始页 chip 都应订阅并重新加载')
  assert.ok(src.includes('subscribeSync(refresh)'), '选择浮层打开期间应重新拉当前人物')
  assert.ok(src.includes('dispatchEvent(new CustomEvent(SYNC_EVENT') || src.includes('new CustomEvent(SYNC_EVENT'), '同步事件应跨 bundle 实例广播')
})

test('同步事件：同一订阅者不会因双通道被通知两次', () => {
  const listeners = new Set()
  const previous = {
    addEventListener: globalThis.addEventListener,
    removeEventListener: globalThis.removeEventListener,
    dispatchEvent: globalThis.dispatchEvent,
    CustomEvent: globalThis.CustomEvent,
  }
  globalThis.CustomEvent = class {
    constructor(type, init) {
      this.type = type
      this.detail = init?.detail
    }
  }
  globalThis.addEventListener = (type, fn) => {
    if (type === 'dsh-nuwa-personas:sync') listeners.add(fn)
  }
  globalThis.removeEventListener = (type, fn) => listeners.delete(fn)
  globalThis.dispatchEvent = (event) => {
    for (const fn of [...listeners]) fn(event)
    return true
  }
  try {
    const { exports } = loadClient()
    let calls = 0
    const off = exports.subscribeSync(() => {
      calls += 1
    })
    exports.librarySync.emit({ type: 'persona', id: 'x' })
    assert.equal(calls, 1, '模块总线 + DOM 事件只该命中一次')
    // 另一个 bundle 副本的 DOM 事件用不同 origin，仍应到达。
    globalThis.dispatchEvent(new globalThis.CustomEvent('dsh-nuwa-personas:sync', { detail: { origin: 'another-bundle' } }))
    assert.equal(calls, 2, '跨副本的 DOM 事件应能补上')
    off()
  } finally {
    globalThis.addEventListener = previous.addEventListener
    globalThis.removeEventListener = previous.removeEventListener
    globalThis.dispatchEvent = previous.dispatchEvent
    globalThis.CustomEvent = previous.CustomEvent
  }
})
