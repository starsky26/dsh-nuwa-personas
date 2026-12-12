# dsh-nuwa-personas · 女娲人物库

[![CI](https://github.com/starsky26/dsh-nuwa-personas/actions/workflows/ci.yml/badge.svg)](https://github.com/starsky26/dsh-nuwa-personas/actions/workflows/ci.yml)

一个 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）插件：**把人物装进一个能换人、能管理、能推荐的库。**

- **换人**：输入框旁一行（位置随宿主版本在输入框上/下方），点名字 → 选人 → **下一句话就换人**，不用改配置、不用重启。
- **管人**：侧栏「人物库」图标（或 设置 → 女娲人物库）打开同一块面板；女娲自带的示例人物和你生成的人物在同一个库里，每个角色有一份可编辑的画像。
- **推荐**：按你的问题挑最该出场的那位，并说清理由、置信度、备选和「这个问题踩到他的边界了」。

它**独立可用**；如果同时装了 [huashu-nuwa（女娲造人）](https://github.com/alchaincyf/nuwa-skill)，
女娲造出来的人物会自动出现在本库里——本插件只读女娲的文件，**不要求女娲改任何东西**。

三条硬规则：

- 事实只有两个来源：磁盘上的 `SKILL.md`（文件是事实）与注册表里的画像（你的编辑是事实）。
- 两者不一致时**如实标注**（`updated` / `missing` / `corrupt`），绝不猜测、绝不伪造人物。
- 自带人物**只读**：可以看、可以被推荐、可以被选中，但改不了、删不掉、也不会被导入内容覆盖。

## 六个能力一览

| 你要做的事 | 入口 |
| --- | --- |
| 换人：这一轮换个说法 | **输入框旁那一行**：点名字 → 浮层选人 → 立刻生效 |
| 看有哪些人物、搜索/筛选/看画像 | 工具 `nuwa_personas`（`action: list/detail/guide`）、侧栏「人物库」面板 |
| 新增/编辑/删除/导入/导出人物 | 工具 `nuwa_persona_manage`、面板「人物库」页的编辑区 |
| 人物画像（名称/特点/场景/优势/局限/标签/优先级） | `save` 动作或面板表单，10 个字段 |
| 按问题推荐人物（理由/置信度/备选/手动切换） | 工具 `nuwa_persona_recommend`、面板「推荐人物」页、浮层里的「不知道用谁？」 |
| 「什么场景该用谁」的指导说明 | 面板「选人指南」页、`nuwa_personas` 的 `guide`、本文档的 [GUIDE.md](./GUIDE.md) |

## 安装

**前置**：DSH `>= 0.2.0-rc.1`、Node.js `>= 22`（`package.json` 的 `engines` 里已声明，不满足时 DSH 会拒绝安装）。

### 方式 A：从仓库安装（推荐）

在 DSH 里打开 **插件** 页 → **添加插件**，填仓库地址：

```
github:starsky26/dsh-nuwa-personas
```

（地址就是 `starsky26/dsh-nuwa-personas`；如果你 fork 后改了用户名或仓库名，两边一起改。）

或者把本仓库克隆到本地，添加时指向克隆出来的**目录**（目录里要有 `package.json`）。
不同 DSH 版本的入口文案可能略有差异，认准「添加插件 / Add plugin」即可；安装后插件在**当前 profile** 生效，重启不丢。

### 方式 B：本地链接（改代码时用）

1. 在 profile 的 `package.json`（形如 `~/.dsh/profiles/<profile>/package.json`）里加依赖：

   ```json
   "dependencies": {
     "dsh-nuwa-personas": "link:/绝对路径/dsh-nuwa-personas"
   }
   ```

2. 在同一个文件的 `dsh.profile.bundles` 数组里加上 `"dsh-nuwa-personas"`。
3. 在 profile 目录执行一次安装，让链接生效（用 DSH 自带的 pnpm 脚本，不要用系统 pnpm）：

   ```powershell
   node <pnpm.mjs 路径> install
   ```

4. 重启 DSH（或让 profile 重新加载 bundle）。

### 装好之后

- 设置页多出一节「女娲人物库」，**侧栏也多出一个「人物库」图标**（点开是同一块面板）；
- 模型能看到三个 `nuwa_*` 工具；
- 系统提示词里多出「人物库」小节（`order: 24`，可用配置改）；
- 输入框旁出现换人小条。

不想用面板也可以：插件主体（工具 + 提示词）不依赖 webServer，webServer 缺失时只是没有 HTTP 面板。

### 可选：把女娲造出来的人物接进来

装了 [huashu-nuwa](https://github.com/alchaincyf/nuwa-skill) 时：

- `examples/` 里的**自带人物**会进库（只读），可以选、可以推荐；
- 女娲新造的人物（`<工作区>/skills/`、`<DSH_HOME>/skills/` 下）**5 秒内自动可见**，也可以面板「重新扫描」立刻刷新。

没装也能用：自带人物为空（面板「状态」页会写 `未检测到`），你自己 `save` 的人物照常管理。

> **别和 `dsh-persona-dafeiyu` 同时开**：它也会注入自己的「当前人物」小节。两套同时生效时，
> 模型会收到两个互相矛盾的「你现在是谁」。要换用本插件的换人体系，先在插件管理里停用 dafeiyu。

### 改完代码怎么生效

宿主对插件模块做了 ESM 缓存：**改 `lib/` 里的代码后，禁用/启用插件或重装 bundle 都不会重新 `import`**，
面板仍会跑旧逻辑。要让新代码生效，必须重启 DSH（`dsh web` / 客户端）。只改 `cordis.patch.yml` 里的配置项
（如 `cwds`、`injectBody`）则不需要重启，重新应用插件即可。改前端 `lib/client.js` 还要刷新页面。

换了人**不需要**重启：`/mutate` 只改注册表/内存，下一次渲染和下一轮回答立刻用新的人。

## 换人：输入框旁那一行

三个入口，同一个浮层，选完**立刻生效、下一句话就换人**（不用改配置、不用重启）：

1. **输入框旁的小条**（`conversation.composer.dock`，位置随宿主版本在输入框上/下方）：`● 当前人物 ▾  [全局][工作区][会话]`
2. **新会话起始页的 chip**（`conversation.hero.options`）：跟「工作目录」并排，选完落到**会话档**。
3. **浮层**（`shell.overlay`）：搜索（名字 / 标签 / 场景）、`↑↓` 选、`Enter` 确认、`Esc` 关闭，
   自带与生成分组显示，第一项永远是「不启用人设」，底部还有「不知道用谁？」按问题推荐一个。

### 三档范围（优先级从高到低）

| 档位 | 作用范围 | 存在哪 | 适合什么 |
| --- | --- | --- | --- |
| 会话 | **这一条会话** | 进程内存（重启即清） | 「这轮先让他上」，试完就走 |
| 工作区 | 这个 `cwd` 下的所有会话 | `registry.json` → `settings.workspacePersonas[cwd]` | 「这个仓库看投资用巴菲特」 |
| 全局 | 所有会话的默认 | `registry.json` → `active` | 「日常就按这个人的风格」 |

解析规则只有一条，界面和提示词用的是**同一个函数**（`lib/scope.js`），所以不会出现
「界面显示 A、实际注入 B」：

- 会话档有值就赢；否则工作区档；否则全局档；三档都没有 = 不启用人设。
- **「不启用人设」是终止符，不是清空**：写进去的是 `{ id: null }`，它挡住后面的档位，不会回落。
  （否则用户点了「不启用」，却看见工作区档的人还在答，那是最伤的体验。）
- **清档是另一件事**（`/mutate` 带 `clear: true`）：把这一档恢复成「没设置过」，于是会正常回落。
  小条上点「全局/工作区」把当前人物往上挪时，会顺手清掉更窄的档——否则窄档一直盖住宽档，
  用户只看见高亮没变、以为按钮坏了。
- 某一档指的人被归档/删了：**临时跳过这一档往下一档找**，并在小条上说明「这一档不可用，已临时回落」；
  注册表**不改写**——文件修好后你原来的选择还在。

### 提示词怎么跟着变

选中人物后，插件会多注入一节「当前人物」（`injectBody` 控制注入多少）：

- 默认 `compact`：指令 + 画像摘要（特点/适用场景/优势/局限），省 token 也够用；
- `full`：再加 `SKILL.md` 正文（截断到 `injectBodyChars`），适合要求严格复刻语气的场合；
- `none`：只告诉模型「这一轮是谁」，正文靠模型自己用 `skill` 加载。

这一节还会明确写「不许再调用 `nuwa_persona_recommend` 判断该用谁」——用户点了谁就是谁，
模型不该再猜一遍。

## 快速上手

```
nuwa_personas          { "action": "list", "query": "投资" }
nuwa_personas          { "action": "detail", "id": "buffett-perspective" }
nuwa_persona_recommend { "question": "这周做短线交易能赚吗？", "context": "个人账户，10 万" }
nuwa_persona_manage    { "action": "save", "id": "my-advisor", "displayName": "老陈",
                         "tags": "投资,风控", "limits": "短线交易,杠杆", "priority": 70 }
nuwa_persona_manage    { "action": "switch", "id": "my-advisor", "reason": "用户点名要老陈" }
```

`nuwa_persona_recommend` 的结果长这样（字段固定，便于核对）：

```jsonc
{
  "mode": "auto",                 // auto=打分 / fallback=没命中按优先级兜底 / forced=手动指定
  "best": {
    "id": "buffett-perspective",
    "confidence": 0.62, "confidenceLabel": "中",
    "reasons": ["标签命中：投资、商业", "场景命中：长期持有好生意"],
    "risks":   [{ "limit": "短线交易", "risk": "问题落在这个人物的边界上：短线交易" }]
  },
  "confidence": 0.62,
  "alternatives": [{ "id": "tim-perspective", "gap": 2.4, "why": "标签命中：内容" }],
  "crossDomain": [],
  "note": "注意：问题碰到了该人物的边界说明，回答时要主动交底。"
}
```

## 人物从哪里来

「工作区」是这么确定的（面板走 HTTP、拿不到会话上下文，所以要能从宿主自身推出工作区）：

- 配置 `cwds` / 注册表里记的 `settings.cwds`
- 会话里学到的 cwd（工具调用、系统提示词渲染时顺手记下）
- `<DSH_HOME>/storages/workspace.json` 里登记过的工作区（默认开启，`discoverWorkspaces: false` 可关）
- 宿主进程的 `process.cwd()`（默认开启，`discoverCwd: false` 可关）

然后按顺序扫描这些根，同一个 id 以先出现的为准：

1. `<DSH_HOME>/skills/`（全局生成的人物）
2. `<工作区>/.dsh/skills/`、`<工作区>/skills/`（女娲默认的生成位置）
3. 配置里的 `extraRoots`
4. `huashu-nuwa` 包内 `examples/`（自带人物，只读）

`huashu-nuwa` 本体通过以下顺序定位：环境变量 `HUASHU_NUWA_DIR` / `NUWA_SKILL_DIR` →
配置 `nuwaDir` → profile 的 `node_modules/huashu-nuwa`。找不到时不会报错，只是「自带人物」为空，
面板「状态」页会显示 `未检测到`。想确认「不依赖会话 cwd 也能发现工作区人物」，跑
`node scripts/live-check.mjs`。

## 状态语义（重要）

| 状态 | 含义 | 你该做什么 |
| --- | --- | --- |
| `ok` | 文件与画像一致 | 正常使用 |
| `updated` | `SKILL.md` 变了（指纹不同），画像可能过期 | 面板里「重新提炼画像」，保留你手改过的字段 |
| `missing` | 注册表里有人物，但磁盘上找不到 `SKILL.md` | 恢复文件，或先归档该画像 |
| `corrupt` | 文件存在但不是人物（例如 GitHub API 残留 JSON） | 修来源，本插件不会把它当人物展示 |
| `archived` | 手动归档 | 可恢复；不进入推荐候选 |

> 判定规则：正文过短、只有一段报错 JSON、或者根本不是 `SKILL.md` 的，都会标 `corrupt` 而不是
> 「看起来像个人物」——宁可少一个人，也不凭空编造画像。

## 数据与可追溯

全部写在 `<DSH_HOME>/storages/dsh-nuwa-personas/`：

- `registry.json`：画像、当前人物、操作日志（最近 200 条，含 create/update/archive/restore/purge/switch/import/export）
- `backups/`：每次写入前的历史副本（保留 5 份）
- `exports/`：面板导出的文件

关键点：**插件只写注册表，从不改你的 `SKILL.md`**。删除默认是「从库里删除画像」，`purge=true` 才是彻底移除画像记录；两种都不动文件。
每个人物有单调递增的 `revision`，编辑、导入都会留痕；导入时若本地 `revision` 更高，会跳过并说明原因（不会用旧数据盖掉新数据）。

导出的 payload 形如：

```json
{ "schema": "dsh-nuwa-personas/export@1", "generator": {...}, "personas": [{ "id": "...", "profile": {...}, "revision": 3 }] }
```

## 配置项

在 `cordis.patch.yml` 的 `config` 里改，或 profile 里的 bundle 配置：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关；关掉后不注册工具、不注入提示词、不开面板接口 |
| `includeBundled` | `true` | 是否把女娲自带人物纳入库 |
| `extraRoots` | `[]` | 追加的人物根目录 |
| `cwds` | `[]` | 额外工作区（每个会拼 `.dsh/skills`） |
| `discoverWorkspaces` | `true` | 是否读 `<DSH_HOME>/storages/workspace.json` 发现工作区 |
| `discoverCwd` | `true` | 是否把宿主进程 `cwd` 也当成工作区扫描 |
| `includeSystemPrompt` | `true` | 是否注入「人物库」提示词小节 |
| `order` | `24` | 「人物库目录」提示词小节顺序 |
| `activeOrder` | `23` | 「当前人物」提示词小节顺序（默认压在目录小节前面） |
| `injectBody` | `compact` | 选中人物后注入多少正文：`full` / `compact` / `none`（大小写不敏感） |
| `injectBodyChars` | `8000` | `full` 时正文最多注入多少字符（夹在 400–64000） |
| `maxPromptPersonas` | `12` | 提示词里最多列几个人物 |
| `cacheTtlMs` | `5000` | 扫描缓存时间 |

## HTTP 接口（面板用，也可自己 curl）

前缀 `/dsh-nuwa-personas`（配置 `basePath` 可改）。仅接受回环地址请求。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/status?sessionId=&cwd=` | 数据目录、注册表路径、扫描根、女娲版本、缓存年龄；**带上 `sessionId/cwd` 还会算出「这一句到底用谁」**（`mode` / `effective` / `tiers` / `sessionOff`） |
| GET | `/persona?id=` | 单个人物的画像摘要 + 正文（截 4000 字，浮层预览用） |
| POST | `/mutate` | `{ scope, id, sessionId?, cwd?, reason? }` 改某一档的选择；`id: null` = 这一档「不启用人设」（终止符）；`{ scope, clear: true, sessionId?, cwd? }` = 把这一档恢复成没设置（会回落） |
| GET | `/list?query=&kind=&status=&tag=&limit=` | 列表（`q=` 与 `query=` 等价；`kind/status/tag` 传 `all`、`any`、`*` 或空串 = 不筛选） |
| GET | `/detail?id=` | 单人物画像 + 使用指导 |
| GET | `/guide` | 场景对照表 |
| POST | `/recommend` | `{ question, context, topN, force }` |
| POST | `/save` | 新建/编辑生成人物 |
| POST | `/active` | 切换当前人物 |
| POST | `/archive` | `{ id, archived: true/false }` 归档或恢复 |
| POST | `/delete` | `{ id, purge?: true }` |
| GET | `/export?ids=a,b` | 导出 |
| POST | `/import` | 导入 payload |
| POST | `/refresh` | 清缓存重新扫描 |

面板（`lib/client.js`）与宿主（`lib/index.js`）之间的字段约定由 `test/panel-contract.test.mjs` 锁住：
「全部来源 / 全部状态」必须是 `all` 且宿主认它，`/status` 的 `nuwa` 必须同时给 `installed/path/examplesCount`
（面板读这三个）与 `found/root/examples`（工具输出读这些）。改任一边的字段名，先改测试。

## 测试

```powershell
node test/run.mjs               # 43 个用例：画像提炼 / 名字解析 / 推荐引擎 / 注册表 / 扫描 / 工具输出 / 三档范围 / 浏览器端渲染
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
- **跟随女娲版本**：`status` 里同时报 `package.version` 与 `SKILL.md` 的 `metadata.version`，便于对齐。
- **女娲新造人物立刻可见**：扫描带 5 秒缓存，面板「重新扫描」或 `refresh` 可立即刷新。
- **人物缺失不阻塞**：没有可用人物时推荐会明确报错「没有可用人物参与推荐」，而不是硬塞一个。

开发时如果本机同时改了女娲和本插件，直接重启 DSH 再看，别指望热重载（原因见上文「改完代码怎么生效」）。

## License

[MIT](./LICENSE)
