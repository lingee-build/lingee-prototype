import { useState } from "react"
import { Icon, Tag } from "@/ui"
import type { AgentPurpose } from "@/mock/fixtures/dev"
import { RECORD_STATUS_LABEL, recordStatus, useDevAgents, type PublishRecord } from "@/stores/dev-agents"
import { ASSET_STATUS_LABEL, assetStatus, tenantFlag } from "./use-dev-agent"

/** 智能体用途标识 */
export function PurposeTag(props: { purpose?: AgentPurpose; className?: string }) {
  const dev = props.purpose === "dev"
  return (
    <Tag type={dev ? "primary" : "normal"} className={props.className} style={{ flexShrink: 0 }}>
      {dev ? "开发智能体" : "业务智能体"}
    </Tag>
  )
}

const STATUS_TYPE = { pending: "warning", rejected: "error", active: "success", revoked: "disable" } as const
/** 某一发布范围的状态标签；生效中且有待审更新时显示「已生效 · 更新待审」 */
export function RecordStatusTag(props: { record: PublishRecord }) {
  const status = recordStatus(props.record)
  const updating = !!props.record.activeVersion && !props.record.revoked && status !== "active"
  return (
    <Tag type={updating ? "success" : STATUS_TYPE[status]}>
      {updating ? `已生效 · 更新${RECORD_STATUS_LABEL[status]}` : RECORD_STATUS_LABEL[status]}
    </Tag>
  )
}

/** 演示说明条：标识模拟能力，不混入正式业务文案 */
export function MockNote(props: { children: React.ReactNode }) {
  return <div className="rounded-[8px] bg-[var(--neutral-50)] px-3 py-2 text-[12px] leading-[18px] text-text-weak">演示模拟 · {props.children}</div>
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
  const [copied, setCopied] = useState<string>()
  if (!props.items.length) return <span className="text-[13px] text-text-weak">未填写</span>
  return (
    <div className="flex flex-col gap-2.5" data-testid="question-list">
      {props.items.map((q) => (
        <div key={q} className="flex items-center justify-between gap-3 rounded-[20px] border border-[var(--border-weak-base)] px-4 py-3 text-[14px] text-text-strong">
          <span>“{q}”</span>
          <button type="button" aria-label="复制" title={copied === q ? "已复制" : "复制"} className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent hover:bg-[var(--neutral-50)]"
            onClick={() => { void navigator.clipboard?.writeText(q).catch(() => undefined); setCopied(q); setTimeout(() => setCopied(undefined), 1500) }}>
            <Icon name={copied === q ? "check" : "copy"} size="small" />
          </button>
        </div>
      ))}
    </div>
  )
}

/** 开发智能体 / 团队的状态标签：资产状态，租户级审核中或被驳回时追加 */
export function DevStatusTag(props: { id: string }) {
  const s = useDevAgents()
  const st = assetStatus(s, props.id)
  const flag = tenantFlag(s.records, props.id)
  return (
    <span className="flex shrink-0 items-center gap-1" data-testid="dev-status-tag">
      <Tag type={st === "draft" ? "normal" : st === "updated" ? "primary" : "success"}>{ASSET_STATUS_LABEL[st]}</Tag>
      {flag && <Tag type={flag === "pending" ? "warning" : "error"}>{flag === "pending" ? "租户审核中" : "租户已驳回"}</Tag>}
    </span>
  )
}
