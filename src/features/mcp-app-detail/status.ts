import type { McpApp, McpAppStatus } from "@/mock/fixtures/dev"
import { getMissingRequiredFields } from "@/vendor/kcode-web/src/utils/mcp-app-check"

/** 审核状态 → 文案 key：从未提交 = 待提交；草稿 / 待审核 = 审核中；已下架单独一个文案，不并入审核中 */
const STATUS_I18N: Record<McpAppStatus, string> = {
  DRAFT: "kcode.mcpApp.filter.pendingReview",
  PENDING_REVIEW: "kcode.mcpApp.filter.pendingReview",
  PUBLISHED: "kcode.mcpApp.filter.published",
  REJECTED: "kcode.mcpApp.filter.rejected",
  OFFLINE: "kcode.mcpApp.status.offline",
}

export const statusKey = (status: McpApp["mcpStatus"]) => (status ? STATUS_I18N[status] : "kcode.mcpApp.filter.draft")


/** 详情头部的线上状态标签：空 = 待提交；草稿 / 审核中 = 审核中；已下架单独一个文案 */
export const onlineTag = (status: McpApp["mcpStatus"]) => {
  if (!status) return { labelKey: "proto.mcpApp.status.notSubmitted", type: "normal" as const }
  if (status === "PUBLISHED") return { labelKey: "kcode.mcpApp.status.published", type: "success" as const }
  if (status === "REJECTED") return { labelKey: "kcode.mcpApp.status.rejected", type: "error" as const }
  if (status === "OFFLINE") return { labelKey: "kcode.mcpApp.status.offline", type: "error" as const }
  return { labelKey: "kcode.mcpApp.status.pendingReview", type: "primary" as const }
}

/** 详情头部的本地构建状态标签 */
export const localTag = (buildStatus: McpApp["buildStatus"]) => {
  if (buildStatus === "success") return { labelKey: "kcode.mcpApp.status.built", type: "success" as const }
  if (buildStatus === "failed") return { labelKey: "kcode.mcpApp.preview.status.buildFailed", type: "error" as const }
  if (buildStatus === "stale") return { labelKey: "kcode.mcpApp.preview.status.buildStale", type: "warning" as const }
  return { labelKey: "kcode.mcpApp.preview.status.notBuilt", type: "normal" as const }
}

/** 卡片状态颜色，口径对齐技能列表（SkillCard 的 ENTERPRISE_COLOR）：已发布=绿、审核中=蓝、已驳回 / 已下架=红、待提交=正文灰 */
export const statusColor = (status: McpApp["mcpStatus"]) => {
  if (!status) return "text-text-base"
  if (status === "REJECTED" || status === "OFFLINE") return "text-[var(--danger-600)]"
  if (status === "PUBLISHED") return "text-[var(--success-600)]"
  return "text-[var(--primary-600)]"
}

/**
 * 页签筛选：STAGED 待提交 / PENDING 审核中 / PUBLISHED 已发布 / ACTION 需处理。
 * 需处理收纳已驳回与已下架——下架是低频但必须让开发者看到的事，不为它单开页签
 */
export const matchCategory = (app: McpApp, category: string) => {
  const s = app.mcpStatus
  if (category === "STAGED") return s === ""
  if (category === "PENDING") return s === "DRAFT" || s === "PENDING_REVIEW"
  if (category === "ACTION") return s === "REJECTED" || s === "OFFLINE"
  return s === category
}

/** 「需处理」内排序：已下架（线上已不可用）> 发布后被驳回（线上仍是旧版）> 首次驳回（线上本来就没有） */
export const actionRank = (app: McpApp) => (app.mcpStatus === "OFFLINE" ? 0 : app.everPublished ? 1 : 2)

/** 已驳回 / 已下架有处理记录可看 */
export const hasHandleRecord = (app: McpApp) => app.mcpStatus === "REJECTED" || app.mcpStatus === "OFFLINE"

/** 2026-12-05T06:20:00Z → 2026.12.05 14:20（按本地时区，与头部「更新时间」同一日期写法） */
export const formatDateTime = (iso?: string) => {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 线上已有版本时，提交会覆盖它，确认文案不同 */
export const submitConfirmKey = (status: McpApp["mcpStatus"]) =>
  status === "DRAFT" || status === "PENDING_REVIEW" || status === "PUBLISHED" ? "kcode.mcpApp.submit.confirmContentOverwrite" : "kcode.mcpApp.submit.confirmContent"

export const missingRequired = (app: McpApp) => getMissingRequiredFields(app.info)
