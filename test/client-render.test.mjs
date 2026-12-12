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