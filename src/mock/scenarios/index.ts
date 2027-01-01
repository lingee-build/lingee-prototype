import { artifactConfigScenario } from "./artifact-config"
import { evaluationGenerateScenario } from "./evaluation-generate"
import { skillRepairScenario } from "./skill-repair"
import { agentRepairScenario } from "./agent-repair"
import { procurementCreateScenario, procurementTestScenario } from "./procurement-create"
import { procurementArtifacts } from "../procurement-artifacts"
import { agentCreateScenario } from "./agent-create"
import { agentEvalScenario, isReconPrompt, isWeeklyPrompt, reconScenario, weeklyScenario } from "./agent-project"
import { agentProjects } from "../agent-projects"
import { mcpAppCreateScenario } from "./mcp-app-create"
import { mcpAppLocalTestScenario, isMcpAppLocalTest } from "./mcp-app-local-test"
import { mcpAppRegularAccessScenario } from "./mcp-app-regular-access"
import { matchSkillComponentUsage, skillComponentUsageScenario } from "./skill-component-usage"
import { skillComponentTestScenario, isSkillComponentTest } from "./skill-component-test"
import { skillCreateScenario } from "./skill-create"
import { skillRunScenario } from "./skill-run"
import { workflowCreateScenario } from "./workflow-create"
import { workflowEditScenario } from "./workflow-edit"
import { workflowService } from "@/services/workflow"
import { WORKFLOW_CREATOR } from "../fixtures/workflow-cases"
import { devActionMcpAppScenario, isDevActionMcpAppPrompt } from "./dev-action-mcpapp"
import { devActionSkillScenario, isDevActionPrompt } from "./dev-action-skill"
import { devActionAgentScenario, isDevActionAgentPrompt } from "./dev-action-agent"
import { skillEditScenario } from "./skill-edit"
import { mcpAppEditScenario } from "./mcp-app-edit"
import { isMcpAppEditing, isSkillEditing } from "../stream-engine"
import { devStore } from "../dev-store"
import { usePersonalSkills } from "@/stores/personal-skills"
import { ACTION_LABEL, aliasMatch, contextDevObject, locateDevObject, maskDevObjectNames, matchByNameInText, parseDevAction, rememberDevObject, semanticHitsOf } from "../dev-action"
import type { DevActionKind, DevCandidate } from "../dev-action"
import type { Scenario, ScenarioContext } from "./types"

export type { Scenario, ScenarioStep } from "./types"
export { mcpAppLocalTestScenario, isMcpAppLocalTest }

/** 编辑态下这些词意味着用户转向了其他动作（检测 / 提交 / 导出 / 撤回 / 删除 / 安装 / 测试）：编辑剧本不拦，动作剧本接走 */
const EDIT_EXIT_WORDS = /检测|检查|检一下|扫一下|体检|提交|提审|送审|导出|撤回|删(除|掉|了)|安装|上传|测(一下|试|个试)|本地|云端/

/** 按提示词开头的技能（/xxx）挑剧本：智能体开发、业务组件开发各有一套，其余都按技能开发回放 */
export function pickScenario(ctx: ScenarioContext): Scenario {
  // 智能体构建会话里的评测：用户回复「发起评测」「运行评测」等
  // 评测引导：构建会话里，处于待评测 / 已生成用例阶段时，肯定答复进入下一步，否定答复不评测
  if (ctx.sessionId && agentProjects.bySession(ctx.sessionId)?.evalStage && agentProjects.bySession(ctx.sessionId)?.evalStage !== "done") {
    const reply = ctx.prompt.trim()
    if (/不|先不|暂不|算了|跳过/.test(reply) && !/不错/.test(reply)) return { todos: [], steps: [{ text: "好的，暂不评测。之后需要时直接说「发起评测」即可。" }] }
  }
  if (ctx.sessionId && /要|是|好|行|可以|嗯|对|ok|OK|评测|用例|运行|开始|跑/.test(ctx.prompt)) {
    const project = agentProjects.bySession(ctx.sessionId)
    const scenario = project && agentEvalScenario(project, /先看|查看|预览|只生成/.test(ctx.prompt))
    if (scenario) return scenario
  }
  const preparation = artifactConfigScenario(ctx)
  if (preparation) return preparation
  if (ctx.repairTarget) return ctx.repairTarget.objectType === "agent" ? agentRepairScenario(ctx) : skillRepairScenario(ctx)
  // MCP App 本地测试会话：根据 session.localTest.objectId 路由到组件直测场景
  if (ctx.sessionId && isMcpAppLocalTest(ctx.sessionId)) {
    const scenario = mcpAppLocalTestScenario(ctx.sessionId, ctx.prompt)
    if (scenario) return scenario
  }
  // 技能 / 业务组件编辑态（PRD 技能篇 v1.4、组件篇 v0.9）：承接「编辑」后本会话进入编辑模式，后续修改轮次（「再改一下…」）由编辑剧本接走；
  // 明确说了其他动作（检测 / 提交 / 导出 / 撤回 / 删除 / 安装 / 测试）时不拦，动作剧本照常接管——改完直接说「提交」即可出卡
  if (ctx.sessionId && !EDIT_EXIT_WORDS.test(ctx.prompt)) {
    const editingId = isSkillEditing(ctx.sessionId)
    const skill = editingId ? devStore.skills.find((x) => x.id === editingId) : undefined
    if (skill) return skillEditScenario(skill, ctx.prompt)
    const editingCode = isMcpAppEditing(ctx.sessionId)
    const app = editingCode ? devStore.mcpApps.find((x) => x.appCode === editingCode) : undefined
    if (app) return mcpAppEditScenario(app, ctx.prompt)
  }
  // 普通会话里一句话发起技能 / 业务组件 / 智能体动作（PRD「会话方式发起」）：放在「访问组件」等场景之前，否则「提交费用报销卡片」会先被它们接走。
  // 明确说了「组件 / 智能体」按说的走；没说类型时谁的名字在当前工程里能定位到就由谁接，多边都能定位到才让用户选类型；带了产物名的创建类提示词（「…」「【…】」）不在此列
  const devAction = ctx.sessionId && !/[「【“"]/.test(ctx.prompt) ? routeDevAction(ctx) : undefined
  const devActionScenario =
    devAction && typeof devAction === "object" ? devActionAmbiguousScenario(ctx, devAction)
      : devAction === "mcpapp" ? devActionMcpAppScenario(ctx)
        : devAction === "skill" ? devActionSkillScenario(ctx)
          : devAction === "agent" ? devActionAgentScenario(ctx)
            : undefined
  if (devActionScenario) return devActionScenario
  // 普通会话中通过技能使用业务组件：匹配引用了组件的技能的使用意图（PRD 功能点 4 / 场景 8）
  if (ctx.sessionId) {
    const usageSkill = matchSkillComponentUsage(ctx.prompt)
    if (usageSkill) {
      const scenario = skillComponentUsageScenario(ctx.sessionId, usageSkill)
      if (scenario) return scenario
    }
  }
  // 普通会话中访问业务组件：检测组件名并路由到沙箱预览场景
  if (ctx.sessionId) {
    const regularScenario = mcpAppRegularAccessScenario(ctx.sessionId, ctx.prompt)
    if (regularScenario) return regularScenario
  }
  // 技能/智能体本地测试会话中引用了组件：路由到技能→组件场景
  if (ctx.sessionId && isSkillComponentTest(ctx.sessionId)) {
    const scenario = skillComponentTestScenario(ctx.sessionId)
    if (scenario) return scenario
  }
  if (/(生成|新增|补充|设计).*(评测|测试).*用例|\/evaluation-case-designer/.test(ctx.prompt)) return evaluationGenerateScenario(ctx)
  const skill = ctx.prompt.match(/^\/(\S+)/)?.[1]
  if (skill && procurementArtifacts.has(skill)) return procurementTestScenario(skill)
  if (/采购.*价格.*(异常|预警)/.test(ctx.prompt)) return procurementCreateScenario(ctx)
  // 智能体工程化开发（讨论稿原型）：对账走方案驱动，销售周报走直接构建
  if (isReconPrompt(ctx.prompt)) return reconScenario(ctx)
  if (isWeeklyPrompt(ctx.prompt)) return weeklyScenario(ctx)
  if (skill === "ai-partner-creator") return agentCreateScenario(ctx)
  if (skill === "mcp-apps-builder") return mcpAppCreateScenario(ctx)
  // 关联了工作流的会话：后续消息都在修改这条工作流的画布
  const linked = ctx.sessionId ? workflowService.bySession(ctx.sessionId) : undefined
  if (linked) return workflowEditScenario(ctx, linked)
  if (skill === WORKFLOW_CREATOR) return workflowCreateScenario(ctx)
  // / 唤出的是「已存在的技能」（工程技能，或安装到个人技能库的）：走运行剧本，不误进「创建技能」。
  // 与斜杠菜单同源：工程按当前工程过滤，个人库跨工程可用、停用的不可唤出
  if (skill) {
    const existing = devStore.skills.find((s) => s.name === skill && s.projectId === ctx.projectId) ??
      usePersonalSkills.getState().items.find((p) => p.name === skill && p.enabled)
    if (existing) return skillRunScenario(ctx, skill, { displayName: existing.displayName, desc: existing.desc })
  }
  return skillCreateScenario(ctx)
}

/**
 * 会话发起动作由哪套剧本接：明确说了「组件」或「技能」按说的来；没说类型时按名字在当前工程里定位——
 * 只有业务组件能定位到就由业务组件剧本接（如「云端测一下订单摘要卡片」：它是业务组件，不是技能），
 * 只有技能能定位到就由技能剧本接；两边都能或都定不到就交给技能剧本，由它按规则澄清（列候选 / 让用户选类型）。
 * 定位只认当前工程里的对象，不跨工程找。
 */
export type DevRoute =
  | "skill"
  | "mcpapp"
  | "agent"
  | undefined
  | { kind: "ambiguous"; action?: DevActionKind; appHits: DevCandidate[]; skillHits: DevCandidate[]; agentHits: DevCandidate[] }

export function routeDevAction(ctx: ScenarioContext): DevRoute {
  const prompt = ctx.prompt
  if (/[「【“"]/.test(prompt)) return undefined
  // 关键词排除（评测 / 用例 / 环境…）也按遮罩后的文本判：对象名里带「测试」「环境」的不算
  const masked = maskDevObjectNames(prompt, ctx.projectId)
  // 明确说了「智能体 / 搭档」：由智能体剧本按它的口径处理（说了类型而当前工程找不到这个名字时也一样）
  if (isDevActionAgentPrompt(prompt, ctx.projectId)) return "agent"
  if (isDevActionMcpAppPrompt(prompt, ctx.projectId)) return "mcpapp"
  if (!isDevActionPrompt(prompt, ctx.projectId) || /评测|报告|用例|环境|预检|创建|新建|开发/.test(masked)) return undefined
  const parsed = parseDevAction(prompt, ctx.projectId)
  // 跨产物点名（AC-33a）：一句话里同时点了不同类型的对象（如「把 A 技能和 B 组件各提交一下」，技能名与组件名都在原话里完整出现）——
  // 不按「说了哪个类型」短路，落到下面的多边查找，由「一次只能对一个对象」的三选一卡承接
  const namedSkill = matchByNameInText("skill", ctx.projectId, prompt)
  const namedApp = matchByNameInText("mcpapp", ctx.projectId, prompt)
  const namedAgent = matchByNameInText("agent", ctx.projectId, prompt)
  const crossTyped = [namedSkill, namedApp, namedAgent].filter(Boolean).length >= 2
  // 明确说了类型就按说的来：说了「组件」而当前工程里找不到这个名字时，也要由业务组件剧本按它的口径说明没找到（PRD AC-37）
  if (!crossTyped) {
    if (parsed.kind === "skill") return "skill"
    if (parsed.kind === "mcpapp") return "mcpapp"
    if (parsed.kind === "agent") return "agent"
  }
  const query = parsed.query
  // 没说对象、或两边都定不到时默认交给技能剧本澄清；但当前工程里没有技能就没有可澄清的技能对象，
  // 交给业务组件剧本按它的口径回答（AC-40：没有业务组件的工程里说「提交」要告知当前工程还没有业务组件，不能答成「还没有技能」）
  const hasSkills = devStore.skills.some((x) => x.projectId === ctx.projectId)
  const fallback = hasSkills ? "skill" : devStore.mcpApps.some((x) => x.projectId === ctx.projectId) ? "mcpapp" : "agent"
  // 没说对象：按当前会话正在编辑（编辑态，优先于开发会话上下文）或正在开发的对象类型决定——
  // 编辑业务组件的会话里说「测一下」「提交」应走业务组件剧本，而不是被开发会话的技能上下文抢走
  if (!query) {
    if (ctx.sessionId && isMcpAppEditing(ctx.sessionId)) return "mcpapp"
    if (ctx.sessionId && isSkillEditing(ctx.sessionId)) return "skill"
    return contextDevObject(ctx.sessionId, ctx.projectId)?.kind === "mcpapp" ? "mcpapp" : fallback
  }
  const find = (kind: "skill" | "mcpapp" | "agent") => {
    const hits = locateDevObject(kind, ctx.projectId, query)
    if (hits.length > 0) return hits
    const byName = matchByNameInText(kind, ctx.projectId, prompt)
    // 名称链全没命中时走语义召回（PRD 技能篇 v1.6：口语指称按对象描述召回，如「查仓库可用量的那个技能」）
    return byName ? [byName] : semanticHitsOf(kind, ctx.projectId, query)
  }
  const appHits = find("mcpapp")
  const skillHits = find("skill")
  const agentHits = find("agent")
  // 只有一边能定位到：由它接。多边都能（同名）：跨类型同名，出类型歧义卡让用户选（PRD 技能篇 v1.5 判定表「跨类型同名」列——不默认技能）
  if (appHits.length > 0 && skillHits.length === 0 && agentHits.length === 0) return "mcpapp"
  if (skillHits.length > 0 && appHits.length === 0 && agentHits.length === 0) return "skill"
  if (agentHits.length > 0 && appHits.length === 0 && skillHits.length === 0) return "agent"
  if (appHits.length + skillHits.length + agentHits.length > 1) return { kind: "ambiguous", action: parsed.action, appHits, skillHits, agentHits }
  // 都定不到：智能体里有名字相近的（称谓差，如「销售周报助手」→「销售周报专家」），交给智能体剧本按它的口径回答
  if (query && devStore.agents.some((x) => x.projectId === ctx.projectId && aliasMatch(query, x.name))) return "agent"
  return fallback
}

/** 跨类型同名（类型歧义）：三选一卡，选定后按选定类型的动作集续跑（PRD 技能篇 v1.5 原则 4、AC-45a——不默认技能） */
function devActionAmbiguousScenario(
  ctx: ScenarioContext,
  route: { action?: DevActionKind; appHits: DevCandidate[]; skillHits: DevCandidate[]; agentHits: DevCandidate[] },
): Scenario {
  const kindLabel = (c: DevCandidate) => (c.kind === "skill" ? "技能" : c.kind === "mcpapp" ? "业务组件" : "智能体")
  const all = [...route.skillHits, ...route.appHits, ...route.agentHits]
  // 状态词与卡片状态一致用中文，不把枚举原样摆给用户
  const STATUS_TEXT: Record<string, string> = {
    saved: "已保存", submitted: "审核中", published: "已发布", rejected: "已驳回", withdrawn: "已撤回",
    PENDING_REVIEW: "审核中", REJECTED: "已驳回", DRAFT: "草稿", DISABLED: "已停用",
  }
  const options = all.map((c) => ({ label: `${c.name} · ${c.code}`, description: kindLabel(c) + (c.status ? ` · ${STATUS_TEXT[c.status] ?? c.status}` : "") }))
  // 各类型的动作集：选定类型没有这个动作时按其口径告知，不硬套到另一类型
  const typeActions: Record<string, ReadonlySet<string>> = {
    skill: new Set(["edit", "localTest", "cloudTest", "check", "install", "submit", "export", "withdraw", "delete"]),
    mcpapp: new Set(["edit", "localTest", "cloudTest", "submit", "export", "delete"]),
    agent: new Set(["localTest", "cloudTest", "submit", "withdraw", "export", "delete"]),
  }
  let picked: DevCandidate | undefined
  // 跨类型同名（判定表「同名」列）与跨产物点名多个对象（AC-33a：一次只对一个操作）走同一张三选一卡，说法要分清
  const sameName = new Set(all.map((c) => c.name)).size === 1
  return {
    todos: ["理解要做的动作", "确定对象类型", "执行并汇报"],
    steps: [
      {
        todo: 1,
        reasoning: sameName
          ? `这个名字在当前工程里同时命中了 ${all.length} 个不同类型的对象（${options.map((o) => o.description).join("、")}）。用户没说类型，不能默认技能，全部摆出来让用户选；选定后按该类型的动作集续跑。`
          : `用户一句话点名了 ${all.length} 个不同对象（${options.map((o) => o.description).join("、")}）。按非目标口径一次只对一个对象操作，全部摆出来让用户选；选定后对它续跑。`,
        question: [{ question: sameName
          ? `找到了 ${all.length} 个同名对象，要对哪一个${route.action ? `执行「${ACTION_LABEL[route.action]}」` : "操作"}？`
          : `一次只能对一个对象${route.action ? `执行「${ACTION_LABEL[route.action]}」` : "操作"}，先做哪一个？`, options }],
        onAnswer: (answers) => {
          picked = all.find((c) => `${c.name} · ${c.code}` === answers[0]?.[0])
        },
        then: () => {
          if (!picked) return [{ todo: 2, text: "没有确认要对哪个对象操作，本次不发起。", stop: true }]
          // 记住选定的对象：随后不带名字的动作（「提交」）直接作用到它（上下文优先）
          rememberDevObject(ctx.sessionId, { kind: picked.kind, id: picked.id })
          if (!route.action) return [{ todo: 2, text: `好的，对${kindLabel(picked)}「${picked.name}」操作。请说要执行的动作（如提交、导出、测试）。`, stop: true }]
          if (!typeActions[picked.kind]?.has(route.action)) {
            return [{ todo: 2, text: `${kindLabel(picked)}没有「${ACTION_LABEL[route.action]}」这个动作：校验随提交 / 云端测试执行，撤回由 Console 管理员管理版本。`, stop: true }]
          }
          // 选定类型后按该类型的剧本续跑：动作词 + 类型词（对象取刚记住的上下文，不让用户重复名字）
          const nextCtx = { ...ctx, prompt: `${ACTION_LABEL[route.action]}${picked.kind === "mcpapp" ? "组件" : picked.kind === "agent" ? "智能体" : "技能"}` }
          return picked.kind === "mcpapp" ? devActionMcpAppScenario(nextCtx).steps : picked.kind === "agent" ? devActionAgentScenario(nextCtx).steps : devActionSkillScenario(nextCtx).steps
        },
      },
    ],
  }
}
