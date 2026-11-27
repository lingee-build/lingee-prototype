import type { Scenario } from "./types"
import { db } from "../db"
import { devStore } from "../dev-store"

/**
 * 普通会话中通过技能使用业务组件的 mock 场景。
 *
 * 对应 PRD 功能点 4「普通会话技能执行渲染业务组件」（用户场景 8）：
 * - 用户在普通会话 at / 调用引用了组件的技能（项目级 / 用户级 / 内置）
 * - Harness 按技能声明描述执行：先调用技能工具（生产 Tool），再渲染关联组件（message 内联）
 * - 组件按本地优先解析：本地有已构建工程渲染本地工程版本；本地无工程按租户已发布版本渲染
 * - 跨项目引用：组件工程在其他项目目录同样按本地优先（已构建渲染本地版本、未构建提示需先构建）
 * - 本地工程未构建：普通会话不支持被动构建与渲染，提示需先构建，技能文字结果照常
 * - 组件内工具调用生产资源，操作生产数据
 * - 技能引用的组件已删除：提示组件未找到，技能文字结果照常
 */

/** 匹配用户消息里「使用某个引用了组件的技能」的意图 */
export function matchSkillComponentUsage(prompt: string) {
  const text = prompt.replace(/^\/\S+\s*/, "").trim()
  const skill = devStore.skills.find(
    (s) => s.componentRef && (text.includes(s.displayName) || text.includes(s.name)),
  )
  if (!skill) return undefined
  // 只认明确的技能调用措辞；「打开 / 渲染 XX」是直开组件意图，走 mcp-app-regular-access
  if (!/(用|使用|调用|执行|跑一下|跑个|帮我|@)/.test(text)) return undefined
  return skill
}

/** 判断组件是否有关联 MCP 工具 */
function toolsOf(appCode: string): string[] {
  const app = devStore.mcpApps.find((x) => x.appCode === appCode)
  if (!app?.info) return []
  const connectors = (app.info as Record<string, unknown>).mcpConnector
  if (!Array.isArray(connectors)) return []
  return connectors
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .flatMap((conn) =>
      (Array.isArray(conn.relateTools) ? conn.relateTools : [])
        .map((tool) => (tool && typeof tool === "object" ? (tool as Record<string, unknown>).name : undefined))
        .filter((name): name is string => typeof name === "string" && name.length > 0),
    )
}

/**
 * 构建普通会话技能使用场景。
 * 返回 undefined 表示不匹配（由调用方回退到其他场景）。
 */
export function skillComponentUsageScenario(sessionId: string, skill: { name: string; displayName: string; componentRef?: string }): Scenario | undefined {
  // 仅在普通会话触发（本地测试会话走 skill-component-test）
  const session = db.sessions.find((x) => x.id === sessionId)
  if (session?.localTest?.objectId) return undefined

  const appCode = skill.componentRef
  if (!appCode) return undefined
  const app = devStore.mcpApps.find((x) => x.appCode === appCode)

  // 技能引用的组件已删除：提示组件未找到，技能文字结果照常
  if (!app) {
    return {
      todos: ["理解用户请求", "调用技能", "渲染组件"],
      steps: [
        { todo: 0, reasoning: `用户请求正在处理…匹配到技能「${skill.displayName}」按声明执行…` },
        {
          todo: 1,
          reasoning: `技能声明引用组件 appCode=${appCode}，按本地优先解析查找…本地项目与租户资源均未找到该组件。`,
          text: `技能「${skill.displayName}」声明引用的组件（appCode=${appCode}）未找到，已按文字结果继续执行；请检查技能的组件引用配置。`,
          card: () => ({ kind: "kdapp-local-test", config: { appCode, errorKind: "notFound" } }),
        },
      ],
    }
  }

  const tools = toolsOf(appCode)
  const withTools = tools.length > 0
  // 本地优先解析：已发布且本地无工程 → 从租户资源加载已发布版本
  const isRemote = app.mcpStatus === "PUBLISHED" && !app.buildStatus
  // 本地有工程但未构建：普通会话不被动构建，提示需先构建（区别于测试会话的自动构建）
  const notBuilt = !isRemote && app.buildStatus !== "success"
  // 跨项目引用：组件工程在其他项目目录（技能经个人安装跨项目可见），同样按本地优先
  const isCrossProject = !!session?.projectId && session.projectId !== app.projectId
  const crossNote = isCrossProject ? `，工程位于其他项目目录 ${app.projectId}（跨项目引用）` : ""

  const loadOrBuild = isRemote ? "加载已发布版本" : "加载组件"
  const todos = ["理解用户请求", `调用技能「${skill.displayName}」`, withTools ? "调用生产工具" : "执行技能", loadOrBuild, notBuilt ? "提示需先构建" : "渲染组件"]

  // 技能工具调用（生产 Tool）
  const toolStep = {
    todo: 1,
    tools: [
      {
        tool: "mcp" as const,
        title: `调用 ${skill.name}`,
        detail: `技能工具 ${skill.name}（生产环境）`,
        output: withTools
          ? JSON.stringify({ success: true, data: { items: [{ id: "prod-001", name: "生产环境示例数据" }] } }, null, 2)
          : JSON.stringify({ success: true, message: "技能执行完成（生产环境）" }, null, 2),
        state: "completed" as const,
      },
    ],
  }

  const resolveStep = isRemote
    ? { todo: 3, reasoning: `技能声明引用组件 appCode=${appCode}，按本地优先解析…本地无工程，从租户资源加载「${app.appName}」已发布版本 v${app.version ?? "1.0.0"}（静态资源从生产环境拉）…已加载，准备渲染。` }
    : notBuilt
      ? { todo: 3, reasoning: `技能声明引用组件 appCode=${appCode}，按本地优先解析…本地有工程${crossNote}但尚未构建。普通会话不支持被动构建，本轮不渲染组件。` }
      : { todo: 3, reasoning: `技能声明引用组件 appCode=${appCode}，按本地优先解析…本地有已构建工程${crossNote}，直接打开本地工程版本（静态资源从本地拉）…已加载，准备渲染。` }

  // 未构建：只提示不渲染；已构建 / 远端：正常渲染卡片
  const renderStep = notBuilt
    ? {
        todo: 4,
        text: `技能「${skill.displayName}」执行完成（文字结果照常），但引用的组件「${app.appName}」（appCode=${appCode}）本地工程${isCrossProject ? "位于其他项目目录且" : ""}尚未构建，普通会话不支持被动构建，本轮组件渲染未完成，需先构建后重试。`,
      }
    : {
        todo: 4,
        reasoning: `组件 ${appCode} 已加载，正在渲染…`,
        text: `技能「${skill.displayName}」调用完成（生产环境工具，数据落生产租户），组件「${app.appName}」已在下方渲染，你可以在组件内交互。`,
        card: () => ({ kind: "kdapp-local-test", config: { appCode } }),
      }

  return {
    todos,
    steps: [
      { todo: 0, reasoning: `用户请求正在处理…匹配到技能「${skill.displayName}」，按技能声明描述执行…` },
      toolStep,
      resolveStep,
      renderStep,
    ],
  }
}
