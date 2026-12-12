# 更新记录

## 1.4.0

**只剩一档：会话**

- 删掉「全局 / 工作区 / 会话」三档选择。人物只写在当前会话（`session-personas.json`），
  换会话就是没人设——不再存在「我设了全局、结果被会话档盖住」这类看不见的优先级。
- 注册表升到 schema v3：`active`（全局档）与 `settings.workspacePersonas`（工作区档）在迁移时被丢弃，
  丢弃项记进 `migrationDropped`，不静默消失。
- 新会话默认没有人设；**推荐卡片显示在原来三档选择的位置**，空会话打第一个字就出现，单击即选用。

**不生效就报错**

- 所有拿不到 `sessionId` 的入口一律明确报错：起始页 chip 显示「发出第一条消息后才能选」，
  HTTP 缺 `sessionId` 返回 `ok:false`，`status` 缺 `sessionId` 返回 `noSession: true` / `mode: 'no-session'`。
- 写入未知 id、写盘失败、清档缺 `sessionId`，全部返回可读错误；写盘失败会把内存改动回滚，避免「界面选上了、重启又没了」。
- `nuwa_persona_manage` 的 `switch` 改为写当前会话，从工具调用的 context 取 `sessionId`，取不到直接报错；
  `recommend` 的 `apply: true` 同理（请求体带 `sessionId`，或从界面发起）。

**接口**

- 删除 `POST /mutate` 与 `POST /active`，新增 `POST /session`：`{ id, sessionId }` 写会话，
  `id: null` = 不启用人设，`{ clear: true, sessionId }` = 恢复成没设置。
- `GET /status` 不再需要 `cwd`。

**移除**

- 设置页「设为当前人物」与推荐卡片的「用这个人」按钮：它们在没有会话上下文的面板里无法生效，
  改成说明文字，指向输入框上方的小条。

**文档与脚本**

- README 重写：定位、30 秒上手、安装、用法、单档语义、它不做什么、接口表、FAQ；版本流水账移回本文件。
- `scripts/scoped-e2e.mjs` → `scripts/session-e2e.mjs`（旧路径保留转发）；`npm run e2e` 指向新脚本。
- 测试 68 例全绿。

## 1.3.0

**聊天框推荐与会话保持（1.3.0）**

- 推荐卡片挂到聊天输入框上方（`conversation.input.overlay`）：草稿 ≥ 4 字自动推荐，显示名字/置信度/简介/理由；
  **单击卡片 = 直接选用**（不再要求先进浮层）。小条上的 `✨` 推荐卡同样单击即选用。
- 会话档落盘到 `session-personas.json`：刷新页面、重启 DSH 后同一 `sessionId` 仍保持该人物，
  直到手动换人或选「不启用人设」；超过 500 条按写入时间淘汰。
- 设置页与侧栏两个入口共用一条模块级同步总线：列表、选中人物、操作提示实时同步，改完一边另一边立即刷新。

**正确性与数据安全**

- 修复 `/archive`、`/delete` 调用了不存在的 `service.archive` / `service.remove`（面板 500）；HTTP 由服务方法映射路由，契约测试锁住。
- 修复面板 `save` 只传部分字段会清空其余画像：改为局部合并，只改传入字段。
- 修复导出包只有元数据、导入又把对象 `JSON.parse` 成 `[object Object]`：导出带 `SKILL.md` 正文，导入接受 `file` 参数、真正解析磁盘文件。
- `export.writeTo` 收敛到 DSH 数据目录与已知工作区；`import` 只接受 `.json` 导出包，避免把任意 `.md` 写进人物库。
- 注册表写入失败不再假成功（`save` 返回 `ok:false`），JSON 损坏会备份到 `.broken-<时间戳>` 后自愈。

**推荐**

- 低于匹配线返回 `ok:false` + `matched:false`，不再兜底硬凑人物；重匹配只用「原始问题 + 主题上下文」，不叠加 `ctx`。
- 置信度拆分「命中强度 / 与第二名的差距」，只有存在第二个达标候选时给高置信度；单人候选封顶 0.55。
- 匹配词加 `phraseWeight`：多字短语命中加成，避免「完全无关的问题」被 `完全`、`问题` 这类常见片段拉高。

**并发 / 性能 / 面板**

- 注册表写入加跨进程文件锁 `registry.json.lock`（陈旧锁自动清理、5s 超时、自动回写用非阻塞锁）。
- 注册表 schema v2（`version`/`migratedFrom`），工作区档按 cwd 去重并最多保留 100 条。
- 人物扫描加 mtime/size 缓存（上限 256，刷新清缓存），大人物库面板打开更快。
- 面板：搜索 250ms 防抖 + 取消过期请求；浮层新增「新建人物」（`save.allowCreate` 自动生成 `imported-skills/SKILL.md`）；
  列表/分区/浮层补键盘与 ARIA。
- CI 增加 Windows Node 22，测试从 45 增至 70（新增存储层 7 例 + HTTP/导入导出契约 + 会话档持久化 + 聊天推荐浮层）。

## 1.2.0

**默认人物库**

- 随包内置 8 个默认人物（`personas/`）：大肥鱼、马斯克、乔布斯、芒格、费曼、张雪峰、纳瓦尔、罗翔，
  与 huashu-nuwa 的 `examples/` 同格式，只读、可被推荐、可被选中，未装女娲也能用。
- 新增 `readBundledLibrary()`：从插件自身目录读取 `personas/`，与女娲示例合并（同 id 内置优先）。

**推荐体验**

- 默认对话**不预设人物**：新会话起始为「未选人物」，不再自动挑人。
- 输入框草稿 ≥ 4 个字且无人设时，500ms 防抖后自动调用推荐，小条亮出 `✨ 推荐：X`，点击打开浮层。
- 浮层新增推荐区（位于搜索框与列表之间）：命中 → 「✨ 推荐：X」+ 两条理由 + 「用 X 回答」+ 至多两个备选；
  未命中 → 第一行固定文案「暂时人物库中没有符合的人物推荐」；无草稿 → 提示先写一句问题。
- `/recommend` 结果新增 `matched` 与 `noneReason`：`true` 才是真命中，`false` 为兜底、`forced` 为手动指定，
  客户端据此区分展示，不再把兜底伪装成推荐。
- 词库新增「陪伴」领域（闲聊/陪伴/心情/情绪/累/难过等），大肥鱼能被「想找人聊聊」类问题命中。

**提示词**

- 选中人物但正文未注入时，提示模型可直接用 `Read` 读取该人物 `SKILL.md` 的绝对路径，避免技能未注册时无处可读。

**其它**

- `test/tools-output.test.mjs` 改为按 id 断言内置人物状态，避免内置库与损坏示例混淆。
- 新增扫描测试（内置 8 人物全部 `ok`，正文超过 200 字）与推荐测试（`matched` 三态）。
- 文档：README 重写（人物一览、自动推荐、FAQ、贡献指引），新增本更新记录；`GUIDE.md` 补充「默认不预设人物」说明。

## 1.1.1

- 侧栏新增「人物库」入口，面板与设置页共用同一块界面。
- 修复面板顶部计数与列表不一致（`kind=all` / `q=` 与 `query=` 的约定不符），并加契约测试锁住字段。

## 1.1.0

- 初版：`nuwa_personas` / `nuwa_persona_recommend` / `nuwa_persona_manage` 三个工具。
- 输入框旁换人小条（`conversation.composer.dock`）与会话起始页 chip（`conversation.hero.options`）。
- 三档范围（会话 / 工作区 / 全局）、「不启用人设」终止符、清档回落。
- 注册表、画像自动提炼、状态语义（`ok` / `updated` / `missing` / `corrupt` / `archived`）、导入导出与操作日志。