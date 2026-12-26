# dsh-nuwa-personas · 女娲人物库

[![CI](https://github.com/starsky26/dsh-nuwa-personas/actions/workflows/ci.yml/badge.svg)](https://github.com/starsky26/dsh-nuwa-personas/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

给 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）装一个人物库：**每个会话开始时都是普通助手，你打一句问题，它自己挑人。**

不是「设定一个全局角色然后一直演」，而是「这一句该谁上，就谁上」——选中的只作用在当前会话，换会话就回到没人设。

```text
你：今天被老板骂了，想找人聊聊
    ✨ 这几位人物可能合适   大肥鱼  彭志辉  罗翔      ← 输入框上方，整块候选都能点
你：我手上这 30 万，是该继续加仓还是先撤出来
    ✨ 这几位人物可能合适   沃伦·巴菲特  芒格  纳瓦尔
```

## 它能做什么

- **默认没有任何人设**：新会话就是普通助手，不替你选、不往提示词里塞人设。
- **打字就推荐**：草稿 ≥ 4 个字且当前没人设时，输入框上方出现推荐弹窗，里面是**最合适 + 至多两位备选**，**整个弹窗点哪一位就用哪一位**。
- **推荐有节流**：本会话最多主动打扰两次。第一条消息没选人 → 第二条还会推荐；第二条还没选 → 之后不再弹，想换人随时点「人物 ▾」。
- **选完立刻同步**：推荐弹窗、输入框小条、起始页 chip、人物选择浮层、设置页共用一条同步通道；在哪儿选完，小窗口立刻刷新成新选的人。
- **选了只在本会话生效**：写进 `session-personas.json`，刷新页面、重启 DSH 都还在，直到你手动换人。
- **没有合适的就直说**：浮层第一行会写「暂时人物库中没有符合的人物推荐」，绝不硬凑一个人物来演。
- **8 个开箱即用**：大肥鱼、马斯克、乔布斯、芒格、费曼、张雪峰、纳瓦尔、罗翔，随包分发、只读、无需联网。
- **设置页与侧栏同步**：两处是同一块面板的两个入口，列表、选中人物、提示信息实时同步。
- **只读不改你的文件**：插件只写自己的注册表，绝不改 `SKILL.md`；自带人物只读，改不了、删不掉。
- **不生效就报错**：拿不到会话 id、写入失败、指定人物不存在——一律返回明确错误，不做「看起来生效了」的静默处理。

它**独立可用**；装了 [huashu-nuwa（女娲造人）](https://github.com/alchaincyf/nuwa-skill) 的话，女娲造出来的人物会自动进库——两套东西不需要彼此改一行代码。

## 30 秒上手

1. 装上插件、重启 DSH（见[安装](#安装)）。
2. 直接提问，例如「今天被老板骂了，想找人聊聊」→ 输入框上方出现推荐弹窗，最合适和备选都在里面，**点哪一位就用哪一位**。
3. 不想用它？点「人物 ▾」打开浮层，第一行是推荐区（同样是整块候选可点），往下可以搜名字/标签/场景，或选第一项「不启用人设」。

## 安装

**前置**：DSH `>= 0.2.0-rc.1`、Node.js `>= 22`（`package.json` 的 `engines` 里已声明，不满足时 DSH 会拒绝安装）。

### 方式 A：从仓库安装（推荐）

DSH → **插件** 页 → **添加插件**，填仓库地址：

```
github:starsky26/dsh-nuwa-personas
```

### 方式 B：本地目录（改代码时用）

在 profile 的 `package.json`（形如 `~/.dsh/profiles/<profile>/package.json`）里：

```json
"dependencies": {
  "dsh-nuwa-personas": "file:E:/path/to/dsh-nuwa-personas"
}
```

在 `dsh.profile.bundles` 数组里加上 `"dsh-nuwa-personas"`，然后在 profile 目录用 **DSH 自带的 pnpm** 装一次：

```powershell
node <DSH 安装目录>/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.cjs install
```

再重启 DSH。用 `file:` 目录依赖时，改完 `lib/` 需要重新 `pnpm install` 才同步到 profile（或在仓库里直接 `link:` 到目录）。

### 方式 C：克隆后指向目录

把仓库克隆下来，在 DSH 插件页「添加插件」时指向克隆出来的**目录**（目录里要有 `package.json`）。
不同 DSH 版本入口文案略有差异，认准「添加插件 / Add plugin」即可；安装后在**当前 profile** 生效，重启不丢。

### 装好之后

- 设置页多出一节「女娲人物库」，侧栏多出一个「人物库」图标（同一块面板，列表/选中/提示实时同步）；
- 模型能看到三个 `nuwa_*` 工具；
- 输入框旁出现换人小条，系统提示词里多出「人物库」小节（`order: 24`）。

不想用面板也可以：插件主体（工具 + 提示词）不依赖 webServer，webServer 缺失时只是没有 HTTP 面板。

> **别和 `dsh-persona-dafeiyu` 同时开**：它也会注入自己的「当前人物」小节，两套同时生效会让模型收到两个矛盾的「你现在是谁」。

## 怎么用

### 换人：三个入口，同一个浮层，选完立刻生效

| 入口 | 位置 | 说明 |
| --- | --- | --- |
| 输入框小条 | `conversation.composer.dock` | `● 当前人物 ▾`，右边就是推荐位 |
| 起始页 chip | `conversation.hero.options` | 跟「工作目录」并排；会话还没建立时显示「发出第一条消息后才能选」 |
| 浮层 | `shell.overlay` | 搜索（名字/标签/场景）、`↑↓` 选、`Enter` 确认、`Esc` 关闭 |

浮层第一行永远是推荐区（最合适 + 备选都是可点按钮），列表第一项永远是「不启用人设」，底部还有「不知道用谁？」手动推荐。
工具栏的「新建人物」可以直接填 id / 显示名 / 画像，保存后自动生成 `imported-skills/<id>/SKILL.md` 并进入列表。

### 自动推荐

- **打完字自动推荐**：草稿 ≥ 4 个字且当前无人设时，停顿 600ms 自动问一次 `recommend`，命中就在输入框上方弹出推荐弹窗：
  **最合适 + 至多两位备选都在弹窗里，点任意一位直接选用**，写入当前会话。
- **最多打扰两次**：计数按消息发送来算。第一条消息没选人 → 第二条输入时仍会推荐；第二条还没选 → 本会话后续不再主动弹推荐，
  想换人点「人物 ▾」即可（选过任何一次人都会把计数清零）。
- **打开浮层自动再来一次**：有草稿时，浮层第一行自动展示推荐结果——
  命中 → 「✨ 推荐：点任意一位直接选用」+ 最合适与备选按钮（每个都带一条理由）；
  **没命中 → 第一行明确写「暂时人物库中没有符合的人物推荐」**，不做兜底硬凑，列表照常可手选；
  没有草稿 → 提示「先写一句这次要回答的问题」。
- **选完实时刷新**：推荐弹窗 / 浮层选人后会广播到输入框小条和人物选择浮层，小窗口立刻显示新选的人，不必等下次挂载。
- **选了就保持**：推荐弹窗 / 小条 / 浮层写进的都是当前会话（`session-personas.json`），刷新或重启后仍生效，直到手动换人或选「不启用人设」。
- **手动兜底**：浮层底部「不知道用谁？」仍可贴一段问题手动推荐。

推荐结果里 `matched` 是判断依据：`true` 才是真命中；`false` 且 `ok:true` 表示只有弱命中（best 仅供参考）；
全部关键词都没命中时直接返回 `ok:false`，不再按优先级硬推一个人。`forced` 是用户手动指定。
`note` 会把「分差小 / 跨领域 / 踩边界 / 单人候选」说成人话，回答前先读它。

置信度不是「优先级」：`priority` 只在同分排序时做 tie-break，不参与匹配分；
而且只有出现第二个达到匹配线的候选时才会给高置信度，单人候选封顶 `0.55`。

## 它怎么生效（只有一档：会话）

| 档位 | 作用范围 | 存在哪 | 什么时候写 |
| --- | --- | --- | --- |
| 会话 | **这一条会话** | `session-personas.json`（重启/刷新后仍在） | 推荐弹窗、小条、浮层、`nuwa_persona_manage` 的 `switch` |

只有一档，所以没有「优先级」这回事：

- **没有选中 = 不启用人设**：新会话默认就是这样，模型按普通助手回答。
- **「不启用人设」是终止符**：写的是 `{ id: null }`，明确表示这个会话不要人设，不会因为别处有设置又回落。
- **清档是另一件事**（`/session` 带 `clear: true`）：恢复成「没设置过」。
- **换了会话就是没设置**：`sessionId` 不同，一律从零开始。
- **拿不到 `sessionId` 就报错**：起始页 chip、HTTP 调用缺 `sessionId`、工具调用缺上下文——都会明确说「这里选人不会生效」，不会假装成功。

## 它不做什么

- 不替你选人。默认没有人物，推荐只是建议，点不点你说了算。
- 不冒充本人。人物是**思维模型**，不编造原话、数据或未公开信息，文末都写了「来源与边界」。
- 不改你的文件。只写自己的注册表；导入时新写到 `imported-skills/`，不覆盖原 `SKILL.md`。
- 不做跨会话的默认人设。想固定一个风格，请直接写进自己的 `AGENTS.md`/预设，而不是靠插件隐式记忆。

## 默认人物一览

| 人物 | 什么时候找他 | 标签 | 别拿他干什么 |
| --- | --- | --- | --- |
| ☁️ 大肥鱼 | 闲聊、情绪陪伴、把复杂的事讲轻松 | `陪伴` `内容` | 要严肃结论或专业判断时 |
| 🚀 马斯克 | 工程取舍、硬件量产、成本拆解、第一性原理 | `硬件` `工程` | 需要稳妥合规、慢慢来的事 |
| 🍎 乔布斯 | 产品定义、设计取舍、聚焦、品牌叙事 | `产品` `视觉` | 需要面面俱到、兼容所有人的场合 |
| 🧠 芒格 | 投资判断、生意分析、重大决策、风险排查 | `投资` `商业` | 短线交易、追热点 |
| 🔬 费曼 | 学习、科学理解、把概念讲明白 | `科学` `学习` | 要商业结论或话术时 |
| 🎓 张雪峰 | 高考志愿、考研择校、专业与职业路径 | `学习` `管理` | 谈理想化的人生规划时 |
| 🧭 纳瓦尔 | 职业选择、个人杠杆、财富与人生取舍 | `投资` `哲学` | 需要具体执行清单时 |
| ⚖️ 罗翔 | 法律常识、伦理困境、公共表达 | `法律` `哲学` | 需要给出确定性法律意见时 |

## 提示词怎么跟着变

选中人物后，插件多注入一节「当前人物」（`injectBody` 控制注入多少）：

- 默认 `compact`：指令 + 画像摘要（特点/适用场景/优势/局限），省 token；
- `full`：再加 `SKILL.md` 正文（截断到 `injectBodyChars`）；
- `none`：只告诉模型「这一轮是谁」，正文靠模型用 `skill` / `Read` 自己加载。

这一节还会明确写「不许再调用 `nuwa_persona_recommend` 判断该用谁」——用户点了谁就是谁。

## 工具调用

```
nuwa_personas          { "action": "list", "query": "投资" }
nuwa_personas          { "action": "detail", "id": "charlie-munger-perspective" }
nuwa_persona_recommend { "question": "这周做短线交易能赚吗？", "context": "个人账户，10 万" }
nuwa_persona_manage    { "action": "save", "id": "my-advisor", "displayName": "老陈",
                         "tags": "投资,风控", "limits": "短线交易,杠杆", "priority": 70 }
nuwa_persona_manage    { "action": "switch", "id": "my-advisor", "reason": "用户点名要老陈" }
```

`switch` 写的是**当前会话**；工具从调用上下文里取 `sessionId`，取不到就直接报错，不会写到别处。
`recommend` 带 `apply: true` 时同理——请求体里必须带 `sessionId`；界面上的推荐只负责建议，不再代用户直接采纳。

`nuwa_persona_recommend` 的结果字段固定，便于核对：

```jsonc
{
  "mode": "auto",          // auto=打分 / fallback=弱命中 / forced=手动指定
  "matched": true,          // 是否真命中（fallback 时为 false；全部 0 命中时整个响应 ok:false）
  "best": {
    "id": "charlie-munger-perspective",
    "confidence": 0.62, "confidenceLabel": "中",
    "reasons": ["标签命中：投资、商业", "场景命中：长期持有好生意"],
    "risks":   [{ "limit": "短线交易", "risk": "问题落在这个人物的边界上：短线交易" }]
  },
  "alternatives": [{ "id": "elon-musk-perspective", "gap": 2.4, "why": "标签命中：工程" }],
  "crossDomain": [],
  "note": "注意：问题碰到了该人物的边界说明，回答时要主动交底。",
  "noneReason": "暂时人物库中没有符合的人物推荐"   // 仅 matched=false 时出现
}
```

全部 0 命中时不再有 `best`，直接返回：

```jsonc
{ "ok": false, "mode": "fallback", "matched": false,
  "noneReason": "暂时人物库中没有符合的人物推荐",
  "error": "暂时人物库中没有符合的人物推荐", "available": 2 }
```

## 人物从哪里来

按顺序扫描这些根，同一个 id 以先出现的为准：

1. `<DSH_HOME>/skills/`（全局生成的人物）
2. `<工作区>/.dsh/skills/`、`<工作区>/skills/`（女娲默认的生成位置）
3. 配置里的 `extraRoots`
4. 插件内置的 `personas/` 默认人物库（8 个人物，只读，随包分发）
5. `huashu-nuwa` 包内 `examples/`（自带人物，只读）

「工作区」的确定方式（面板走 HTTP、拿不到会话上下文，所以要能从宿主自身推出）：
配置 `cwds` / 注册表 `settings.cwds` → 会话里学到的 cwd → `<DSH_HOME>/storages/workspace.json`
（`discoverWorkspaces: false` 可关）→ 宿主进程 `process.cwd()`（`discoverCwd: false` 可关）。

`huashu-nuwa` 本体通过 `HUASHU_NUWA_DIR` / `NUWA_SKILL_DIR` → 配置 `nuwaDir` → profile 的
`node_modules/huashu-nuwa` 定位；找不到时不报错，默认人物库照常可用，「状态」页显示「未检测到」。

## 状态语义

| 状态 | 含义 | 你该做什么 |
| --- | --- | --- |
| `ok` | 文件与画像一致 | 正常使用 |
| `updated` | `SKILL.md` 变了（指纹不同），画像可能过期 | 面板「重新提炼画像」，保留手改字段 |
| `missing` | 注册表有人物，磁盘上没有 `SKILL.md` | 恢复文件，或先归档该画像 |
| `corrupt` | 文件存在但不是人物（例如 GitHub API 残留 JSON） | 修来源，本插件不会把它当人物展示 |
| `archived` | 手动归档 | 可恢复；不进入推荐候选 |

> 判定规则：正文过短、只有一段报错 JSON、根本不是 `SKILL.md` 的，都标 `corrupt` 而不是「看起来像个人物」——
> 宁可少一个人，也不凭空编造画像。

## 数据在哪

全部写在 `<DSH_HOME>/storages/dsh-nuwa-personas/`：

- `session-personas.json`：每个会话选了谁（唯一的档）；
- `registry.json`：画像、操作日志（最近 200 条）；
- `backups/`：每次写入前的历史副本（保留 5 份）；
- `exports/`：面板导出的文件；
- `imported-skills/<id>/SKILL.md`：导入包的正文落盘处（导出包没带正文时生成降级正文）。

关键点：**插件不改你已有的 `SKILL.md`**。它只写注册表；导入时，如果导出包带正文就新写到 `imported-skills/`，
不覆盖原文件，也不改工作区里的 SKILL.md。删除默认是「从库里删除画像」，`purge: true` 才彻底移除画像记录；
两种都不动文件。每个人物有单调递增的 `revision`；导入时若本地 `revision` 更高则跳过并说明原因。

## 配置项

在 `cordis.patch.yml` 的 `config` 里改：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关；关掉后不注册工具、不注入提示词、不开面板接口 |
| `includeBundled` | `true` | 是否纳入内置 `personas/` 与女娲 `examples/` |
| `extraRoots` | `[]` | 追加的人物根目录 |
| `cwds` | `[]` | 额外工作区（每个会拼 `.dsh/skills`） |
| `discoverWorkspaces` | `true` | 是否读 `workspace.json` 发现工作区 |
| `discoverCwd` | `true` | 是否把宿主进程 `cwd` 也当成工作区 |
| `includeSystemPrompt` | `true` | 是否注入「人物库」提示词小节 |
| `order` | `24` | 「人物库目录」小节顺序 |
| `activeOrder` | `23` | 「当前人物」小节顺序 |
| `injectBody` | `compact` | 选中后注入多少正文：`full` / `compact` / `none` |
| `injectBodyChars` | `8000` | `full` 时最多注入多少字符（400–64000） |
| `maxPromptPersonas` | `12` | 提示词里最多列几个人物 |
| `cacheTtlMs` | `5000` | 扫描缓存时间 |

## HTTP 接口

前缀 `/dsh-nuwa-personas`（`basePath` 可改），仅接受回环地址请求。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/status?sessionId=` | 数据目录、注册表路径、扫描根、女娲版本、缓存年龄；带 `sessionId` 还会算出「这一句用谁」 |
| GET | `/persona?id=` | 单人物画像摘要 + 正文（截 4000 字，浮层预览用） |
| POST | `/session` | `{ id, sessionId, reason? }` 写当前会话；`id: null` = 不启用人设；`{ clear: true, sessionId }` = 恢复成没设置 |
| GET | `/list?query=&kind=&status=&tag=&limit=` | 列表（`q=` 与 `query=` 等价） |
| GET | `/detail?id=` | 单人物画像 + 使用指导 |
| GET | `/guide` | 场景对照表 |
| POST | `/recommend` | `{ question, context, topN, force, sessionId? }` |
| POST | `/save` | 新建/编辑生成人物 |
| POST | `/archive` | `{ id, archived: true/false }` |
| POST | `/delete` | `{ id, purge?: true }` |
| GET | `/export?ids=a,b` | 导出（`writeTo` 只能写 `exports/` 或工作区） |
| POST | `/import` | 导入 payload 或 `.json` 导出包 |
| POST | `/refresh` | 清缓存重新扫描 |

所有 `POST` 接口要求 `Content-Type: application/json`，并校验 `Origin`（同源或本机回环）；
浏览器跨站表单伪造的写请求会被 `403` 拒绝。

宿主（`lib/index.js`）与 HTTP 的契约由 `test/service-contract.test.mjs` 锁，面板（`lib/client.js`）渲染由 `test/client-render.test.mjs` 锁，推荐引擎由 `test/recommend.test.mjs` 锁：改任一边的接口，先改对应测试。

## 与 huashu-nuwa 的兼容性

本插件对女娲是**可选依赖**：装了就连上，没装也能自己干活。

- **只读兼容**：读的是女娲的 `SKILL.md` 与 `references/`，不要求女娲改任何东西，也不需要给它提 PR。
- **跟随女娲版本**：`status` 里同时报 `package.version` 与 `SKILL.md` 的 `metadata.version`。
- **新造人物立刻可见**：扫描带 5 秒缓存，面板「重新扫描」或 `refresh` 立即刷新。
- **人物缺失不阻塞**：没有可用人物时推荐会明确报错「没有可用人物参与推荐」，而不是硬塞一个。

## 开发与测试

```powershell
node test/run.mjs               # 90 个用例：画像提炼 / 名字解析 / 推荐引擎 / 注册表 / 扫描 / 文件锁 / 工具输出 / 会话档 / 浏览器端渲染 / 推荐节流 / 实时刷新 / 服务契约
node test/smoke.mjs             # 假 ctx 跑一遍：临时目录现造「自带 + 生成」人物，三个工具全部分支 + 系统提示词 + 路由
node scripts/live-check.mjs     # 面板场景（无会话 cwd）：靠 workspace.json 也要看见工作区人物
node scripts/output-check.mjs   # 宿主「无损 JSON」校验：undefined / NaN / 序列化往返
```

这些脚本全部在临时目录里现造人物、用临时 `DSH_HOME`，**不读也不改**你自己的注册表，clone 下来直接能跑。
（`node --test test/` 会被 Windows 沙箱的 `spawn EPERM` 拦住，所以提供了一个同进程 runner，`npm test` 已指向它。）

改代码的约定：

- **改 `lib/` 后必须重启 DSH** —— 宿主对插件模块做了 ESM 缓存，禁用/启用插件或重装 bundle 都不会重新 `import`；只改前端 `lib/client.js` 则刷新页面即可。
- **换人不需要重启** —— `/session` 只改注册表，下一轮回答立刻用新人。
- **提 PR 前**：`npm test` + `npm run check` 都要过。

## 常见问题

**重启后人物库还是旧的那几个？**
极有可能应用没完全重启（托盘退出才算），或 profile 里装的还是旧版：到「设置 → 插件」确认
`dsh-nuwa-personas` 的来源与版本，必要时在插件页重装/更新后重启。

**输入了文字但没有出现推荐弹窗？**
草稿需 ≥ 4 个字，且当前**没有人设**；已经选了人物时不会再推荐（用户的选择优先于算法）。
另外本会话**最多主动推荐两次**：连续两条消息都没选人后就不再打扰，点「人物 ▾」仍可手动换人；选过一次人计数会清零。

**推荐结果看起来像硬凑？**
看 `matched`：`false` 表示这是保底（按优先级挑的），应无视它按普通助手回答；`note` 会提示分差小/跨领域/踩边界。

**推荐总是不对？**
推荐按画像的标签、场景、特点、优势、局限加权。改 `personas/<id>/SKILL.md` 的 `description` 与 `tags:`
（或面板里编辑生成人物的画像）比调代码有效得多。

**为什么自带人物改不了？**
设计如此：自带人物只读。要定制就复制成新 id，或在工作区 `.dsh/skills/` 里建同名人物来覆盖。

**为什么没有「全局默认人物」了？**
那样会让「以为生效了、实际被别的档盖住」变成常态。现在只有会话一档：选了就是这一条会话，
换会话就是普通助手。想要固定风格，请写进 `AGENTS.md` 或预设——那是显式的、看得见的。

## 变更记录

见 [CHANGELOG.md](./CHANGELOG.md)。

## License

[MIT](./LICENSE)
