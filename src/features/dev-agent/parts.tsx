import { useState } from "react"
import { Icon, Tag } from "@/ui"
import { useT } from "@/i18n"
import type { AgentPurpose } from "@/mock/fixtures/dev"
import { RECORD_STATUS_LABEL, recordStatus, useDevAgents, type PublishRecord } from "@/stores/dev-agents"
import { DEV_LIFECYCLE_LABEL, DEV_LIFECYCLE_TAG, devLifecycle, devVersion } from "./use-dev-agent"

/** 智能体用途标识 */
export function PurposeTag(props: { purpose?: AgentPurpose; className?: string }) {
  const t = useT()
  const dev = props.purpose === "dev"
  return (
    <Tag type={dev ? "primary" : "normal"} className={props.className} style={{ flexShrink: 0 }}>
      {dev ? t("proto.devAgentUi.purpose.dev") : t("proto.devAgentUi.purpose.business")}
    </Tag>
  )
}

const STATUS_TYPE = { pending: "warning", rejected: "error", active: "success", revoked: "disable" } as const
/** 某一发布范围的状态标签；生效中且有待审更新时显示「已生效 · 更新待审核」 */
export function RecordStatusTag(props: { record: PublishRecord }) {
  const t = useT()
  const status = recordStatus(props.record)
  const updating = !!props.record.activeVersion && !props.record.revoked && status !== "active"
  const label = updating
    ? t(status === "rejected" ? "proto.devAgentUi.recordStatus.updatingRejected" : "proto.devAgentUi.recordStatus.updatingPending")
    : t(RECORD_STATUS_LABEL[status])
  return (
    <Tag type={updating ? "success" : STATUS_TYPE[status]}>
      {label}
    </Tag>
  )
}

/** 演示说明条：标识模拟能力，不混入正式业务文案 */
export function MockNote(props: { children: React.ReactNode }) {
  const t = useT()
  return <div className="rounded-[8px] bg-[var(--neutral-50)] px-3 py-2 text-[12px] leading-[18px] text-text-weak">{t("proto.devAgentUi.mockNote")} · {props.children}</div>
}

export const fmtTime = (iso: string) => iso.slice(0, 16).replace("T", " ")

/** 编码 + 标签：放在名称下方一行 */
export function CodeTags(props: { code: string; tags?: string[] }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5" data-testid="code-tags">
      <span className="truncate text-[12px] font-medium leading-[22px] text-[var(--text-tile-desc)]" title={props.code}>{props.code}</span>
      {(props.tags ?? []).map((t) => <span key={t} className="rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] leading-[18px] text-text-weak">{t}</span>)}
    </span>
  )
}

/** 示例问法：圆角条 + 复制，开发智能体与团队一致；只能复制，不直接发起对话 */
export function QuestionList(props: { items: string[] }) {
  const t = useT()
  const [copied, setCopied] = useState<string>()
  if (!props.items.length) return <span className="text-[13px] text-text-weak">{t("proto.devAgentUi.question.empty")}</span>
  return (
    <div className="flex flex-col gap-2.5" data-testid="question-list">
      {props.items.map((q) => (
        <div key={q} className="flex items-center justify-between gap-3 rounded-[20px] border border-[var(--border-weak-base)] px-4 py-3 text-[14px] text-text-strong">
          <span>“{q}”</span>
          <button type="button" aria-label={t("proto.devAgentUi.question.copy")} title={copied === q ? t("proto.devAgentUi.question.copied") : t("proto.devAgentUi.question.copy")} className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent hover:bg-[var(--neutral-50)]"
            onClick={() => { void navigator.clipboard?.writeText(q).catch(() => undefined); setCopied(q); setTimeout(() => setCopied(undefined), 1500) }}>
            <Icon name={copied === q ? "check" : "copy"} size="small" />
          </button>
        </div>
      ))}
    </div>
  )
}

/** 版本号标签：卡片、详情、编辑页共用 */
export function DevVersionTag(props: { id: string }) {
  const records = useDevAgents((s) => s.records)
  return <span className="shrink-0 rounded-[4px] border border-[var(--border-weak-base)] px-1.5 text-[12px] font-normal leading-[20px] text-text-weak" data-testid="dev-version">V{devVersion(records, props.id)}</span>
}
/** 开发智能体 / 团队的状态标签：未提交 / 审核中 / 空间发布 / 租户发布 / 已驳回 */
export function DevStatusTag(props: { id: string; withVersion?: boolean }) {
  const t = useT()
  const records = useDevAgents((s) => s.records)
  const st = devLifecycle(records, props.id)
  const reason = st === "rejected" ? records.find((r) => r.agentId === props.id && r.pending?.state === "rejected")?.pending?.reason : undefined
  return (
    <span className="flex shrink-0 items-center gap-1 whitespace-nowrap" data-testid="dev-status-tag" title={reason ? t("proto.devAgentUi.rejectReason", { reason }) : undefined}>
      {props.withVersion && <DevVersionTag id={props.id} />}
      {/* 样式同业务智能体状态标签：灰色，驳回为红色并带提示图标 */}
      <Tag type={st === "rejected" ? "error" : "normal"} className="whitespace-nowrap shrink-0">
        {st === "rejected" && <Icon name="info" className="size-4 text-[var(--danger-600)] mr-1 inline-block" />}
        {t(DEV_LIFECYCLE_LABEL[st])}
      </Tag>
    </span>
  )
}
