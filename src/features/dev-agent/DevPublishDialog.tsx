import { useEffect, useState } from "react"
import { BrandButton, Dialog, DropdownMenu, Icon, Input, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import type { Agent } from "@/mock/fixtures/dev"
import { currentDisplayName } from "@/stores/auth"
import { currentScope, liveVersion, isAdmin, memberSpaces, recordStatus, SCOPE_LABEL, useDevAgents, type PublishScope } from "@/stores/dev-agents"
import { DEV_TOOLS, devToolName, spaceName } from "./catalog"
import { publicUrl } from "@/lib/public-url"
import { TeamAvatar } from "./AgentPicker"
import { useAgentLookup } from "./use-dev-agent"
import { ReleaseBackupHint } from "@/features/release-backup/ReleaseBackupDialog"

interface Check {
  name: string
  desc: string
  ok: boolean
  issues: string[]
}
/** 发布前自动检测（模拟）：智能体规范、必要依赖、安全检测、开发工具授权 */
export function runChecks(agent: Agent): Check[] {
  const spec: string[] = []
  if (!agent.name.trim()) spec.push("名称为空")
  if (!agent.desc.trim()) spec.push("描述为空")
  if (agent.purpose === "devTeam") {
    if (!agent.team?.steps.length) spec.push("至少需要 1 名成员")
    if (agent.team && !agent.team.steps.some((x) => x.agentId === agent.team!.captain)) spec.push("未指定组长")
    if (agent.team?.steps.some((x) => !x.duty.trim())) spec.push("有成员未填写分工")
  } else {
    if (!agent.role.trim()) spec.push("未配置提示词")
    if (!(agent.devTools ?? []).length) spec.push("未启用任何开发工具")
    spec.push(...(agent.devDeps ?? []).filter((d) => d.issue).map((d) => `依赖${d.kind}「${d.name}」：${d.issue}`))
  }
  return [
    { name: "规范检测", desc: agent.purpose === "devTeam" ? "团队信息、成员与分工、开发流程" : "基础信息、提示词、开发工具与依赖", ok: !spec.length, issues: spec },
    { name: "安全检测", desc: "敏感信息、越权调用、高危指令", ok: true, issues: [] },
  ]
}
const SCOPE_DESC: Record<PublishScope, string> = {
  personal: "仅本人可用，立即生效",
  team: "检测通过即发布，空间管理员按需添加，成员自行安装",
  tenant: "Console 审核通过后租户全员可见，按需安装",
}
const SCOPE_ICON: Record<PublishScope, "user" | "multi-user" | "building"> = { personal: "user", team: "multi-user", tenant: "building" }

const STEPS = ["确认内容", "检测", "提交"]
function Stepper(props: { step: number }) {
  return (
    <div className="flex items-center gap-3 rounded-[12px] bg-[var(--neutral-50)] px-4 py-2.5" data-testid="publish-steps">
      {STEPS.map((label, i) => {
        const n = i + 1
        const active = n === props.step
        const done = n < props.step
        return (
          <div key={label} className={cx("flex items-center gap-3", i < STEPS.length - 1 && "flex-1")}>
            <span className="flex items-center gap-2">
              <span className={cx("flex size-6 items-center justify-center rounded-full text-[12px] font-medium", active || done ? "bg-[#495DFF]" : "border border-[var(--border-weak-base)] bg-[var(--white-100,#fff)] text-text-weak")} style={active || done ? { color: "#fff" } : undefined}>
                {done ? <Icon name="check-small" size="small" style={{ color: "#fff" }} /> : n}
              </span>
              <span className={cx("whitespace-nowrap text-[13px]", active ? "font-medium text-text-strong" : done ? "text-text-base" : "text-text-weak")}>{label}</span>
            </span>
            {i < STEPS.length - 1 && <span className={cx("h-px flex-1", done ? "bg-[#495DFF]" : "bg-[var(--border-weak-base)]")} />}
          </div>
        )
      })}
    </div>
  )
}

/**
 * 开发智能体 / 团队发布：① 确认内容与发布范围 → ② 检测（规范、安全）→ ③ 提交结果。
 * 每次选择一个发布范围，之后可再向其他范围发布。
 */
export function DevPublishDialog(props: { agent: Agent; initialScope?: PublishScope; initialSpace?: string; onFix?: () => void; onDone?: () => void }) {
  const dialog = useDialog()
  const { agent } = props
  const store = useDevAgents()
  const { lookup } = useAgentLookup()
  const spaces = memberSpaces(store.role)
  const isTeam = agent.purpose === "devTeam"
  const [step, setStep] = useState(1)
  const [scope, setScope] = useState<PublishScope>(currentScope(store.records, agent.id) === "tenant" || props.initialScope === "tenant" ? "tenant" : "team")
  const [picked, setPicked] = useState<string[]>(props.initialSpace ? [props.initialSpace] : [])
  const spaceState = (id: string) => store.spaceRequests.find((q) => q.agentId === agent.id && q.spaceId === id)?.state
  const selectable = (id: string) => { const st = spaceState(id); return !st || st === "rejected" || st === "removed" }
  const inSpaces = store.spaceRequests.some((q) => q.agentId === agent.id && (q.state === "joined" || q.state === "reviewing"))
  const [note, setNote] = useState("")
  const [shown, setShown] = useState(0)
  const [result, setResult] = useState<"active" | "pending">()
  const [spaceResult, setSpaceResult] = useState<{ joined: string[]; reviewing: string[] }>()
  const all = runChecks(agent)
  const checking = step === 2 && shown < all.length
  const failed = step === 2 && !checking && all.some((c) => !c.ok)
  useEffect(() => {
    if (step !== 2) return
    setShown(0)
    const timers = all.map((_, i) => setTimeout(() => setShown(i + 1), 500 * (i + 1)))
    return () => timers.forEach(clearTimeout)
  }, [step])
  const version = store.nextVersion(agent.id)
  const record = store.records.find((r) => r.agentId === agent.id && r.scope === scope)
  const status = record && recordStatus(record)
  const direct = scope === "team"
  const cur = currentScope(store.records, agent.id)
  const tenantPending = store.records.some((r) => r.agentId === agent.id && r.scope === "tenant" && r.pending?.state === "reviewing")
  const SPACE_DESC = "发布到选定空间，空间管理员审核通过后加入，空间成员可安装；不进入智能体市场"
  const TENANT_DESC = "需管理员在 Console 审核，通过后上架智能体市场，租户内成员均可安装"
  // 两种范围固定展示：当前范围标「当前」；已是租户级时空间共享置灰（租户级已包含空间共享）
  const options: Array<{ value: PublishScope; label: string; desc: string; disabled?: boolean }> = [
    { value: "team", label: "空间共享", desc: SPACE_DESC, disabled: cur === "tenant" },
    { value: "tenant", label: "租户内共享", desc: TENANT_DESC },
  ]
  const blockReason =
    tenantPending ? "租户内共享审核中"
      : scope === "team" ? (picked.length ? undefined : !inSpaces ? "请选择发布的空间" : status === "active" && record!.activeVersion === version ? "没有新的修改" : undefined)
      : status === "pending" ? "审核中"
      : status === "active" && record!.activeVersion === version ? "没有新的修改"
      : undefined
  const submit = () => {
    if (scope === "team") {
      const r = store.publishToSpaces({ agentId: agent.id, spaceIds: picked, note, submitter: currentDisplayName() || "张乐" })
      setSpaceResult(r)
      setResult(r.reviewing.length ? "pending" : "active")
      setStep(3)
      return props.onDone?.()
    }
    setResult(store.publish({ agentId: agent.id, scope, spaceId: undefined, note, submitter: currentDisplayName() || "张乐", snapshot: { name: agent.name, desc: agent.desc, devTools: agent.devTools ?? [] } }))
    setStep(3)
    props.onDone?.()
  }
  const where = scope === "team" ? "空间共享" : "租户内共享"
  const items = isTeam
    ? (agent.team?.steps ?? []).map((x) => { const a = lookup(x.agentId); return { key: x.agentId, icon: a ? <img src={publicUrl(a.avatar)} alt="" className="size-9 rounded-full" /> : null, name: a?.name ?? x.agentId, desc: x.duty, tag: agent.team?.captain === x.agentId ? "组长" : undefined } })
    : (agent.devTools ?? []).map((id) => ({ key: id, icon: <span className="flex size-9 items-center justify-center rounded-[10px] bg-[rgba(73,93,255,0.08)] text-[15px] text-[#495DFF]">{devToolName(id).slice(0, 1)}</span>, name: devToolName(id), desc: DEV_TOOLS.find((t) => t.id === id)?.desc ?? "", tag: undefined }))
  return (
    <Dialog title={`提交${isTeam ? "开发智能体团队" : "开发智能体"}`} fit className="w-[640px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
      <div className="flex max-h-[80vh] flex-col gap-5 overflow-y-auto px-6 pb-6" data-testid="dev-publish-dialog">
        <div className="sticky top-0 z-10 -mx-6 bg-[var(--surface-raised-stronger-non-alpha,#fff)] px-6 pb-1"><Stepper step={step} /></div>
        {step === 1 && (
          <>
            <div className="flex items-center gap-3">
              {isTeam ? <TeamAvatar members={(agent.team?.steps ?? []).map((x) => x.agentId)} size={44} /> : <img src={publicUrl(agent.avatar)} alt="" className="size-11 rounded-full" />}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex items-center gap-2 text-[16px] font-semibold text-text-strong">{agent.name}<span className="rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[12px] font-normal leading-[20px] text-text-weak">v{version}</span></span>
                <span className="truncate text-[13px] text-text-weak">{agent.desc}</span>
              </div>
            </div>
            {isTeam && <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium text-text-strong">团队成员（{items.length}）</span>
              <div className="flex flex-col rounded-[16px] border border-[var(--border-weak-base)]">
                {items.map((it, k) => (
                  <div key={it.key} className={cx("flex items-center gap-3 px-5 py-3", k > 0 && "border-t border-[var(--border-weak-base)]")}>
                    {it.icon}
                    <div className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-2 text-[14px] font-medium text-text-strong">{it.name}{it.tag && <span className="rounded-[4px] bg-[rgba(73,93,255,0.08)] px-1.5 text-[11px] font-normal text-[#495DFF]">{it.tag}</span>}</span>
                      <span className="truncate text-[12px] text-text-weak">{it.desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>}
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium text-text-strong">发布范围</span>
              <div className="flex flex-col gap-2" role="radiogroup">
                {options.map((o) => {
                  const on = scope === o.value
                  return (
                    <div key={o.value} role="radio" aria-checked={on} aria-disabled={o.disabled} tabIndex={o.disabled ? -1 : 0}
                      onClick={() => !o.disabled && setScope(o.value)}
                      onKeyDown={(e) => { if (!o.disabled && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setScope(o.value) } }}
                      className={cx("flex items-start gap-3 rounded-[12px] border px-4 py-3 text-left transition-colors",
                        o.disabled ? "cursor-not-allowed opacity-45" : "cursor-pointer",
                        on ? "border-[#495DFF] bg-[rgba(73,93,255,0.04)]" : "border-[var(--border-weak-base)] hover:border-[var(--border-base,#c9cdd4)]")}>
                      <span className={cx("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", on ? "border-[#495DFF]" : "border-[var(--border-base,#c9cdd4)]")}>
                        {on && <span className="size-2 rounded-full bg-[#495DFF]" />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex items-center gap-2 text-[14px] font-medium text-text-strong">{o.label}
                          {cur === o.value && <span className="rounded-[4px] bg-[var(--green-50,#e8f7ee)] px-1.5 text-[11px] font-normal leading-[18px] text-[var(--green-600,#1a9b4b)]">已发布 v{liveVersion(store.records, agent.id)}</span>}
                        </span>
                        <span className="text-[12px] leading-[18px] text-text-weak">{o.desc}</span>
                      </span>
                    </div>
                  )
                })}
              </div>
              {scope === "team" && cur !== "tenant" && <SpaceSelect spaces={spaces} picked={picked} setPicked={setPicked} stateOf={spaceState} selectable={selectable} />}
              {blockReason && <span className="flex items-center gap-2 text-[12px] text-[var(--orange-600)]">{blockReason}
                {tenantPending && <BrandButton variant="text" size="small" onClick={() => { const r = store.records.find((x) => x.agentId === agent.id && x.scope === "tenant"); if (r) store.withdraw(r.id) }}>撤回审核</BrandButton>}
              </span>}
            </div>
            <div className="flex flex-col gap-2" data-testid="publish-note">
              <span className="flex items-center justify-between text-[14px] font-medium text-text-strong">
                <span>发布说明<span className="ml-0.5 text-[var(--red-600,#d93026)]">*</span></span>
                <span className="text-[12px] font-normal text-text-weak">{note.length}/500</span>
              </span>
              <textarea value={note} maxLength={500} rows={3} onChange={(e) => setNote(e.currentTarget.value)} placeholder="说明本次版本的主要变更，便于审核人与使用者了解"
                className="resize-none rounded-[12px] border border-[var(--border-weak-base)] bg-transparent px-3 py-2 text-[13px] leading-[20px] text-text-strong outline-none focus:border-[#495DFF]" />
            </div>
          </>
        )}
        {step === 2 && (
          <div className="flex flex-col gap-3" data-testid="publish-checks">
            {all.map((c, i) => {
              const done = i < shown
              return (
                <div key={c.name} className="rounded-[12px] border border-[var(--border-weak-base)] px-4 py-3">
                  <div className="flex items-center gap-2 text-[14px]">
                    {done ? <Icon name={c.ok ? "circle-check-16" : "circle-error-16"} size="small" className={c.ok ? "text-[var(--green-600,#1a9b4b)]" : "text-[var(--red-600,#d93026)]"} /> : <Icon name="loading" size="small" className="animate-spin" />}
                    <span className="font-medium text-text-strong">{c.name}</span>
                    <span className={cx("ml-auto text-[13px]", done && !c.ok ? "text-[var(--red-600,#d93026)]" : "text-text-weak")}>{!done ? "检测中…" : c.ok ? "通过" : `${c.issues.length} 项问题`}</span>
                  </div>
                  {done && c.issues.map((issue) => <div key={issue} className="mt-1.5 pl-6 text-[12px] text-[var(--red-600,#d93026)]">{issue}</div>)}
                </div>
              )
            })}
          </div>
        )}
        {step === 3 && (
          <div className="flex flex-col items-center gap-3 py-8 text-center" data-testid="publish-result">
            <Icon name="circle-check" className="size-12 text-[var(--green-600,#1a9b4b)]" />
            <span className="text-[18px] font-medium text-text-strong">{result === "active" ? "发布成功" : "已提交审核"}</span>
            {spaceResult && <span className="text-[13px] text-text-weak">
              {spaceResult.joined.length > 0 && `已加入：${spaceResult.joined.map(spaceName).join("、")}`}
              {spaceResult.joined.length > 0 && spaceResult.reviewing.length > 0 && "；"}
              {spaceResult.reviewing.length > 0 && `待空间管理员审核：${spaceResult.reviewing.map(spaceName).join("、")}`}
            </span>}
            <div className="w-full text-left">
              <ReleaseBackupHint type="agent" agentPurpose={isTeam ? "devTeam" : "dev"} published={result === "active"} />
            </div>
          </div>
        )}
        <div className="flex justify-end gap-3">
          {step === 1 && <>
            <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>取消</BrandButton>
            <BrandButton variant="primary" size="normal" disabled={!!blockReason || !note.trim()} onClick={() => setStep(2)}>下一步</BrandButton>
          </>}
          {step === 2 && <>
            <BrandButton variant="auxiliary" size="normal" disabled={checking} onClick={() => setStep(1)}>上一步</BrandButton>
            {failed && props.onFix && <BrandButton variant="secondary" size="normal" onClick={props.onFix}>去修复</BrandButton>}
            <BrandButton variant="primary" size="normal" disabled={checking || failed} onClick={submit}>{direct ? "发布" : "提交审核"}</BrandButton>
          </>}
          {step === 3 && <BrandButton variant="primary" size="normal" onClick={dialog.close}>完成</BrandButton>}
        </div>
      </div>
    </Dialog>
  )
}

/** 发布到空间：标准多选下拉，框内只显示本次新选的空间；已加入 / 审核中的空间在下拉中置灰，并在下方一行列出 */
function SpaceSelect(props: { spaces: Array<{ id: string; name: string }>; picked: string[]; setPicked: (f: (p: string[]) => string[]) => void; stateOf: (id: string) => string | undefined; selectable: (id: string) => boolean }) {
  const [open, setOpen] = useState(false)
  const name = (id: string) => props.spaces.find((x) => x.id === id)?.name ?? id
  const joined = props.spaces.filter((x) => props.stateOf(x.id) === "joined").map((x) => x.name)
  const reviewing = props.spaces.filter((x) => props.stateOf(x.id) === "reviewing").map((x) => x.name)
  const toggle = (id: string) => props.setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <div className="mt-2 flex flex-col gap-1.5" data-testid="space-picker">
      <span className="text-[14px] font-medium text-text-strong">发布到空间<span className="ml-0.5 text-[var(--red-600,#d93026)]">*</span></span>
      <DropdownMenu open={open} onOpenChange={setOpen} placement="bottom-start">
        <DropdownMenu.Trigger className={cx("flex min-h-9 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-[12px] border bg-transparent px-3 py-1.5 text-left", open ? "border-[#495DFF]" : "border-[var(--border-weak-base)] hover:border-[var(--border-base,#c9cdd4)]")}>
          {/* 已加入 / 审核中的空间作为固定标签，不能删除；新选的可删除 */}
          {props.spaces.filter((x) => props.stateOf(x.id) === "joined" || props.stateOf(x.id) === "reviewing").map((x) => (
            <span key={x.id} className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[var(--neutral-50)] px-2 text-[12px] text-text-weak" title="已发布的空间不能取消">
              {x.name}<span>· {props.stateOf(x.id) === "joined" ? "已加入" : "审核中"}</span>
            </span>
          ))}
          {props.picked.length || joined.length || reviewing.length ? props.picked.map((id) => (
            <span key={id} className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[rgba(73,93,255,0.08)] px-2 text-[12px] text-[#495DFF]">
              {name(id)}
              <span role="button" aria-label={`移除${name(id)}`} className="flex cursor-pointer" onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); toggle(id) }}><Icon name="close-small" size="small" /></span>
            </span>
          )) : <span className="text-[13px] text-text-weak">选择要发布的空间</span>}
          <Icon name="chevron-down" size="small" className="ml-auto opacity-60" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content style={{ minWidth: 320 }}>
            {props.spaces.map((sp) => {
              const st = props.stateOf(sp.id)
              const can = props.selectable(sp.id)
              const on = props.picked.includes(sp.id)
              return (
                <DropdownMenu.Item key={sp.id} disabled={!can} className="flex items-center gap-2 cursor-pointer" onSelect={(e) => { e.preventDefault(); toggle(sp.id) }}>
                  <span className={cx("flex size-4 items-center justify-center rounded-[4px] border", on ? "border-[#495DFF] bg-[#495DFF]" : "border-[var(--border-base,#c9cdd4)]")}>{on && <Icon name="check-small" size="small" style={{ color: "#fff" }} />}</span>
                  <span className="flex-1">{sp.name}</span>
                  {st === "joined" && <span className="text-[12px] text-text-weak">已加入</span>}
                  {st === "reviewing" && <span className="text-[12px] text-text-weak">审核中</span>}
                </DropdownMenu.Item>
              )
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
    </div>
  )
}
