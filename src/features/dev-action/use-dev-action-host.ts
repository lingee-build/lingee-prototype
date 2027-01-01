import { useEffect } from "react"
import { tSync } from "@/i18n"
import { useNavigate } from "react-router"
import { devStore } from "@/mock/dev-store"
import { devActionEnv, type DevActionKind, type DevActionRequest, type DevActionResult } from "@/mock/dev-action"
import { markDevActionAwaiting, registerActionHost, resolveDevAction, setPendingScenario } from "@/mock/stream-engine"
import { buildBatchFixPrompt, type SkillFixEntry } from "@/features/skill-batch/fix-prompt"
import { skillFixScenario } from "@/mock/scenarios/skill-fix"
import { createEditSession } from "@/features/dev-page/use-edit-session"
import { useLayout } from "@/stores/layout"
import { usePrompt } from "@/stores/prompt"
import { useSync } from "@/stores/sync"
import { sessionService } from "@/services/session"
import {
  openAgentConfirm,
  openLocalTest,
  navigateFromDevAction,
  openMcpAppConfirm,
  openSkillConfirm,
  registerDevActionNavigate,
  runAgentCloudTest,
  type AgentConfirmAction,
  runMcpAppCloudTest,
  type FixEntry,
  type McpAppConfirmAction,
  type SkillConfirmAction,
  type TriggerOptions,
} from "@/services/dev-action-trigger"

/** 需要确认界面的动作（与卡片菜单一致：开发页按钮点下去会弹的那些） */
const CONFIRM: ReadonlySet<DevActionKind> = new Set(["check", "install", "submit", "export", "withdraw", "delete"])

/** 业务组件没有的动作（剧本层已经拦下并说明替代做法，这里是程序侧的兜底） */
const APP_UNSUPPORTED: ReadonlySet<DevActionKind> = new Set(["check", "install", "withdraw"])

/** 智能体没有的动作（剧本层已说明替代做法，程序侧兜底）：检测随提交执行；个人安装走「提交 → 个人自用」路径 */
const AGENT_UNSUPPORTED: ReadonlySet<DevActionKind> = new Set(["check", "install"])

/** 确认界面打不开时的说法（PRD 异常口径：不执行，并告知可以从开发页卡片菜单操作） */
const unavailableMessage = () => tSync("proto.devAction.unavailable")

/**
 * 会话页的「动作宿主」：剧本走到 action 步骤时，由它打开开发页现有的确认界面，并把结果回传给会话。
 * 这是 PRD 的红线所在——执行前必须由用户在现有界面里确认，界面由程序打开、结果由程序判定，不靠提示词。
 *
 * 去修复：会话内点「去修复」在当前会话继续——修复指令就地下发到输入框（技能还挂上修复剧本，发送后接管），
 * 不新开会话、不离开会话（PRD v1.2：会话入口带完整上下文，跳新会话反而丢上下文）；
 * 开发页入口维持现状：技能新开修复会话、业务组件新开编辑会话（那里没有会话可用）。
 */
export function useDevActionHost(sessionId?: string) {
  const navigate = useNavigate()
  useEffect(() => {
    // services 层不直接依赖 react-router：注册一次跳转函数，本地测试 / 去修复都经它进入会话
    registerDevActionNavigate((to) => void navigate(to))
    if (!sessionId) return
    const unregister = registerActionHost(sessionId, (request: DevActionRequest, _sessionId: string, ticket: string) => {
      // 结果按这一步的票据回传：确认窗口开着时会话可以继续对话，同一会话里可能有几轮都在等结果
      // 从会话发起（PRD v0.8）：不弹开发页确认界面，程序把确认卡 / 结果卡按票据推入当轮消息；
      // 等待期间这一轮的等待标记由 trigger 按「确认卡在等用户 / 程序在执行」如实切换
      const options = { fromSession: true, ticket, onGoFix: (entries: FixEntry[]) => (request.kind === "skill" ? goFixSkills : goFixApp)(entries, sessionId),
        // 选目录窗口 / 「产物待修复」窗口真的打开时（会话卡之外的少数弹层），等待标记如实改成「等待确认」
        onLayerShown: () => markDevActionAwaiting(sessionId, ticket, "confirm"),
        // 用户已在卡上确认、程序开始执行：等待标记如实改成「执行中」
        onExecuting: () => markDevActionAwaiting(sessionId, ticket, "execute") }
      void runRequest(request, options).then((result) => resolveDevAction(sessionId, result, ticket))
    })
    return unregister
  }, [sessionId, navigate])
}

/** 处理一次动作请求：定位对象 → 变体 → 打开确认界面（或不弹窗直接执行）→ 回传结果 */
async function runRequest(request: DevActionRequest, options: TriggerOptions): Promise<DevActionResult> {
  const skill = request.kind === "skill" ? devStore.skills.find((x) => x.id === request.id) : undefined
  const app = request.kind === "mcpapp" ? devStore.mcpApps.find((x) => x.appCode === request.id) : undefined
  const agent = request.kind === "agent" ? devStore.agents.find((x) => x.id === request.id) : undefined
  if (!skill && !app && !agent)
    return { status: "failed", reason: tSync(request.kind === "skill" ? "proto.devAction.skillMissing" : request.kind === "mcpapp" ? "proto.devAction.mcpAppMissing" : "proto.devAction.agentMissing") }

  // 演示变体：确认界面打不开（能力未就绪）→ 不执行，告知去开发页卡片菜单操作
  if (devActionEnv.confirmUnavailable && CONFIRM.has(request.action)) return { status: "failed", reason: unavailableMessage() }
  if (app && APP_UNSUPPORTED.has(request.action)) return { status: "failed", reason: tSync("proto.devAction.appActionUnsupported") }
  if (agent && AGENT_UNSUPPORTED.has(request.action)) return { status: "failed", reason: tSync("proto.devAction.agentActionUnsupported") }

  // 本地测试 / 技能云端测试：只打开测试会话、不改对象状态，不确认、直接打开
  if (request.action === "localTest" || (request.action === "cloudTest" && request.kind === "skill")) {
    const opened = await openLocalTest(request.kind, request.id)
    return opened.ok ? { status: "success" } : { status: "failed", reason: opened.reason }
  }
  // 业务组件云端测试：不弹确认（与按钮一致），走同一道上传前校验
  // 云端测试不弹确认，但上传前校验不通过时程序会弹「上传前校验未通过」：窗口一开，这一步就是在等用户了
  if (request.action === "cloudTest" && app) return runMcpAppCloudTest(app, options)
  // 智能体云端测试：不确认（与按钮一致），推到测试环境
  if (request.action === "cloudTest" && agent) return runAgentCloudTest(agent, options)

  return new Promise<DevActionResult>((resolve) => {
    const triggerOptions = { ...options, onResult: resolve }
    if (skill) openSkillConfirm(skill, request.action as SkillConfirmAction, triggerOptions, request.exportPath)
    else if (app) openMcpAppConfirm(app, request.action as McpAppConfirmAction, triggerOptions, request.exportPath)
    else if (agent) openAgentConfirm(agent, request.action as AgentConfirmAction, triggerOptions, request.exportPath)
    else resolve({ status: "failed", reason: tSync("proto.devAction.targetNotFound") })
  })
}

/** 技能「去修复」：按技能归属项目建修复会话并进入，完整修复指令预填输入框、由用户点发送（现有流程） */
/** 技能「去修复」：会话内（sessionId 存在）在当前会话继续——指令就地下发、挂修复剧本，不新开会话；
 * 开发页等其他入口新开修复会话（现有机制） */
function goFixSkills(entries: FixEntry[], sessionId?: string) {
  const fixEntries: SkillFixEntry[] = entries.flatMap((entry) => {
    const skill = devStore.skills.find((x) => x.id === entry.id)
    return skill ? [{ skill, items: entry.items }] : []
  })
  if (fixEntries.length === 0) return
  const { prompt } = buildBatchFixPrompt(fixEntries)
  // 会话内（PRD v1.2）：修复指令预填到当前会话输入框，挂修复剧本等用户发送——不新建会话、不跳转
  if (sessionId) {
    usePrompt.getState().setDraft(prompt, sessionId)
    setPendingScenario(sessionId, skillFixScenario(fixEntries))
    return
  }
  const projectId = fixEntries[0].skill.projectId
  void (async () => {
    if (!useSync.getState().ready) await useSync.getState().bootstrap()
    const session = await sessionService.create(projectId, tSync("proto.devAction.fixSessionTitle", { names: fixEntries.map((x) => x.skill.displayName).join(tSync("proto.session.listSeparator")) }))
    useSync.getState().apply({ type: "session.updated", session: structuredClone(session) })
    useSync.setState((s) => ({ messages: { ...s.messages, [session.id]: [] } }))
    usePrompt.getState().setDraft(prompt, session.id)
    // 挂起修复剧本：用户点发送时回放引擎取走并接管（修复进展 → 资源澄清卡）
    setPendingScenario(session.id, skillFixScenario(fixEntries))
    useLayout.getState().expandGroup(session.projectId)
    navigateFromDevAction(`/p/${session.projectId}/session/${session.id}`)
  })()
}

/** 业务组件「去修复」：会话内在当前会话继续（问题清单预填输入框，PRD v1.2）；
 * 开发页等其他入口建编辑会话、问题清单预填输入框、右侧打开组件详情（与「产物待修复」同一种会话，现有机制） */
function goFixApp(entries: FixEntry[], sessionId?: string) {
  const entry = entries[0]
  const app = entry ? devStore.mcpApps.find((x) => x.appCode === entry.id) : undefined
  if (!entry || !app) return
  const fields = entry.items.map((x) => x.checkId).join("、")
  const draft = `/mcp-apps-builder 修复【${app.appName}】上传前校验未通过的问题：info.json 有 ${entry.items.length} 项必填字段缺失（${fields}），请补全后重新构建打包。`
  // 会话内（PRD v1.2）：指令预填到当前会话输入框——不新建会话、不跳转
  if (sessionId) {
    usePrompt.getState().setDraft(draft, sessionId)
    return
  }
  void (async () => {
    const session = await createEditSession({ title: tSync("proto.devAction.fixUploadCheckTitle", { name: app.appName }), projectId: app.projectId, target: { mcpapp: app.appCode }, requireProject: true, draft })
    if (!session) return
    useSync.getState().apply({ type: "session.updated", session })
    useSync.setState((s) => ({ messages: { ...s.messages, [session.id]: [] } }))
    useLayout.getState().expandGroup(session.projectId)
    usePrompt.getState().setDraft(draft, session.id)
    navigateFromDevAction(`/p/${session.projectId}/session/${session.id}?mcpapp=${encodeURIComponent(app.appCode)}`)
  })()
}
