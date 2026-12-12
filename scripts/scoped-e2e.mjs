/**
 * @deprecated 三档（会话 / 工作区 / 全局）已合并成「会话」一档，本脚本改名为 `scripts/session-e2e.mjs`。
 *
 * 这里只做转发，保证旧的 CI / 习惯命令 `node scripts/scoped-e2e.mjs` 仍然能跑：
 * 真正的断言都在 `session-e2e.mjs` 里，改测试请改那边。
 */
import './session-e2e.mjs'
