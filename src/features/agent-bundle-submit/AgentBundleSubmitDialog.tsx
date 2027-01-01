import { useEffect, useRef, useState, type ReactNode } from "react"
import { sleep } from "@/mock/latency"
import { useT } from "@/i18n"
import { useNavigate } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { BrandButton, Dialog, Icon, showToast, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import type { Agent } from "@/mock/fixtures/dev"
import { agentService, mcpAppService, skillService } from "@/services"
import { pickAvatar } from "@/features/agent-config/form"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { WizardSteps } from "@/features/dev-page/WizardSteps"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { LIST_BOX, ProgressHeader } from "@/features/skill-batch/steps"
import { currentDisplayName } from "@/stores/auth"
import { MemberTree, MemberKindTag, memberIcon } from "./MemberTree"
import {
  KIND_LABEL, ROLE_LABEL, SCAN_LABEL, SUBMIT_ORDER, resolveBundle, runBundleScan, scanCats, useBundles,
  type BundleItem, type ScanIssue,
} from "./bundle"

type Phase = "confirm" | "checking" | "failed" | "passed" | "submitting" | "success"
type St = "pending" | "running" | "pass" | "fail"
const STEPS = ["proto.agentBundle.step.confirm", "proto.agentBundle.step.check", "proto.agentBundle.step.submit"]
const PHASE_STEP: Record<Phase, number> = { confirm: 1, checking: 2, failed: 2, passed: 2, submitting: 3, success: 4 }
const ITEM_MS = 240

/**
 * 智能体「提交 → 企业分发」一并提交向导：确认内容 → 检测 → 提交。
 * 外壳、步骤条和检测页沿用「个人自用」向导（InstallAgentToWorkDialog）。
 * 用户只点一次提交；系统按 业务组件 → 技能 → 智能体 的顺序逐条调用原提交接口，Console 侧按智能体聚合成一条审核。
 */
export function AgentBundleSubmitDialog(props: { agent: Agent; onSubmitted: () => void }) {
  const { agent } = props
  const t = useT()
  const { close } = useDialog()
  const navigate = useNavigate()
  const editSession = useEditSession()
  const fixed = useBundles((s) => s.fixed.includes(agent.id))
  const addRecord = useBundles((s) => s.add)
  const markFixed = useBundles((s) => s.markFixed)

  const data = useQuery({
    queryKey: ["bundle-resolve", agent.id],
    queryFn: async () => {
      const [skills, apps] = await Promise.all([skillService.list(), mcpAppService.list()])
      return { skills, items: resolveBundle(agent, skills, apps) }
    },
    staleTime: 0,
    gcTime: 0,
  })
  const items = data.data?.items ?? []
  const toSubmit = items.filter((x) => x.role === "submit").sort((a, b) => SUBMIT_ORDER.indexOf(a.kind) - SUBMIT_ORDER.indexOf(b.kind))
  const refs = items.filter((x) => x.role === "cloud")
  const blocked = items.filter((x) => x.role === "blocked")
  // 本期只检测技能，智能体和业务组件不检测
  const scanned = toSubmit.filter((x) => x.kind === "skill")
  const pairs = scanned.flatMap((item) => scanCats(item.kind).map((cat) => ({ item, cat })))

  const [phase, setPhase] = useState<Phase>("confirm")
  const [status, setStatus] = useState<Record<string, St>>({})
  const [openFail, setOpenFail] = useState<Record<string, boolean>>({})
  const [issues, setIssues] = useState<ScanIssue[]>([])
  const [progress, setProgress] = useState(0)
  const [uploaded, setUploaded] = useState(0)
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const busy = phase === "checking" || phase === "submitting"

  const issuesOf = (item: BundleItem) => issues.filter((x) => x.key === item.key)
  const itemStatus = (item: BundleItem): St => {
    const list = scanCats(item.kind).map((cat) => status[`${item.key}:${cat}`] ?? "pending")
    if (list.every((x) => x === "pass")) return "pass"
    if (list.every((x) => x === "pass" || x === "fail")) return "fail"
    return list.some((x) => x !== "pending") ? "running" : "pending"
  }

  const submitOne = async (item: BundleItem) => {
    // 未构建的业务组件：提交时自动构建
    if (item.needsBuild) await mcpAppService.package(item.id, "提交时自动构建")
    if (item.kind === "component") await mcpAppService.patch(item.id, { mcpStatus: "PENDING_REVIEW", reviewRemark: undefined })
    else if (item.kind === "skill") await skillService.patch(item.id, { enterpriseStatus: "submitted", entChanged: false })
    else await agentService.submit(item.id)
  }

  /** 关掉弹窗后提交在后台继续 */
  const background = useRef(false)
  const toBackground = () => {
    background.current = true
    close()
    showToast({ variant: "default", title: t("proto.agentBundle.backgroundToastTitle", { name: agent.name }), description: t("proto.agentBundle.backgroundToastDesc") })
  }

  const submit = async () => {
    setPhase("submitting")
    setUploaded(0)
    setProgress(0)
    useBundles.getState().setSubmitting(agent.id, true)
    for (let i = 0; i < toSubmit.length; i++) {
      await sleep(700) // 演示：每项提交耗时，便于体验「后台提交」
      await submitOne(toSubmit[i])
      setUploaded(i + 1)
      setProgress(Math.round(((i + 1) / toSubmit.length) * 100))
    }
    // 同一智能体的旧待审单作废
    for (const r of useBundles.getState().records) if (r.status === "pending" && r.agentId === agent.id) useBundles.getState().update(r.id, { status: "withdrawn" })
    addRecord({
      id: `bundle-${Date.now().toString(36)}`,
      agentId: agent.id,
      agentName: agent.name,
      submitter: currentDisplayName(),
      submittedAt: new Date().toISOString(),
      members: toSubmit.filter((x) => x.kind !== "agent").map(({ key, kind, id, name, version }) => ({ key, kind, id, name, version })),
      pendingRefs: [],
      status: "pending",
      origin: agent.origin,
      history: [{ at: new Date().toISOString(), text: t("proto.agentBundle.historySubmitted", { who: currentDisplayName(), count: toSubmit.length - 1 }) }],
    })
    useBundles.getState().setSubmitting(agent.id, false)
    props.onSubmitted()
    if (background.current) return void showToast({ variant: "success", title: t("proto.agentBundle.backgroundDoneTitle", { name: agent.name }), description: t("proto.agentBundle.backgroundDoneDesc") })
    setPhase("success")
  }

  const start = () => {
    setPhase("checking")
    setStatus({})
    setOpenFail({})
    setProgress(0)
    const found = runBundleScan(scanned, data.data!.skills, fixed)
    setIssues(found)
    const failed = (item: BundleItem, cat: string) => found.some((x) => x.key === item.key && x.cat === cat)
    const step = (i: number) => {
      if (i > 0) {
        const prev = pairs[i - 1]
        setStatus((cur) => ({ ...cur, [`${prev.item.key}:${prev.cat}`]: failed(prev.item, prev.cat) ? "fail" : "pass" }))
      }
      setProgress(Math.round((i / pairs.length) * 100))
      if (i === pairs.length) {
        timer.current = window.setTimeout(() => setPhase(found.length ? "failed" : "passed"), 400)
        return
      }
      const next = pairs[i]
      setStatus((cur) => ({ ...cur, [`${next.item.key}:${next.cat}`]: "running" }))
      timer.current = window.setTimeout(() => step(i + 1), ITEM_MS)
    }
    step(0)
  }

  const cancelRun = () => {
    window.clearTimeout(timer.current)
    setPhase("confirm")
  }

  const goFix = () => {
    markFixed(agent.id)
    const list = issues.map((x, i) => {
      const item = items.find((y) => y.key === x.key)
      return `${i + 1}. [${t(SCAN_LABEL[x.cat])}]「${item?.name}」${x.problem}`
    }).join("\n")
    close()
    void editSession({
      title: t("proto.agentBundle.fixTitle", { name: agent.name }),
      draft: `/ai-partner-creator 编辑【${agent.name}】：修复企业分发提交时检测出的问题：\n${list}`,
      projectId: agent.projectId,
      target: { agent: agent.id },
    })
  }

  /** 随标品下载的技能：发布范围固定为仅智能体可见 */
  const originSkillIds = data.data?.skills.filter((x) => x.origin).map((x) => x.id)
  const failItems = scanned.filter((x) => issuesOf(x).length > 0)
  const passItems = scanned.filter((x) => issuesOf(x).length === 0)
  const current = PHASE_STEP[phase]
  const spin = <Icon name="loading" size="small" className="mr-1 size-3.5 animate-spin" />
  const cancelButton = <BrandButton variant="auxiliary" size="normal" onClick={() => close()}>{t("proto.agentBundle.cancel")}</BrandButton>

  return (
    <Dialog fit className="w-[600px] !max-w-[calc(100vw-32px)] !self-center !rounded-[24px] overflow-hidden shadow-[0px_6px_16px_0px_rgba(0,0,0,0.12)]" onEscapeKeyDown={(e) => { if (phase === "submitting") { e.preventDefault(); toBackground() } else if (busy) e.preventDefault() }}>
      <div className="relative flex w-full flex-col px-5 pt-5 pb-5">
        <button type="button" aria-label={t("proto.agentBundle.close")} disabled={phase === "checking"} onClick={() => (phase === "submitting" ? toBackground() : close())} className="absolute top-4 right-4 z-[2] flex size-8 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent hover:bg-[var(--surface-base)] disabled:cursor-default disabled:opacity-50">
          <Icon name="close" size="small" className="size-4 text-text-base" />
        </button>
        <div className="mb-4 shrink-0 pr-8 text-[18px] font-medium leading-[28px] text-text-strong">{t("proto.agentBundle.title")}</div>

        <WizardSteps steps={STEPS.map((label) => t(label))} current={current} />

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {phase === "confirm" && data.isPending && <span className="py-8 text-center text-[13px] text-text-weak">{t("proto.agentBundle.collecting")}</span>}

          {phase === "confirm" && data.data && (
            <div className="flex flex-col gap-3">
              {agent.origin && <div className="rounded-[10px] bg-[rgba(73,93,255,0.06)] px-3 py-2 text-[12px] leading-[18px] text-text-base" data-testid="standard-bundle-notice">{t("proto.agentExtension.submit.notice")}</div>}
              {blocked.length > 0 && <span className="text-[12px] text-[#D93036]">{t("proto.agentBundle.blockedCount", { count: blocked.length })}</span>}
              <MemberTree items={items} originSkillIds={originSkillIds} onAfterHandle={close} />
              <span className="text-[12px] text-text-weak">{t("proto.agentBundle.confirmNoteNew")}</span>
              {agent.origin && <span className="text-[12px] text-text-weak">{t("proto.agentExtension.submit.scopeNote")}</span>}
            </div>
          )}

          {(phase === "checking" || phase === "failed" || phase === "passed") && (
            <div className="flex flex-col gap-3">
              {phase === "checking" ? (
                <ProgressHeader label={t("proto.agentBundle.checking")} value={progress} />
              ) : (
                <span className={cx("text-[13px]", phase === "failed" ? "text-[#D93036]" : "text-text-base")}>
                  {phase === "failed" ? t("proto.agentBundle.failed", { count: failItems.length }) : scanned.length ? t("proto.agentBundle.allPassed", { count: scanned.length }) : t("proto.agentBundle.noSkillToCheck")}
                </span>
              )}
              <div className="max-h-[360px] overflow-y-auto rounded-[12px] border border-[var(--border-weak-base)] p-2">
                {scanned.map((item) => {
                  const st = itemStatus(item)
                  const reasons = st === "fail" ? issuesOf(item) : []
                  const open = openFail[item.key] ?? true
                  return (
                    <div key={item.key}>
                    <div className={cx("flex h-10 items-center gap-2 px-1.5", reasons.length && "cursor-pointer")} onClick={() => reasons.length && setOpenFail((c) => ({ ...c, [item.key]: !open }))}>
                      {memberIcon(item, 24)}
                      <span className="flex min-w-0 flex-1 items-center gap-1.5">
                        <span className="truncate text-[13px] text-text-strong">{item.name}</span>
                        <MemberKindTag item={item} />
                        {reasons.length > 0 && <Icon name="chevron-down" size="small" className="size-3 shrink-0 text-[#A0A4AE] transition-transform" style={{ transform: open ? "rotate(180deg)" : "none" }} />}
                      </span>
                      <span className="flex w-[60px] shrink-0 items-center justify-end gap-1.5 text-[12px]" style={{ color: st === "fail" ? "#D93036" : st === "pass" ? "#16a34a" : "#80848F" }}>
                        {st === "running" ? <Icon name="loading" size="small" className="size-3 animate-spin text-[#495DFF]" /> : <span className="size-1.5 rounded-full" style={{ background: st === "fail" ? "#E5484D" : st === "pass" ? "#22c55e" : "#B4B8C2" }} />}
                        {t(`proto.agentBundle.status.${st}`)}
                      </span>
                    </div>
                    {open && reasons.length > 0 && (
                      <div className="mb-1 ml-[38px] mr-1.5 flex flex-col gap-1 rounded-[8px] bg-[var(--surface-base)] px-3 py-2">
                        {reasons.map((x, i) => <span key={i} className="text-[12px] leading-[18px] text-text-base">{t(SCAN_LABEL[x.cat])}：{x.problem}</span>)}
                      </div>
                    )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {phase === "submitting" && (
            <>
              <ProgressHeader label={t("proto.agentBundle.submitting", { name: agent.name })} value={progress} />
              <div className="flex flex-col gap-2">
                {toSubmit.map((item, i) => (
                  <div key={item.key} className="flex items-center gap-2 rounded-[8px] bg-[var(--neutral-50)] px-3 py-2">
                    {i < uploaded ? <Icon name="circle-check" size="small" className="size-4 shrink-0 text-[var(--success-500)]" /> : i === uploaded ? <Icon name="loading" size="small" className="size-4 shrink-0 animate-spin text-[var(--primary-500)]" /> : <span className="size-4 shrink-0" />}
                    <span className="truncate text-[13px] text-text-strong">{item.name}</span>
                    <MemberKindTag item={item} />
                  </div>
                ))}
              </div>
            </>
          )}

          {phase === "success" && (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-[var(--success-50)]">
                <Icon name="circle-check" size="medium" className="size-6 text-[var(--success-500)]" />
              </div>
              <span className="text-[16px] font-medium text-text-strong">{t("proto.agentBundle.successTitle")}</span>
              {toSubmit.length > 1 && <span className="text-[13px] text-[var(--neutral-500)]">{t("proto.agentBundle.successDescNew", { count: toSubmit.length })}</span>}
            </div>
          )}
        </div>

        <div className="mt-auto flex shrink-0 items-center justify-end gap-3 pt-5">
          {phase === "confirm" && (<>{cancelButton}<BrandButton variant="primary" size="normal" disabled={!data.data || blocked.length > 0} onClick={start}><span className="flex items-center">{data.isPending && spin}{t("proto.agentBundle.next")}</span></BrandButton></>)}
          {busy && (<>{phase === "submitting" ? <BrandButton variant="auxiliary" size="normal" onClick={toBackground}>{t("proto.agentBundle.background")}</BrandButton> : <BrandButton variant="auxiliary" size="normal" onClick={cancelRun}>{t("proto.agentBundle.cancel")}</BrandButton>}<BrandButton variant="primary" size="normal" disabled><span className="flex items-center">{spin}{phase === "checking" ? t("proto.agentBundle.status.running") : t("proto.agentBundle.submittingShort")}</span></BrandButton></>)}
          {phase === "passed" && (<>{cancelButton}<BrandButton variant="primary" size="normal" onClick={() => void submit()}>{t("proto.agentBundle.submitButton")}</BrandButton></>)}
          {phase === "failed" && (<>{cancelButton}<BrandButton variant="auxiliary" size="normal" onClick={goFix} className="!border-[#fca5a5] !text-[#dc2626]">{t("proto.agentBundle.goFix")}</BrandButton></>)}
          {phase === "success" && (<><BrandButton variant="primary" size="normal" onClick={() => close()}>{t("proto.agentBundle.close")}</BrandButton></>)}
        </div>
      </div>
    </Dialog>
  )
}
