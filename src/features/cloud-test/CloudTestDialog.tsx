import { useEffect, useRef, useState } from "react"
import { BrandButton, Dialog, Icon, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import { sleep } from "@/mock/latency"
import {
  buildCloudTestPlan,
  cloudTestFailureIndex,
  runCloudTestCheck,
  type CloudTestIssue,
  type CloudTestPlatform,
  type CloudTestPlan,
  type CloudTestScenario,
  type CloudTestTarget,
} from "@/services/cloud-test"

type Stage = "check" | "components" | "skills" | "agent"
type StepStatus = "pending" | "running" | "pass" | "warning" | "fail" | "skipped"
type Phase = "checking" | "uploading" | "blocked" | "failed" | "success"
interface StepState { status: StepStatus; detail?: string }

const SCENARIOS: CloudTestScenario[] = ["actual", "pass", "checkFail", "checkError", "componentError", "skillError", "credentialError", "popupBlocked"]
const initialSteps = (_plan: CloudTestPlan): Record<Stage, StepState> => ({
  check: { status: "pending" },
  components: { status: "pending" },
  skills: { status: "pending" },
  agent: { status: "pending" },
})

/** 技能与智能体共用的云端测试机制原型：检测、全量上传、失败即停与重试均在此演示。 */
export function CloudTestDialog(props: { target: CloudTestTarget }) {
  const t = useT()
  const dialog = useDialog()
  const [plan] = useState(() => buildCloudTestPlan(props.target))
  const [platform, setPlatform] = useState<CloudTestPlatform>("desktop")
  const [scenario, setScenario] = useState<CloudTestScenario>("pass")
  const [phase, setPhase] = useState<Phase>("checking")
  const [steps, setSteps] = useState<Record<Stage, StepState>>(() => initialSteps(plan))
  const [issues, setIssues] = useState<CloudTestIssue[]>([])
  const [failedStage, setFailedStage] = useState<Stage>()
  const [notice, setNotice] = useState("")
  const [sandboxReopened, setSandboxReopened] = useState(false)
  const runId = useRef(0)
  const running = phase === "checking" || phase === "uploading"
  const stages = (["check", "components", "skills", ...(plan.kind === "agent" ? ["agent" as const] : [])] satisfies Stage[])
  const separator = t("proto.session.listSeparator")

  const patchStep = (stage: Stage, status: StepStatus, detail?: string) => {
    setSteps((current) => ({ ...current, [stage]: { status, detail } }))
  }

  const run = async (recovered = false, nextScenario = scenario, nextPlatform = platform) => {
    const id = ++runId.current
    const current = () => runId.current === id
    setPhase("checking")
    setSteps(initialSteps(plan))
    setIssues([])
    setFailedStage(undefined)
    setNotice("")
    setSandboxReopened(false)
    patchStep("check", "running", t(nextPlatform === "web" ? "proto.cloudTest.check.connector" : "proto.cloudTest.check.reading"))
    await sleep(320)
    if (!current()) return
    if (nextScenario === "credentialError" && nextPlatform === "web" && !recovered) {
      const message = t("proto.cloudTest.check.credentialError")
      patchStep("check", "fail", message)
      setNotice(message)
      setFailedStage("check")
      setPhase("failed")
      return
    }
    const result = await runCloudTestCheck(plan, nextScenario, recovered)
    if (!current()) return
    setIssues(result.issues)
    if (result.serviceError) {
      patchStep("check", "fail", result.serviceError)
      setNotice(result.serviceError)
      setFailedStage("check")
      setPhase("failed")
      return
    }
    const failures = result.issues.filter((issue) => issue.status === "fail")
    if (failures.length > 0) {
      patchStep("check", "fail", t("proto.cloudTest.check.failSummary", { count: failures.length }))
      setNotice(t("proto.cloudTest.check.blocked"))
      setFailedStage("check")
      setPhase("blocked")
      return
    }
    const warnings = result.issues.filter((issue) => issue.status === "warn").length
    patchStep("check", warnings ? "warning" : "pass", plan.skills.length === 0
      ? t("proto.cloudTest.check.none")
      : t(warnings ? "proto.cloudTest.check.warnings" : "proto.cloudTest.check.pass", { count: warnings }))

    setPhase("uploading")
    const componentFailure = cloudTestFailureIndex(plan.components.length, nextScenario, "componentError", recovered)
    if (plan.components.length === 0) patchStep("components", "skipped", t("proto.cloudTest.upload.componentEmpty"))
    else {
      patchStep("components", "running", t("proto.cloudTest.upload.componentProgress", { done: 0, total: plan.components.length }))
      for (const [index, component] of plan.components.entries()) {
        const needsBuild = component.buildStatus !== "success"
        if (needsBuild) patchStep("components", "running", t("proto.cloudTest.upload.componentBuild", { name: component.appName }))
        await sleep(360)
        if (!current()) return
        if (index === componentFailure) {
          const message = t("proto.cloudTest.upload.componentFail", { name: component.appName })
          patchStep("components", "fail", message)
          setNotice(t("proto.cloudTest.failure.uploadStopped"))
          setFailedStage("components")
          setPhase("failed")
          return
        }
        patchStep("components", "running", t("proto.cloudTest.upload.componentProgress", { done: index + 1, total: plan.components.length }))
      }
      patchStep("components", "pass", t("proto.cloudTest.upload.componentPass", { count: plan.components.length }))
    }

    const skillFailure = cloudTestFailureIndex(plan.skills.length, nextScenario, "skillError", recovered)
    if (plan.skills.length === 0) patchStep("skills", "skipped", t("proto.cloudTest.upload.skillEmpty"))
    else {
      patchStep("skills", "running", t("proto.cloudTest.upload.skillProgress", { done: 0, total: plan.skills.length }))
      for (const [index, skill] of plan.skills.entries()) {
        await sleep(360)
        if (!current()) return
        if (index === skillFailure) {
          const message = t("proto.cloudTest.upload.skillFail", { name: skill.displayName })
          patchStep("skills", "fail", message)
          setNotice(t("proto.cloudTest.failure.uploadStopped"))
          setFailedStage("skills")
          setPhase("failed")
          return
        }
        patchStep("skills", "running", t("proto.cloudTest.upload.skillProgress", { done: index + 1, total: plan.skills.length }))
      }
      patchStep("skills", "pass", t("proto.cloudTest.upload.skillPass", { count: plan.skills.length }))
    }

    if (plan.kind === "agent") {
      patchStep("agent", "running", t("proto.cloudTest.upload.agentRunning"))
      await sleep(420)
      if (!current()) return
      patchStep("agent", "pass", t("proto.cloudTest.upload.agentPass"))
    }
    const popupBlocked = nextPlatform === "web" && nextScenario === "popupBlocked"
    setNotice(t(popupBlocked ? "proto.cloudTest.success.popupBlocked" : "proto.cloudTest.success.done"))
    setPhase("success")
  }

  useEffect(() => {
    void run()
    return () => { runId.current += 1 }
    // 仅在弹窗打开时自动发起；后续由场景切换或重试按钮显式触发。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changeScenario = (next: CloudTestScenario) => {
    const nextPlatform = next === "credentialError" || next === "popupBlocked" ? "web" : platform
    setScenario(next)
    setPlatform(nextPlatform)
    void run(false, next, nextPlatform)
  }
  const changePlatform = (next: CloudTestPlatform) => {
    const nextScenario = next === "desktop" && (scenario === "credentialError" || scenario === "popupBlocked") ? "pass" : scenario
    setPlatform(next)
    setScenario(nextScenario)
    void run(false, nextScenario, next)
  }
  const popupBlocked = phase === "success" && platform === "web" && scenario === "popupBlocked" && !sandboxReopened

  return (
    <Dialog
      title={t("proto.cloudTest.title", { name: plan.name })}
      fit
      className="w-[820px] !max-w-[94vw] !rounded-[24px] overflow-hidden"
      closeLabel={t("ui.common.close")}
    >
      <div className="flex max-h-[76vh] flex-col gap-5 overflow-y-auto px-6 pb-5 pt-1">
        <p className="m-0 text-[13px] leading-[20px] text-text-weak">{t("proto.cloudTest.subtitle")}</p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[10px] border border-dashed border-[var(--border-weak-base)] bg-[var(--surface-base)] px-3 py-2">
          <span className="text-[12px] font-medium text-text-weak">{t("proto.cloudTest.demo.label")}</span>
          <div className="flex items-center gap-1" role="group" aria-label={t("proto.cloudTest.demo.platform")}>
            {(["desktop", "web"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={platform === value}
                disabled={running}
                className={cx("h-7 cursor-pointer rounded-[6px] border-none px-2.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-50", platform === value ? "bg-[var(--surface-raised-stronger-non-alpha)] text-[var(--primary-600)] shadow-sm" : "bg-transparent text-text-weak")}
                onClick={() => changePlatform(value)}
              >
                {t(`proto.cloudTest.demo.${value}`)}
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-[12px] text-text-weak">
            <span>{t("proto.cloudTest.demo.scenario")}</span>
            <select
              aria-label={t("proto.cloudTest.demo.scenario")}
              className="h-8 max-w-[220px] cursor-pointer rounded-[8px] border border-[var(--border-weak-base)] bg-[var(--input-base)] px-2 text-[12px] text-text-strong disabled:cursor-not-allowed disabled:opacity-50"
              value={scenario}
              disabled={running}
              onChange={(event) => changeScenario(event.target.value as CloudTestScenario)}
            >
              {SCENARIOS.map((value) => <option key={value} value={value}>{t(`proto.cloudTest.scenario.${value}`)}</option>)}
            </select>
          </label>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1" aria-label={t("proto.cloudTest.subtitle")}>
          {stages.map((stage, index) => {
            const step = steps[stage]
            return (
              <div key={stage} className="min-w-[150px] flex-1 rounded-[12px] border border-[var(--border-weak-base)] px-3 py-3">
                <div className="flex items-center gap-2">
                  <StepIcon status={step.status} index={index} />
                  <span className="text-[13px] font-medium text-text-strong">{t(`proto.cloudTest.step.${stage}`)}</span>
                </div>
                <div className="mt-2 min-h-[32px] text-[12px] leading-[16px] text-text-weak">
                  {step.detail ?? t("proto.cloudTest.status.pending")}
                </div>
              </div>
            )
          })}
        </div>

        <section className="rounded-[12px] border border-[var(--border-weak-base)] px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="m-0 text-[14px] font-medium text-text-strong">{t("proto.cloudTest.scope.title")}</h3>
            {platform === "web" && <span className="text-[12px] text-[var(--primary-600)]">{t("proto.cloudTest.demo.web")}</span>}
          </div>
          <p className="mb-3 mt-1 text-[12px] leading-[18px] text-text-weak">{t("proto.cloudTest.scope.fullNote")}</p>
          <div className="flex flex-col gap-2 text-[13px] leading-[20px]">
            <ScopeRow label={t("proto.cloudTest.scope.components")} count={plan.components.length} names={plan.components.map((item) => item.appName)} separator={separator} />
            <ScopeRow label={t("proto.cloudTest.scope.skills")} count={plan.skills.length} names={plan.skills.map((item) => item.displayName)} separator={separator} />
            {plan.kind === "agent" && <ScopeRow label={t("proto.cloudTest.scope.cloudSkills")} count={plan.cloudSkills.length} names={plan.cloudSkills.map((item) => item.name)} separator={separator} note={t("proto.cloudTest.scope.cloudNote")} />}
            {plan.kind === "agent" && <ScopeRow label={t("proto.cloudTest.scope.agent")} count={1} names={[plan.name]} separator={separator} />}
          </div>
        </section>

        {issues.length > 0 && (
          <section className="overflow-hidden rounded-[12px] border border-[var(--border-weak-base)]" aria-label={t("proto.cloudTest.report.title")}>
            <div className="border-b border-[var(--border-weak-base)] bg-[var(--surface-base)] px-4 py-2.5 text-[13px] font-medium text-text-strong">{t("proto.cloudTest.report.title")}</div>
            <div className="flex max-h-[190px] flex-col gap-3 overflow-y-auto px-4 py-3">
              {issues.map((issue, index) => (
                <div key={`${issue.skillId}-${issue.checkId}-${index}`} className="flex items-start gap-2 text-[12px] leading-[18px]">
                  <Icon name="info-fill" size="small" className={cx("mt-0.5 size-4 shrink-0", issue.status === "fail" ? "text-[var(--danger-600)]" : "text-[var(--orange-600)]")} />
                  <div className="min-w-0">
                    <span className="font-medium text-text-strong">{issue.skillName} · {t(`proto.cloudTest.checkItem.${issue.checkId}`)}</span>
                    <div className={issue.status === "fail" ? "text-[var(--danger-600)]" : "text-[var(--orange-600)]"}>{issue.reason}</div>
                    {issue.detail && <div className="mt-0.5 text-text-weak">{issue.detail}</div>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {notice && (
          <div
            role={phase === "failed" || phase === "blocked" ? "alert" : "status"}
            className={cx("flex items-start gap-2 rounded-[10px] px-3 py-2.5 text-[13px] leading-[20px]", phase === "failed" || phase === "blocked" ? "bg-[var(--danger-50)] text-[var(--danger-700)]" : popupBlocked ? "bg-[var(--orange-50)] text-[var(--orange-700)]" : "bg-[var(--success-50)] text-[var(--success-700)]")}
          >
            <Icon name={phase === "success" && !popupBlocked ? "check" : "info-fill"} size="small" className="mt-0.5 size-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-weak-base)] px-6 py-4">
        <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("ui.common.close")}</BrandButton>
        {phase === "blocked" && <BrandButton variant="primary" size="normal" icon="refresh" onClick={() => void run(false)}>{t("kcode.skillPreview.check.recheck")}</BrandButton>}
        {phase === "failed" && (
          <BrandButton variant="primary" size="normal" icon="refresh" onClick={() => void run(true)}>
            {t(failedStage === "check" ? "proto.cloudTest.action.retryCheck" : "proto.cloudTest.action.retryFull")}
          </BrandButton>
        )}
        {popupBlocked && (
          <BrandButton variant="primary" size="normal" onClick={() => { setSandboxReopened(true); setNotice(t("proto.cloudTest.success.popupReopened")) }}>
            {t("proto.cloudTest.action.reopen")}
          </BrandButton>
        )}
        {phase === "success" && !popupBlocked && <BrandButton variant="primary" size="normal" onClick={dialog.close}>{t("proto.agentMigration.done")}</BrandButton>}
      </div>
    </Dialog>
  )
}

function ScopeRow(props: { label: string; count: number; names: string[]; separator: string; note?: string }) {
  const t = useT()
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-3 max-sm:grid-cols-1 max-sm:gap-0.5">
      <span className="shrink-0 text-text-weak">{props.label}（{props.count}）</span>
      <span className="min-w-0 break-words text-text-strong">
        {props.names.join(props.separator) || t("proto.cloudTest.scope.none")}
        {props.note && <span className="ml-1 text-text-weak">{props.note}</span>}
      </span>
    </div>
  )
}

function StepIcon(props: { status: StepStatus; index: number }) {
  if (props.status === "running") return <Icon name="loading" size="small" className="size-4 shrink-0 animate-spin text-[var(--primary-600)]" />
  if (props.status === "pass") return <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--success-600)] text-white"><Icon name="check" size="small" className="size-3" /></span>
  if (props.status === "warning") return <Icon name="info-fill" size="small" className="size-4 shrink-0 text-[var(--orange-600)]" />
  if (props.status === "fail") return <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--danger-600)] text-white"><Icon name="close-small" size="small" className="size-3" /></span>
  if (props.status === "skipped") return <span className="text-[12px] text-text-weak">—</span>
  return <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-[var(--border-base)] text-[11px] text-text-weak">{props.index + 1}</span>
}
