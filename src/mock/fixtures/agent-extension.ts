import type { ModelLevel } from "./dev"

/** 企业已启用的连接器类型（mock）：定制技能只能在这些里选 */
export const ENABLED_CONNECTOR_TYPES = ["金蝶云·星瀚", "金蝶云·苍穹", "金蝶云·星空"]

/**
 * 企业后台「可定制智能体列表 / 读取完整定义」接口返回的官方智能体（原型 mock）。
 * 只有在 kdmanage 打了「允许定制」的官方智能体才会返回；未开放的 Build 根本拿不到。
 * Build 读取完整定义后，再下载官方技能包、组件包（组件包须带前端源码），改编码后写入本机。
 * 租户级没有的能力（多产品提示词、初始化技能、数据源配置等）不返回，所以这里也没有这些字段。
 */
export interface StandardSkill {
  code: string
  name: string
  desc: string
  category: string
  /** 技能引用的业务组件编码 */
  componentRef?: string
  connectorType?: string
}
export interface StandardComponent {
  code: string
  name: string
  desc: string
}
export interface StandardAgentSource {
  /** 标品智能体编码 */
  id: string
  name: string
  version: string
  publisher: string
  description: string
  avatar: string
  /** 连接器类型：标品是什么就是什么，下载后只读 */
  connectorType: string
  domain: string
  role: string
  allowModelSwitch: boolean
  defaultModelLevel: ModelLevel
  skills: StandardSkill[]
  components: StandardComponent[]
  /** 官方已配的知识目录：复制后锁定，只能新增 */
  knowledge: Array<{ id: string; name: string; path: string }>
  /** 平台内置技能：不复制，直接引用，不能修改 */
  builtinSkills: Array<{ code: string; name: string; desc: string }>
  updatedAt: string
}

export const STANDARD_AGENT_SOURCES: StandardAgentSource[] = [
  {
    id: "kd-expense-assistant",
    name: "费用报销助手",
    version: "3.2.0",
    publisher: "金蝶官方",
    description: "按企业报销制度核验费用、检查票据与报销单，给出可直接修改的检查结论。",
    avatar: "/avatar-agent-1.png",
    connectorType: "金蝶云·星瀚",
    domain: "finance",
    role: "# 角色\n你是费用报销助手，帮助员工和财务核对报销单。\n\n# 工作方式\n1. 先确认费用类型、金额与所属组织。\n2. 按报销制度逐项核验，引用制度条款说明结论。\n3. 发现缺票、超标或重复报销时，列出问题与修改建议。",
    allowModelSwitch: false,
    defaultModelLevel: "expert",
    skills: [
      { code: "kd-expense-policy-check", name: "报销制度核验", desc: "按费用类型、金额与组织制度检查报销条件。", category: "财务", componentRef: "kd_fin_expense_query_card", connectorType: "金蝶云·星瀚" },
      { code: "kd-expense-bill-check", name: "报销单据检查", desc: "识别发票与报销单字段，输出缺失项和异常项。", category: "财务", componentRef: "kd_fin_expense_query_card", connectorType: "金蝶云·星瀚" },
    ],
    components: [{ code: "kd_fin_expense_query_card", name: "费用数据查询卡片", desc: "在对话中展示费用单、预算占用与报销进度。" }],
    knowledge: [{ id: "kc_fin_expense", name: "费用报销制度", path: "财务制度/费用报销制度" }],
    builtinSkills: [{ code: "generate-ppt", name: "生成 PPT", desc: "把结论整理成演示文稿。" }],
    updatedAt: "2026-12-15",
  },
  {
    id: "kd-purchase-assistant",
    name: "采购协同助手",
    version: "2.6.1",
    publisher: "金蝶官方",
    description: "汇总采购申请、订单与到货进度，比较供应商报价，提示交期风险。",
    avatar: "/avatar-agent-2.png",
    connectorType: "金蝶云·星瀚",
    domain: "supply-chain",
    role: "# 角色\n你是采购协同助手，负责查询采购执行状态、比较报价并提示风险。\n\n# 工作方式\n1. 按申请单或订单号查询进度。\n2. 比价时统一口径：含税单价、交期、付款条件。\n3. 交期延误超过 3 天时主动提醒。",
    allowModelSwitch: true,
    defaultModelLevel: "auto",
    skills: [
      { code: "kd-purchase-progress", name: "采购进度跟踪", desc: "汇总申请、订单、收货和入库进度。", category: "供应链", componentRef: "kd_scm_purchase_order_card" },
      { code: "kd-supplier-quote-compare", name: "供应商报价比价", desc: "按统一口径比较供应商报价与交期。", category: "供应链" },
    ],
    components: [{ code: "kd_scm_purchase_order_card", name: "采购订单卡片", desc: "展示采购订单行、到货数量与交期。" }],
    knowledge: [],
    builtinSkills: [],
    updatedAt: "2026-12-08",
  },
  {
    id: "kd-ar-collection-assistant",
    name: "应收催款助手",
    version: "1.4.0",
    publisher: "金蝶官方",
    description: "分析客户应收账龄，生成催款函草稿并跟踪回款承诺。",
    avatar: "/avatar-agent-3.png",
    connectorType: "金蝶云·苍穹",
    domain: "finance",
    role: "# 角色\n你是应收催款助手，帮助财务和销售跟进逾期应收。\n\n# 工作方式\n1. 按客户汇总账龄，标出逾期 90 天以上的款项。\n2. 生成催款函时语气克制，附对账明细。",
    allowModelSwitch: true,
    defaultModelLevel: "auto",
    skills: [
      { code: "kd-ar-aging-analysis", name: "客户账龄分析", desc: "按客户与账龄段汇总应收余额。", category: "财务" },
      { code: "kd-collection-letter", name: "催款函生成", desc: "根据逾期明细生成催款函草稿。", category: "财务" },
    ],
    components: [],
    knowledge: [],
    builtinSkills: [{ code: "generate-webpage", name: "生成网页", desc: "把分析结果生成可分享的网页。" }],
    updatedAt: "2026-11-30",
  },
]

/**
 * 复制时的编码规则：三类编码都由系统预填、用户可改（只在复制时改，复制后编码即目录名，不再改）。
 * 预填值：技能与业务组件在官方编码后加同一后缀，后缀取智能体编码去掉官方编码前缀后的部分，
 * 例如 kd-expense-assistant-acme → acme。都不能与官方重名，也不能与本机已有资源重名。
 */
export function suffixOf(sourceId: string, agentCode: string) {
  const code = agentCode.trim()
  return code.startsWith(`${sourceId}-`) ? code.slice(sourceId.length + 1) : code
}
export const renamedSkillCode = (code: string, suffix: string) => `${code}-${suffix}`
export const renamedComponentCode = (code: string, suffix: string) => `${code}_${suffix.replace(/-/g, "_")}`
