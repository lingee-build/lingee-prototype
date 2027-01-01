export type ReviewStatus = "saved" | "submitted" | "published" | "rejected" | "withdrawn"

/**
 * 发布范围：两个独立开关。Build 不存这份数据，展示时都从 Console 取（见 services/console-scope.ts）；
 * 只在首次发布时由 Build 随提交带上默认值或开发者勾选的值。
 */
export interface SkillScope {
  /** 上架技能商城 */
  mall: boolean
  /** 下发 Build */
  build: boolean
}

export interface Skill {
  id: string
  name: string
  displayName: string
  desc: string
  category: string
  projectId: string
  /** 个人通道是否已安装 */
  personalInstalled: boolean
  /** 企业分发通道的审核状态 */
  enterpriseStatus: ReviewStatus
  /** 是否发布过：从未发布过的技能（含首次提交被驳回、撤回）再次提交仍算首次发布，可以选发布范围 */
  everPublished?: boolean
  /** 企业分发通道有未同步的本地修改（按内容比对：本地内容与该通道远端记录不一致；远端无记录按空基准） */
  entChanged?: boolean
  /** 个人自用通道有未同步的本地修改（同上口径） */
  perChanged?: boolean
  reason?: string
  /** 上次检查结论；没检查过则为空 */
  inspect?: "pass" | "fail"
  /** 引用工具不存在（N3）已在修复会话里确认过处理方式（移除 / 保留），再次检查不再算不通过 */
  n3Resolved?: boolean
  /** 引用的业务组件 appCode：技能本地测试时，模型通过技能调用此组件渲染 */
  componentRef?: string
  /** 多个业务组件的完整引用清单；保留 componentRef 兼容只关联一个组件的存量技能 */
  componentRefs?: string[]
  /** 技能所在目录的相对路径（如 skills/my-skill 或 .claude/skills/code-reviewer），用于详情和删除确认展示 */
  location?: string
  /** 复制自官方智能体的技能：记录官方来源与所属的本机智能体（只能随该智能体整包提交） */
  origin?: StandardOrigin
  /** 技能依赖的连接器类型（定制技能可改，只能选企业已启用的类型） */
  connectorType?: string
}

export type ModelLevel = "auto" | "fast" | "expert" | "ultra"

/** 智能体里挂的一条技能（对应 assistant.json 的 skills 项） */
export interface AgentSkill {
  id: string
  name: string
  skillName: string
  desc: string
  builtin?: boolean
  /** 添加时的来源：本地技能（本项目）/ 更多技能（技能商城） */
  source?: "local" | "marketplace"
  publishStatus?: "unpublished" | "reviewing" | "published"
}

/** 智能体挂载的一条知识关联：企业知识按目录关联，个人知识按单篇文档 */
export interface KnowledgeBinding {
  id: string
  name: string
  path: string
  kind: "catalog" | "document"
  scope: "enterprise" | "personal"
  updatedAt?: string
  /** 复制自官方的知识关联：不能删改，只能新增 */
  locked?: boolean
  /** 仅个人知识：文件大小与审核状态（0 待审核 / 1 已驳回 / 2 已通过） */
  size?: number
  status?: 0 | 1 | 2
  reviewComment?: string
}

export interface AgentChangeRecord {
  createdAt: string
  operator: string
  summary: string
  /** 技能变更记录的事件类型标签（按变更对象分类）；智能体记录不带 */
  kind?: "create" | "meta" | "tools" | "steps" | "files"
}

/** 版本说明分节（PRD-技能版本说明 功能点1）：分类三节（新增/删除/变更）+ 整体说明 */
export interface VersionSection {
  key: "added" | "removed" | "changed" | "overall"
  lines: string[]
}

export interface AgentVersion {
  version: string
  releasedAt: string
  operator: string
  summary?: string
  lines: string[]
  /** 版本说明分节：新格式版本带分节；旧格式版本与智能体不传，走圆点列表降级展示 */
  sections?: VersionSection[]
  /** 版本发布渠道（技能：企业提交 / 个人提交）；换通道不升号时同一节点带多个标记（基线 PRD 多通道规则）；不传则不显示渠道标签 */
  channels?: ("enterprise" | "personal")[]
  /** 技能版本状态（审核中 / 已发布 / 已驳回）；智能体版本不带 */
  status?: "submitted" | "published" | "rejected"
  /** 撤回动作时间：撤回时版本记录留痕（不作为独立状态），变更记录回到本地修改 */
  withdrawnAt?: string
}

export interface AgentDisplayInfo {
  targetAudience: string[]
  detailedIntroduction: { coreValue: string; coreAdvantage: string }
  businessScenarios: Array<{ title: string; problem: string; solution: string; question?: string }>
  exampleQuestion: string
}

export interface Agent {
  /** 智能体编码，同时是目录名 */
  id: string
  projectId: string
  name: string
  desc: string
  avatar: string
  status: ReviewStatus
  /** 云端审核状态；本地有未提交修改时卡片显示「已保存」并用它做提示 */
  backendStatus?: ReviewStatus
  isChanged?: boolean
  rejectionRemark?: string
  domain: string
  createdAt: string
  displayInfo?: AgentDisplayInfo
  allowModelSwitch?: boolean
  defaultModelLevel?: ModelLevel
  role: string
  skills: AgentSkill[]
  knowledge: KnowledgeBinding[]
  changelog: { pending: AgentChangeRecord[]; versions: AgentVersion[] }
  /** 智能体用途：业务智能体（Work 使用，默认）/ 开发智能体（Build 使用） */
  purpose?: AgentPurpose
  /** 开发智能体：启用的 Build 原生开发工具 id（见 features/dev-agent/catalog.ts） */
  devTools?: string[]
  /** 开发智能体：依赖的技能 / 连接器，发布前检测使用 */
  devDeps?: DevAgentDep[]
  /** 标签（业务 / 开发智能体通用，可多个） */
  tags?: string[]
  /** 开发智能体的示例问法（1-3 条） */
  exampleQuestions?: string[]
  /** 开发智能体团队配置（purpose 为 devTeam 时） */
  team?: DevTeamConfig
  /** 复制自官方智能体：官方来源、版本与原编码（来源记录，随提交带给企业后台） */
  origin?: StandardOrigin
  /** 连接器类型：标品下载的智能体随包带来，只读 */
  connectorType?: string
}

/** 标品血缘：从哪个标品、哪个版本下载，原编码是什么，属于哪个本机智能体 */
export interface StandardOrigin {
  standardId: string
  standardName: string
  version: string
  /** 资源在标品中的原编码 */
  sourceCode: string
  /** 所属的本机智能体编码（智能体自己也填自己） */
  agentId: string
}
export type AgentPurpose = "business" | "dev" | "devTeam"
/** 开发智能体团队：按流水线顺序执行，队长为其中一名成员 */
export interface DevTeamConfig {
  captain: string
  steps: Array<{ agentId: string; duty: string }>
  /** 开发流程：一个团队可有多条流程，每条流程按阶段顺序执行 */
  flows?: DevTeamFlow[]
}
export interface DevTeamFlow {
  name: string
  desc: string
  stages: Array<{ name: string; desc: string; agentId: string }>
}
export interface DevAgentDep {
  name: string
  kind: "技能" | "连接器"
  /** 不可用原因；为空表示可用 */
  issue?: string
}

export type McpAppStatus = "DRAFT" | "PENDING_REVIEW" | "PUBLISHED" | "REJECTED" | "OFFLINE"

/** tmanage 状态接口返回的连接器项（线上 ConnectorStatusVO）：上传后才有，connectorName 由服务端解析 */
export interface McpAppConnectorStatus {
  type: string
  code: string
  connectorName: string
  relateTools: Array<{ name: string; writeArtifact: string }>
}

export interface McpApp {
  appCode: string
  appName: string
  appDescription: string
  projectId: string
  /** 线上状态；空字符串 = 暂存（从未提交） */
  mcpStatus: McpAppStatus | ""
  /** 本地构建状态：null 未构建 / success 已构建 / failed 构建失败 / stale 打包后代码又有改动（待重新打包） */
  buildStatus: string | null
  tested: boolean
  /** source 源码包可重新构建；dist 成品包没有源码 */
  packageKind: "source" | "dist" | null
  version: string
  /** 开发者显示名；缺省时详情里回退到当前登录账号 */
  developer?: string
  /** Console 上当前生效的版本；从未提交时为空 */
  onlineVersion?: string
  /** archive.json 里的 tmanage 快照（connectors）：状态查询时与 onlineStatus 一起写入并落盘；从未提交时为空 */
  connectors?: McpAppConnectorStatus[]
  artifacts: Array<{ version: string; createdAt: string; changeDesc: string }>
  /** info.json 内容，检查页签按它逐项核对 */
  info: Record<string, unknown> | null
  reviewRemark?: string
  /** 是否发布过：决定「需处理」内的排序（已下架 > 发布后被驳回 > 首次驳回） */
  everPublished?: boolean
  /** 驳回 / 下架的处理人与时间 */
  reviewer?: string
  reviewedAt?: string
  /** 复制自官方的业务组件：记录官方来源与所属的本机智能体 */
  origin?: StandardOrigin
}

/**
 * 演示数据覆盖的情况：
 * - 发货通知单查询：已上架商城、本地有修改 → 引用它的智能体要等它单独审核通过才能提交
 * - 即时库存查询：发布后的修改正在单独审核（审核锁）
 * - 采购订单下推入库：首次发布被驳回
 * - 办理请假申请 / 薪资条查询与解释：单独审核中
 * - 费用报销提交 / 应收账龄分析：未提交 → 引用它们的智能体不能提交
 * - 供应商准入核查：首次发布正在单独审核（审核锁）
 * - 价格表批量调价：已发布，下发 Build
 * - 客户信用评估：已发布、本地有修改 → 需先提交
 * - 合同条款审查：审核中撤回、内容无变化（撤回态→覆盖组）
 * - 资产盘点助手：审核中撤回、内容有修改（撤回态→覆盖组）
 */
const rawSkills: Skill[] = [
  { id: "sale-order-management-eval-demo", name: "sale-order-management-eval-demo", displayName: "销售订单管理（评测演示）", desc: "查询销售订单及其商品明细。", category: "供应链", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_roll_dice", name: "roll-dice", displayName: "掷骰子", desc: "掷一颗六面骰；遇到含糊要求时先询问，确认后再掷。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_delivery", name: "delivery-notice-query", displayName: "发货通知单查询", desc: "按单据编号、状态和通知日期组合筛选发货通知单，返回分页列表或物料行明细，查询为空时提示调整条件。", category: "供应链", projectId: "scm-skills", personalInstalled: true, enterpriseStatus: "published", entChanged: true, perChanged: false },
  { id: "sk_stock", name: "realtime-stock-query", displayName: "即时库存查询", desc: "按物料、仓库、仓位查询即时库存与可用量，支持批号与辅助属性维度展开。", category: "供应链", projectId: "scm-skills", personalInstalled: true, enterpriseStatus: "submitted", everPublished: true, entChanged: true, componentRef: "kdcloud_scm_stock_table" },
  { id: "sk_purchase", name: "purchase-order-push", displayName: "采购订单下推入库", desc: "校验采购订单可入库数量后下推生成采购入库单，超收时给出明确提示并阻止提交。", category: "供应链", projectId: "scm-skills", personalInstalled: false, enterpriseStatus: "rejected", reason: "缺少超收场景的处理说明，请补充后重新提交。", entChanged: true },
  { id: "sk_leave", name: "leave-request", displayName: "办理请假申请", desc: "通过对话收集假期类型、起止日期、事由与代理人，自动校验剩余假期天数，生成请假单草稿并在确认后提交。", category: "人力资源", projectId: "hr-assistant", personalInstalled: true, enterpriseStatus: "submitted", entChanged: false, perChanged: true, componentRef: "kdcloud_hr_leave_form" },
  // 撤回态演示：审核中撤回后、内容未再编辑（entChanged=false → 较撤回时版本无变化）
  { id: "sk_withdrawn", name: "contract-review", displayName: "合同条款审查", desc: "解析合同文本，识别风险条款并标注修改建议，支持按条款类型筛选与导出审查报告。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "withdrawn", everPublished: true, entChanged: false },
  // 撤回态演示：撤回后内容有修改（entChanged=true → 较撤回时版本有变化）
  { id: "sk_withdrawn_changed", name: "asset-inventory", displayName: "资产盘点助手", desc: "扫描固定资产标签自动生成盘点报告，支持折旧预测与异常预警。", category: "效率", projectId: "workspace", personalInstalled: false, enterpriseStatus: "withdrawn", everPublished: true, entChanged: true },
  { id: "sk_expense", name: "expense-claim-submit", displayName: "费用报销提交", desc: "分步收集费用类型、金额、发生日期和票据附件，超过限额时提醒走额外审批流程。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_salary", name: "payslip-explain", displayName: "薪资条查询与解释", desc: "查询指定月份薪资条，并用通俗语言解释各项扣款与补贴的计算依据。", category: "人力资源", projectId: "hr-assistant", personalInstalled: true, enterpriseStatus: "submitted", everPublished: true },
  { id: "sk_supplier", name: "supplier-onboarding-check", displayName: "供应商准入核查", desc: "汇总供应商资质、历史交付与质量评分，输出准入建议和风险点清单。", category: "供应链", projectId: "scm-skills", personalInstalled: false, enterpriseStatus: "submitted" },
  { id: "sk_price", name: "price-batch-adjust", displayName: "价格表批量调价", desc: "按物料分组或供应商批量调整采购价格表，支持按百分比或固定金额调价，调价前先给出影响范围预览。", category: "供应链", projectId: "scm-skills", personalInstalled: false, enterpriseStatus: "published" },
  { id: "sk_ar", name: "ar-aging-analysis", displayName: "应收账龄分析", desc: "按客户与账期区间统计应收余额，标记逾期重点客户并给出催收优先级。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_credit", name: "customer-credit-check", displayName: "客户信用评估", desc: "结合历史回款、逾期次数与授信额度评估客户信用等级，给出是否放单的建议。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "published", entChanged: true },
  { id: "sk_invoice", name: "invoice-auto-recognize", displayName: "发票自动识别", desc: "识别增值税发票的关键字段并结构化输出，自动校验发票代码与号码一致性。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", componentRef: "kdcloud_deleted_invoice_card" },
  { id: "sk_remote_demo", name: "remote-place-search", displayName: "周边门店搜索", desc: "按当前位置与关键字搜索周边门店，结果渲染到门店搜索结果组件中。", category: "商业", projectId: "workspace", personalInstalled: false, enterpriseStatus: "submitted", componentRef: "kdcloud_remote_demo" },
  // 智能体个人安装演示：「销售周报专家」关联的三个技能
  { id: "sk_sales_order_query", name: "sales-order-query", displayName: "销售订单查询", desc: "按客户、销售员和日期区间查询销售订单及执行进度，返回订单明细。", category: "供应链", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_sales_stats", name: "sales-data-stats", displayName: "销售数据统计", desc: "按周汇总销售额、订单量、回款额，并与上周、去年同期做对比。", category: "供应链", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_weekly_report", name: "weekly-report-gen", displayName: "周报生成", desc: "根据统计结果生成结构化销售周报，包含业绩概览、重点客户与下周计划。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_contract", name: "contract-smart-review", displayName: "合同智能审查", desc: "解析合同文本，识别风险条款与不利条款，逐条给出修改建议。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  // ── 跨工具技能：从其他 AI 工具目录扫描进来，只有 SKILL.md，缺 Lingee Build 规范文件 ──
  { id: "sk_claude_code_review", name: "code-reviewer", displayName: "代码审查", desc: "审查 Git diff 中的代码变更，识别潜在问题、风格违规和安全隐患，给出逐条修改建议。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", location: "/Users/demo/projects/supply-chain/.claude/skills/code-reviewer" },
  { id: "sk_claude_commit", name: "commit-helper", displayName: "提交信息生成", desc: "根据 Git diff 自动生成符合 Conventional Commits 规范的提交信息，支持中英文。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", location: "/Users/demo/projects/supply-chain/.claude/skills/commit-helper" },
  { id: "sk_kiro_test", name: "test-generator", displayName: "测试用例生成", desc: "分析源码函数签名与业务逻辑，自动生成边界用例和异常用例的测试代码。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", location: "/Users/demo/projects/supply-chain/.kiro/skills/test-generator" },
  { id: "sk_cursor_refactor", name: "refactor-assist", displayName: "重构助手", desc: "识别代码中的坏味道（长函数、重复代码、过深嵌套），给出重构建议和步骤。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", location: "/Users/demo/projects/supply-chain/.cursor/skills/refactor-assist" },
  { id: "sk_qoder_db_query", name: "eb-db-query", displayName: "数据库查询助手", desc: "将自然语言转换为 SQL 查询，支持多表关联和聚合，执行后以表格形式返回结果。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", location: "/Users/demo/projects/supply-chain/.qoder/skills/eb-db-query" },
  // ── 一并提交演示：「差旅报销助手」「考勤请假助手」引用的技能 ──
  { id: "sk_trip_apply", name: "business-trip-apply", displayName: "出差申请", desc: "收集出差事由、行程与预算，生成出差申请单草稿并在确认后提交。", category: "人力资源", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", inspect: "pass", componentRef: "kdcloud_hr_trip_form" },
  { id: "sk_approval_track", name: "approval-progress-query", displayName: "审批进度查询", desc: "按单据编号查询审批进度，以时间线展示当前节点与处理人。", category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "published", inspect: "pass", componentRef: "kdcloud_bpm_approval_flow" },
  // ── 会话发起的演示数据（PRD-会话方式发起-技能 AC-22a / AC-32）：名称或描述缺失、显示名相同的技能 ──
  // 刚新建、还没填描述：云端测试 / 提交前的必填校验会拦下它
  { id: "sk_stock_ledger_export", name: "stock-ledger-export", displayName: "库存台账导出", desc: "", category: "供应链", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  // 两个显示名都叫「合同审查」的技能（目录不同）：说「检查一下合同审查」时不能猜，列出候选让用户选
  { id: "sk_contract_review_a", name: "contract-review-purchase", displayName: "合同审查", desc: "审查采购合同的付款条款、违约责任与税率约定，标出对己方不利的条款。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
  { id: "sk_contract_review_b", name: "contract-review-sales", displayName: "合同审查", desc: "审查销售合同的交付节点、验收标准与质保条款，给出修改建议。", category: "财务", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved" },
]
/** 发布过 = 已发布，或者显式标记（发布后的修改正在审核） */
export const skills: Skill[] = rawSkills.map((skill) => ({ ...skill, everPublished: skill.everPublished ?? skill.enterpriseStatus === "published" }))

/**
 * Console 侧的发布范围（只给已发布的技能）。Build 不存，每次展示都从这里取。
 * 存量技能怎么换算成两个开关由 Console 处理，Build 直接用返回值。
 */
export const consoleScopes: Record<string, SkillScope> = {
  "delivery-notice-query": { mall: true, build: false },
  "realtime-stock-query": { mall: false, build: false },
  "payslip-explain": { mall: false, build: false },
  "price-batch-adjust": { mall: false, build: true },
  "customer-credit-check": { mall: false, build: false },
}

const skillRef = (id: string, source: AgentSkill["source"] = "local"): AgentSkill => {
  const skill = skills.find((x) => x.id === id)!
  return {
    id: skill.name,
    name: skill.displayName,
    skillName: skill.name,
    desc: skill.desc,
    source,
    publishStatus: skill.enterpriseStatus === "submitted" ? "reviewing" : skill.everPublished ? "published" : "unpublished",
  }
}

const catalog = (id: string, name: string, path: string): KnowledgeBinding => ({ id, name, path, kind: "catalog", scope: "enterprise", updatedAt: "2026-09-18T08:00:00Z" })

const role = (name: string, duty: string, rules: string[]) =>
  `# 角色\n你是「${name}」，${duty}\n\n# 工作方式\n${rules.map((rule, i) => `${i + 1}. ${rule}`).join("\n")}\n\n# 边界\n- 不确定的制度条款先检索知识库，查不到就明确告知并建议联系对应负责人\n- 涉及提交、审批等写操作前，必须向用户复述关键信息并得到确认`

const baseAgents: Agent[] = [
  {
    id: "contract-review", projectId: "workspace", name: "合同审查助手", desc: "按合同模板与法务条款库逐条审查合同风险，输出修改建议。", avatar: "/preset-agent-avatar-2.png",
    status: "published", backendStatus: "published", domain: "finance", createdAt: "2026-11-20T02:00:00Z", purpose: "business", tags: ["法务", "合同"],
    role: role("合同审查助手", "帮助业务人员在签署前审查合同风险。", ["先识别合同类型与关键主体", "逐条对照法务条款库标注风险等级", "给出可直接替换的修改建议"]),
    skills: [{ id: "sk_expense", name: "费用报销提交", skillName: "expense-claim-submit", desc: "分步收集费用类型、金额、发生日期和票据附件，超限额时提醒走额外审批。", source: "local" }], knowledge: [],
    changelog: { pending: [], versions: [{ version: "1.0.0", releasedAt: "2026-11-20T08:00:00Z", operator: "梁平贤", lines: ["首次发布至 Work"] }] },
  },
  {
    id: "pur-reconcile", projectId: "workspace", name: "采购对账助手", desc: "按采购订单与入库单自动对账，差异逐条列出原因并给出处理建议。", avatar: "/avatar-agent-1.png",
    status: "saved", domain: "procurement", createdAt: "2026-12-18T02:00:00Z", purpose: "business",
    role: role("采购对账助手", "帮助采购员快速完成对账。", ["先拉取当期的采购订单与入库单", "按供应商与物料逐条比对", "差异给出原因与处理建议"]),
    skills: [{ id: "sk_expense", name: "费用报销提交", skillName: "expense-claim-submit", desc: "分步收集费用类型、金额、发生日期和票据附件，超限额时提醒走额外审批。", source: "local" }], knowledge: [],
    changelog: { pending: [], versions: [] },
    tags: ["采购", "对账"],
  },
  {
    id: "pur-delivery-team", projectId: "workspace", name: "采购需求交付团队", desc: "需求设计 → 技能开发 → 自动化测试，按流水线把采购需求交付为可用技能。", avatar: "/avatar-agent-2.png",
    status: "saved", domain: "dev", createdAt: "2026-11-26T02:00:00Z", purpose: "devTeam", role: "", skills: [], knowledge: [],
    team: { captain: "req-design-expert", steps: [
      { agentId: "req-design-expert", duty: "澄清采购需求，输出用户故事与验收标准" },
      { agentId: "erp-skill-expert", duty: "按验收标准生成标准技能与脚本" },
      { agentId: "auto-test-expert", duty: "执行测试用例，输出缺陷与覆盖率报告" },
    ], flows: [
      { name: "需求交付", desc: "从需求澄清到技能交付，再由独立测试验收", stages: [
        { name: "需求设计", desc: "澄清采购业务目标与角色，输出用户故事与可验证的验收标准", agentId: "req-design-expert" },
        { name: "技能开发", desc: "按验收标准查询 ERP 业务本体，生成标准技能目录、脚本与参考文件", agentId: "erp-skill-expert" },
        { name: "测试验收", desc: "独立执行用例，核对验收标准与回归影响，给出缺陷与覆盖率报告", agentId: "auto-test-expert" },
      ] },
      { name: "缺陷修复", desc: "定位根因后做最小改动修复，再经回归验证确认", stages: [
        { name: "根因定位", desc: "复现问题并按日志定位到具体脚本与规则", agentId: "erp-skill-expert" },
        { name: "回归验证", desc: "复跑缺陷场景与相关用例，确认修复生效并给出剩余风险", agentId: "auto-test-expert" },
      ] },
    ] },
    tags: ["采购", "需求交付", "流水线"],
    exampleQuestions: ["把采购订单异常检测需求交付成可用技能", "库存查询技能偶发超时，定位并修复", "修复完成后做一次回归验证"],
    changelog: { pending: [], versions: [{ version: "1.0.0", releasedAt: "2026-11-26T08:00:00Z", operator: "张乐", lines: ["首次发布"] }] },
  },
  {
    id: "erp-skill-expert", projectId: "workspace", name: "ERP 技能开发专家", desc: "按金蝶标准技能规范生成 SKILL.md、脚本与参考文件，并完成规范检测与测试。", avatar: "/avatar-agent-1.png",
    status: "saved", domain: "dev", createdAt: "2026-11-24T02:00:00Z", purpose: "dev",
    role: role("ERP 技能开发专家", "帮助开发者把 ERP 业务需求沉淀为标准技能。", ["先查询 ERP 业务本体，确认单据与字段", "按标准技能目录结构生成产物", "生成后执行规范检测与测试，问题逐条修复"]),
    skills: [], knowledge: [], devTools: ["skill-create", "file-rw", "script-exec", "erp-ontology", "spec-check", "test-run"],
    tags: ["ERP", "技能开发", "规范检测"], exampleQuestions: ["生成采购订单异常检测技能", "把这个技能按金蝶规范补齐 SKILL.md", "为库存查询技能补充测试用例"],
    devDeps: [{ name: "金蝶技能规范检测", kind: "技能" }, { name: "ERP 业务本体服务", kind: "连接器" }],
    changelog: { pending: [], versions: [{ version: "1.0.0", releasedAt: "2026-11-24T08:00:00Z", operator: "梁平贤", lines: ["首次发布"] }] },
  },
  {
    id: "req-design-expert", projectId: "workspace", name: "需求设计专家", desc: "把业务诉求整理为用户故事、交互流程与验收标准，输出可评审的需求文档。", avatar: "/avatar-agent-2.png",
    status: "saved", domain: "dev", createdAt: "2026-11-25T02:00:00Z", purpose: "dev",
    role: role("需求设计专家", "帮助产品经理与实施顾问梳理需求。", ["先澄清业务目标与角色", "按主流程、分支、异常整理交互", "每条需求附可验证的验收标准"]),
    skills: [], knowledge: [], devTools: ["file-rw", "erp-ontology"],
    tags: ["需求分析", "验收设计"], exampleQuestions: ["把这段业务诉求整理成用户故事和验收标准"],
    devDeps: [{ name: "ERP 业务本体服务", kind: "连接器" }],
    changelog: { pending: [{ createdAt: "2026-11-25T02:00:00Z", operator: "梁平贤", summary: "创建智能体" }], versions: [] },
  },
  {
    id: "auto-test-expert", projectId: "workspace", name: "自动化测试专家", desc: "根据需求与代码生成自动化测试用例并执行，汇总缺陷与覆盖率报告。", avatar: "/avatar-agent-3.png",
    status: "saved", domain: "dev", createdAt: "2026-11-23T02:00:00Z", purpose: "dev",
    role: role("自动化测试专家", "帮助开发者补齐自动化测试。", ["先读取需求与改动文件确定测试范围", "用例覆盖主流程、边界与异常", "执行后输出失败原因与修复建议"]),
    skills: [], knowledge: [], devTools: ["file-rw", "script-exec", "test-run"],
    tags: ["质量保障", "自动化测试"], exampleQuestions: ["为采购订单下推入库单生成测试用例并执行", "汇总本次改动的缺陷与覆盖率"],
    devDeps: [{ name: "测试数据生成", kind: "技能", issue: "技能未发布，团队成员无权使用" }, { name: "测试环境连接器", kind: "连接器" }],
    changelog: { pending: [], versions: [{ version: "1.0.0", releasedAt: "2026-11-23T08:00:00Z", operator: "梁平贤", lines: ["首次提交团队共享"] }] },
  },
  {
    id: "sales-weekly-expert", projectId: "workspace", name: "销售周报专家", desc: "自动汇总本周销售订单与业绩数据，生成可直接发送的销售周报。", avatar: "/preset-agent-avatar-1.png", purpose: "business",
    status: "saved", domain: "sales", createdAt: "2026-11-16T02:00:00Z", defaultModelLevel: "auto",
    role: role("销售周报专家", "帮助销售经理按周汇总订单与业绩，生成销售周报。", ["先确认统计周期与组织范围", "数据结论附上对比口径（环比 / 同比）", "周报按「业绩概览 / 重点客户 / 风险与下周计划」组织"]),
    skills: [skillRef("sk_sales_order_query"), skillRef("sk_sales_stats"), skillRef("sk_weekly_report")],
    knowledge: [catalog("kc_sales_policy", "销售管理制度", "销售制度/销售管理制度")],
    changelog: { pending: [{ createdAt: "2026-11-16T02:00:00Z", operator: "梁平贤", summary: "创建智能体" }], versions: [] },
  },
  { id: "inventory-review", projectId: "scm-skills", name: "库存核对助手", desc: "查询可用库存并导出明细，供仓库人员逐项核对。", avatar: "/avatar-agent-1.png", status: "saved", domain: "supply-chain", createdAt: "2026-11-11T02:00:00Z", role: "按物料和仓库查询库存，并生成可核对的明细。", skills: [skillRef("sk_stock")], knowledge: [], changelog: { pending: [], versions: [] }, purpose: "business" },
  {
    id: "scm-collab-assistant", projectId: "scm-skills", name: "供应链协同助手", desc: "覆盖采购、库存、发货全链路的问答与单据处理，能够跨单据追溯上下游关系。", avatar: "/preset-agent-avatar-1.png", purpose: "business",
    status: "published", backendStatus: "published", domain: "supply-chain", createdAt: "2026-03-02T02:00:00Z", defaultModelLevel: "expert",
    role: role("供应链协同助手", "负责解答采购、库存、发货相关问题，并协助处理单据。", ["先确认用户关心的单据类型与组织范围", "查询结果用表格呈现，超过 20 行时先给汇总", "发现上下游数量不一致时主动提示"]),
    skills: [skillRef("sk_delivery"), skillRef("sk_stock")], knowledge: [catalog("kc_scm", "供应链制度", "供应链制度")],
    changelog: {
      pending: [
        { createdAt: "2026-10-15T08:20:00Z", operator: "张乐", summary: "优化采购订单查询规则，补充组织与日期筛选。" },
      ],
      versions: [
        { version: "1.0.0", releasedAt: "2026-09-18T01:30:00Z", operator: "梁平贤", summary: "供应链协同助手首次发布", lines: ["接入采购、库存、发货查询技能，支持上下游单据追溯。", "关联供应链制度知识库，提供业务流程问答。"] },
        { version: "1.0.1", releasedAt: "2026-10-10T06:00:00Z", operator: "张乐", summary: "完善销售履约协同能力", lines: ["接入销售履约智能体，支持订单到回款的进度跟踪。"] },
      ],
    },
  },
  {
    id: "hr-assistant", projectId: "hr-assistant", name: "HR 智能助手", desc: "解答假期、薪资、入转调离等员工高频问题，并可代为发起请假与证明开具。", avatar: "/preset-agent-avatar-2.png", purpose: "business",
    status: "submitted", backendStatus: "submitted", domain: "hr", createdAt: "2026-08-21T03:20:00Z", allowModelSwitch: true, defaultModelLevel: "auto",
    role: role("HR 智能助手", "面向全体员工解答人事制度问题，并代办请假、开具证明等事务。", ["回答制度问题时引用知识库原文并给出条款出处", "办理请假前校验剩余假期天数", "薪资类问题只回答本人数据"]),
    skills: [skillRef("sk_leave"), skillRef("sk_salary")],
    knowledge: [
      catalog("kc_hr_attendance", "考勤与假期", "人事制度/考勤与假期"),
      catalog("kc_hr_salary", "薪酬福利", "人事制度/薪酬福利"),
      { id: "kp_1", name: "2026 年度调休安排.pdf", path: "2026 年度调休安排.pdf", kind: "document", scope: "personal", size: 482133, status: 0, updatedAt: "2026-09-28T06:12:00Z" },
    ],
    changelog: {
      pending: [],
      versions: [
        { version: "1.0.0", releasedAt: "2026-08-25T09:30:00Z", operator: "梁平先", lines: [] },
        { version: "1.0.1", releasedAt: "2026-09-12T07:10:00Z", operator: "梁平先", summary: "补充薪资条解释能力", lines: ["新增技能「薪资条查询与解释」", "知识范围调整：新增关联 目录「薪酬福利」"] },
      ],
    },
  },
  {
    id: "expense-advisor", projectId: "workspace", name: "财务报销顾问", desc: "指导员工按制度填写报销单，自动识别票据并校验费用标准。", avatar: "/preset-agent-avatar-3.png", purpose: "business",
    status: "saved", domain: "finance", createdAt: "2026-09-30T08:00:00Z",
    displayInfo: {
      targetAudience: ["报销申请人", "财务审核员"],
      detailedIntroduction: {
        coreValue: "把费用制度转成可操作的报销步骤，帮助员工在提交前补齐材料。",
        coreAdvantage: "结合票据信息和费用标准检查填报内容，并说明超标费用的审批要求。",
      },
      businessScenarios: [
        { title: "差旅报销", problem: "出差回来后，不清楚交通和住宿需要哪些票据。", solution: "根据差旅日期和费用类型列出所需材料，并提示需要补充的信息。", question: "去北京出差三天，报销要准备哪些票据？" },
        { title: "超标费用处理", problem: "实际住宿金额超出标准，不知道是否可以报销。", solution: "说明超标金额与对应制度，提示额外审批流程。", question: "住宿超标 200 元还能报销吗？" },
      ],
      exampleQuestion: "上周出差的住宿费超标了，怎么报销？",
    },
    role: role("财务报销顾问", "帮助员工按公司费用制度完成报销。", ["先问清费用类型与发生日期", "超过标准的费用提示需要额外审批", "票据不清晰时请用户重新上传"]),
    skills: [skillRef("sk_expense"), skillRef("sk_delivery", "marketplace"), skillRef("sk_price", "marketplace")], knowledge: [catalog("kc_fin_expense", "费用报销制度", "财务制度/费用报销制度")],
    changelog: { pending: [{ createdAt: "2026-09-30T08:00:00Z", operator: "梁平先", summary: "创建智能体" }], versions: [] },
  },
  {
    id: "supplier-access-review", projectId: "scm-skills", name: "供应商准入评估", desc: "结合资质文件与历史绩效给出准入评分，输出结构化评估报告。", avatar: "/avatar-agent-1.png", purpose: "business",
    status: "rejected", backendStatus: "rejected", rejectionRemark: "知识库引用的评分标准已过期，请更新后重新提交。", domain: "supply-chain", createdAt: "2026-09-05T02:40:00Z",
    role: role("供应商准入评估", "根据资质与历史绩效评估供应商是否可以准入。", ["逐项核对资质文件有效期", "历史交付与质量数据不足时在报告里注明", "输出评分与风险点清单"]),
    skills: [skillRef("sk_supplier")], knowledge: [catalog("kc_scm_supplier", "供应商管理", "供应链制度/供应商管理")],
    changelog: { pending: [], versions: [{ version: "1.0.0", releasedAt: "2026-09-06T03:00:00Z", operator: "梁平先", lines: [] }] },
  },
  {
    id: "onboarding-guide", projectId: "hr-assistant", name: "新员工入职指引", desc: "按岗位生成入职待办清单，逐项引导完成账号开通、制度学习与设备领用。", avatar: "/avatar-agent-2.png", purpose: "business",
    status: "saved", backendStatus: "published", isChanged: true, domain: "hr", createdAt: "2026-07-14T05:00:00Z",
    role: role("新员工入职指引", "陪伴新员工完成入职第一周的各项事务。", ["按岗位给出待办清单并跟进完成情况", "制度学习类内容给出原文链接", "遇到账号或设备问题引导联系 IT 服务台"]),
    skills: [skillRef("sk_salary")], knowledge: [catalog("kc_hr_onboard", "入职与转正", "人事制度/入职与转正")],
    changelog: {
      pending: [
        { createdAt: "2026-10-08T02:15:00Z", operator: "梁平先", summary: "角色设定调整为「陪伴新员工完成入职第一周的各项事务。」" },
        { createdAt: "2026-10-08T02:21:00Z", operator: "梁平先", summary: "知识范围调整：新增关联 目录「入职与转正」" },
      ],
      versions: [{ version: "1.0.0", releasedAt: "2026-07-20T06:00:00Z", operator: "梁平先", lines: [] }],
    },
  },
  {
    id: "sales-order-tracker", projectId: "workspace", name: "销售订单跟单员", desc: "跟踪订单从下单到回款的各节点，主动提醒延期风险并给出处理建议。", avatar: "/avatar-agent-3.png", purpose: "business",
    status: "saved", backendStatus: "published", isChanged: true, domain: "sales", createdAt: "2026-06-02T01:00:00Z", allowModelSwitch: false, defaultModelLevel: "fast",
    role: role("销售订单跟单员", "跟踪销售订单的交付与回款进度。", ["每次回答先给当前节点与下一步", "发现延期风险时给出可选处理方案", "金额类数据保留两位小数"]),
    skills: [skillRef("sk_ar"), skillRef("sk_credit")], knowledge: [],
    changelog: {
      pending: [
        { createdAt: "2026-11-02T03:10:00Z", operator: "王敏", summary: "新增技能「应收账龄分析」" },
        { createdAt: "2026-11-02T03:40:00Z", operator: "王敏", summary: "修改技能「客户信用评估」的放单规则" },
      ],
      versions: [
        { version: "1.0.0", releasedAt: "2026-06-05T02:00:00Z", operator: "梁平先", lines: [] },
        { version: "1.1.0", releasedAt: "2026-08-01T02:00:00Z", operator: "王敏", summary: "接入客户信用评估", lines: ["新增技能「客户信用评估」", "默认模型等级调整为「快速」"] },
      ],
    },
  },
  // ── 一并提交演示 ──
  { id: "travel-expense-assistant", projectId: "workspace", name: "差旅报销助手", desc: "帮员工发起出差申请、查询审批进度，并评估客户信用与采购价格。", avatar: "/avatar-agent-2.png", status: "saved", domain: "finance", createdAt: "2026-12-08T02:00:00Z", role: "协助员工完成出差申请与报销相关查询。", skills: [skillRef("sk_trip_apply"), skillRef("sk_approval_track"), skillRef("sk_credit"), skillRef("sk_price"), skillRef("sk_stock"), { id: "mk_weather", name: "出行天气查询", skillName: "trip-weather-query", desc: "查询出差目的地天气。", source: "marketplace", publishStatus: "published" }], knowledge: [], changelog: { pending: [{ createdAt: "2026-12-08T02:00:00Z", operator: "刘顺", summary: "创建智能体" }], versions: [] }, purpose: "business" },
  { id: "leave-attendance-assistant", projectId: "workspace", name: "考勤请假助手", desc: "办理请假申请，并识别报销发票。", avatar: "/avatar-agent-3.png", status: "saved", domain: "hr", createdAt: "2026-12-09T02:00:00Z", role: "协助员工办理请假与发票识别。", skills: [skillRef("sk_leave"), skillRef("sk_invoice")], knowledge: [], changelog: { pending: [{ createdAt: "2026-12-09T02:00:00Z", operator: "刘顺", summary: "创建智能体" }], versions: [] }, purpose: "business" },
  // ── 技能数量超限提醒演示：挂载 17 个技能 ──
  { id: "all-in-one-assistant", projectId: "workspace", name: "企业全能助手", desc: "演示数据：挂载了 17 个技能，用于查看技能页签的数量超限提醒。", avatar: "/avatar-agent-1.png", status: "saved", domain: "finance", createdAt: "2026-09-01T02:00:00Z", role: "协助员工处理财务、人事、供应链和销售相关事务。", skills: [skillRef("sk_approval_track"), skillRef("sk_ar"), skillRef("sk_contract"), skillRef("sk_credit"), skillRef("sk_delivery"), skillRef("sk_expense"), skillRef("sk_invoice"), skillRef("sk_leave"), skillRef("sk_price"), skillRef("sk_purchase"), skillRef("sk_salary"), skillRef("sk_sales_order_query"), skillRef("sk_sales_stats"), skillRef("sk_stock"), skillRef("sk_supplier"), skillRef("sk_trip_apply"), skillRef("sk_weekly_report")], knowledge: [], changelog: { pending: [{ createdAt: "2026-09-01T02:00:00Z", operator: "刘顺", summary: "创建智能体" }], versions: [] }, purpose: "business" },
]

/** 业务智能体的展示信息 mock：适用人群、示例问法、业务场景 */
const sc = (title: string, problem: string, solution: string, question: string) => ({ title, problem, solution, question })
const intro = { coreValue: "", coreAdvantage: "" }
const displayMocks: Record<string, AgentDisplayInfo> = {
  "contract-review": { targetAudience: ["业务经办人", "法务专员", "采购经理"], detailedIntroduction: intro, exampleQuestion: "帮我看下这份采购合同有哪些风险条款",
    businessScenarios: [
      sc("采购合同签署前审查", "合同条款多，业务人员很难判断哪些条款对公司不利。", "逐条对照法务条款库标注风险等级，并给出可替换的条款写法。", "这份采购合同的违约责任条款有问题吗？"),
      sc("非标合同快速比对", "供应商提供的合同与公司模板差异大，人工比对耗时。", "与标准模板逐段比对，列出新增、删除和改动的条款。", "把这份合同和标准采购模板比对一下"),
      sc("付款条款合规检查", "付款比例和账期与财务制度不一致，签署后才发现。", "检查付款节点、比例和账期是否符合财务制度，超出范围时提示审批要求。", "预付 50% 符合公司规定吗？"),
    ] },
  "inventory-review": { targetAudience: ["仓库管理员", "盘点专员"], detailedIntroduction: intro, exampleQuestion: "查一下 A 仓所有电子料的可用库存",
    businessScenarios: [
      sc("月末库存核对", "月末要逐仓核对库存，手工导出整理很慢。", "按仓库和物料批量查询可用库存，导出可直接核对的明细表。", "导出一号仓本月的库存明细"),
      sc("缺料排查", "生产领料时提示缺料，不清楚是哪个仓位没货。", "按物料展开各仓库、仓位的可用量，定位缺口。", "物料 M-1002 在哪些仓位还有库存？"),
    ] },
  "scm-collab-assistant": { targetAudience: ["采购员", "仓管员", "销售助理", "供应链经理"], detailedIntroduction: intro, exampleQuestion: "采购订单 PO-20261102 现在到货了吗？",
    businessScenarios: [
      sc("单据上下游追溯", "一张采购订单关联多张入库和发货单，追踪进度要跨多个页面。", "按订单号串联上下游单据，汇总每个节点的状态和数量。", "PO-20261102 下推了哪些入库单？"),
      sc("库存与发货协同", "销售要发货却不确定库存是否够。", "查询即时库存与在途数量，判断能否按期发货。", "下周发给华东客户的 500 台能备齐吗？"),
      sc("数量差异预警", "上下游单据数量对不上，月底对账才发现。", "比对订单、入库和发货数量，发现差异时主动提示。", "本月有哪些订单的入库数量和订单数量不一致？"),
    ] },
  "hr-assistant": { targetAudience: ["全体员工", "HRBP"], detailedIntroduction: intro, exampleQuestion: "我今年还剩几天年假？",
    businessScenarios: [
      sc("请假办理", "员工不清楚假期类型和剩余天数，请假单经常填错。", "校验剩余假期后生成请假单草稿，确认后提交。", "帮我请下周一到周三的年假"),
      sc("薪资条解释", "员工看不懂薪资条里的扣款和补贴项目。", "查询本人薪资条，用通俗语言解释各项计算依据。", "这个月的个税为什么比上个月多？"),
      sc("在职证明开具", "开证明要线下找 HR，流程慢。", "收集用途和接收单位，自动发起证明开具流程。", "开一份办理签证用的在职证明"),
    ] },
  "supplier-access-review": { targetAudience: ["采购经理", "质量工程师"], detailedIntroduction: intro, exampleQuestion: "评估一下深圳华讯电子能否准入",
    businessScenarios: [
      sc("新供应商准入评估", "资质文件多，人工核对有效期和范围容易遗漏。", "逐项核对资质文件并结合历史绩效给出准入评分与风险点。", "这家供应商的资质齐全吗？"),
      sc("年度供应商复评", "年度复评要汇总全年交付和质量数据，工作量大。", "汇总交付准时率、质量合格率，输出复评报告。", "生成华讯电子 2026 年度复评报告"),
    ] },
  "onboarding-guide": { targetAudience: ["新入职员工", "部门导师"], detailedIntroduction: intro, exampleQuestion: "我入职第一周要完成哪些事？",
    businessScenarios: [
      sc("入职待办清单", "新员工不清楚入职要办哪些手续，经常遗漏。", "按岗位生成待办清单，并跟进每项的完成情况。", "研发岗入职需要办哪些手续？"),
      sc("账号与设备领用", "账号开通和设备领用分散在多个部门。", "列出申请入口和对接人，遇到问题引导联系 IT 服务台。", "电脑什么时候能领？"),
    ] },
  "sales-order-tracker": { targetAudience: ["销售经理", "销售助理", "财务应收"], detailedIntroduction: intro, exampleQuestion: "本月有哪些订单可能延期交付？",
    businessScenarios: [
      sc("订单交付跟踪", "订单节点多，销售要反复问仓库和物流。", "汇总订单当前节点和下一步，预计延期时主动提醒。", "SO-20261108 现在到哪一步了？"),
      sc("回款催收", "逾期客户多，不知道先催哪家。", "按账龄和金额给出催收优先级和建议话术。", "帮我列出逾期超过 60 天的客户"),
      sc("放单信用评估", "客户超额度下单时，不确定能否放单。", "结合回款记录和授信额度给出放单建议。", "华南贸易这单 80 万能放吗？"),
    ] },
}
export const agents: Agent[] = baseAgents.map(a => (a.purpose === "dev" || a.displayInfo || !displayMocks[a.id] ? a : { ...a, displayInfo: displayMocks[a.id] }))

export const mcpAppInfo = (appCode: string, appName: string, description: string, extra: Record<string, unknown> = {}) => ({
  cloud: "kdcloud",
  domain: "scm",
  appCode,
  appName,
  description,
  runMode: "message",
  version: "1.0.0",
  entryTool: { virtual: { inputSchema: { type: "object", properties: { billNo: { type: "string" } } } } },
  ...extra,
})

export const mcpApps: McpApp[] = [
  {
    appCode: "kdcloud_fin_expense_claim_card", appName: "费用报销卡片", appDescription: "在对话中展示报销单摘要，支持直接修改金额、补充票据并提交。", projectId: "workspace",
    mcpStatus: "PUBLISHED", buildStatus: "success", tested: true, packageKind: "source", version: "1.2.0", onlineVersion: "1.1.0",
    connectors: [{ type: "lingeemcp", code: "kd_tenant_lingeemcp", connectorName: "灵基MCP", relateTools: [{ name: "expense_claim_query", writeArtifact: "false" }, { name: "expense_claim_submit", writeArtifact: "false" }] }],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-07-02T03:00:00Z", changeDesc: "首次构建" },
      { version: "1.1.0", createdAt: "2026-08-11T06:30:00Z", changeDesc: "支持补充票据附件" },
      { version: "1.2.0", createdAt: "2026-09-20T02:10:00Z", changeDesc: "金额修改后自动重算合计" },
    ],
    info: mcpAppInfo("kdcloud_fin_expense_claim_card", "费用报销卡片", "展示报销单摘要并支持提交", {
      domain: "fin", version: "1.2.0",
      capabilityDescription: { support: "查看报销摘要、修改金额、补充票据、提交", notSupport: "批量报销、删除已提交单据" },
      // 规范 v4.3：lingeemcp 项 type + code，不再写 mcpInstanceId
      mcpConnector: [{ type: "lingeemcp", code: "kd_tenant_lingeemcp", relateTools: [{ name: "expense_claim_query", writeArtifact: false }, { name: "expense_claim_submit", writeArtifact: false }] }],
    }),
  },
  {
    appCode: "kdcloud_scm_stock_table", appName: "库存明细表格", appDescription: "可排序、可筛选的即时库存表格组件，支持按仓库分组折叠。", projectId: "scm-skills",
    mcpStatus: "PENDING_REVIEW", buildStatus: "success", tested: true, packageKind: "source", version: "1.0.1",
    connectors: [
      { type: "mcphub", code: "scm_inventory_mcp", connectorName: "供应链库存 MCP", relateTools: [{ name: "realtime_stock_query", writeArtifact: "false" }, { name: "realtime_stock_export", writeArtifact: "true" }] },
      { type: "lingeemcp", code: "kd_platform_lingeemcp", connectorName: "灵基MCP（平台）", relateTools: [{ name: "ai_inventory_forecast", writeArtifact: "false" }] },
    ],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-09-01T03:00:00Z", changeDesc: "首次构建" },
      { version: "1.0.1", createdAt: "2026-09-26T08:45:00Z", changeDesc: "用户手动打包" },
    ],
    info: mcpAppInfo("kdcloud_scm_stock_table", "库存明细表格", "即时库存表格", {
      version: "1.0.1",
      runMode: "sidebar",
      capabilityDescription: { support: "按仓库分组折叠、排序、筛选、查看即时库存明细", notSupport: "修改库存、调拨、盘点" },
      mcpConnector: [
        { type: "mcphub", code: "scm_inventory_mcp", relateTools: [{ name: "realtime_stock_query", writeArtifact: false }, { name: "realtime_stock_export", writeArtifact: true }] },
        // 多来源：平台级独立部署的灵基 MCP
        { type: "lingeemcp", code: "kd_platform_lingeemcp", relateTools: [{ name: "ai_inventory_forecast", writeArtifact: false }] },
      ],
    }),
  },
  {
    appCode: "kdcloud_ctm_contract_progress_card", appName: "合同履约进度卡", appDescription: "展示合同履约节点与回款进度，支持导出履约清单。", projectId: "workspace",
    mcpStatus: "REJECTED", buildStatus: "success", tested: true, packageKind: "source", version: "1.1.0", onlineVersion: "1.0.0",
    everPublished: true,
    reviewRemark: "新增的导出按钮在窄屏下被遮挡，请修复后重新提交。", reviewer: "李敏", reviewedAt: "2026-12-04T08:12:00Z",
    connectors: [{ type: "mcphub", code: "ctm_contract_mcp", connectorName: "合同管理 MCP", relateTools: [{ name: "ctm_contract_progress", writeArtifact: "false" }] }],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-10-14T03:00:00Z", changeDesc: "首次发布" },
      { version: "1.1.0", createdAt: "2026-12-01T09:30:00Z", changeDesc: "新增履约清单导出" },
    ],
    info: mcpAppInfo("kdcloud_ctm_contract_progress_card", "合同履约进度卡", "合同履约进度", {
      domain: "ctm",
      mcpConnector: [{ type: "mcphub", code: "ctm_contract_mcp", relateTools: [{ name: "ctm_contract_progress", writeArtifact: false }] }],
      capabilityDescription: { support: "展示合同履约节点、回款进度、导出履约清单", notSupport: "修改合同条款、发起收款" },
    }),
  },
  {
    appCode: "kdcloud_crm_customer_profile_card", appName: "客户画像标签卡", appDescription: "在客户单据旁展示客户分级、行业与信用标签。", projectId: "workspace",
    mcpStatus: "OFFLINE", buildStatus: "success", tested: true, packageKind: "source", version: "1.0.3",
    everPublished: true,
    reviewRemark: "标签口径调整，旧版展示的信用等级已不再维护。", reviewer: "王倩", reviewedAt: "2026-12-05T06:20:00Z",
    connectors: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", connectorName: "灵基MCP（平台）", relateTools: [{ name: "crm_customer_profile", writeArtifact: "false" }] }],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-08-06T03:00:00Z", changeDesc: "首次发布" },
      { version: "1.0.3", createdAt: "2026-10-22T07:40:00Z", changeDesc: "新增行业标签" },
    ],
    info: mcpAppInfo("kdcloud_crm_customer_profile_card", "客户画像标签卡", "客户画像标签", {
      domain: "crm",
      mcpConnector: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", relateTools: [{ name: "crm_customer_profile", writeArtifact: false }] }],
      capabilityDescription: { support: "展示客户分级、行业与信用标签", notSupport: "修改客户资料、调整信用额度" },
    }),
  },
  {
    appCode: "kdcloud_hr_leave_form", appName: "请假申请表单", appDescription: "带日期范围选择与剩余假期提示的请假表单，提交前做完整性校验。", projectId: "hr-assistant",
    mcpStatus: "", buildStatus: null, tested: false, packageKind: "source", version: "1.0.0", artifacts: [],
    info: mcpAppInfo("kdcloud_hr_leave_form", "请假申请表单", "请假表单", {
      domain: "hr",
      capabilityDescription: { support: "选择请假日期范围、查看剩余假期、提交请假申请", notSupport: "撤销已提交申请、加班调休换算" },
    }),
  },
  {
    appCode: "kdcloud_bpm_approval_flow", appName: "审批流程图", appDescription: "以时间线形式展示单据审批进度，高亮当前节点与处理人。", projectId: "workspace",
    mcpStatus: "REJECTED", buildStatus: "success", tested: true, packageKind: "dist", version: "1.0.0", reviewRemark: "节点处理人为空时页面报错，请修复后重新提交。",
    reviewer: "李敏", reviewedAt: "2026-09-16T03:10:00Z",
    connectors: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", connectorName: "灵基MCP（平台）", relateTools: [{ name: "bpm_approval_getflow", writeArtifact: "false" }] }],
    artifacts: [{ version: "1.0.0", createdAt: "2026-09-15T05:00:00Z", changeDesc: "" }],
    info: mcpAppInfo("kdcloud_bpm_approval_flow", "审批流程图", "审批进度时间线", {
      domain: "bpm", runMode: "sidebar",
      mcpConnector: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", relateTools: [{ name: "bpm_approval_getflow", writeArtifact: false }] }],
      capabilityDescription: { support: "按时间线展示单据审批进度、高亮当前节点与处理人", notSupport: "审批、转交、加签等流程操作" },
    }),
  },
  {
    appCode: "kdcloud_sal_order_summary_card", appName: "订单摘要卡片", appDescription: "展示销售订单关键信息与交付进度，可一键跳转到单据详情。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0", developer: "邹茂桃",
    artifacts: [{ version: "1.0.0", createdAt: "2026-10-02T05:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_sal_order_summary_card", "订单摘要卡片", "销售订单摘要", {
      cloud: "xk", domain: "sal",
      // ERP 类型项：只填 type（连接器类型字典编码），不能填 code；XK = 云星空
      mcpConnector: [{ type: "XK", relateTools: [{ name: "sal_order_query", writeArtifact: false }] }],
      // 依赖上游库存明细表格的写产物工具 realtime_stock_export，其调用结果会随入参 artifactData 传进来
      dependsOnApp: { appCode: "kdcloud_scm_stock_table", writeArtifactTool: "realtime_stock_export" },
      capabilityDescription: { support: "展示销售订单关键信息与交付进度、跳转单据详情", notSupport: "修改订单、创建发货通知" },
    }),
  },
  {
    appCode: "kdcloud_hr_trip_form", appName: "出差申请表单", appDescription: "填写出差行程与预算的表单组件，提交前校验预算上限。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: true, packageKind: "source", version: "1.0.0",
    artifacts: [{ version: "1.0.0", createdAt: "2026-12-08T05:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_hr_trip_form", "出差申请表单", "出差申请表单", { domain: "hr", capabilityDescription: { support: "填写行程、预算并提交出差申请", notSupport: "改签、退票" } }),
  },
  // —— 本地测试错误态演示组件 ——
  {
    appCode: "kdcloud_remote_demo", appName: "周边门店搜索组件", appDescription: "已发布到租户、本地无工程的远端组件；会话中按本地优先解析落到租户已发布版本渲染（静态资源从沙箱环境拉）。", projectId: "workspace",
    mcpStatus: "PUBLISHED", buildStatus: null, tested: false, packageKind: "dist", version: "1.0.2", onlineVersion: "1.0.2",
    connectors: [{ type: "mcphub", code: "map_store_mcp", connectorName: "地图门店 MCP", relateTools: [{ name: "nearby_store_search", writeArtifact: "false" }] }],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-11-01T03:00:00Z", changeDesc: "首次发布" },
      { version: "1.0.2", createdAt: "2026-11-20T03:00:00Z", changeDesc: "门店卡片样式调整" },
    ],
    info: mcpAppInfo("kdcloud_remote_demo", "周边门店搜索组件", "门店搜索结果组件（远端已发布）", {
      domain: "demo", runMode: "sidebar",
      mcpConnector: [{ type: "mcphub", code: "map_store_mcp", relateTools: [{ name: "nearby_store_search", writeArtifact: false }] }],
      capabilityDescription: { support: "按当前位置搜索周边门店、查看门店地址与营业时间、发起导航", notSupport: "下单、预约、支付" },
    }),
  },
  {
    appCode: "kdcloud_err_sandbox", appName: "沙箱异常演示", appDescription: "触发服务启动失败错误态的演示组件。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    artifacts: [{ version: "1.0.0", createdAt: "2026-11-20T03:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_err_sandbox", "沙箱异常演示", "触发 sandboxUnavailable 错误态", {
      domain: "demo",
      capabilityDescription: { support: "演示沙箱服务不可用时的错误态", notSupport: "任何业务功能" },
    }),
  },
  {
    appCode: "kdcloud_err_capacity", appName: "容量上限演示", appDescription: "触发同时活跃组件数达上限错误态的演示组件。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    artifacts: [{ version: "1.0.0", createdAt: "2026-11-20T03:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_err_capacity", "容量上限演示", "触发 capacityFull 错误态", {
      domain: "demo",
      capabilityDescription: { support: "演示同时活跃组件数达上限时的错误态", notSupport: "任何业务功能" },
    }),
  },
  {
    appCode: "kdcloud_err_stale", appName: "内容更新演示", appDescription: "触发组件内容已更新错误态的演示组件。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    artifacts: [{ version: "1.0.0", createdAt: "2026-11-20T03:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_err_stale", "内容更新演示", "触发 contentUpdated 错误态", {
      domain: "demo",
      // 待提交：没有 tmanage 快照，描述行回退显示 type · code
      mcpConnector: [{ type: "mcphub", code: "demo_content_mcp", relateTools: [{ name: "demo_content_get", writeArtifact: false }] }],
      capabilityDescription: { support: "演示组件内容已更新时的错误态", notSupport: "任何业务功能" },
    }),
  },
  // —— 会话方式发起业务组件动作（PRD US-2026-094680）的演示对象 ——
  {
    // 打包后代码又有改动：云端测试 / 提交 / 导出时先提醒「导出的可能是旧产物」（AC-12）
    appCode: "kdcloud_wms_inbound_task_board", appName: "入库任务看板", appDescription: "按仓库展示待收货、待上架任务，支持拖拽调整优先级。", projectId: "workspace",
    mcpStatus: "", buildStatus: "stale", tested: false, packageKind: "source", version: "1.0.1",
    connectors: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", connectorName: "灵基MCP（平台）", relateTools: [{ name: "wms_inbound_task_query", writeArtifact: "false" }] }],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-11-18T03:00:00Z", changeDesc: "首次构建" },
      { version: "1.0.1", createdAt: "2026-12-06T06:20:00Z", changeDesc: "新增优先级拖拽" },
    ],
    info: mcpAppInfo("kdcloud_wms_inbound_task_board", "入库任务看板", "入库任务看板", {
      domain: "wms",
      mcpConnector: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", relateTools: [{ name: "wms_inbound_task_query", writeArtifact: false }] }],
      capabilityDescription: { support: "展示待收货、待上架任务，拖拽调整优先级", notSupport: "创建入库单、修改收货数量" },
    }),
  },
  {
    // 产物与上次上传一致：提交时先弹「产物未修改」（AC-3）
    appCode: "kdcloud_mes_workstation_status", appName: "工位状态卡", appDescription: "在工单旁展示当前工位的运行、待机、故障状态与当班产量。", projectId: "workspace",
    mcpStatus: "PUBLISHED", buildStatus: "success", tested: true, packageKind: "source", version: "1.0.2", onlineVersion: "1.0.2",
    connectors: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", connectorName: "灵基MCP（平台）", relateTools: [{ name: "mes_workstation_status_query", writeArtifact: "false" }] }],
    artifacts: [
      { version: "1.0.0", createdAt: "2026-10-20T03:00:00Z", changeDesc: "首次构建" },
      { version: "1.0.2", createdAt: "2026-11-12T07:40:00Z", changeDesc: "增加当班产量" },
    ],
    info: mcpAppInfo("kdcloud_mes_workstation_status", "工位状态卡", "工位状态卡", {
      domain: "mes",
      mcpConnector: [{ type: "lingeemcp", code: "kd_platform_lingeemcp", relateTools: [{ name: "mes_workstation_status_query", writeArtifact: false }] }],
      capabilityDescription: { support: "展示工位运行状态与当班产量", notSupport: "下发工单、停机操作" },
    }),
  },
  {
    // info.json 缺必填字段：云端测试 / 提交时弹「上传前校验未通过」（AC-4 / AC-22）
    appCode: "kdcloud_qcs_inspection_record", appName: "质检记录卡", appDescription: "展示来料检验的抽检结果与不良项，支持补充检验结论。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    connectors: [],
    artifacts: [{ version: "1.0.0", createdAt: "2026-12-03T03:00:00Z", changeDesc: "首次构建" }],
    info: {
      cloud: "kdcloud", appCode: "kdcloud_qcs_inspection_record", appName: "质检记录卡", description: "来料检验记录",
      runMode: "message",
      // 待补：domain、version 两项必填还没写，上传前校验会拦下列出它们
      mcpConnector: [],
    } as unknown as McpApp["info"],
  },
  {
    // 已构建打包，但组件目录里没有 info.json：导出时弹现有「产物待修复」，可「去修复」（AC-15）
    appCode: "kdcloud_pur_supplier_quote_card", appName: "供应商报价卡", appDescription: "展示供应商最新报价与有效期，支持一键比价。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    connectors: [],
    artifacts: [{ version: "1.0.0", createdAt: "2026-12-08T03:00:00Z", changeDesc: "首次构建" }],
    // 没写 info：模拟「组件目录没有 info.json」
    info: null,
  },
  // ── 会话发起的演示数据（PRD-会话方式发起-业务组件 AC-38）：两个名称相同的组件，编码（目录）不同 ──
  // 说「提交合同进度卡」时不能猜，列出候选（含编码、目录）让用户选
  {
    appCode: "kdcloud_ctm_contract_progress_mini", appName: "合同进度卡", appDescription: "展示合同履约节点与回款进度。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    connectors: [], artifacts: [{ version: "1.0.0", createdAt: "2026-12-08T03:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_ctm_contract_progress_mini", "合同进度卡", "合同履约进度", { domain: "ctm", capabilityDescription: { support: "查看履约节点", notSupport: "修改合同" } }),
  },
  {
    appCode: "kdcloud_pur_contract_progress_card", appName: "合同进度卡", appDescription: "展示采购合同的到货与付款进度。", projectId: "workspace",
    mcpStatus: "", buildStatus: "success", tested: false, packageKind: "source", version: "1.0.0",
    connectors: [], artifacts: [{ version: "1.0.0", createdAt: "2026-12-09T03:00:00Z", changeDesc: "首次构建" }],
    info: mcpAppInfo("kdcloud_pur_contract_progress_card", "合同进度卡", "采购合同进度", { domain: "pur", capabilityDescription: { support: "查看到货与付款节点", notSupport: "修改合同" } }),
  },
]
