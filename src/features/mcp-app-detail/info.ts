import type { McpApp } from "@/mock/fixtures/dev"
import { getField } from "@/vendor/kcode-web/src/utils/mcp-app-check"

export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

/** info.json 里的 MCP 连接器列表 */
export const connectorsOf = (app: McpApp) => {
  const value = app.info ? getField(app.info, "mcpConnector") : undefined
  return Array.isArray(value) ? value.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []
}

/**
 * 连接器来源信息（规范 v4.3 §4，来自 info.json）：type 必有；code 只有 lingeemcp / mcphub 项有（ERP 项不能填）。
 * 连接器友好名不在 info.json 里，是 tmanage 快照里的（见 McpApp.connectors），不要从这里取。
 */
/** 连接器 type（ERP 字典编码 / lingeemcp / mcphub） */
export const connectorType = (conn: Record<string, unknown>) => str(conn.type)

/** 组件目录：工程工作区下的 mcp-app/<appCode> */
export const componentDirOf = (app: McpApp, worktree?: string) => `${worktree ?? ""}/mcp-app/${app.appCode}`

export const copyText = (text: string) => void navigator.clipboard?.writeText(text)

/** 运行模式文案：字典里有 proto.mcpApp.runMode.<code> 就用，没有就原样显示码；缺省为空串（卡片上不显示标签） */
export const runModeLabel = (app: McpApp, t: (key: string) => string) => {
  const code = str(getField(app.info ?? {}, "runMode"))
  if (!code) return ""
  const key = `proto.mcpApp.runMode.${code}`
  return t(key) === key ? code : t(key)
}
