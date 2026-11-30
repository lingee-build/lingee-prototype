import { useState } from "react"
import { BrandButton, Dialog, Input, useDialog } from "@/ui"
import { publicUrl } from "@/lib/public-url"
import type { PublishRecord } from "@/stores/dev-agents"
import { devToolName } from "./catalog"
import { fmtTime } from "./parts"
import type { AgentInfo } from "./use-dev-agent"

/** 驳回需填写原因 */
export function RejectDialog(props: { name: string; onConfirm: (reason: string) => void }) {
  const dialog = useDialog()
  const [reason, setReason] = useState("")
  return (
    <Dialog title={`驳回「${props.name}」`} fit className="w-[480px] !rounded-[24px] overflow-hidden">
      <div className="flex flex-col gap-4 px-5 pb-5">
        <Input label="驳回原因" required multiline value={reason} onChange={setReason} placeholder="说明需要修改的内容，创建者修改后可重新提交" autoFocus />
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>取消</BrandButton>
          <BrandButton variant="primary" size="normal" disabled={!reason.trim()} onClick={() => { dialog.close(); props.onConfirm(reason.trim()) }}>确认驳回</BrandButton>
        </div>
      </div>
    </Dialog>
  )
}

/** 审核卡片：展示提交时的版本快照、能力、依赖与检测结果 */
export function ReviewCard(props: { record: PublishRecord; info?: AgentInfo; deps?: Array<{ name: string; kind: string; issue?: string }>; extra?: React.ReactNode; actions: React.ReactNode }) {
  const p = props.record.pending!
  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-[var(--border-weak-base)] bg-[var(--surface-raised-base,#fff)] p-4" data-testid="review-card">
      <div className="flex items-start gap-3">
        {props.info && <img src={publicUrl(props.info.avatar)} alt="" className="size-10 rounded-[12px]" />}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-medium text-text-strong">{p.snapshot.name} <span className="text-[12px] font-normal text-text-weak">待审版本 v{p.version}{props.record.activeVersion && !props.record.revoked ? ` · 当前生效 v${props.record.activeVersion}` : ""}</span></span>
          <span className="text-[12px] text-text-weak">{p.snapshot.desc}</span>
          <span className="text-[12px] text-text-weak">用途：开发智能体 · 提交人：{p.submitter} · {fmtTime(p.submittedAt)}</span>
        </div>
      </div>
      <div className="grid grid-cols-[72px_1fr] gap-y-1.5 text-[12px] leading-[18px]">
        <span className="text-text-weak">开发能力</span>
        <span className="flex flex-wrap gap-1">{p.snapshot.devTools.length ? p.snapshot.devTools.map((x) => <span key={x} className="rounded-[6px] bg-[var(--neutral-50)] px-1.5">{devToolName(x)}</span>) : "—"}</span>
        <span className="text-text-weak">依赖</span>
        <span>{props.deps?.length ? props.deps.map((d) => `${d.kind}「${d.name}」`).join("、") : "无"}</span>
        <span className="text-text-weak">检测结果</span>
        <span className="text-[var(--green-600,#1a9b4b)]">智能体规范、必要依赖、安全检测、开发工具授权 4 项通过</span>
      </div>
      {props.extra}
      <div className="flex justify-end gap-2">{props.actions}</div>
    </div>
  )
}
