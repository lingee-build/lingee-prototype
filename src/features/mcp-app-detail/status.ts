import type { McpApp, McpAppStatus } from "@/mock/fixtures/dev"
import { getMissingRequiredFields } from "@/vendor/kcode-web/src/utils/mcp-app-check"

/** 线上状态 → 文案 key：从未提交 = 暂存；草稿 / 审核中 / 已下架都算「待审核」 */
const STATUS_I18N: Record<McpAppStatus, string> = {
  DRAFT: "kcode.mcpApp.filter.pendingReview",
  PENDING_REVIEW: "kcode.mcpApp.filter.pendingReview",
  PUBLISHED: "kcode.mcpApp.filter.published",
  REJECTED: "kcode.mcpApp.filter.rejected",
  OFFLINE: "kcode.mcpApp.filter.pendingReview",
}

export const statusKey = (status: McpApp["mcpStatus"]) => (status ? STATUS_I18N[status] : "kcode.mcpApp.filter.draft")

/** 详情头部的线上状态标签：空 = 待提交；DRAFT / 审核中 = 审核中；已下架单独一个文案 */
export const onlineTag = (status: McpApp["mcpStatus"]) => {
  if (!status) return { labelKey: "proto.mcpApp.status.notSubmitted", type: "normal" as const }
  if (status === "PUBLISHED") return { labelKey: "kcode.mcpApp.status.published", type: "success" as const }
  if (status === "REJECTED") return { labelKey: "kcode.mcpApp.status.rejected", type: "error" as const }
  if (status === "OFFLINE") return { labelKey: "kcode.mcpApp.status.offline", type: "warning" as const }
  return { labelKey: "kcode.mcpApp.status.pendingReview", type: "primary" as const }
}

/** 详情头部的本地构建状态标签 */
export const localTag = (buildStatus: McpApp["buildStatus"]) => {
  if (buildStatus === "success") return { labelKey: "kcode.mcpApp.status.built", type: "success" as const }
  if (buildStatus === "failed") return { labelKey: "kcode.mcpApp.preview.status.buildFailed", type: "error" as const }
  if (buildStatus === "stale") return { labelKey: "kcode.mcpApp.preview.status.buildStale", type: "warning" as const }
  return { labelKey: "kcode.mcpApp.preview.status.notBuilt", type: "normal" as const }
}

/** 卡片状态颜色，口径对齐技能列表（SkillCard 的 ENTERPRISE_COLOR）：已发布=绿、审核中=蓝、已驳回=红、待提交=正文灰 */
export const statusColor = (status: McpApp["mcpStatus"]) => {
  if (!status) return "text-text-base"
  if (status === "REJECTED") return "text-[var(--danger-600)]"
  if (status === "PUBLISHED") return "text-[var(--success-600)]"
  return "text-[var(--primary-600)]"
}

/** 页签筛选：STAGED 待提交 / PENDING 审核中 / PUBLISHED 已发布 / REJECTED 已驳回 */
export const matchCategory = (app: McpApp, category: string) => {
  const s = app.mcpStatus
  if (category === "STAGED") return s === ""
  if (category === "PENDING") return s === "DRAFT" || s === "PENDING_REVIEW" || s === "OFFLINE"
  return s === category
}

/** 线上已有版本时，提交会覆盖它，确认文案不同 */
export const submitConfirmKey = (status: McpApp["mcpStatus"]) =>
  status === "DRAFT" || status === "PENDING_REVIEW" || status === "PUBLISHED" ? "kcode.mcpApp.submit.confirmContentOverwrite" : "kcode.mcpApp.submit.confirmContent"

export const missingRequired = (app: McpApp) => getMissingRequiredFields(app.info)
