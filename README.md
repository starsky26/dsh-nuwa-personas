# dsh-nuwa-personas · 女娲人物库

[![CI](https://github.com/starsky26/dsh-nuwa-personas/actions/workflows/ci.yml/badge.svg)](https://github.com/starsky26/dsh-nuwa-personas/actions/workflows/ci.yml)

一个 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）插件：**把人物装进一个能换人、能管理、能推荐的库。**

- **默认不设人物**：新会话就是普通助手，不替你选、不往提示词里塞人设。
- **打字就推荐**：输入框草稿 ≥ 4 个字且当前无人设时，输入框上方浮出推荐卡片（名字、置信度、理由、简介）；
  **单击卡片就直接选用**，下一句话按这个人物回答。
- **选了就一直用**：推荐/浮层/小条选中的都是**会话档**，刷新页面、重启 DSH 后仍在这个会话里保持，直到你手动换人。
- **没有合适的人就直说**：浮层第一行会写「暂时人物库中没有符合的人物推荐」，绝不硬凑一个人物来演。
- **设置页与侧栏同步**：两处是同一块面板的两个入口，列表、选中人物、提示信息实时同步，不会一边改完另一边还是旧数据。
- **8 个开箱即用**：大肥鱼、马斯克、乔布斯、芒格、费曼、张雪峰、纳瓦尔、罗翔，随包分发、只读、无需联网。
- **换人立刻生效**：输入框旁一行，点名字 → 选人 → **下一句话就换人**，不改配置、不重启。
- **只读不改你的文件**：插件只写自己的注册表，绝不改 `SKILL.md`；自带人物只读，改不了、删不掉。

它**独立可用**；装了 [huashu-nuwa（女娲造人）](https://github.com/alchaincyf/nuwa-skill) 的话，女娲造出来的人物会自动进库——
两套东西不需要彼此改一行代码。

## 30 秒上手

1. 装上插件、重启 DSH（见[安装](#安装)）。
2. 直接提问，例如「今天被老板骂了，想找人聊聊」→ 输入框上方浮出推荐卡片，**单击卡片**就用它回答。
3. 不想用它？点「人物 ▾」打开浮层，第一行是推荐卡片，往下可以搜名字/标签/场景，或选第一项「不启用人设」。

## v1.3.0 多了什么

- **推荐卡片挂到聊天框**：输入框上方浮出「✨ 这位人物可能合适」卡片，展示名字、置信度、简介与理由；**单击即选用**。
- **选了就一直用**：推荐卡片、输入框小条、浮层选中的都是会话档，写进 `session-personas.json`，刷新/重启 DSH 后仍保持，直到手动换人。
- **设置页/侧栏同步**：两处面板共用一条同步总线，列表、选中人物、操作提示实时一致。
- **测试 70 例**：新增会话档持久化、聊天推荐浮层渲染、设置页同步相关回归。

## v1.2.0 多了什么

- **内置 8 个人物**（`personas/`）：从公开材料提炼的思维模型，与 huashu-nuwa 的 `examples/` 同格式，只读。
- **默认对话没有人设**，从「替用户选人」改为「按输入现场推荐」。
- **浮层推荐区**：打开浮层自动推荐，命中给「用 X 回答」按钮 + 备选；未命中第一行明确写「暂时人物库中没有符合的人物推荐」。
- **推荐结果可核对**：`/recommend` 新增 `matched` 字段区分「真命中 / 兜底 / 手动指定」，客户端不再把兜底伪装成命中。
- **提示词补了读取路径**：未注入正文时，会告诉模型可直接用 `Read` 读取该人物 `SKILL.md` 的绝对路径。

完整变更见 [CHANGELOG.md](./CHANGELOG.md)。

## 未发布更新（下一版）

- **推荐不再「兜底硬凑」**：低于匹配线返回 `ok:false` + `matched:false`，客户端第一行明确说「暂时人物库中没有符合的人物推荐」；匹配阈值按「原始问题 + 主题上下文」计算，重新匹配时不会被上下文越拉越松。
- **置信度可解释**：区分「命中强度」和「与第二名的差距」，只有出现第二个达到匹配线的候选才会给高置信度，单人候选封顶 `0.55`。
- **import/export 闭环**：导出包带 `SKILL.md` 正文；导入支持 `file` 参数与 `.json` 文件；只有画像没有正文时生成降级 `SKILL.md`，人物不会静默消失。
- **save 是局部更新**：只改传入字段，不再清空其余画像；面板新建人物走 `allowCreate`，自动落一份 `imported-skills/SKILL.md`。
- **写入有跨进程文件锁**（`registry.json.lock`），注册表升到 schema v2、记录迁移来源；工作区档最多保留最近 100 条，不再无限膨胀。
- **扫描有缓存**：同一 `SKILL.md` 在 mtime/size 不变时复用正文，刷新会清缓存；大人物库面板打开更快。
- **面板体验**：搜索 250ms 防抖 + 取消过期请求；新增「新建人物」表单；列表/分区/浮层补了键盘与 ARIA 支持。
- **CI 覆盖 Windows**（Node 22/24 Ubuntu + Node 22 Windows），新增 7 个存储层用例（迁移/上限/锁/缓存/落盘）。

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

人物是**思维模型，不是本人**：不冒充他们发言，不编造原话、数据或未公开信息，文末都写了「来源与边界」。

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

### 改完代码怎么生效

宿主对插件模块做了 ESM 缓存：**改 `lib/` 后，禁用/启用插件或重装 bundle 都不会重新 `import`**，必须重启 DSH。
只改 `cordis.patch.yml` 的配置项则不需要重启，重新应用插件即可；改前端 `lib/client.js` 还要刷新页面。
换了人**不需要**重启：`/mutate` 只改注册表/内存，下一轮回答立刻用新人。

## 换人：输入框旁那一行

三个入口，同一个浮层，选完**立刻生效**：

1. **输入框旁的小条**（`conversation.composer.dock`，位置随宿主版本在输入框上/下方）：`● 当前人物 ▾  [全局][工作区][会话]`。
2. **新会话起始页的 chip**（`conversation.hero.options`）：跟「工作目录」并排，选完落到**会话档**。
3. **浮层**（`shell.overlay`）：搜索（名字/标签/场景）、`↑↓` 选、`Enter` 确认、`Esc` 关闭；
   第一行是**按当前输入自动推荐**的推荐区，列表第一项永远是「不启用人设」，底部还有「不知道用谁？」手动推荐。
4. **新建人物**：浮层工具栏的「新建人物」可以直接填 id / 显示名 / 画像，保存后自动生成
   `imported-skills/<id>/SKILL.md` 并进入列表，不需要先去女娲造一个文件。

## 自动推荐（默认对话没有人设）

默认不说话、也不替你选人：新会话一开始是「未选人物」，只按你的输入现场推荐。

- **打完字自动推荐**：草稿 ≥ 4 个字且当前无人设时，停顿 600ms 自动问一次 `recommend`，
  命中就在**输入框上方浮出推荐卡片**（也同步在小条上亮 `✨` 卡片）；**单击推荐人物 = 直接选用**，写入会话档。
- **打开浮层自动再来一次**：有草稿时，浮层第一行自动展示推荐结果——
  命中 → 「✨ 推荐：X」+ 两条理由 + 「用 X 回答」按钮 + 至多两个备选；
  **没命中 → 第一行明确写「暂时人物库中没有符合的人物推荐」**，不做兜底硬凑，列表照常可手选；
  没有草稿 → 提示「先写一句这次要回答的问题」。
- **选了就保持**：推荐卡片/小条/浮层写进的都是会话档（`session-personas.json`），刷新或重启后仍生效，
  直到手动换人或选「不启用人设」。
- **手动兜底**：浮层底部「不知道用谁？」仍可贴一段问题手动推荐。

推荐结果里 `matched` 是判断依据：`true` 才是真命中；`false` 且 `ok:true` 表示只有弱命中（best 仅供参考）；
全部关键词都没命中时直接返回 `ok:false`，不再按优先级硬推一个人。`forced` 是用户手动指定。
`note` 会把「分差小 / 跨领域 / 踩边界 / 单人候选」说成人话，回答前先读它。

置信度不是「优先级」：`priority` 只在同分排序时做 tie-break，不参与匹配分；
而且只有出现第二个达到匹配线的候选时才会给高置信度，单人候选封顶 `0.55`。

## 三档范围（优先级从高到低）

| 档位 | 作用范围 | 存在哪 | 适合什么 |
| --- | --- | --- | --- |
| 会话 | **这一条会话** | `session-personas.json`（重启/刷新后仍在） | 「这轮先让他上」，选一次就一直用 |
| 工作区 | 这个 `cwd` 下的所有会话 | `registry.json` → `settings.workspacePersonas[cwd]` | 「这个仓库看投资用巴菲特」 |
| 全局 | 所有会话的默认 | `registry.json` → `active` | 「日常就按这个人的风格」 |

解析规则只有一条，界面和提示词用同一个函数（`lib/scope.js`）：会话档 > 工作区档 > 全局档，三档都没有 = 不启用人设。

- **「不启用人设」是终止符，不是清空**：写的是 `{ id: null }`，挡住后面的档位，不会回落。
- **清档是另一件事**（`/mutate` 带 `clear: true`）：恢复成「没设置过」，于是正常回落。
- 某一档指的人被归档/删了：临时跳过这一档往下一档找，并在小条上说明；注册表不改写。

## 提示词怎么跟着变

选中人物后，插件多注入一节「当前人物」（`injectBody` 控制注入多少）：

- 默认 `compact`：指令 + 画像摘要（特点/适用场景/优势/局限），省 token；
- `full`：再加 `SKILL.md` 正文（截断到 `injectBodyChars`）；
- `none`：只告诉模型「这一轮是谁」，正文靠模型用 `skill` / `Read` 自己加载。

这一节还会明确写「不许再调用 `nuwa_persona_recommend` 判断该用谁」——用户点了谁就是谁。

## 快速上手（工具调用）

```
nuwa_personas          { "action": "list", "query": "投资" }
nuwa_personas          { "action": "detail", "id": "charlie-munger-perspective" }
nuwa_persona_recommend { "question": "这周做短线交易能赚吗？", "context": "个人账户，10 万" }
nuwa_persona_manage    { "action": "save", "id": "my-advisor", "displayName": "老陈",
                         "tags": "投资,风控", "limits": "短线交易,杠杆", "priority": 70 }
nuwa_persona_manage    { "action": "switch", "id": "my-advisor", "reason": "用户点名要老陈" }
```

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
想确认「不依赖会话 cwd 也能发现工作区人物」，跑 `node scripts/live-check.mjs`。

## 状态语义（重要）

| 状态 | 含义 | 你该做什么 |
| --- | --- | --- |
| `ok` | 文件与画像一致 | 正常使用 |
| `updated` | `SKILL.md` 变了（指纹不同），画像可能过期 | 面板「重新提炼画像」，保留手改字段 |
| `missing` | 注册表有人物，磁盘上没有 `SKILL.md` | 恢复文件，或先归档该画像 |
| `corrupt` | 文件存在但不是人物（例如 GitHub API 残留 JSON） | 修来源，本插件不会把它当人物展示 |
| `archived` | 手动归档 | 可恢复；不进入推荐候选 |

> 判定规则：正文过短、只有一段报错 JSON、根本不是 `SKILL.md` 的，都标 `corrupt` 而不是「看起来像个人物」——
> 宁可少一个人，也不凭空编造画像。

## 数据与可追溯

全部写在 `<DSH_HOME>/storages/dsh-nuwa-personas/`：

- `registry.json`：画像、当前人物、操作日志（最近 200 条）；
- `backups/`：每次写入前的历史副本（保留 5 份）；
- `exports/`：面板导出的文件；
- `imported-skills/<id>/SKILL.md`：导入包的正文落盘处（导出包没带正文时生成降级正文）。

关键点：**插件不改你已有的 `SKILL.md`**。它只写注册表；导入时，如果导出包带正文就新写到 `imported-skills/`，
不覆盖原文件，也不改工作区里的 SKILL.md。删除默认是「从库里删除画像」，`purge: true` 才彻底移除画像记录；
两种都不动文件。每个人物有单调递增的 `revision`；导入时若本地 `revision` 更高则跳过并说明原因。

导入的可用性：带 `skill.text` 的人物写入后可立即选用；只有画像的会生成带「降级正文」标记的 SKILL.md，
并在 `warnings` 里提示补写，避免「导入成功但人物静默消失」。`import` 的 `file` 只接受 `.json`，
`export` 的 `writeTo` 只允许落在插件自己的 `exports/` 目录或配置的工作区内。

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

## HTTP 接口（面板用，也可自己 curl）

前缀 `/dsh-nuwa-personas`（`basePath` 可改），仅接受回环地址请求。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/status?sessionId=&cwd=` | 数据目录、注册表路径、扫描根、女娲版本、缓存年龄；带 `sessionId/cwd` 还会算出「这一句用谁」 |
| GET | `/persona?id=` | 单人物画像摘要 + 正文（截 4000 字，浮层预览用） |
| POST | `/mutate` | `{ scope, id, sessionId?, cwd?, reason? }` 改某一档；`id: null` = 不启用人设；`{ scope, clear: true }` = 恢复成没设置 |
| GET | `/list?query=&kind=&status=&tag=&limit=` | 列表（`q=` 与 `query=` 等价） |
| GET | `/detail?id=` | 单人物画像 + 使用指导 |
| GET | `/guide` | 场景对照表 |
| POST | `/recommend` | `{ question, context, topN, force }` |
| POST | `/save` | 新建/编辑生成人物 |
| POST | `/active` | 切换当前人物 |
| POST | `/archive` | `{ id, archived: true/false }` |
| POST | `/delete` | `{ id, purge?: true }` |
| GET | `/export?ids=a,b` | 导出（`writeTo` 只能写 `exports/` 或工作区） |
| POST | `/import` | 导入 payload 或 `.json` 导出包 |
| POST | `/refresh` | 清缓存重新扫描 |

所有 `POST` 接口要求 `Content-Type: application/json`，并校验 `Origin`（同源或本机回环）；
浏览器跨站表单伪造的写请求会被 `403` 拒绝。

面板（`lib/client.js`）与宿主（`lib/index.js`）的字段约定由 `test/panel-contract.test.mjs` 锁住：改任一边的字段名，先改测试。

## 测试

```powershell
node test/run.mjs               # 70 个用例：画像提炼 / 名字解析 / 推荐引擎 / 注册表 / 扫描 / 文件锁 / 工具输出 / 三档范围 / 浏览器端渲染 / 服务契约
node test/smoke.mjs             # 假 ctx 跑一遍：临时目录现造「自带 + 生成」人物，三个工具全部分支 + 系统提示词 + 路由
node scripts/scoped-e2e.mjs     # 三档优先级 + 终止符 + 清档回落 + 缺 sessionId 拒绝 + 提示词注入
node scripts/live-check.mjs     # 面板场景（无会话 cwd）：靠 workspace.json 也要看见工作区人物
node scripts/output-check.mjs   # 宿主「无损 JSON」校验：undefined / NaN / 序列化往返
```

这些脚本全部在临时目录里现造人物、用临时 `DSH_HOME`，**不读也不改**你自己的注册表，clone 下来直接能跑。
（`node --test test/` 会被 Windows 沙箱的 `spawn EPERM` 拦住，所以提供了一个同进程 runner，`npm test` 已指向它。）

## 与 huashu-nuwa 的兼容性

本插件对女娲是**可选依赖**：装了就连上，没装也能自己干活。

- **只读兼容**：读的是女娲的 `SKILL.md` 与 `references/`，不要求女娲改任何东西，也不需要给它提 PR。
- **跟随女娲版本**：`status` 里同时报 `package.version` 与 `SKILL.md` 的 `metadata.version`。
- **新造人物立刻可见**：扫描带 5 秒缓存，面板「重新扫描」或 `refresh` 立即刷新。
- **人物缺失不阻塞**：没有可用人物时推荐会明确报错「没有可用人物参与推荐」，而不是硬塞一个。

## 常见问题

**重启后人物库还是旧的那几个？**
极有可能应用没完全重启（托盘退出才算），或 profile 里装的还是旧版：到「设置 → 插件」确认
`dsh-nuwa-personas` 的来源与版本（本版本为 `1.3.0`），必要时在插件页重装/更新后重启。

**输入了文字但没有出现「✨ 推荐」？**
草稿需 ≥ 4 个字，且当前**没有人设**；已经选了人物时不会再推荐（用户的选择优先于算法）。

**推荐结果看起来像硬凑？**
看 `matched`：`false` 表示这是兜底（按优先级挑的），应无视它按普通助手回答；`note` 会提示分差小/跨领域/踩边界。

**推荐总是不对？**
推荐按画像的标签、场景、特点、优势、局限加权。改 `personas/<id>/SKILL.md` 的 `description` 与 `tags:`
（或面板里编辑生成人物的画像）比调代码有效得多。

**为什么自带人物改不了？**
设计如此：自带人物只读。要定制就复制成新 id，或在工作区 `.dsh/skills/` 里建同名人物来覆盖。

## 参与贡献

- 新增默认人物：在 `personas/<id>/SKILL.md` 按现有格式写（frontmatter 的 `name` / `description` / `tags`，
  正文写「适用场景 / 核心打法 / 招式 / 边界与来源」），再跑 `node test/run.mjs`。
- 改代码：`npm test` + `npm run check` 通过再提交；`lib/` 的改动要重启 DSH 才能看到效果。

## License

[MIT](./LICENSE)
