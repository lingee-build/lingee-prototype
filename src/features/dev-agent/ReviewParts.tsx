import { useState } from "react"
import { BrandButton, Dialog, Input, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { publicUrl } from "@/lib/public-url"
import type { PublishRecord } from "@/stores/dev-agents"
import { devToolName } from "./catalog"
import { fmtTime } from "./parts"
import type { AgentInfo } from "./use-dev-agent"

/** 驳回需填写原因 */
export function RejectDialog(props: { name: string; onConfirm: (reason: string) => void }) {
  const t = useT()
  const dialog = useDialog()
  const [reason, setReason] = useState("")
  return (
    <Dialog title={t("proto.devAgentUi.review.rejectTitle", { name: props.name })} fit className="w-[480px] !rounded-[24px] overflow-hidden">
      <div className="flex flex-col gap-4 px-5 pb-5">
        <Input label={t("proto.devAgentUi.review.reasonLabel")} required multiline value={reason} onChange={setReason} placeholder={t("proto.devAgentUi.review.reasonPlaceholder")} autoFocus />
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("common.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" disabled={!reason.trim()} onClick={() => { dialog.close(); props.onConfirm(reason.trim()) }}>{t("proto.devAgentUi.review.rejectConfirm")}</BrandButton>
        </div>
      </div>
    </Dialog>
  )
}

/** 审核卡片：展示提交时的版本快照、能力、依赖与检测结果 */
export function ReviewCard(props: { record: PublishRecord; info?: AgentInfo; deps?: Array<{ name: string; kind: string; issue?: string }>; extra?: React.ReactNode; actions: React.ReactNode }) {
  const t = useT()
  const p = props.record.pending!
  const live = props.record.activeVersion && !props.record.revoked ? t("proto.devAgentUi.review.liveSuffix", { version: props.record.activeVersion }) : ""
  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-[var(--border-weak-base)] bg-[var(--surface-raised-base,#fff)] p-4" data-testid="review-card">
      <div className="flex items-start gap-3">
        {props.info && <img src={publicUrl(props.info.avatar)} alt="" className="size-10 rounded-[12px]" />}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-medium text-text-strong">{p.snapshot.name} <span className="text-[12px] font-normal text-text-weak">{t("proto.devAgentUi.review.pendingVersion", { version: p.version, live })}</span></span>
          <span className="text-[12px] text-text-weak">{p.snapshot.desc}</span>
          <span className="text-[12px] text-text-weak">{t("proto.devAgentUi.review.purposeLine", { purpose: t("proto.devAgentUi.purpose.dev"), submitter: p.submitter, time: fmtTime(p.submittedAt) })}</span>
        </div>
      </div>
      <div className="grid grid-cols-[72px_1fr] gap-y-1.5 text-[12px] leading-[18px]">
        <span className="text-text-weak">{t("proto.devAgentUi.review.capability")}</span>
        <span className="flex flex-wrap gap-1">{p.snapshot.devTools.length ? p.snapshot.devTools.map((x) => <span key={x} className="rounded-[6px] bg-[var(--neutral-50)] px-1.5">{devToolName(x)}</span>) : "—"}</span>
        <span className="text-text-weak">{t("proto.devAgentUi.review.deps")}</span>
        <span>{props.deps?.length ? props.deps.map((d) => `${d.kind}「${d.name}」`).join(t("proto.session.listSeparator")) : t("proto.devAgentUi.review.none")}</span>
        <span className="text-text-weak">{t("proto.devAgentUi.review.checkResult")}</span>
        <span className="text-[var(--green-600,#1a9b4b)]">{t("proto.devAgentUi.review.checkPass")}</span>
      </div>
      {props.extra}
      <div className="flex justify-end gap-2">{props.actions}</div>
    </div>
  )
}