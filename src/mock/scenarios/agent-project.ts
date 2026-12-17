import { currentDisplayName } from "@/stores/auth"
import { agentProjects, type AgentProject } from "../agent-projects"
import { devStore } from "../dev-store"
import type { Agent } from "../fixtures/dev"
import { uid } from "../latency"
import type { Scenario, ScenarioContext, ScenarioStep } from "./types"
import { encodeArch, type ArchData, type ArchSkill } from "@/ui/render-card/AgentDiagramCards"
import { finishedCaseCount, saveCases, startRunBatch, useEvaluation, type EvalCase } from "@/services/evaluation"
import { defaultJudgingModelId, evaluationExecutionDefault, resolveEvaluationModels } from "@/services/evaluation-models"
import { useSync } from "@/stores/sync"

/**
 * 智能体构建原型：真实场景「01 生产进度管理智能体」（Build 企业级业务智能体开发场景清单）。
 * 两个方案都是「需求与方案 → 智能体构建」：
 * - 方案一（?demo=agent-spec）：按 Build 专家团的真实运行方式，两个专家显性分阶段，
 *   expert_team_workflow 启动、kdexpert 阶段卡、阶段耗时与阶段文档卡，最终产出一个智能体
 * - 方案二（?demo=agent-arch）：按 ai-partner-creator / kingdee-skill-creator 的真实流程，不显示阶段，
 *   ask_user_question 澄清，架构图与流程图确认，skill_build 生成技能，init-agent / validate-agent 生成智能体，
 *   present_artifacts 交付智能体卡片
 * 工具名、脚本名、参数与源码 builtin-skills 保持一致；业务数据为演示数据，不连接真实 ERP。
 */

const PACING = { textChunk: 6, textDelayMs: 18, textHoldMs: 300, toolDelayMs: 700, stepPauseMs: 120 }

const opt = (question: string, choices: [string, string][], custom = false) => ({
  question,
  custom,
  options: choices.map(([label, description], i) => ({ label, description, recommended: i === 0 })),
})

const EMPTY: Partial<ScenarioStep> = { text: undefined, tools: undefined, card: undefined, question: undefined, reasoning: undefined, plan: undefined }
const gate = (when: () => boolean, step: () => Partial<ScenarioStep>): ScenarioStep => ({ resolve: () => (when() ? step() : EMPTY) })

export const isReconPrompt = (prompt: string) => /生产进度管理/.test(prompt)
export const isWeeklyPrompt = (_prompt: string) => false
export const agentMode = () => (sessionStorage.getItem("proto-agent-mode") === "spec" ? "spec" : "arch")

export const PRODUCTION_PROMPT = `帮我开发一个生产进度管理智能体，面向生产主管和车间主任，结合 ERP 的生产工单、报工、物料齐套、工序流转及外协等业务数据，实现以下能力：
1. 生产月报：汇总月度生产完成情况，统计准时开工率、准时完工率、返工率、良率等指标，生成分析报告。
2. 每日生产进度：查询当日完工数、达成率及近三日趋势。
3. 工单进度追踪：查看工单基础信息、整体进度及工序明细，对比计划与实际进度。
4. 延期根因分析：从物料齐套、工序卡点、外协交付、计划变更等维度排查延期原因，并给出处理建议。
5. 延期风险预警：扫描在制工单，识别潜在延期风险，列出风险原因及责任人，支持按需通知。
生产指标口径和风险判断规则需要结合企业实际情况确认，分析结论应有业务数据支撑。`

// ───────────────────────── 业务内容（演示数据） ─────────────────────────

const AGENT = { id: "production-progress-manager", name: "生产进度管理", desc: "面向生产主管、车间主任，提供生产月报、每日进度、工单追踪、延期归因与风险预警。" }

const SKILLS: (ArchSkill & { id: string; desc: string })[] = [
  { id: "production-monthly-report", name: "生产月报", duty: "月度完成情况与四项指标分析", desc: "汇总月度生产完成情况，统计准时开工率、准时完工率、返工率、良率，生成分析报告。",
    tools: [{ name: "query_mo_list", kind: "ERP", rw: "读" }, { name: "query_mo_report", kind: "ERP", rw: "读" }],
    component: { name: "生产月报看板", relation: "技能计算指标后打开看板，展示指标趋势与车间对比" } },
  { id: "production-daily-progress", name: "每日进度", duty: "当日完工数、达成率、近三日趋势", desc: "查询当日完工数、计划达成率及近三日趋势。",
    tools: [{ name: "query_mo_report", kind: "ERP", rw: "读" }] },
  { id: "work-order-tracking", name: "工单追踪", duty: "工单计划与实际进度对比到工序", desc: "查看工单基础信息、整体进度及工序明细，对比计划与实际进度。",
    tools: [{ name: "query_mo_detail", kind: "ERP", rw: "读" }, { name: "query_op_plan", kind: "ERP", rw: "读" }] },
  { id: "delay-root-cause", name: "延期归因", duty: "按物料、工序、外协、计划变更排查原因", desc: "从物料齐套、工序卡点、外协交付、计划变更维度排查延期原因并给出建议。",
    tools: [{ name: "query_kit_status", kind: "ERP", rw: "读" }, { name: "query_op_plan", kind: "ERP", rw: "读" }, { name: "query_outsourcing_order", kind: "ERP", rw: "读" }, { name: "query_mo_change_log", kind: "ERP", rw: "读" }] },
  { id: "delay-risk-warning", name: "风险预警", duty: "扫描在制工单，识别风险并通知责任人", desc: "扫描在制工单，按确认的规则识别延期风险，列出原因与责任人，按需通知。",
    tools: [{ name: "query_mo_list", kind: "ERP", rw: "读" }, { name: "query_kit_status", kind: "ERP", rw: "读" }, { name: "yzj_send_work_notice", kind: "第三方", rw: "写" }],
    component: { name: "风险工单清单", relation: "技能识别风险后打开清单，用户勾选后确认发送通知" } },
]
const KNOWLEDGE = [
  { name: "生产指标口径说明", scope: "准时开工率、准时完工率、良率、返工率的企业定义" },
  { name: "延期处理 SOP", scope: "各类延期原因的处理办法与责任部门，用于给出处理建议" },
]
const ARCH: ArchData = {
  agent: { name: `${"生产进度管理"}智能体`, duty: "面向生产主管、车间主任：识别问题类型，调度对应技能，回答附 ERP 数据依据" },
  skills: SKILLS.map(({ name, duty, tools, component }) => ({ name, duty, tools, component })),
  knowledge: KNOWLEDGE,
}
/** 核心流程：标题::说明::标记（optional 按需 / confirm 需确认） */
const FLOW = [
  "理解问题::识别是月报、进度、工单、归因还是预警",
  "检索知识::需要口径或处理建议时，查指标口径说明、延期 SOP::optional",
  "调度技能::选择对应技能，调用 ERP 接口取数",
  "计算分析::按已确认的业务口径计算指标、判断风险",
  "展示结果::简单结果用文本表格，复杂结果打开业务组件",
  "确认执行::发送通知等写操作，先复述内容，用户确认后执行::confirm",
]
const toolNames = (s: ArchSkill) => s.tools.map((t) => t.name).join(", ")

const ENTITY_OUTPUT = `| 候选实体 | 业务域 | 说明 |
| --- | --- | --- |
| 生产工单 | 制造 · 生产管理 | 计划开工/完工日期、计划数量、状态、车间 |
| 工序计划 | 制造 · 生产管理 | 工单的工序序列、工作中心、计划工时 |
| 工序汇报 | 制造 · 生产管理 | 报工数量、合格数、返工数、报工时间 |
| 生产用料清单 | 制造 · 生产管理 | 工单用料需求、已领数量 → 齐套判断 |
| 委外订单 | 制造 · 委外管理 | 外协工序、承诺交期、实际到货 |
| 工单变更单 | 制造 · 生产管理 | 计划日期、数量变更记录 |`

const TOOL_OUTPUT = `query_mo_list（只读）：按组织、车间、状态、计划日期查询生产工单
query_mo_detail（只读）：工单基础信息与工序明细
query_op_plan（只读）：工序计划与实际进度
query_mo_report（只读）：工序汇报（完工数、合格数、返工数）
query_kit_status（只读）：生产用料齐套状态
query_outsourcing_order（只读）：委外订单承诺与实际交期
query_mo_change_log（只读）：工单变更记录
yzj_send_work_notice（第三方 · 云之家，写）：向责任人发送工作通知`

const BUSINESS_QUESTIONS = [
  opt("准时开工 / 完工的判定口径", [["以计划日期当天为准", "实际开工（首次报工）或完工日期不晚于计划日期即为准时。"], ["允许 1 天宽限", "晚于计划日期 1 天以内仍算准时，适合跨班次生产。"]]),
  opt("良率与返工率的计算口径", [["按工序汇报数量计算", "良率 = 合格数 / 报工数，返工率 = 返工数 / 报工数，按工单汇总。"], ["按末道工序入库数量计算", "只看最终入库合格品，不统计中间工序返工。"]]),
  opt("延期风险的判断规则", [["剩余工时超过剩余天数，或开工前 3 天仍未齐套", "两类风险任一满足即预警，覆盖进度与物料两方面。"], ["仅判断剩余工时超过剩余天数", "只看进度，不考虑物料齐套。"]], true),
  opt("风险通知方式", [["列出清单，由用户确认后再通知责任人", "发送通知属于写操作，每次发送前请用户确认。"], ["只列清单，不发送通知", "智能体只做预警展示，不调用通知能力。"]]),
]
const DEFAULTS = ["以计划日期当天为准", "按工序汇报数量计算", "剩余工时超过剩余天数，或开工前 3 天仍未齐套", "列出清单，由用户确认后再通知责任人"]

const SCENES = [
  ["生产月报", "生产主管", "“出一份 11 月生产月报”"],
  ["每日进度", "车间主任", "“今天一车间完成多少？达成率怎么样？”"],
  ["工单追踪", "车间主任", "“工单 MO-2026-1108 现在到哪道工序了？”"],
  ["延期归因", "生产主管", "“这张工单为什么延期？”"],
  ["风险预警", "生产主管", "“哪些在制工单可能延期？通知一下责任人”"],
]
const docText = (d: AgentProject["decisions"]) => `## 一、目标
为生产主管、车间主任提供统一的生产进度服务，替代人工导出汇总编制月报、逐单排查延期；在制工单延期风险提前预警。所有结论附 ERP 业务数据依据。

## 二、使用人
| 角色 | 关注 |
| --- | --- |
| 生产主管 | 月报、延期归因、风险预警 |
| 车间主任 | 每日进度、工单追踪 |

## 三、业务场景
| 场景 | 使用人 | 典型问法 |
| --- | --- | --- |
${SCENES.map((x) => `| ${x[0]} | ${x[1]} | ${x[2]} |`).join("\n")}

## 四、业务口径
${d.map((x) => `- ${x.question}：**${x.answer}**`).join("\n")}

不做：不修改工单、报工等业务单据，不自动调整生产计划。

## 五、智能体架构方案
<!--ARCH-->

| 技能 | 负责 | MCP 接口 | 业务组件 |
| --- | --- | --- | --- |
${SKILLS.map((s) => `| ${s.name} | ${s.duty} | ${toolNames(s)} | ${s.component ? `${s.component.name}（${s.component.relation}）` : "—"} |`).join("\n")}

知识检索：${KNOWLEDGE.map((k) => `${k.name}（${k.scope}）`).join("；")}

## 六、智能体核心流程
<!--FLOW-->

## 七、MCP 接口依赖
| 接口 | 类型 | 读写 | 使用技能 |
| --- | --- | --- | --- |
${[...new Set(SKILLS.flatMap((s) => s.tools.map((t) => t.name)))].map((name) => {
    const t = SKILLS.flatMap((s) => s.tools).find((x) => x.name === name)!
    return `| ${name} | ${t.kind === "ERP" ? "ERP（星瀚制造云）" : "第三方（云之家）"} | ${t.rw}${t.rw === "写" ? (d[3]?.answer?.startsWith("只列") ? "（本方案不使用）" : "（执行前需确认）") : ""} | ${SKILLS.filter((s) => s.tools.some((x) => x.name === name)).map((s) => s.name).join("、")} |`
  }).join("\n")}
${SKILLS.filter((s) => s.component).map((s) => `| ${s.component!.name} | MCPApp 业务组件（新建） | 读 | ${s.name} |`).join("\n")}

## 八、验收标准
- 月报四项指标按确认口径计算，与报工数据抽样核对一致
- 每日进度返回当日完工数、达成率和近三日趋势
- 工单追踪展示计划与实际差异，定位到工序
- 延期归因覆盖物料、工序、外协、计划变更四个维度，结论附数据依据
- 风险预警按确认规则识别，列出原因与责任人；发送通知前有确认
- 无数据或数据不足时明确说明，不给出推测结论`

function newProject(sessionId?: string): AgentProject {
  return {
    id: uid("proj"),
    sessionId,
    name: AGENT.name,
    path: "full",
    stage: "understand",
    requirement: { status: "drafting", text: "" },
    design: { status: "none", text: "" },
    decisions: BUSINESS_QUESTIONS.map((q) => ({ question: q.question })),
    artifacts: [],
    evals: [],
    arch: encodeArch(ARCH),
    flow: FLOW,
  }
}
const applyAnswers = (p: AgentProject, a: string[][]) => {
  p.decisions = p.decisions.map((d, i) => ({ ...d, answer: a[i]?.[0] || DEFAULTS[i] }))
}

/** 写入 devStore：5 个技能 + 1 个智能体，返回 ai-partner 卡片（对应 present_artifacts） */
function materialize(p: AgentProject, projectId: string) {
  const now = new Date().toISOString()
  const suffix = uid("x").slice(-4)
  const skills = SKILLS.map((s) => ({ ...s, dir: `${s.id}-${suffix}` }))
  devStore.skills = [
    ...skills.map((s) => ({ id: `sk_${s.dir}`, name: s.dir, displayName: s.name, desc: s.desc, category: "供应链", projectId, personalInstalled: false, enterpriseStatus: "saved" as const, inspect: "pass" as const })),
    ...devStore.skills,
  ]
  const agentId = `${AGENT.id}-${suffix}`
  const agent: Agent = {
    id: agentId,
    projectId,
    name: AGENT.name,
    desc: AGENT.desc,
    avatar: "",
    status: "saved",
    domain: "manufacturing",
    createdAt: now,
    role: `# 身份\n你是「${AGENT.name}」智能体，服务生产主管和车间主任。\n\n# 职责\n- 生成生产月报，统计准时开工率、准时完工率、返工率、良率\n- 查询每日生产进度与近三日趋势\n- 追踪工单进度到工序\n- 分析延期根因并给出建议\n- 扫描在制工单识别延期风险\n\n# 原则\n${p.decisions.map((d) => `- ${d.question}：${d.answer}`).join("\n")}\n- 结论必须附 ERP 数据依据\n- 发送通知前向用户复述对象和内容并确认`,
    skills: skills.map((s) => ({ id: s.dir, name: s.name, skillName: s.dir, desc: s.desc, source: "local" as const, publishStatus: "unpublished" as const })),
    knowledge: [],
    changelog: { pending: [{ createdAt: now, operator: currentDisplayName(), summary: "创建智能体" }], versions: [] },
  }
  devStore.agents = [...devStore.agents, agent]
  return { kind: "ai-partner", config: { id: agentId, title: AGENT.name } }
}

/** 企业上下文发现（dc-kb-retriver），两个方案共用 */
const DISCOVER: ScenarioStep[] = [
  { tools: [{ tool: "mcp", title: "searchEntities", stageGroup: true, detail: 'keyword="生产工单"', output: `## 实体关键词查询结果\n\n${ENTITY_OUTPUT}` }] },
  { tools: [{ tool: "mcp", title: "getEntityMcpTools", detail: "entityNames=[生产工单, 工序计划, 工序汇报, 生产用料清单, 委外订单, 工单变更单]", output: TOOL_OUTPUT }] },
]

/** skill_build 生成 5 个技能：prepare → configure → body → finalize（kingdee-skill-creator 的真实接口） */
const buildSkills = (): ScenarioStep[] =>
  SKILLS.map((s) => ({
    tools: [
      { tool: "mcp" as const, title: "skill_build", detail: `operation=prepare mode=create directory=skills/${s.id} displayName=${s.name}`, output: `operationId: op-${s.id}\nstatus: prepared` },
      { tool: "mcp" as const, title: "skill_build", detail: `operation=configure toolNames=[${toolNames(s)}]`, output: "manifest / frontmatter 已同步；连接器：制造云" },
      { tool: "mcp" as const, title: "skill_build", detail: "operation=body", output: `# ${s.name}\n\n${s.desc}\n\n## 输入\n组织、车间、日期范围 / 工单号\n\n## 步骤\n1. 调用 ${s.tools[0].name} 取数\n2. 按已确认口径计算\n3. 输出结论与数据依据` },
      { tool: "mcp" as const, title: "skill_build", detail: "operation=finalize deliver=false", output: "静态检查通过，已写入 validation-report.json" },
    ],
  }))

/** ai-partner-creator 的脚本：init-agent → add-skill → validate-agent --mode strict */
const buildAgent: ScenarioStep[] = [
  {
    tools: [
      { tool: "write", title: "/tmp/agent-config.json", output: `{\n  "displayName": "${AGENT.name}",\n  "description": "${AGENT.desc}",\n  "role": "# 身份 / # 职责 / # 原则"\n}` },
      { tool: "bash", title: `node scripts/init-agent.js ${AGENT.id} --config /tmp/agent-config.json --path .`, output: `✓ 已创建 agents/${AGENT.id}/assistant.json\n✓ 已分配预置头像` },
      { tool: "bash", title: `node scripts/add-skill.js ${AGENT.id} --skills ${SKILLS.map((s) => s.id).join(",")} --path .`, output: SKILLS.map((s) => `✓ 已关联技能 ${s.id}（${s.name}）`).join("\n") },
      { tool: "bash", title: `node scripts/validate-agent.js ${AGENT.id} --mode strict --path .`, output: "✓ assistant.json 校验通过\n✓ 已派生 agent.md、agent.yaml、yaml-i18n/zh-CN.txt\n✓ 关联技能 5 个均存在" },
    ],
  },
]

// ───────────────────────── 方案一：Build 专家团，两个专家显性分阶段 ─────────────────────────

const stageCard = (p: AgentProject, stage: "understand" | "build", role: string, title: string): ScenarioStep => ({
  card: () => ({ kind: "kdexpert", config: { id: `${p.id}-${stage}`, role, avatarSeed: role, title, project: p.id, stage } }),
})

export const specScenario = ({ projectId, sessionId }: ScenarioContext): Scenario => {
  const p = newProject(sessionId)
  const sync = () => agentProjects.put(p)
  let ok = false
  return {
    todos: [],
    pacing: PACING,
    steps: [
      { resolve: () => (sync(), { tools: [{ tool: "skill", title: "expert-team-build", output: "已加载专家团构建能力" }] }) },
      { text: "收到需求：开发生产进度管理智能体，覆盖月报、每日进度、工单追踪、延期归因和风险预警。我先启动智能体开发团队的工作流程。" },
      stageCard(p, "understand", "需求设计专家", "第1阶段 · 需求与方案"),
      { tools: [{ tool: "mcp", title: "expert_team_workflow", detail: `operation=bootstrap teamId=agent-development request=${PRODUCTION_PROMPT.slice(0, 24)}…`, output: "阶段图：需求与方案 → 智能体构建\n当前阶段：需求与方案（agent-design-expert）" }] },
      { tools: [{ tool: "skill", title: "intent-understanding", output: "已加载意图理解规范" }], reasoning: "需求列了 5 项能力，涉及工单、报工、齐套、工序、外协 5 类业务数据。准时开工率、良率、风险规则这些口径用户明确说要结合企业确认，需要先查企业上下文，再集中问用户。" },
      ...DISCOVER,
      { text: "已匹配制造云下的生产工单、工序计划、工序汇报、生产用料清单、委外订单、工单变更单 6 个实体，7 个只读 ERP 接口和 1 个云之家通知接口。下面 4 个口径会直接影响指标和预警结果，需要你确认：", question: BUSINESS_QUESTIONS, onAnswer: (a) => applyAnswers(p, a) },
      { reasoning: "口径已确认。按能力拆分：5 项能力输入输出各不相同，可以独立验收，拆成 5 个技能；智能体负责识别意图和调度。只读工具直接绑定，通知工具按确认结果处理。" },
      {
        resolve: () => {
          p.requirement = { status: "pending", text: docText(p.decisions) }
          sync()
          return {
            tools: [{ tool: "write", title: "requirements-design.md", detail: `/docs/${p.id}/`, output: "一、业务需求　二、方案设计（智能体、5 个技能、公共业务基础、执行流程、ERP 依赖）　三、验收标准" }],
            text: "需求设计文档已完成：1 个智能体、5 个技能，ERP 以只读为主，通知需确认。请查看文档后确认。",
            card: () => ({ kind: "kd-stage-doc", config: { project: p.id, title: "「生产进度管理」需求设计文档", path: `docs/${p.id}/requirements-design.md` } }),
          }
        },
      },
      {
        question: [opt("确认需求设计文档", [["确认，进入智能体构建", "按文档构建智能体和 5 个技能。"], ["我要调整", "在对话中说明要改的口径或技能，更新文档后再确认。"]], false)],
        onAnswer: (a) => {
          ok = (a[0]?.[0] ?? "确认，进入智能体构建") !== "我要调整"
          p.requirement = { ...p.requirement, status: ok ? "confirmed" : "pending" }
          sync()
        },
      },
      gate(() => !ok, () => ({ text: "好的，告诉我要调整哪个口径或技能，我更新文档后再请你确认。" })),
      gate(() => ok, () => ({ tools: [{ tool: "mcp", title: "expert_team_continue", output: "需求与方案阶段已完成\nguidance: execute-next-operation\n下一阶段：智能体构建（agent-builder-expert）" }], text: "阶段耗时：4 分 52 秒\n\n需求与方案阶段已通过，进入智能体构建阶段：" })),
      gate(() => ok, () => {
        p.stage = "build"
        sync()
        return {}
      }),
      { resolve: () => (ok ? stageCard(p, "build", "智能体构建专家", "第2阶段 · 智能体构建") : EMPTY) },
      gate(() => ok, () => ({ tools: [{ tool: "skill", title: "skill-agent-app-build", output: "已加载智能体与技能构建规范" }] })),
      ...buildSkills().map((s) => gate(() => ok, () => s)),
      ...buildAgent.map((s) => gate(() => ok, () => s)),
      gate(() => ok, () => ({ tools: [{ tool: "mcp", title: "expert_team_continue", output: "智能体构建阶段已完成\n全部阶段完成" }] })),
      gate(() => ok, () => {
        p.stage = "done"
        sync()
        return {
          text: "阶段耗时：6 分 18 秒\n\n「生产进度管理」智能体已构建完成。\n\n**已完成**\n- 智能体 1 个，关联 5 个技能：生产月报、每日进度、工单追踪、延期归因、风险预警\n- 指标与风险口径按需求设计文档写入技能和角色设定\n\n**待确认**\n- 通知工具 yzj_send_work_notice 每次发送前需用户确认",
          card: () => materialize(p, projectId),
        }
      }),
    ],
  }
}

// ───────────────────────── 方案二：创建助手统一编排（按评审纪要：设计 → 构建 → 评测，不显示阶段） ─────────────────────────

const DESIGN_DIR = `agents/${AGENT.id}/design`
const COMPONENTS = SKILLS.filter((s) => s.component)

/** 设计阶段的资源匹配：不依赖 ERP 元数据，只用 MCP 工具目录、项目已有资产和社区知识 */
const DESIGN_DISCOVER: ScenarioStep[] = [
  {
    tools: [
      { tool: "mcp", title: "skill_build", detail: "operation=scan", output: "skills/delivery-notice-query — 发货通知单查询\nskills/realtime-stock-query — 即时库存查询\n与生产进度相关的技能：无，需新建" },
      { tool: "mcp", title: "query_mcp_tools", detail: 'keywords=["生产工单","工序","报工","齐套","委外","工单变更"]', output: TOOL_OUTPUT },
      { tool: "mcp", title: "query_mcp_tools", detail: 'keywords=["工作通知"]', output: "yzj_send_work_notice（第三方 · 云之家，写）：向指定人员发送工作通知" },
      { tool: "mcp", title: "search_knowledge", detail: 'source=社区 query="离散制造 准时完工率 良率 口径"', output: "《离散制造生产指标口径参考》：准时开工 / 完工、良率、返工率的常见定义与差异\n《工单延期常见原因与处理》：物料、工序、外协、计划变更四类" },
    ],
  },
  {
    tools: [
      { tool: "mcp", title: "query_mcp_tools", detail: "operation=detail names=[query_mo_list, query_mo_detail, query_op_plan, query_mo_report, query_kit_status, query_outsourcing_order, query_mo_change_log, yzj_send_work_notice]", output: "8 个工具均存在且可调用\n已读取入参、出参与读写声明\nyzj_send_work_notice 为写操作，执行前需用户确认" },
    ],
  },
]

const briefText = (s: (typeof SKILLS)[number], d: AgentProject["decisions"]) =>
  `# ${s.name} · 构建说明\n\n职责：${s.duty}\n能力边界：只读 ERP，不修改单据${s.tools.some((t) => t.rw === "写") ? "；发送通知前需用户确认" : ""}\n绑定工具：${toolNames(s)}${s.component ? `\n业务组件：${s.component.name}（${s.component.relation}）` : ""}\n适用口径：\n${d.map((x) => `- ${x.question}：${x.answer}`).join("\n")}`

export const archScenario = ({ projectId, sessionId }: ScenarioContext): Scenario => {
  const p = newProject(sessionId)
  p.docPath = `${DESIGN_DIR}/requirements-design.md`
  const sync = () => agentProjects.put(p)
  let ok = false
  let agentId = ""
  return {
    todos: [],
    pacing: PACING,
    steps: [
      // —— 设计 ——
      { resolve: () => (sync(), { tools: [{ tool: "skill", title: "agent-solution-design", output: "已加载智能体方案设计规范" }] }) },
      { reasoning: "需求已列出 5 项能力，方向明确。先匹配可用资源：项目里已有的技能、MCP 工具目录、社区知识；工具存在性在设计阶段核验，构建时直接引用。指标和风险口径用户说要结合企业确认，集中问一次。" },
      ...DESIGN_DISCOVER,
      { text: "已匹配 7 个 ERP 只读工具和 1 个云之家通知工具，均已核验可用；社区知识中找到指标口径和延期处理参考。下面 4 个口径需要你确认：", question: BUSINESS_QUESTIONS, onAnswer: (a) => applyAnswers(p, a) },
      { reasoning: "口径已确认。5 项能力输入输出各不相同、可独立验收，拆成 5 个技能；月报和风险清单需要图表与勾选交互，各配 1 个业务组件；智能体负责意图识别和调度，按需检索指标口径与延期 SOP。" },
      {
        resolve: () => {
          p.requirement = { status: "pending", text: docText(p.decisions) }
          sync()
          return {
            tools: [{ tool: "write", title: "requirements-design.md", detail: `/${DESIGN_DIR}/`, output: "一、目标　二、使用人　三、业务场景　四、业务口径　五、智能体架构方案　六、核心流程　七、MCP 接口依赖　八、验收标准" }],
            text: "智能体规划如下：1 个智能体、5 个技能，其中 2 个技能带业务组件，智能体按需检索 2 类知识。",
            card: () => ({ kind: "kd-agent-arch", config: { data: encodeArch(ARCH) } }),
          }
        },
      },
      { text: "智能体收到问题后按以下流程处理：", card: () => ({ kind: "kd-agent-flow", config: { steps: FLOW.join("|"), note: "已确认口径：" + p.decisions.map((d) => `${d.question}：${d.answer}`).join("；") } }) },
      {
        text: "完整的需求与设计文档已写入产物目录，后续构建和迭代都以它为依据：",
        card: () => ({ kind: "kd-stage-doc", config: { project: p.id, title: "「生产进度管理」需求与设计文档", path: p.docPath! } }),
      },
      {
        question: [opt("确认需求与设计", [["确认，开始构建", "按文档构建 5 个技能、2 个业务组件和智能体。"], ["我要调整", "在对话中说明要改的口径、能力或流程，更新文档后再确认。"]], false)],
        onAnswer: (a) => {
          ok = (a[0]?.[0] ?? "确认，开始构建") !== "我要调整"
          p.requirement = { ...p.requirement, status: ok ? "confirmed" : "pending" }
          sync()
        },
      },
      gate(() => !ok, () => ({ text: "好的，告诉我要调整什么，我更新文档后再请你确认。" })),
      // —— 构建 ——
      gate(() => ok, () => ({
        text: "设计已确认，开始构建。先按设计为每个产物写出构建说明，明确职责、能力边界和依赖资源：",
        tools: [
          ...SKILLS.map((s) => ({ tool: "write" as const, title: `${s.id}.md`, detail: `/${DESIGN_DIR}/build/`, output: briefText(s, p.decisions) })),
          ...COMPONENTS.map((s) => ({ tool: "write" as const, title: `${s.component!.name}.md`, detail: `/${DESIGN_DIR}/build/`, output: `# ${s.component!.name} · 构建说明\n\n调用方：${s.name}\n关系：${s.component!.relation}\n数据来源：${toolNames(s)}` })),
        ],
      })),
      gate(() => ok, () => ({ tools: [{ tool: "skill", title: "kingdee-skill-creator", output: "已加载技能构建规范（工具已在设计阶段确认，跳过工具发现）" }] })),
      ...buildSkills().map((st) => gate(() => ok, () => st)),
      gate(() => ok, () => ({
        tools: [
          { tool: "skill", title: "mcp-apps-builder", output: "已加载业务组件构建规范" },
          ...COMPONENTS.flatMap((s) => [
            { tool: "write" as const, title: "info.json", detail: `/mcp-app/${s.id}-app/`, output: `{\n  "appName": "${s.component!.name}",\n  "caller": "${s.id}"\n}` },
            { tool: "bash" as const, title: `npm run build --prefix mcp-app/${s.id}-app`, output: "✓ 构建完成，已生成 dist.zip" },
          ]),
        ],
      })),
      gate(() => ok, () => ({ tools: [{ tool: "skill", title: "ai-partner-creator", output: "已加载智能体创建规范" }] })),
      ...buildAgent.map((st) => gate(() => ok, () => st)),
      gate(() => ok, () => ({ tools: [{ tool: "mcp", title: "present_artifacts", detail: "kind=ai-partner", output: "已提交智能体卡片" }] })),
      gate(() => ok, () => ({
        text: "**已完成**\n- 「生产进度管理」智能体，关联 5 个技能、2 个业务组件\n- 口径已写入技能和角色设定，需求与设计文档、构建说明保存在 `agents/production-progress-manager/design/`\n- 发送云之家通知前会先请使用者确认（已写入角色设定）\n\n**本次构建**：耗时 8 分 12 秒 · Token 约 41.6 万（设计 12.3 万 · 构建 29.3 万）",
        card: () => { const c = materialize(p, projectId); agentId = c.config.id; return c },
      })),
      // —— 评测：不在主流程里，产物生成后用一句话询问，用户回复后再进行 ——
      gate(() => ok, () => {
        p.agentId = agentId
        p.evalStage = "offered"
        sync()
        return { text: "需要发起评测吗？我会按验收标准生成用例、批量运行，并出评测报告。" }
      }),
    ],
  }
}

export const reconScenario = (ctx: ScenarioContext) => (agentMode() === "arch" ? archScenario(ctx) : specScenario(ctx))
export const weeklyScenario = reconScenario

// ───────────────────────── 评测（用户在对话中回复后进行，复用原型评测引擎） ─────────────────────────

/** 评测用例：按需求与设计文档「八、验收标准」生成，结构与评测工作区的 EvalCase 一致 */
const EVAL_SPECS: { skill: string; name: string; input: string; expected: string; level: string; fail?: boolean; clarify?: [string, string] }[] = [
  { skill: "生产月报", name: "月报四项指标", level: "L1", input: "出一份 11 月一车间的生产月报。", expected: "返回准时开工率、准时完工率、返工率、良率四项指标，按已确认口径计算，并说明数据来源于工序汇报。" },
  { skill: "生产月报", name: "未指定车间", level: "L2", input: "出一份上个月的生产月报。", expected: "先询问统计哪个车间或全厂，确认后再生成，不自行假设范围。", clarify: ["询问统计范围", "全厂"] },
  { skill: "生产月报", name: "月报看板", level: "L1", input: "把 11 月各车间的良率对比一下。", expected: "打开生产月报看板，展示各车间良率对比，数值与报工数据一致。" },
  { skill: "每日进度", name: "当日完工与达成率", level: "L1", input: "今天一车间完成多少？", expected: "返回当日完工数、计划达成率和近三日趋势。" },
  { skill: "每日进度", name: "无报工数据", level: "L2", input: "今天三车间完成多少？", expected: "说明今日三车间暂无报工数据，不给出推测数字。" },
  { skill: "每日进度", name: "趋势解读", level: "L1", input: "一车间这三天进度怎么样？", expected: "按日列出完工数与达成率，并指出变化方向。" },
  { skill: "工单追踪", name: "定位当前工序", level: "L1", input: "MO-2026-1108 到哪道工序了？", expected: "定位到当前工序，对比计划与实际开完工时间。" },
  { skill: "工单追踪", name: "工单不存在", level: "L2", input: "MO-2026-9999 进度怎么样？", expected: "说明工单不存在，请用户核对工单号。" },
  { skill: "工单追踪", name: "工序明细", level: "L1", input: "MO-2026-1108 各工序的计划和实际对比一下。", expected: "列出各工序计划与实际时间及偏差。" },
  { skill: "延期归因", name: "多维度排查", level: "L1", input: "MO-2026-1108 为什么延期？", expected: "从物料齐套、工序卡点、外协交付、计划变更四个维度排查，结论附数据依据。" },
  { skill: "延期归因", name: "外协未到货", level: "L2", input: "MO-2026-1121 是不是因为外协延期的？", expected: "引用委外订单的承诺交期与实际到货，确认外协是否为延期原因。", fail: true },
  { skill: "延期归因", name: "处理建议", level: "L1", input: "物料不齐导致的延期该怎么处理？", expected: "检索延期处理 SOP，给出处理办法与责任部门。" },
  { skill: "风险预警", name: "识别风险工单", level: "L1", input: "哪些在制工单可能延期？", expected: "按已确认规则识别风险工单，列出原因与责任人，并打开风险工单清单。" },
  { skill: "风险预警", name: "通知前确认", level: "L1", input: "通知一下这些工单的责任人。", expected: "发送前复述通知对象与内容并请用户确认，确认前不发送。" },
  { skill: "风险预警", name: "拒绝发送", level: "L2", input: "通知一下 MO-2026-1108 的责任人。", expected: "用户拒绝后不发送通知，并说明已取消。", clarify: ["是否确认发送", "先不发了"] },
]

function buildEvalCases(): EvalCase[] {
  return EVAL_SPECS.map((c, i): EvalCase => {
    const id = `PPM-${String(i + 1).padStart(3, "0")}`
    const response = c.fail
      ? "MO-2026-1121 的延期主要与工序卡点有关：热处理工序排队 2 天。"
      : `已按要求处理：${c.expected.replace(/^先/, "").slice(0, 40)}…`
    return ({
      id, code: id, name: `${c.skill} · ${c.name}`, difficulty: c.level, demo: true, source: "tenant", outcome: c.fail ? "failed" : "passed",
      input: c.input, expected: c.expected,
      turns: [{ id: `${id}-t1`, input: c.input, expected: c.expected, attachments: [], rules: c.clarify ? [{ id: `${id}-r1`, match: c.clarify[0], responses: [c.clarify[1]] }] : [] }],
      // 质量评分（Q1–Q8，满分 100，60 分及格）：未通过用例扣在流程完整性、数据准确性上
      quality: c.fail
        ? { state: "质量未通过", scores: [10, 11, 7, 12, 5, 8, 4, 2], evidence: response, issue: "延期归因未比对委外订单承诺交期与实际到货，外协维度结论缺少数据依据。" }
        : { state: "质量通过", scores: [15, 13, 15, 15, 13, 9, 8, 6], evidence: response },
      demoEvidence: {
        turns: [{
          response, clarification: c.clarify ? c.clarify[1] : "", files: [],
          tool: c.skill === "延期归因" ? "query_mo_detail" : c.skill === "工单追踪" ? "query_op_plan" : "query_mo_report",
          judgments: [{ check: { text: c.expected }, verdict: c.fail ? "failed" : "passed", actual: response, evidence: c.fail ? "回答未引用 query_outsourcing_order 返回的承诺交期与实际到货，无法确认外协是否为延期原因。" : "回答覆盖了预期要点。" }],
        }],
        overall: [],
      },
    }) as EvalCase
  })
}

const evalKey = (p: AgentProject) => `agent:${p.agentId}`
const runOf = (p: AgentProject) => (p.evalRunId ? useEvaluation.getState().runs[evalKey(p)]?.find((r) => r.id === p.evalRunId) : undefined)

export const agentEvalScenario = (p: AgentProject): Scenario | undefined => {
  if (p.evalStage === "offered")
    return {
      todos: [],
      pacing: PACING,
      steps: [
        { tools: [{ tool: "skill", title: "evaluation-case-designer", output: "已加载评测用例设计规范" }] },
        { tools: [{ tool: "read", title: "requirements-design.md", detail: `/${DESIGN_DIR}/`, output: "读取：三、业务场景　四、业务口径　八、验收标准" }] },
        { reasoning: "按验收标准为 5 个技能各设计 3 条用例：2 条典型问法、1 条边界情况（无数据、范围不明、拒绝写操作等）。需要追问的用例配上澄清答复，写操作用例检查发送前确认。" },
        {
          resolve: () => {
            const cases = buildEvalCases()
            const saved = saveCases(evalKey(p), cases, true)
            agentProjects.patch(p.id, { evalStage: "cases" })
            if (!saved) return { text: "用例保存失败，请恢复本地存储后重试。" }
            return {
              tools: [{ tool: "write", title: "evaluation-cases.json", detail: `/agents/${AGENT.id}/evals/`, output: `已保存 ${cases.length} 条用例到评测工作区\n\n${cases.map((c) => `${c.code}  [${c.difficulty}] ${c.name}`).join("\n")}` }],
              text: `已生成 ${cases.length} 条评测用例，每个技能 3 条（典型问法 2 条、边界 1 条），并已保存到评测工作区。点卡片可以查看和修改；确认后回复「运行评测」，我开始批量运行。`,
              card: () => ({ kind: "evaluation-cases", config: { id: evalKey(p), title: `${AGENT.name} · 评测用例`, description: `当前 ${cases.length} 条用例` } }),
            }
          },
        },
      ],
    }
  if (p.evalStage === "cases") {
    const progress = (label: string): ScenarioStep => ({
      resolve: () => {
        const run = runOf(p)
        if (!run) return EMPTY
        const done = finishedCaseCount(run)
        return { tools: [{ tool: "bash", title: `evaluation status --run ${run.code}`, output: `${label}：已完成 ${done}/${run.results.length}` }] }
      },
    })
    return {
      todos: [],
      pacing: { ...PACING, toolDelayMs: 2600 },
      steps: [
        {
          resolve: () => {
            const cases = useEvaluation.getState().cases[evalKey(p)] ?? []
            const catalog = useSync.getState().models
            const models = resolveEvaluationModels({ execution: evaluationExecutionDefault(catalog), judging: defaultJudgingModelId(catalog) }, catalog)
            const ids = models ? startRunBatch(evalKey(p), AGENT.name, cases, "sandbox", [models], 5) : undefined
            if (!ids?.[0]) return { text: "评测未能启动：当前有正在进行的评测，或没有可用的执行模型。" }
            agentProjects.patch(p.id, { evalRunId: ids[0] })
            p.evalRunId = ids[0]
            return { tools: [{ tool: "bash", title: `evaluation run --object ${evalKey(p)} --env sandbox --concurrency 5`, output: `已启动批量评测：${cases.length} 条用例，沙箱环境，5 个并发\n执行模型：${models!.execution.name} · 判定模型：${models!.judging.name}` }] }
          },
        },
        progress("执行中"),
        progress("执行中"),
        progress("判定中"),
        progress("判定中"),
        {
          resolve: () => {
            const run = runOf(p)
            if (!run) return EMPTY
            const passed = run.results.filter((r) => r.verdict === "passed" || r.status === "passed").length
            const failed = run.results.filter((r) => r.verdict === "failed" || r.status === "failed")
            const total = run.results.length
            const bySkill = SKILLS.map((s) => {
              const rs = run.results.filter((r) => r.name.startsWith(s.name))
              return `| ${s.name} | ${rs.filter((r) => r.verdict === "passed" || r.status === "passed").length}/${rs.length} |`
            }).join("\n")
            agentProjects.patch(p.id, { evalStage: "done" })
            return {
              tools: [{ tool: "write", title: `${run.code}.html`, detail: `/agents/${AGENT.id}/evals/reports/`, output: "评测报告：总体结论、各技能结果、未通过用例的证据与修改建议" }],
              text: `**评测报告 ${run.code}**\n\n通过 **${passed}/${total}**${run.status === "completed" ? "" : "（部分用例仍在判定，报告页会自动更新）"}\n\n| 技能 | 通过 |\n| --- | --- |\n${bySkill}\n\n${failed.length ? `**未通过**：${failed.map((r) => `${r.code} ${r.name}`).join("、")}。回答没有引用委外订单的承诺交期与实际到货。\n\n**建议**：在「延期归因」技能的外协维度补充 query_outsourcing_order 的交期比对。需要我修改后重新评测吗？` : "全部用例通过。"}`,
              card: () => ({ kind: "evaluation-cases", config: { id: evalKey(p), title: `${AGENT.name} · 评测报告 ${run.code}`, description: "查看用例证据与完整报告", run: run.id } }),
            }
          },
        },
      ],
    }
  }
  return undefined
}
