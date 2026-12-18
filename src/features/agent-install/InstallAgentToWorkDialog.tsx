import { useEffect, useRef, useState, type ReactNode } from "react"
import { useNavigate } from "react-router"
import { BrandButton, Dialog, Icon, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import { publicUrl } from "@/lib/public-url"
import type { Agent } from "@/mock/fixtures/dev"
import { skillService } from "@/services"
import { pickAvatar } from "@/features/agent-config/form"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { GroupBlock, LIST_BOX, ProgressHeader } from "@/features/skill-batch/steps"
import { useAuth } from "@/stores/auth"
import { DEMO_TENANT, instanceKey, useWorkAgents } from "@/stores/work-agents"
import { CATEGORY_LABEL, knowledgeRefsOf, mcpRefsOf, runInstallChecks, type CheckCategory, type CheckIssue } from "./install-package"

type Phase = "confirm" | "checking" | "failed" | "passed" | "submitting" | "success"
type ItemStatus = "pending" | "running" | "pass" | "fail"

/** 步骤条：确认内容 → 检测 → 提交（检测失败停在第 2 步） */
const STEPS = ["proto.agentInstall.work.stepConfirm", "proto.agentInstall.work.stepCheck", "proto.agentInstall.work.stepSubmit"]
const PHASE_STEP: Record<Phase, number> = { confirm: 1, checking: 2, failed: 2, passed: 2, submitting: 3, success: 4 }

const ITEM_MS = 260
const AGENT_ID = "__agent"

/** 检测对象：智能体配置本身 + 每个关联技能；工具存在性只针对技能（工具由技能声明） */
interface Target {
  id: string
  name: string
  kind: "agent" | "skill"
  cats: CheckCategory[]
}

const keyOf = (targetId: string, cat: CheckCategory) => `${targetId}:${cat}`

/**
 * 智能体「提交 → 个人自用」向导：选完路径后进入。
 * 外壳与各步形态沿用技能提交向导（BatchDialog / steps.tsx）：
 * 检测页 = 进度条 + 逐对象可展开的检测项；不通过 = 分组列表（不通过 / 通过）+ 失败原因与修复指引；
 * 提交中 = 进度条 + 逐项结果；完成 = 汇总。智能体与关联技能需全部通过才能提交，检测通过后自动提交到 Work。
 */
export function InstallAgentToWorkDialog(props: { agent: Agent }) {
  const { agent } = props
  const t = useT()
  const { close } = useDialog()
  const navigate = useNavigate()
  const editSession = useEditSession()
  const account = useAuth((s) => s.account) ?? ""
  const key = instanceKey(DEMO_TENANT.id, account, agent.id)
  const exists = useWorkAgents((s) => s.developed.some((x) => x.key === key))
  const fixed = useWorkAgents((s) => s.fixed.includes(agent.id))
  const install = useWorkAgents((s) => s.install)
  const markFixed = useWorkAgents((s) => s.markFixed)

  const isMarket = (s: Agent["skills"][number]) => !!s.builtin || s.source === "marketplace"
  /** 提交内容：智能体 + 全部关联技能（含市场技能），一起提交 */
  const members: Target[] = [
    { id: AGENT_ID, name: agent.name, kind: "agent", cats: [] },
    ...agent.skills.map((s) => ({ id: s.skillName, name: s.name, kind: "skill" as const, cats: ["spec", "security", "tool"] as CheckCategory[] })),
  ]
  /** 检测对象：只检测 Build 技能；智能体配置、市场技能不检测 */
  const targets: Target[] = members.filter((x) => x.kind === "skill" && !isMarket(agent.skills.find((s) => s.skillName === x.id)!))
  const pairs = targets.flatMap((target) => target.cats.map((cat) => ({ target, cat })))

  const [phase, setPhase] = useState<Phase>("confirm")
  const [overwrite, setOverwrite] = useState(false)
  const [treeOpen, setTreeOpen] = useState(true)
  const [status, setStatus] = useState<Record<string, ItemStatus>>({})
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({})
  const [issues, setIssues] = useState<CheckIssue[]>([])
  const [progress, setProgress] = useState(0)
  /** 提交中：已完成写入的对象数 */
  const [uploaded, setUploaded] = useState(0)
  /** 开始提交时是否已有实例，用于结果文案（成功后 exists 会变成 true） */
  const wasInstalled = useRef(exists)
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const busy = phase === "checking" || phase === "submitting"
  const current = PHASE_STEP[phase]

  const issuesOf = (target: Target, cat?: CheckCategory) =>
    issues.filter((x) => (target.kind === "agent" ? !x.skillName || x.skillName === agent.name : x.skillName === target.name) && (!cat || x.category === cat))
  const targetStatus = (target: Target): ItemStatus => {
    const list = target.cats.map((cat) => status[keyOf(target.id, cat)] ?? "pending")
    if (list.includes("running")) return "running"
    if (list.includes("fail") && list.every((x) => x === "pass" || x === "fail")) return "fail"
    if (list.every((x) => x === "pass")) return "pass"
    if (list.some((x) => x !== "pending")) return "running"
    return "pending"
  }

  const cancelRun = () => {
    window.clearTimeout(timer.current)
    setPhase("confirm")
  }

  const submit = () => {
    setPhase("submitting")
    setUploaded(0)
    setProgress(0)
    const tick = (i: number) => {
      setUploaded(i)
      setProgress(Math.round((i / members.length) * 100))
      if (i < members.length) {
        timer.current = window.setTimeout(() => tick(i + 1), 320)
        return
      }
      install({
        tenantId: DEMO_TENANT.id,
        account,
        sourceAgentId: agent.id,
        sourceProjectId: agent.projectId,
        name: agent.name,
        desc: agent.desc,
        avatar: agent.avatar || pickAvatar(agent.id),
        skills: agent.skills.map((s) => ({ name: s.skillName, displayName: s.name, desc: s.desc })),
        // 引用关系仍随包记录（不复制资源本身），只是不在提交界面展示
        knowledgeRefs: knowledgeRefsOf(agent),
        mcpRefs: mcpRefsOf(agent),
      })
      timer.current = window.setTimeout(() => setPhase("success"), 300)
    }
    timer.current = window.setTimeout(() => tick(1), 320)
  }

  const start = async () => {
    wasInstalled.current = exists
    setPhase("checking")
    setStatus({})
    setProgress(0)
    setExpanded({})
    const skills = await skillService.list()
    const found = runInstallChecks(agent, skills, fixed).filter((x) => targets.some((t) => t.name === x.skillName))
    setIssues(found)
    const failed = (target: Target, cat: CheckCategory) =>
      found.some((x) => (target.kind === "agent" ? !x.skillName || x.skillName === agent.name : x.skillName === target.name) && x.category === cat)
    const step = (i: number) => {
      if (i > 0) {
        const prev = pairs[i - 1]
        setStatus((cur) => ({ ...cur, [keyOf(prev.target.id, prev.cat)]: failed(prev.target, prev.cat) ? "fail" : "pass" }))
      }
      setProgress(Math.round((i / pairs.length) * 100))
      if (i === pairs.length) {
        timer.current = window.setTimeout(() => setPhase(found.length ? "failed" : "passed"), pairs.length ? 400 : 0)
        return
      }
      const next = pairs[i]
      setStatus((cur) => ({ ...cur, [keyOf(next.target.id, next.cat)]: "running" }))
      // 检测到哪个对象就展开哪个，和技能检测页一样跟随进度
      if (i === 0 || pairs[i - 1].target.id !== next.target.id) setExpanded((cur) => ({ ...cur, [next.target.id]: true }))
      timer.current = window.setTimeout(() => step(i + 1), ITEM_MS)
    }
    step(0)
  }

  const goFix = () => {
    markFixed(agent.id)
    const list = issues.map((x, i) => `${i + 1}. [${t(CATEGORY_LABEL[x.category])}]${x.skillName ? `「${x.skillName}」` : ""}${x.problem}`).join("\n")
    close()
    void editSession({
      title: t("proto.agentInstall.work.fixTitle", { name: agent.name }),
      draft: `/ai-partner-creator 编辑【${agent.name}】：修复个人自用时检测出的问题：\n${list}`,
      projectId: agent.projectId,
      target: { agent: agent.id },
    })
  }

  const iconOf = (target: Target, size: number, gray?: boolean) => (
    <div className="shrink-0" style={gray ? { filter: "grayscale(.6)" } : undefined}>
      {target.kind === "agent" ? (
        <img src={publicUrl(agent.avatar || pickAvatar(agent.id))} alt="" style={{ width: size, height: size }} />
      ) : (
        <DynamicSkillIcon name={target.name} size={size} />
      )}
    </div>
  )
  const kindTag = (target: Target) => (
    <span className="shrink-0 rounded-[4px] bg-[var(--surface-base)] px-1 text-[10px] leading-4 text-text-weak">{target.kind === "agent" ? t("proto.agentInstall.work.typeAgent") : t("proto.agentInstall.work.typeSkill")}</span>
  )

  const failTargets = targets.filter((x) => issuesOf(x).length > 0)
  const passTargets = targets.filter((x) => issuesOf(x).length === 0)
  const runningTarget = targets.find((x) => targetStatus(x) === "running")

  const cancelButton = (
    <BrandButton variant="auxiliary" size="normal" onClick={() => close()}>
      {t("kcode.skillDev.action.cancel")}
    </BrandButton>
  )

  return (
    <Dialog
      fit
      className="w-[600px] !self-center !rounded-[24px] overflow-hidden shadow-[0px_6px_16px_0px_rgba(0,0,0,0.12)]"
      onEscapeKeyDown={(e) => busy && e.preventDefault()}
    >
      <div className="relative flex flex-col w-full px-5 pt-5 pb-5">
        <button
          type="button"
          aria-label={t("proto.agentInstall.work.close")}
          className="absolute top-4 right-4 z-[2] size-8 flex items-center justify-center rounded-[8px] cursor-pointer border-none bg-transparent hover:bg-[var(--surface-base)] disabled:cursor-default disabled:opacity-50"
          onClick={() => close()}
          disabled={busy}
        >
          <Icon name="close" size="small" className="size-4 text-text-base" />
        </button>

        <div className="pr-8 mb-4 text-[18px] font-medium leading-[28px] text-text-strong shrink-0">{t("proto.agentInstall.work.title")}</div>

        {/* 步骤条：样式与技能提交向导一致 */}
        <div className="flex items-center mb-5 shrink-0">
          {STEPS.map((stepKey, i) => (
            <div className="contents" key={stepKey}>
              {i > 0 && <div className={cx("flex-1 h-0.5 mx-1.5 mb-[18px] rounded-full", current > i ? "bg-[#B7C1FF]" : "bg-[rgba(0,0,0,0.08)]")} />}
              <div className="flex flex-col items-center gap-1.5 shrink-0">
                <div
                  className={cx(
                    "size-8 rounded-full flex items-center justify-center text-[14px]",
                    current === i + 1 && "bg-[#495DFF] text-[#fff]",
                    current > i + 1 && "bg-[color-mix(in_srgb,var(--primary-600)_10%,transparent)] text-[#495DFF]",
                    current < i + 1 && "bg-[var(--surface-base)] text-text-weak",
                  )}
                >
                  {current > i + 1 ? "✓" : i + 1}
                </div>
                <span className={cx("text-[12px] whitespace-nowrap", current === i + 1 ? "text-[#495DFF] font-medium" : "text-text-weak")}>{t(stepKey)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {phase === "confirm" && (
            <div className="flex flex-col gap-4">
              {/* 同企业分发的确认内容，只有 智能体 → 技能 两层，全部一起提交 */}
              <div className="max-h-[360px] overflow-y-auto rounded-[12px] border border-[var(--border-weak-base)] p-2">
                <div className="relative flex min-h-10 items-center pr-2">
                  {agent.skills.length > 0 && treeOpen && <span className="absolute bottom-0 w-px" style={{ left: 12, top: "calc(50% + 12px)", background: LINE }} />}
                  <img src={publicUrl(agent.avatar || pickAvatar(agent.id))} alt="" className="size-6 shrink-0" />
                  <span className="ml-2 flex min-w-0 flex-1 items-center gap-1.5 py-2">
                    <span className="truncate text-[14px] font-medium text-text-strong">{agent.name}</span>
                    <TypeTag>{t("proto.agentInstall.work.typeAgent")}</TypeTag>
                    {agent.skills.length > 0 && (
                      <button type="button" aria-label={treeOpen ? t("proto.agentInstall.work.collapse") : t("proto.agentInstall.work.expand")} onClick={() => setTreeOpen(!treeOpen)} className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded border-none bg-transparent p-0 hover:bg-[var(--surface-base)]">
                        <Icon name="chevron-down" size="small" className="size-3 text-[#A0A4AE] transition-transform" style={{ transform: treeOpen ? "rotate(180deg)" : "none" }} />
                      </button>
                    )}
                  </span>
                  <WillSubmit />
                </div>
                {treeOpen && agent.skills.map((s, i) => {
                  const last = i === agent.skills.length - 1
                  return (
                    <div key={s.id} className="relative flex min-h-10 items-center pr-2">
                      <span className="relative shrink-0 self-stretch" style={{ width: 28 }}>
                        {last ? (
                          <span className="absolute top-0 h-1/2 rounded-bl-[6px] border-b border-l" style={{ left: 12, width: 14, borderColor: LINE }} />
                        ) : (
                          <>
                            <span className="absolute top-0 bottom-0 w-px" style={{ left: 12, background: LINE }} />
                            <span className="absolute top-1/2 h-px" style={{ left: 12, width: 14, background: LINE }} />
                          </>
                        )}
                      </span>
                      <DynamicSkillIcon name={s.name} size={24} />
                      <span className="ml-2 flex min-w-0 flex-1 items-center gap-1.5 py-2">
                        <span className="truncate text-[13px] text-text-strong">{s.name}</span>
                        <TypeTag>{t("proto.agentInstall.work.typeSkill")}</TypeTag>
                        {isMarket(s) && <span className="shrink-0 rounded-[4px] bg-[var(--orange-50)] px-1 text-[10px] leading-4 text-[var(--orange-600)]">{t("proto.agentInstall.work.marketLatest")}</span>}
                      </span>
                      <WillSubmit />
                    </div>
                  )
                })}
              </div>
              {agent.skills.length > 0 && <span className="text-[12px] text-text-weak">{t("proto.agentInstall.work.skillsFollowAgent")}</span>}

              {exists && (
                <div className="flex items-start gap-2 rounded-[10px] border border-[var(--warning-300)] bg-[var(--warning-50)] px-3 py-2">
                  <Icon name="warning-circle" size="small" className="mt-0.5 shrink-0 text-[var(--warning-600)]" />
                  <div className="flex flex-col gap-1">
                    <span className="text-13-medium text-[var(--warning-700)]">{t("proto.agentInstall.work.existsWarn", { name: agent.name })}</span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-13-regular text-text-base">
                      <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.currentTarget.checked)} />
                      {t("proto.agentInstall.work.overwriteConfirm")}
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 检测中：同技能检测页——进度条 + 逐对象可展开，按类别列出检测项 */}
          {/* 检测：与企业分发一致——进度条 / 汇总句 + 逐技能一行，未通过可展开原因 */}
          {(phase === "checking" || phase === "failed" || phase === "passed") && (
            <div className="flex flex-col gap-3">
              {phase === "checking" ? (
                <ProgressHeader label={t("proto.agentInstall.work.checking")} value={progress} />
              ) : (
                <span className={cx("text-[13px]", phase === "failed" ? "text-[#D93036]" : "text-text-base")}>
                  {phase === "failed"
                    ? t(wasInstalled.current ? "proto.agentInstall.work.failedWithExisting" : "proto.agentInstall.work.failed", { count: failTargets.length })
                    : targets.length ? t("proto.agentInstall.work.allPassed", { count: targets.length }) : t("proto.agentInstall.work.noSkillToCheck")}
                </span>
              )}
              {targets.length > 0 && (
                <div className="max-h-[360px] overflow-y-auto rounded-[12px] border border-[var(--border-weak-base)] p-2">
                  {targets.map((target) => {
                    const st = targetStatus(target)
                    const reasons = st === "fail" ? issuesOf(target) : []
                    const open = expanded[target.id] ?? true
                    return (
                      <div key={target.id}>
                        <div className={cx("flex h-10 items-center gap-2 px-1.5", reasons.length && "cursor-pointer")} onClick={() => reasons.length && setExpanded((c) => ({ ...c, [target.id]: !open }))}>
                          {iconOf(target, 24)}
                          <span className="flex min-w-0 flex-1 items-center gap-1.5">
                            <span className="truncate text-[13px] text-text-strong">{target.name}</span>
                            <TypeTag>{t("proto.agentInstall.work.typeSkill")}</TypeTag>
                            {reasons.length > 0 && <Icon name="chevron-down" size="small" className="size-3 shrink-0 text-[#A0A4AE] transition-transform" style={{ transform: open ? "rotate(180deg)" : "none" }} />}
                          </span>
                          <span className="flex w-[60px] shrink-0 items-center justify-end gap-1.5 text-[12px]" style={{ color: st === "fail" ? "#D93036" : st === "pass" ? "#16a34a" : "#80848F" }}>
                            {st === "running" ? <Icon name="loading" size="small" className="size-3 animate-spin text-[#495DFF]" /> : <span className="size-1.5 rounded-full" style={{ background: st === "fail" ? "#E5484D" : st === "pass" ? "#22c55e" : "#B4B8C2" }} />}
                            {t(`proto.agentInstall.status.${st}`)}
                          </span>
                        </div>
                        {open && reasons.length > 0 && (
                          <div className="mb-1 ml-[38px] mr-1.5 flex flex-col gap-1 rounded-[8px] bg-[var(--surface-base)] px-3 py-2">
                            {reasons.map((x, i) => <span key={i} className="text-[12px] leading-[18px] text-text-base">{t(CATEGORY_LABEL[x.category])}：{x.problem}</span>)}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* 提交中：同技能提交中——进度条 + 逐项结果 */}
          {phase === "submitting" && (
            <>
              <ProgressHeader label={t("proto.agentInstall.work.submitting", { name: agent.name })} value={progress} />
              <div className="flex flex-col gap-2">
                {members.map((target, i) => (
                  <Row key={target.id}>
                    {i < uploaded ? (
                      <Icon name="circle-check" size="small" className="size-4 text-[var(--success-500)] shrink-0" />
                    ) : i === uploaded ? (
                      <Icon name="loading" size="small" className="size-4 animate-spin text-[var(--primary-500)] shrink-0" />
                    ) : (
                      <span className="size-4 shrink-0" />
                    )}
                    <span className="text-[13px] text-text-strong truncate">{target.name}</span>
                    {kindTag(target)}
                  </Row>
                ))}
              </div>
            </>
          )}

          {/* 完成：同技能提交汇总 */}
          {phase === "success" && (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-[var(--success-50)]">
                <Icon name="circle-check" size="medium" className="size-6 text-[var(--success-500)]" />
              </div>
              <span className="text-[16px] font-medium text-text-strong">{t(wasInstalled.current ? "proto.agentInstall.work.successTitleOverwrite" : "proto.agentInstall.work.successTitle")}</span>
              <span className="text-[13px] text-[var(--neutral-500)]">{t(agent.skills.length > 0 ? "proto.agentInstall.work.successDescWithSkills" : "proto.agentInstall.work.successDesc", { name: agent.name, count: agent.skills.length })}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 mt-auto pt-5 shrink-0">
          {phase === "confirm" && (
            <>
              {cancelButton}
              <BrandButton variant="primary" size="normal" disabled={exists && !overwrite} onClick={() => void start()}>
                {t(exists ? "proto.agentInstall.work.coverAndSubmit" : "proto.agentInstall.work.next")}
              </BrandButton>
            </>
          )}
          {busy && (
            <>
              <BrandButton variant="auxiliary" size="normal" onClick={cancelRun} disabled={phase === "submitting"}>
                {t("kcode.skillDev.action.cancel")}
              </BrandButton>
              <BrandButton variant="primary" size="normal" disabled>
                {phase === "checking" ? t("proto.agentInstall.work.checking") : t("kcode.skillDev.batch.dialog.uploading")}
              </BrandButton>
            </>
          )}
          {phase === "passed" && (
            <>
              {cancelButton}
              <BrandButton variant="primary" size="normal" onClick={submit}>{t("proto.agentInstall.work.submitButton")}</BrandButton>
            </>
          )}
          {phase === "failed" && (
            <>
              {cancelButton}
              <BrandButton variant="auxiliary" size="normal" onClick={goFix} className="!border-[#fca5a5] !text-[#dc2626]">
                {t("kcode.skillDev.batch.dialog.goFix")}
              </BrandButton>
            </>
          )}
          {phase === "success" && (
            <>
              <BrandButton variant="auxiliary" size="normal" onClick={() => close()}>
                {t("kcode.skillDev.batch.dialog.close")}
              </BrandButton>
              <BrandButton
                variant="primary"
                size="normal"
                onClick={() => {
                  close()
                  navigate("/work/agent?tab=developed")
                }}
              >
                {t("proto.agentInstall.work.goWork")}
              </BrandButton>
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}

const LINE = "#E4E6EC"

function TypeTag(props: { children: ReactNode }) {
  return <span className="shrink-0 rounded-[4px] border border-[#E4E6EC] px-1 text-[10px] leading-4 text-[#80848F]">{props.children}</span>
}

function WillSubmit() {
  const t = useT()
  return (
    <span className="flex w-[60px] shrink-0 items-center justify-end gap-1.5 text-[12px] text-[#495DFF]">
      <span className="size-1.5 rounded-full bg-[#495DFF]" />{t("proto.agentInstall.work.willSubmit")}
    </span>
  )
}

function Row(props: { children: ReactNode }) {
  return <div className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[var(--neutral-50)]">{props.children}</div>
}
