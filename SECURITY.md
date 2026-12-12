# 安全说明

这个插件完全在本机运行，不联网、不上传任何数据。它的攻击面只有两处：**本机回环 HTTP 接口** 和 **人物库目录里的文件**。

## HTTP 接口

- 只监听 `127.0.0.1`（`config.http.host`），端口默认 0（由宿主选空闲端口），只注册带随机前缀的路由。
- **所有 POST 必须 `Content-Type: application/json`**：浏览器跨站表单无法伪造 `application/json`（否则会被 415 拒绝）。
- **Origin 校验**：带 `Origin` 的请求必须是本机回环地址（`127.0.0.1` / `localhost` / `[::1]`，含反向代理的 `X-Forwarded-Host`），否则 403。
- 路由只用固定前缀 + 静态路径，不接受任意 `id` 拼路由。
- 读取类接口（`GET`）不产生副作用；写操作走真实 service 方法，并在写盘前做路径校验。

## 文件写入

- `export.writeTo` 只允许写到 DSH 数据目录或已知工作区（`cwds`），路径越界直接拒绝。
- `import` 的文件参数只接受 `.json` 导出包；导入包大小限制 512KB（与其他工具入参一致）。
- 导入的人物正文只写进插件自己的 `imported-skills/<id>/SKILL.md`，只读人物（`personas/`、女娲 `examples/`）永不修改。
- 注册表损坏时会先备份到 `registry.json.broken-<时间戳>`，不会直接丢数据。

## 凭据

插件不读取、不存储、不转发任何 Token / API Key / Cookie。面板请求只带同源 cookie（DSH 宿主自己管理），插件不记录请求头。

## 报告问题

发现安全问题请**不要公开提 issue**，发邮件到仓库主页公开的联系方式，或在 GitHub 用「Report a vulnerability」私密报告。请附上复现步骤、DSH 版本、插件版本；我会尽快确认。

## 支持范围

只维护最新发布版本（当前 `1.2.x` 线）。旧版本的修复会合入下一个小版本，不单独发补丁。
