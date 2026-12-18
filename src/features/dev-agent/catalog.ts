/** 开发智能体演示用的静态目录：开发工具、角色、团队空间、非本人创建的开发智能体（均为模拟数据） */
import { tSync } from "@/i18n"

export type DevToolGroup = "dev" | "erp" | "quality"
export interface DevTool {
  id: string
  group: DevToolGroup
}

/** Build 原生开发工具（模拟）。开发智能体启用后，运行时仍按使用者权限与环境安全策略校验 */
export const DEV_TOOLS: DevTool[] = [
  { id: "skill-create", group: "dev" },
  { id: "file-rw", group: "dev" },
  { id: "script-exec", group: "dev" },
  { id: "erp-ontology", group: "erp" },
  { id: "spec-check", group: "quality" },
  { id: "test-run", group: "quality" },
]
/** 开发工具的界面文案（名称 / 说明 / 分组）走字典，id 之外的展示文本不落库 */
const TOOL_KEYS: Record<string, { name: string; desc: string }> = {
  "skill-create": { name: "proto.devAgentUi.tool.skillCreate.name", desc: "proto.devAgentUi.tool.skillCreate.desc" },
  "file-rw": { name: "proto.devAgentUi.tool.fileRw.name", desc: "proto.devAgentUi.tool.fileRw.desc" },
  "script-exec": { name: "proto.devAgentUi.tool.scriptExec.name", desc: "proto.devAgentUi.tool.scriptExec.desc" },
  "erp-ontology": { name: "proto.devAgentUi.tool.erpOntology.name", desc: "proto.devAgentUi.tool.erpOntology.desc" },
  "spec-check": { name: "proto.devAgentUi.tool.specCheck.name", desc: "proto.devAgentUi.tool.specCheck.desc" },
  "test-run": { name: "proto.devAgentUi.tool.testRun.name", desc: "proto.devAgentUi.tool.testRun.desc" },
}
export const devToolName = (id: string) => {
  const keys = TOOL_KEYS[id]
  return keys ? tSync(keys.name) : (DEV_TOOLS.find((x) => x.id === id)?.id ?? id)
}
export const devToolDesc = (id: string) => {
  const keys = TOOL_KEYS[id]
  return keys ? tSync(keys.desc) : ""
}
export const devToolGroup = (group: DevToolGroup) => tSync(`proto.devAgentUi.toolGroup.${group}`)

export type DemoRole = "dev" | "teamAdmin" | "console"
export const ROLES: Array<{ id: DemoRole; name: string; person: string; desc: string }> = [
  { id: "dev", name: "普通开发者", person: "张明", desc: "两个团队空间的普通成员" },
  { id: "teamAdmin", name: "团队空间管理员", person: "李娜", desc: "「ERP 交付开发团队」管理员" },
  { id: "console", name: "Console 管理员", person: "王强", desc: "负责租户级智能体审核" },
]
export const roleName = (id: DemoRole) => ROLES.find((x) => x.id === id)!.name

export interface TeamSpace {
  id: string
  name: string
  adminName: string
  /** 担任该空间管理员的演示角色 */
  admins: DemoRole[]
  members: DemoRole[]
}
export const SPACES: TeamSpace[] = [
  // 与「协作开发 → 设置」中的空间一致；原型按空间管理员视角演示，当前用户是两个空间的管理员
  { id: "erp", name: "Lingee Build", adminName: "张乐", admins: ["teamAdmin"], members: ["teamAdmin"] },
  { id: "appdev", name: "苍穹应用开发", adminName: "张乐", admins: ["teamAdmin"], members: ["teamAdmin"] },
  // 当前用户是成员但不是管理员的空间：发布到这里需要空间管理员审核
  { id: "scm", name: "供应链交付空间", adminName: "周凯", admins: [], members: ["teamAdmin"] },
]
export const spaceName = (id?: string) => SPACES.find((x) => x.id === id)?.name ?? tSync("proto.devAgentUi.space.personal")

export interface ExternalAgent {
  id: string
  name: string
  desc: string
  avatar: string
  owner: string
  devTools: string[]
}
/** 他人创建、通过团队共享或租户发布进入当前用户视野的开发智能体 */
export const EXTERNAL_AGENTS: ExternalAgent[] = [
  { id: "cosmic-product", name: "苍穹产品开发智能体", desc: "梳理业务需求、应用范围和验收要求。", avatar: "/preset-agent-avatar-2.png", owner: "金蝶官方", devTools: ["file-rw", "script-exec"] },
  { id: "cosmic-app", name: "苍穹应用开发智能体", desc: "开发苍穹表单、业务规则和应用功能。", avatar: "/avatar-agent-1.png", owner: "金蝶官方", devTools: ["file-rw", "script-exec"] },
  { id: "cosmic-quality", name: "苍穹质量开发智能体", desc: "测试业务流程、数据保存和交付质量。", avatar: "/avatar-agent-2.png", owner: "金蝶官方", devTools: ["file-rw", "script-exec"] },
  { id: "cosmic-api", name: "苍穹API开发智能体", desc: "负责苍穹零代码 API、Custom API 与 API 扩展插件的设计和交付。", avatar: "/avatar-agent-3.png", owner: "金蝶官方", devTools: ["file-rw", "script-exec"] },
  { id: "app-deploy", name: "通用应用部署开发智能体", desc: "把已有应用部署到你选择的云平台，每次改动云资源前先征得你的确认。", avatar: "/preset-agent-avatar-1.png", owner: "金蝶官方", devTools: ["file-rw", "script-exec"] },
  { id: "pur-rule-dev", name: "采购业务规则开发助手", desc: "按企业采购制度生成单据校验规则与插件代码。", avatar: "/avatar-agent-1.png", owner: "企业研发中心", devTools: ["file-rw", "script-exec"] },
  { id: "voucher-plugin-dev", name: "财务凭证插件开发助手", desc: "生成凭证类单据插件与对应的单元测试。", avatar: "/avatar-agent-3.png", owner: "企业研发中心", devTools: ["file-rw", "script-exec"] },
  { id: "mobile-form-dev", name: "移动端表单开发助手", desc: "把 PC 表单适配为移动端轻应用表单。", avatar: "/preset-agent-avatar-3.png", owner: "企业研发中心", devTools: ["file-rw", "script-exec"] },
  { id: "code-dev-expert", name: "代码开发专家", desc: "理解项目结构后按团队规范编写、重构代码并补充单元测试。", avatar: "/preset-agent-avatar-3.png", owner: "平台研发部", devTools: ["file-rw", "script-exec", "spec-check", "test-run"] },
  { id: "api-doc-expert", name: "接口文档专家", desc: "扫描开放接口定义，生成接口文档与调用示例。", avatar: "/preset-agent-avatar-1.png", owner: "集成平台组", devTools: ["file-rw"] },
  { id: "erp-bill-check", name: "ERP 单据校验专家", desc: "为单据插件生成字段校验规则与对应测试用例。", avatar: "/avatar-agent-2.png", owner: "王工", devTools: ["erp-ontology", "spec-check", "test-run"] },
  { id: "report-dev-expert", name: "报表开发专家", desc: "根据报表需求生成取数脚本与报表模板。", avatar: "/avatar-agent-3.png", owner: "赵工", devTools: ["erp-ontology", "script-exec"] },
  { id: "data-migration-expert", name: "数据迁移专家", desc: "生成历史数据迁移脚本，并在沙箱内校验迁移结果。", avatar: "/avatar-agent-1.png", owner: "钱工", devTools: ["script-exec", "file-rw", "test-run"] },
]

/** 根据自然语言描述模拟 AI 识别用途 */
export const guessPurpose = (text: string): "dev" | "business" | undefined => {
  if (!text.trim()) return undefined
  return /开发|代码|技能|测试|脚本|需求设计|插件|接口|SKILL|重构/i.test(text) ? "dev" : "business"
}

/** 外部智能体的卡片标签与技能数（模拟） */
export const AGENT_META: Record<string, { badge?: string; skills: number; tags: string[] }> = {
  "code-dev-expert": { badge: "金蝶官方", skills: 3, tags: ["软件实现", "单元测试"] },
  "api-doc-expert": { badge: "金蝶官方", skills: 1, tags: ["API", "OpenAPI"] },
  "cosmic-product": { badge: "金蝶官方", skills: 2, tags: ["需求分析", "验收设计"] },
  "cosmic-app": { badge: "金蝶官方", skills: 3, tags: ["应用开发", "原生应用构建"] },
  "cosmic-quality": { badge: "金蝶官方", skills: 3, tags: ["质量保障", "独立验证"] },
  "cosmic-api": { badge: "金蝶官方", skills: 1, tags: ["API", "OpenAPI"] },
  "app-deploy": { badge: "金蝶官方", skills: 3, tags: ["部署", "云平台"] },
  "pur-rule-dev": { badge: "企业自建", skills: 2, tags: ["采购", "业务规则"] },
  "voucher-plugin-dev": { badge: "企业自建", skills: 2, tags: ["财务", "插件开发"] },
  "mobile-form-dev": { badge: "企业自建", skills: 1, tags: ["移动端", "表单"] },
  "erp-bill-check": { badge: "企业自建", skills: 2, tags: ["单据校验", "测试用例"] },
  "report-dev-expert": { badge: "企业自建", skills: 2, tags: ["报表", "取数脚本"] },
  "data-migration-expert": { badge: "金蝶官方", skills: 3, tags: ["数据迁移", "沙箱校验"] },
}

export interface DevTeam {
  id: string
  name: string
  desc: string
  badge?: string
  members: string[]
  tags: string[]
}
/** 开发智能体团队（模拟）：本期只做选择与展示，不做多智能体编排 */
export const DEV_TEAMS: DevTeam[] = [
  { id: "team:cosmic-app", name: "苍穹应用开发团队", desc: "产品、应用、质量、API 四位专家协同完成苍穹应用交付。", badge: "金蝶官方", members: ["cosmic-product", "cosmic-app", "cosmic-quality", "cosmic-api"], tags: ["苍穹", "端到端交付"] },
  { id: "team:scm-delivery", name: "供应链交付开发团队", desc: "采购规则、凭证插件与测试协同的供应链交付团队。", badge: "企业自建", members: ["pur-rule-dev", "voucher-plugin-dev", "auto-test-expert"], tags: ["供应链", "插件开发"] },
  { id: "team:erp-delivery", name: "ERP 交付开发团队", badge: "企业自建", desc: "需求设计、技能开发、自动化测试三位专家协同完成 ERP 交付开发。", members: ["req-design-expert", "erp-skill-expert", "auto-test-expert"], tags: ["需求到测试", "ERP"] },
  { id: "team:general-app", name: "通用应用开发团队", desc: "从需求设计到代码实现与评审的通用应用开发团队。", badge: "金蝶官方", members: ["req-design-expert", "code-dev-expert", "api-doc-expert"], tags: ["应用开发", "代码评审"] },
  { id: "team:data", name: "数据治理开发团队", desc: "数据迁移、报表取数与校验的组合团队。", badge: "企业自建", members: ["data-migration-expert", "report-dev-expert"], tags: ["数据迁移", "报表"] },
]

/** 系统内置的创建助手：「新建」时在新会话中默认选中 */
export const SYSTEM_AGENTS = [
  { id: "sys:creator", name: "智能体创建助手", desc: "统一创建业务智能体、开发智能体与开发智能体团队，根据你的描述识别类型", avatar: "/preset-agent-avatar-1.png" },
  { id: "sys:biz-creator", name: "业务智能体创建助手", desc: "通过对话创建面向 Work 的业务智能体", avatar: "/preset-agent-avatar-1.png" },
  { id: "sys:dev-creator", name: "开发智能体创建助手", desc: "通过对话创建开发智能体与开发智能体团队", avatar: "/preset-agent-avatar-3.png" },
]
