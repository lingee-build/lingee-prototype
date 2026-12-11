import { currentDisplayName } from "@/stores/auth"
import { agentProjects, type AgentProject } from "../agent-projects"
import { devStore } from "../dev-store"
import type { Agent } from "../fixtures/dev"
import { uid } from "../latency"
import type { Scenario, ScenarioContext, ScenarioStep } from "./types"
import { encodeArch, type ArchData, type ArchSkill } from "@/ui/render-card/AgentDiagramCards"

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
export const agentMode = () => (sessionStorage.getItem("proto-agent-mode") === "arch" ? "arch" : "spec")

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
const FLOW = ["识别问题类型", "检索指标口径 / SOP（按需）", "调度对应技能", "调用 ERP 接口取数", "按确认口径计算", "展示结果（文本或业务组件）", "写操作前请用户确认"]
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
const docText = (d: AgentProject["decisions"]) => `## ① 目标
为生产主管、车间主任提供统一的生产进度服务，替代人工导出汇总编制月报、逐单排查延期；在制工单延期风险提前预警。所有结论附 ERP 业务数据依据。

## ② 使用人
| 角色 | 关注 |
| --- | --- |
| 生产主管 | 月报、延期归因、风险预警 |
| 车间主任 | 每日进度、工单追踪 |

## ③ 业务场景
| 场景 | 使用人 | 典型问法 |
| --- | --- | --- |
${SCENES.map((x) => `| ${x[0]} | ${x[1]} | ${x[2]} |`).join("\n")}

## ④ 业务口径
${d.map((x) => `- ${x.question}：**${x.answer}**`).join("\n")}

不做：不修改工单、报工等业务单据，不自动调整生产计划。

## ⑤ 智能体架构方案
<!--ARCH-->

| 技能 | 负责 | MCP 接口 | 业务组件 |
| --- | --- | --- | --- |
${SKILLS.map((s) => `| ${s.name} | ${s.duty} | ${toolNames(s)} | ${s.component ? `${s.component.name}（${s.component.relation}）` : "—"} |`).join("\n")}

知识检索：${KNOWLEDGE.map((k) => `${k.name}（${k.scope}）`).join("；")}

## ⑥ 智能体核心流程
<!--FLOW-->

1. 识别问题类型（月报 / 进度 / 工单 / 归因 / 预警）
2. 涉及指标定义或处理建议时，检索「生产指标口径说明」「延期处理 SOP」
3. 调度对应技能，调用 ERP 接口取数
4. 按已确认的业务口径计算
5. 结果较多或需要交互时打开业务组件（生产月报看板、风险工单清单），否则以文本表格输出
6. 发送通知等写操作，先向用户复述对象和内容，确认后执行

## ⑦ MCP 接口依赖
| 接口 | 类型 | 读写 | 使用技能 |
| --- | --- | --- | --- |
${[...new Set(SKILLS.flatMap((s) => s.tools.map((t) => t.name)))].map((name) => {
    const t = SKILLS.flatMap((s) => s.tools).find((x) => x.name === name)!
    return `| ${name} | ${t.kind === "ERP" ? "ERP（星瀚制造云）" : "第三方（云之家）"} | ${t.rw}${t.rw === "写" ? (d[3]?.answer?.startsWith("只列") ? "（本方案不使用）" : "（执行前需确认）") : ""} | ${SKILLS.filter((s) => s.tools.some((x) => x.name === name)).map((s) => s.name).join("、")} |`
  }).join("\n")}
${SKILLS.filter((s) => s.component).map((s) => `| ${s.component!.name} | MCPApp 业务组件（新建） | 读 | ${s.name} |`).join("\n")}

## ⑧ 验收标准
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

// ───────────────────────── 方案二：创建助手，无显性阶段，图示确认 ─────────────────────────

export const archScenario = ({ projectId, sessionId }: ScenarioContext): Scenario => {
  const p = newProject(sessionId)
  let ok = false
  return {
    todos: [],
    pacing: PACING,
    steps: [
      { tools: [{ tool: "skill", title: "ai-partner-creator", output: "已加载智能体创建规范" }] },
      { reasoning: "需求已给出 5 项明确能力，功能方向清楚，不必再问方向。先扫描项目里已有的技能，再查企业上下文，指标和风险口径集中用 ask_user_question 确认。" },
      { tools: [{ tool: "mcp", title: "skill_build", detail: "operation=scan", output: "skills/delivery-notice-query — 发货通知单查询\nskills/realtime-stock-query — 即时库存查询\n与生产进度相关的技能：无，需新建" }] },
      ...DISCOVER,
      { text: "已找到工单、报工、齐套、外协相关的 6 个业务实体和 8 个工具。确认 4 个口径：", question: BUSINESS_QUESTIONS, onAnswer: (a) => applyAnswers(p, a) },
      {
        text: "按你的口径，智能体规划如下：1 个智能体、5 个技能，其中 2 个技能带业务组件，智能体按需检索 2 类知识。",
        card: () => ({
          kind: "kd-agent-arch",
          config: { data: encodeArch(ARCH) },
        }),
      },
      { text: "依赖接口：ERP 只读接口 7 个（工单、工序、报工、齐套、委外、变更）；第三方写接口 1 个（云之家工作通知，发送前确认）；新建业务组件 2 个（生产月报看板、风险工单清单）。" },
      { text: "核心流程如下：", card: () => ({ kind: "kd-agent-flow", config: { steps: FLOW.join("|"), note: "已确认口径：" + p.decisions.map((d) => `${d.question}：${d.answer}`).join("；") } }) },
      {
        question: [opt("确认智能体架构与流程", [["确认，开始生成", "按以上架构生成 5 个技能和智能体。"], ["我要调整", "在对话中说明要增减的能力或流程。"]], false)],
        onAnswer: (a) => {
          ok = (a[0]?.[0] ?? "确认，开始生成") !== "我要调整"
        },
      },
      gate(() => !ok, () => ({ text: "好的，告诉我要调整哪项能力或哪一步流程。" })),
      ...buildSkills().map((s) => gate(() => ok, () => s)),
      ...buildAgent.map((s) => gate(() => ok, () => s)),
      gate(() => ok, () => ({ tools: [{ tool: "mcp", title: "present_artifacts", detail: "kind=ai-partner", output: "已提交智能体卡片" }] })),
      gate(() => ok, () => ({
        text: "**已完成**\n- 「生产进度管理」智能体，关联 5 个技能\n- 指标与风险口径已写入技能和角色设定\n\n**待确认**\n- 通知工具 yzj_send_work_notice 每次发送前需用户确认",
        card: () => materialize(p, projectId),
      })),
    ],
  }
}

export const reconScenario = (ctx: ScenarioContext) => (agentMode() === "arch" ? archScenario(ctx) : specScenario(ctx))
export const weeklyScenario = reconScenario
