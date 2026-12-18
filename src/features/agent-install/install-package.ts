import type { Agent, Skill } from "@/mock/fixtures/dev"
import { conclusionOf } from "@/mock/fixtures/inspection-report"
import { tSync } from "@/i18n"

/**
 * 智能体个人自用到 Work：安装包组成与安装前检测（原型模拟）。
 * - 安装包 = 智能体配置 + 关联技能文件 + 工具依赖声明
 * - MCP 连接器、知识库只保留引用；不打包连接器密钥、授权凭据、调试数据
 * - 检测只看 Build 侧：规范扫描、安全扫描、关联技能声明的工具在当前 Build 开发环境是否存在
 *   （不检测 Work 侧工具、ERP 连接器授权、知识库访问权限）
 */

export type CheckCategory = "spec" | "security" | "tool"

export interface CheckIssue {
  category: CheckCategory
  /** 问题出在哪个技能；智能体自身配置的问题为空 */
  skillName?: string
  problem: string
  suggestion: string
}

export const CHECK_STEPS: Array<{ key: "pack" | CheckCategory; labelKey: string }> = [
  { key: "pack", labelKey: "proto.agentInstall.step.pack" },
  { key: "spec", labelKey: "proto.agentInstall.step.spec" },
  { key: "security", labelKey: "proto.agentInstall.step.security" },
  { key: "tool", labelKey: "proto.agentInstall.step.tool" },
]

/** 分类展示名（key）：渲染处 t(...) */
export const CATEGORY_LABEL: Record<CheckCategory, string> = {
  spec: "proto.agentInstall.cat.spec",
  security: "proto.agentInstall.cat.security",
  tool: "proto.agentInstall.cat.tool",
}

/** 当前 Build 开发环境已有的工具（演示数据） */
const BUILD_ENV_TOOLS = new Set([
  "kd_sal_order_query",
  "kd_sal_order_detail",
  "kd_sal_stats_aggregate",
  "kd_doc_render",
  "kd_stock_query",
  "kd_bill_query",
  "kd_bill_submit",
])

/** 技能声明的工具依赖（演示数据，按技能名） */
const SKILL_TOOLS: Record<string, string[]> = {
  "sales-order-query": ["kd_sal_order_query", "kd_sal_order_detail"],
  "sales-data-stats": ["kd_sal_stats_aggregate"],
  "weekly-report-gen": ["kd_doc_render", "kd_mail_send"],
  "realtime-stock-query": ["kd_stock_query"],
  "expense-claim-submit": ["kd_bill_submit", "kd_ocr_invoice"],
}

/** 智能体引用的 MCP 连接器（演示数据，只保留引用） */
const AGENT_MCP: Record<string, string[]> = {
  "sales-weekly-expert": ["金蝶云星空 ERP 连接器"],
  "scm-collab-assistant": ["金蝶云星空 ERP 连接器"],
  "expense-advisor": ["费控系统连接器"],
}

export const toolsOf = (skillName: string) => SKILL_TOOLS[skillName] ?? []
export const mcpRefsOf = (agent: Agent) => AGENT_MCP[agent.id] ?? []
export const knowledgeRefsOf = (agent: Agent) => agent.knowledge.map((k) => k.name)

/**
 * 运行检测，返回问题清单（空 = 通过）。
 * fixed：演示用，用户「去修复」后再次安装，销售周报专家的问题视为已处理。
 */
export function runInstallChecks(agent: Agent, skills: Skill[], fixed: boolean): CheckIssue[] {
  const issues: CheckIssue[] = []
  if (fixed) return issues

  // 演示：销售周报专家首次安装会命中规范 + 工具存在性问题
  if (agent.id === "sales-weekly-expert") {
    issues.push({
      category: "spec",
      skillName: "周报生成",
      problem: tSync("proto.agentInstall.issue.specTrigger.problem"),
      suggestion: tSync("proto.agentInstall.issue.specTrigger.suggestion"),
    })
  }

  for (const ref of agent.skills) {
    const skill = skills.find((s) => s.name === ref.skillName)
    if (skill && conclusionOf(skill, "zh").state === "fail") {
      issues.push({
        category: "spec",
        skillName: ref.name,
        problem: tSync("proto.agentInstall.issue.skillFailed.problem"),
        suggestion: tSync("proto.agentInstall.issue.skillFailed.suggestion"),
      })
    }
    for (const tool of toolsOf(ref.skillName)) {
      if (!BUILD_ENV_TOOLS.has(tool)) {
        issues.push({
          category: "tool",
          skillName: ref.name,
          problem: tSync("proto.agentInstall.issue.toolMissing.problem", { tool }),
          suggestion: tSync("proto.agentInstall.issue.toolMissing.suggestion"),
        })
      }
    }
  }

  // 演示：财务报销顾问带一个安全问题
  if (agent.id === "expense-advisor") {
    issues.push({
      category: "security",
      skillName: "费用报销提交",
      problem: tSync("proto.agentInstall.issue.secret.problem"),
      suggestion: tSync("proto.agentInstall.issue.secret.suggestion"),
    })
  }
  return issues
}
