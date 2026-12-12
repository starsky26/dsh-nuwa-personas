# dsh-nuwa-personas 代码与发布审查（v1.2.0）

- 审查日期：2026-12-12
- 审查对象：`dsh-nuwa-personas` v1.2.0（HEAD `46a2daa`），含 GitHub 仓库 https://github.com/starsky26/dsh-nuwa-personas 的发布内容
- 验证方式：通读 12 个 `lib` 模块与全部测试/文档；`npm test` 45 个用例全过；用假 ctx + 临时 `DSH_HOME` 跑 service 探针；用临时 `webServer` 打 HTTP 路由；对推荐引擎做单/双人库对照实验；查 GitHub API、npm registry 与 CI 记录。
- 结论：核心设计（唯一人选解析入口、注册表事实、三档范围）是好的；问题集中在**接口名漂移、局部更新语义、迁移链路、失败反馈**四类，其中 7 项属于“会直接报错或静默丢数据”，建议先止血。

> 优先级说明：P0 = 直接报错/丢数据；P1 = 功能静默失败或安全风险；P2 = 推荐质量；P3 = 架构/性能/存储；P4 = 交互；P5 = 文档与发布。

---

## P0：直接报错 / 静默丢数据

1. **面板的“归档 / 删除”接口必然 500**
   - 位置：`lib/http.js:80-81`
   - 现象：路由调用 `service.remove` / `service.archive`，服务实际导出的是 `removePersona` / `setArchived`；实测 `POST /archive`、`POST /delete` 均返回 `500 xxx is not a function`。
   - 影响：README 的 HTTP 表承诺了不存在的功能，面板删除/归档按钮完全不可用。
   - 修复：路由改调正确方法，并补 HTTP 契约测试。

2. **`save` 的“局部更新”会清空未传字段**
   - 位置：`lib/index.js:649`（`profileFromArgs`）
   - 现象：函数永远返回完整画像（空数组、空串、priority=50），注册表 `merge` 把这些当成显式输入。实测只传 `{id, displayName}` 后 summary 变空、tags/traits 清空、priority 重置为 50。
   - 影响：工具调用按“只传改动字段”的直觉使用时会稳定丢数据。
   - 修复：只合并显式提供的键（`hasOwnProperty`），显式传空值仍可清空；面板的全量提交保持不变。

3. **导出永远不包含 SKILL.md 正文**
   - 位置：`lib/index.js:746`
   - 现象：`readTextFile` 返回 `{ok,text,bytes}` 对象，`exportPayload` 只接受字符串（`typeof text === 'string'`），所以 `includeSkillText:true` 静默失效（实测 `hasSkillText:false`）。
   - 附带：导出里的 `generator.version` 硬编码为 `"1.0.0"`（`lib/index.js:751`），与包版本 1.2.0 不一致。
   - 修复：取 `.text`；生成器版本从 `package.json` 单点读取。

4. **从文件导入永远失败**
   - 位置：`lib/index.js:782`
   - 现象：`JSON.parse(readTextFile(path))` 把对象直接传给 `JSON.parse`，实测报 `"[object Object]" is not valid JSON`。
   - 修复：先取 `.text`，并对读取失败给出明确原因。

5. **磁盘写失败仍上报成功（最隐蔽的丢数据）**
   - 位置：`lib/index.js:553-562`（`mutate`）、`lib/index.js:1311-1328`（`applyPendingRefreshes`）
   - 现象：`saveState()` 返回 `{ok:false}` 而不是抛错；两处调用方都忽略返回值，结果照样返回 `ok:true`、清缓存、界面提示“已保存”，重启后改动消失。
   - 修复：`mutate` 在写盘失败时返回 `{ok:false,error}` 且不失效缓存；自动回写失败要告警并留待下次重试。

6. **YAML 块序列形式的人物标签被静默丢弃**
   - 位置：`lib/frontmatter.js:69-80`
   - 现象：`tags:` 空值被当作嵌套对象，后续 `  - 投资` 行不匹配任何正则；实测 `tags:{}` → `tags:[]`，只能退回关键词推断。
   - 影响：新造人物用标准 YAML 列表声明领域时，推荐质量会莫名下降。
   - 修复：支持一层块序列，或在 `frontmatterBasics` 把对象取值转数组。

---

## P1：功能静默失败 / 安全

7. **保存后详情变空白**
   - 位置：`lib/client.js:460`
   - 现象：`/save` 返回 `value.persona` 是 detail 包装的第二层，面板直接 `setSelected(value)`，详情组件读 `detail.persona.name` 得到 undefined。
   - 修复：保存后用返回 id 重新拉 detail，或服务端拍平返回。

8. **客户端只检查 `ok`，没检查业务失败**
   - 位置：`lib/client.js:439-502`
   - 现象：写接口业务失败时是 HTTP 200 + `{ok:false}`；只有 `mutateScope` 用了 `expectOk`，`setActive`、`save`、`archive`、`delete`、`import`、`recommend` 都会把失败当成功提示。
   - 修复：所有写操作统一走 `expectOk`。

9. **“删除”实际永远只归档，且文案说会删记录**
   - 位置：`lib/client.js:487-502`、`lib/index.js:705-719`
   - 现象：面板发送 `{confirm:true}`，服务端只认 `purge:true`；确认框却写着“删插件注册表里的这条记录”。
   - 修复：删除按钮发送 `purge:true`，或把确认文案改成“归档”。

10. **置信度校准失真（同一问题 81% → 43%）**
    - 位置：`lib/recommend.js:148-149`
    - 现象：`(top - second)/top` 占 38% 权重；没有 runnerUp 时 `second=0` 直接拿满。实测同一问题单人库 0.81（高）、加一个几乎同分的第二人后 0.431（中）。
    - 修复：margin 只在存在 runnerUp 时计入，否则封顶（如 0.15）；置信度应主要由证据分与命中信号数决定。

11. **fallback 会把净负分 / 踩边界的人推成最佳**
    - 位置：`lib/recommend.js` fallback 分支
    - 现象：实测“短线交易、上杠杆”命中 limit 负分后总分 -2.6，仍按 priority 选为 best（confidence 0.15）并附风险。
    - 修复：fallback 排除 `score<=0` 或 `limitHit>0` 的人，宁可返回“无对口人物”。

12. **场景字段几乎不参与打分**
    - 位置：`lib/recommend.js`（scenario 匹配用整段 `includes`）
    - 现象：画像场景是带中文标点的自然语言，用户问题几乎不可能原样包含整句；实际有效信号只剩 tags + 领域词 + 名字/别名。
    - 修复：场景/特点切成 2–4 字关键词或短语片段参与计分，或增加独立 `keywords` 字段。

13. **priority 先验压过证据**
    - 位置：`lib/recommend.js:241`
    - 现象：priority 直接给到最高 1.2 分，而“有意义”阈值只有 1.4；一个 priority=100 的人物命中一个泛词就可能被判匹配。
    - 修复：priority 只做同分排序，不进入证据分；泛词（公司/方案/系统/设计/价值/产品/选择）做 IDF 或长词加权。

14. **本地 HTTP 写接口可被任意网页跨站触发（CSRF 风险）**
    - 位置：`lib/http.js`（`isLoopbackRequest` 只看 socket/Host；`readJsonBody` 不校验 `content-type`）
    - 现象：恶意网页可用 `fetch(..., {method:'POST', mode:'no-cors', headers:{'content-type':'text/plain'}, body:'{...}'})` 绕过 CORS 预检，静默改全局人物或覆盖画像；反向代理/移动隧道后 `remoteAddress` 还可能恒为回环。
    - 修复：强制 `application/json` + 校验 `Origin`/`Referer`，或加 CSRF token。

15. **导入/导出路径与列表元信息过宽**
    - 位置：`/import` 的 `file`、export 工具的 `writeTo`、`/list` 的 `settings.workspacePersonas`
    - 现象：可读任意本地路径、写任意位置，列表还会返回所有工作区绝对路径。
    - 修复：路径收敛到数据目录；列表只回面板需要的字段。

---

## P2：推荐 / 画像质量

16. **guide 的“覆盖率”是自证式的**：`buildGuide` 把场景需要的 tags 拼进 `context` 再调推荐（`lib/guide.js`），标签字符串出现在 haystack 里就直接计分，覆盖率容易被抬高。应只传 signals/need，标签作为“期望”单独比对。

17. **guide 的 avoid 用子串匹配**：`limits.includes('商业')` 会把“商业模式局限”也算成“不接商业”；`overlapsTags` 的注释说“短语文本也算”，实现只比对标签集合。

18. **`topN` 死参数**：`guide()` 从不传 topN，`buildGuide` 固定 2；`/guide` 也不接受参数。

19. **`only` 里写错 id 被静默忽略**：用户以为限定了范围，实际退化成全库；应报“unknown persona in only”。

20. **画像完整度是死代码**：`deriveProfile` 的 priority 只有 `hasFidelity ? 55 : 50`，`view.js` 又丢掉 `personaScore`，推荐同分兜底里 `profile.personaScore` 永远是 0。

21. **边界/局限提炼依赖中文小标题**：没有“局限/盲区”小标题就没有 limits，推荐无法提示“别找他”；面板没有“一键补写”入口。

22. **没有语义层**：纯关键词子串 + 手写词典，无法处理同义、繁简、拼音、英文混写。可保留可解释规则分，另加可选 embedding/LLM 重排（默认关闭）。

23. **裸分数直接展示给用户**：备选卡片显示“得分 4.9 / 差 0.7”，量纲对用户无意义；应换成“命中信号：投资、护城河”。

---

## P3：架构 / 性能 / 存储

24. **`loadView()` 每 5 秒全量重扫并同步阻塞事件循环**：每个 SKILL.md 全量读到 512KB 上限、算 sha256，还要读最多 4MB 的 `workspace.json`；工作区/人物一多，面板、`/status`、每次 prompt 注入都会卡。建议按 `mtime+size` 增量、只重读变化文件，长期改为异步扫描。

25. **读路径会写盘**：`loadView()` 里的 `applyPendingRefreshes` 直接 `saveState`；`/list`、`/status` 这种读操作可能改写注册表。应移到显式 refresh/后台任务。

26. **缓存键只看字节数**：`bodyOf` 用 `file:bytes` 做 key，外部编辑但字节数不变时读到旧正文；64 条缓存是 FIFO 不是 LRU。

27. **`resolvePersona` 重复加载**：每次重复 `loadView` + `loadState`，`/status` 又再算一遍；`statusFor` 回全部 available 人物，浮层频繁调用时载荷偏大。

28. **状态无 schema 版本校验**：`normalizeState` 不读 `raw.version`；`entries`、`workspacePersonas` 无上限，删掉的工作区/人物永久残留。

29. **跨进程无锁**：`createQueue`（`lib/util.js:217-228`）定义了却从未使用，两个 DSH 实例共享 DSH_HOME 会后写覆盖。

30. **原子写不够原子**：备份名只用 basename（同名导出文件互相挤占 backups）；Windows 下 `renameSync` 目标被占用时直接抛错，无重试；异常时 `.tmp` 残留。

31. **同一路径的两种生命周期规则**：`readNuwaExamples` 认目录和 `.md` 文件，`readBundledLibrary` 只认目录 + SKILL.md；`collectCwds` 只按字符串去重，Windows 大小写/斜杠不同会重复扫描。

32. **会话档淘汰是 FIFO 不是 LRU**：`Map.set` 已存在的 key 不刷新插入顺序，超过 500 个会话后可能淘汰仍活跃的会话。

33. **死代码与不一致**：`createQueue`、`settings.includeMissing`、`personaScore` 兜底、注释里的“15 个示例人物”（实际 8 个）、`index.js` 多处硬编码 `1.2.0`、导出硬编码 `1.0.0`、`/list` 默认 60 与 README 的 30 不一致。版本号应从 `package.json` 单点读取。

---

## P4：面板与交互

34. **搜索每敲一个字就发一次 `/list`**（`lib/client.js:401-403`），无 debounce、无 AbortController，慢响应可能覆盖新结果。建议 300ms 防抖 + 丢弃过期响应。

35. **设置页和侧栏各挂一份面板**，两套 state 各自刷新、互不同步。

36. **`useCwdOf` 条件调用 hooks**（`lib/client.js:1001-1008`）：`props.useSessions` 非函数时提前 return，props 变化会触发 hooks 顺序错误。

37. **“采纳推荐”永远写全局档**：服务端 apply 直接 `setActivePersona`，忽略浮层当前的会话/工作区档位。

38. **浮层可访问性**：光标允许等于 `filtered.length`（越界一档）；无 `role=listbox/option`、无 focus trap、Esc 关闭后焦点不回输入框；无 `aria-pressed`。

39. **没有“新建人物”入口**：面板只能编辑已扫描到的 SKILL.md，`save` 也要求文件已存在；README 的 `save my-advisor` 示例必报“找不到 SKILL.md”。

40. **`basePath` 配置是暗坑**：服务端支持自定义 `basePath`，但 `lib/client.js:18` 把 `/dsh-nuwa-personas` 写死，一改配置面板和浮层全部 404。

41. **删除确认文案与实际语义不符**（见 P1-9）；保存时整个表单禁用且无进度提示。

---

## P5：文档 / GitHub 发布

42. **README 承诺了不成立的行为**：`save my-advisor` 新建示例（README:154-156）必失败；`/delete`、`/archive` 接口（README:253-254）当前 500；默认 `limit` 写 30 而代码是 60；删除语义与面板按钮不一致。

43. **版本不一致**：目录名 `dsh-nuwa-personas-1.1.0`、`package.json` 是 `1.2.0`、导出 JSON 写 `1.0.0`、`index.js` 内部还硬编码 `1.2.0`。发布前统一为单点版本。

44. **GitHub 仓库元信息为空**（检查时）：description=null、topics=[]、0 star。建议补：
    - Description：`DSH 人物库插件：按问题自动推荐人物，一句话换人设`
    - Topics：`dsh`、`dsh-plugin`、`deepseek-harness`、`persona`、`huashu-nuwa`
    - README 顶部加 3 张截图/GIF：浮层换人、面板列表、推荐理由卡片。

45. **没有 Release / Tag / npm 包**：有 v1.2.0 提交但没有 `v1.2.0` tag 和 Release；npm 上查不到同名包。建议打 tag + 用 CHANGELOG 生成 Release notes；包已具备 `files`/`exports`/`engines`，可直接发布。

46. **CI 覆盖偏窄**：只在 ubuntu 跑 Node 22/24；插件大量处理 Windows 路径、沙箱 `spawn EPERM`、rename 占用。建议加 `windows-latest`，并把 `check` 从 3 个文件扩到全部 lib（`package.json:26`）；补 ESLint/Prettier 与 `npm pack --dry-run`。另外 actions 用 tag 而非 SHA，没有 `permissions: contents: read` 与 `concurrency`。

47. **缺安全与协作文件**：有本地写 HTTP 接口却没有 `SECURITY.md`；没有 CONTRIBUTING、issue/PR 模板。

48. **测试盲区正是 P0 的来源**：45 个用例没有 HTTP 路由测试、没有 service 层 save/export/import 往返、没有客户端交互测试、没有“置信度随库人数变化”的稳定性测试。建议补上，至少让本清单里 5 个 P0 在 CI 当场暴露。

49. **打包卫生**：`files` 已正确排除 test/scripts；本地 `skills.rar`、`skills/` 为未跟踪产物（未进 GitHub）。建议在 `.gitignore` 明确，并加 `npm pack` 体积断言，防止研究资料被打进包。

---

## 修复路线

**第 1 批（本次执行）**
- P0-1 路由名、P0-2 局部更新、P0-3 导出正文、P0-4 文件导入、P0-5 写盘失败传播、P0-6 YAML 块序列
- P1-7 保存后刷新详情、P1-8 客户端业务失败检查
- 新增 service/HTTP 契约测试（覆盖上述回归）

**第 2 批（建议 1–2 天）**
- P1-9 删除语义、P1-10 置信度校准、P1-11 fallback 过滤、P1-12 场景关键词化、P1-13 priority 去先验、P1-14 CSRF/路径收敛
- 导入人物可用性（正文随包，或明确降级提示）

**第 3 批（迭代）**
- P3 性能与存储（增量扫描、schema 版本、跨进程锁）
- P4 交互（debounce、共享 store、新建入口、a11y）
- P5 发布（tag/Release/npm、Windows CI、截图、SECURITY）

---

## 附：第 1 批执行记录

**备份（改动前）**
- Git tag：`backup/pre-batch1-20261212`（指向 HEAD `46a2daa`）
- 压缩包：`.tmp/backups/dsh-nuwa-personas-v1.2.0-20261212.zip`（154,775 B）

**已实施**
| 条目 | 改动 | 文件 |
| --- | --- | --- |
| P0-1 | `/archive` → `setArchived`，`/delete` → `removePersona` | `lib/http.js` |
| P0-2 | `profileFromArgs` 改为 `profilePatchFromArgs`：只合并显式字段；首次编辑 derived 画像时用现有画像兜底 | `lib/index.js` |
| P0-3 | `readSkill` 取 `read.text`；`generator.version` 与状态接口统一读 `package.json` | `lib/index.js` |
| P0-4 | 导入文件先 `readTextFile` 再 `JSON.parse(read.text)`，并区分读取失败/JSON 失败 | `lib/index.js` |
| P0-5 | `mutate` 与 `applyPendingRefreshes` 检查 `saveState` 返回值，失败时 `ok:false` / 告警 | `lib/index.js` |
| P0-6 | frontmatter 支持一层 `- item` 块序列；保留 `metadata:` 嵌套对象语义 | `lib/frontmatter.js` |
| P1-7 | 保存后用返回 id 重新 `/detail`，不再把嵌套包装塞进 `selected` | `lib/client.js` |
| P1-8 | `active/save/archive/delete/import/recommend/export` 统一走 `expectOk` | `lib/client.js` |
| P1-9（顺手） | 删除按钮发送 `purge:true`，与确认框“删记录”文案一致 | `lib/client.js` |
| 测试 | 新增 `service-contract.test.mjs`（6 个用例）覆盖上述回归 | `test/` |

**验证**
- `npm test`：51 个用例全部通过（原 45 + 新增 6）
- `npm run check`：通过
- `npm run smoke`：通过（3 个工具、11 条路由、内置 8 人物可读）
- 未提交 commit；备份 tag 与 zip 均基于改动前 HEAD，随时可回退。

---

## 附：第 2 批执行记录

**起点**：第 1 批改动仍在工作区未提交；本批直接在其上继续，仍以 `backup/pre-batch1-20261212`（HEAD `46a2daa`）作为整体回退基线，未另建单独 tag。
改动后另存一份快照用于对比：`.tmp/backups/dsh-nuwa-personas-v1.2.0-20261212-batch2.zip`（739,719 B，含未提交改动，不是回退点）。

**已实施**
| 条目 | 改动 | 文件 |
| --- | --- | --- |
| P1-10 | 置信度改为「绝对分 + 第二名差距」；无第二候选时封顶 0.55，留出人工确认空间 | `lib/recommend.js` |
| P1-11 | 兜底不再按 priority 硬推：过滤零命中后仍为空 → `ok:false`，返回 `noneReason/reason` 由面板提示手动选择 | `lib/recommend.js` |
| P1-12 | 中文长场景做分句/片段匹配（整句 1、分句 0.7、3–4 字片段 0.45），过滤“怎么/可以/什么”等泛词，片段命中最多计 2 个 | `lib/recommend.js` |
| P1-13 | 移除 `priority` 对分数的先验加成，只保留排序 tie-break | `lib/recommend.js` |
| P1-14a | POST 强制 `application/json`（否则 415）；校验 `Origin`/`Sec-Fetch-Site`，跨站写请求 403；反向代理带 `X-Forwarded-Host` 时按同源放行 | `lib/http.js` |
| P1-14b | `export` 的 `writeTo` 收敛到插件 `exports/` 目录或配置的工作区；`import` 的 `file` 只收 `.json` | `lib/index.js` |
| 导入可用性 | 导入包带 `skill.text` 时写到 `imported-skills/<id>/SKILL.md` 并登记来源；只有画像时生成带「降级正文」标记的 SKILL.md，并返回 `warnings`，人物不再“导入成功但静默消失” | `lib/index.js`、`lib/scan.js` |
| 测试 | `service-contract` 增加 415/403、路径越界、`.json`、导入写正文、降级正文 6 例；`recommend` 更新 fallback 断言并补 priority 等分/单人封顶/长句命中/零命中 4 例 | `test/` |
| 附带 | `check` 脚本扩到 lib 下 13 个文件；README 同步 matched/ok:false、置信度、priority、导入与 API 限制 | `package.json`、`README.md` |

**语义确认**
- `ok:true` = 至少有一个非零命中（可能是弱命中，confidence 会很低）；`ok:false` = 全为 0，`error` 是给模型可读的说明，面板据此提示“没有足够匹配，可手动选”。
- 单人库没有“第二名差距”，confidence 封顶 0.55，不再用 priority 拔高到 0.8+。
- “删除”按钮发 `purge:true`，确认文案已明确“只删注册表记录、不删 SKILL.md”；“归档”走 `/archive`，归档后不参与推荐、可恢复。P1-9 在第 1 批已落地，本次复核无改动。

**验证**
- `npm test`：61 个用例全部通过（45 → 51 → 61）
- `npm run check`：13 个文件语法检查通过
- `npm run smoke`：通过（3 个工具、14 条路由、内置 8 人物可读）
- 手工探针复核：无关问题 `ok:false`；单候选 0.55；priority 不再改变得分；`text/plain` 415、跨站 403、路径越界拒绝
- 未提交 commit；第 2 批与第 1 批改动合计仍在工作区，可用 `git diff` 审阅。

---

## 附：第 3 批执行记录

**起点**：第 1、2 批已分别提交为 `55e3c97`、`ad42bea`；本批基于 `ad42bea`，新增 tag `backup/pre-batch3-20261212` 作为回退基线。

**已实施**
| 条目 | 改动 | 文件 |
| --- | --- | --- |
| P3-存储锁 | 注册表写入加跨进程文件锁 `registry.json.lock`（O_EXCL、陈旧锁清理、5s 超时、可读错误；目录不存在时先建父目录）；`mutate` 全面 async；自动画像回写用非阻塞锁，冲突时跳过并留待下次刷新 | `lib/util.js`、`lib/index.js` |
| P3-schema | `STATE_VERSION=2`，记录 `migratedFrom`；工作区档按 cwd 去重、按最近使用排序、最多保留 100 条 | `lib/registry.js` |
| P3-扫描缓存 | `readSkillText` 按 mtime+size 缓存正文（上限 256），`refresh` 清缓存；示例/内置库/扫描统一走缓存 | `lib/scan.js`、`lib/index.js` |
| P4-防抖 | 面板搜索 250ms 防抖，请求带 `AbortController`，丢弃过期响应，卸载时中止 | `lib/client.js` |
| P4-新建 | 浮层工具栏「新建人物」；`save.allowCreate` 允许没有 SKILL.md 时创建，自动写 `imported-skills/<id>/SKILL.md` 并在响应里返回 `created` | `lib/client.js`、`lib/index.js` |
| P4-a11y | 列表 `role=listbox/option`、行内 `Enter/Space` 选择、分区 `role=tablist/tab`、浮层与搜索补 `aria-*` | `lib/client.js` |
| 测试 | 新增 `test/storage.test.mjs` 7 例（schema 迁移、工作区上限、锁串行、陈旧锁/超时、非阻塞 busy、扫描缓存失效、面板新建落盘） | `test/` |
| CI | 矩阵加 Windows（Node 22）；测试文案更新为 68；`check` 脚本补 storage 测试语法检查 | `.github/workflows/ci.yml`、`package.json` |
| 文档 | README 增加「未发布更新（下一版）」与「新建人物」用法，测试数更新为 68；新增 `SECURITY.md`；CHANGELOG 增加未发布条目 | `README.md`、`SECURITY.md`、`CHANGELOG.md` |

**语义确认**
- `save` 不带 `allowCreate` 时仍拒绝凭空新建；带 `allowCreate` 才允许“画像先行、正文自动生成”，自带人物仍只读。
- 锁冲突不会让读取失败：读路径仍可继续，只是这轮自动回写跳过。
- 扫描缓存以 mtime+size 为键，手改 SKILL.md 会立即失效，不需要重启。

**验证**
- `npm test`：68 个用例全部通过（45 → 51 → 61 → 68）
- `npm run check` / `smoke` / `e2e` / `live-check` / `output-check`：全部通过
- 从 `git archive HEAD` 的干净树重跑：68 个用例全部通过，证明测试不依赖工作区残留文件
- v1 注册表升级探针：画像、全局/工作区档、会话档保留，写入后 `version=2`、`migratedFrom=1`、锁文件清理
- 稳定性：整套测试连续跑 10 次 0 失败；先前「锁串行」用例曾按进入顺序断言而偶发失败，已改为只断言互斥 + 集合相等
- 未提交 commit；本批改动在 `ad42bea` 之上，可 `git diff` 审阅。
