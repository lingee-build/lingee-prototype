import { useEffect, useRef, useState } from "react"
import { BrandButton, Dialog, Icon, useDialog } from "@/ui"
import { defaultScopeOf, isFirstSubmission } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { useT } from "@/i18n"
import { WizardSteps } from "@/features/dev-page/WizardSteps"
import type { Skill, SkillScope } from "@/mock/fixtures/dev"
import { type SkillFixEntry } from "./fix-prompt"
import { CheckingStep, DecisionStep, DeleteConfirmStep, SelectStep, SummaryStep, UploadingStep } from "./steps"
import { BATCH_MAX, useBatchRun, type BatchMode, type BatchRoute, type Phase } from "./use-batch-run"

export interface BatchDialogProps {
  mode: BatchMode
  /** 提交通道：企业分发 / 个人自用（仅 submit 模式用到） */
  route?: BatchRoute
  skills: Skill[]
  /** 单个技能从卡片菜单进入时，首步展示确认信息而非批量选择列表 */
  skipSelect?: boolean
  /** 提交成功的技能；scopes 为首次发布技能的发布范围（按技能 name），只有企业分发才有 */
  onSubmitted?: (skills: Skill[], route: BatchRoute, scopes?: Record<string, SkillScope>) => void
  onDeleted?: (skills: Skill[]) => void | Promise<void>
  /** 检查不通过时点「去修复」：带上每个技能的失败明细（checkId / 原因 / 修复指引），供分项目建修复会话拼分层指令 */
  onGoFix?: (entries: SkillFixEntry[]) => void
  /**
   * 检查结束的通知（会话方式发起检查时回传给会话用；卡片菜单路径不传）。
   * 只读状态、不改界面：检查结束进入结果页时给通过 / 不通过数，点「关闭」时视为完成。
   * 提交模式同样会在检查结束时通知：会话发起提交、检查不通过时，会话里要列出不通过项并提示可以点「去修复」（PRD AC-14）。
   */
  onCheckFinished?: (summary: { pass: number; fail: number; reasons: string[] }) => void
  /**
   * 用户点了「确认提交」/「确认删除」，开始上传 / 删除的通知（会话方式发起时回传给会话用；卡片菜单路径不传）。
   * 从这一刻起是「执行中」：会话里不再显示成还在等用户确认，同一技能按进行中做互斥。
   */
  onExecuting?: () => void
  /** 执行刚开始就被用户取消（上传中点「取消」）：此时没有任何技能被提交，通知调用方按「未执行」处理 */
  onUploadAborted?: () => void
  /** 打开即开始检查（跳过选择步的检查向导）。卡片菜单入口不传，保持原来的「开始检查」步 */
  autoStart?: boolean
}

const PHASE_STEP: Record<Phase, number> = { select: 1, deleteConfirm: 1, checking: 2, decision: 3, uploading: 3, summary: 3 }

/**
 * 技能批量操作向导：检查 / 企业分发 / 个人自用 / 删除共用一个弹窗。
 * 这里只负责外壳（标题、步骤条、底部按钮），各步内容在 steps.tsx，流程推进在 use-batch-run.ts。
 */
export function BatchDialog(props: BatchDialogProps) {
  const t = useT()
  const dialog = useDialog()
  const route = props.route ?? "enterprise"
  const single = !!props.skipSelect
  const run = useBatchRun({ mode: props.mode, route, skills: props.skills, skipSelect: single })
  const stepProps = { run, mode: props.mode, route, single }
  // 首次发布的发布范围：默认上架商城、不下发 Build；Build 不存范围，首次发布被驳回后再提交也回到默认值。开发者改过的值记在 overrides 里
  const enterprise = props.mode === "submit" && route === "enterprise"
  const [overrides, setOverrides] = useState<Record<string, SkillScope>>({})
  const scopeOf = (skill: Skill) => overrides[skill.name] ?? defaultScopeOf()
  const setScopeOf = (skill: Skill, value: SkillScope) => setOverrides((cur) => ({ ...cur, [skill.name]: value }))
  const firstScopes = () => Object.fromEntries(props.skills.filter(isFirstSubmission).map((skill) => [skill.name, scopeOf(skill)]))
  // 批量在列表行内选择范围；单个使用独立确认卡片，已发布技能只读展示 Console 当前值。
  const scopePicker = enterprise ? { scopeOf, onChange: setScopeOf } : undefined
  const busy = run.phase === "checking" || run.phase === "uploading"
  // 检查结束：把结论（通过 / 不通过数与原因）交给调用方；向导关闭时调用方按「有结论＝完成、没结论＝取消」回传。
  // 检查、提交两种模式都会走到决策步，都通知（调用方按自己的动作决定怎么回传）；删除模式没有检查，不通知
  const checkFinished = useRef(false)
  useEffect(() => {
    if ((props.mode !== "check" && props.mode !== "submit") || run.phase !== "decision" || checkFinished.current) return
    checkFinished.current = true
    props.onCheckFinished?.({
      pass: run.passItems.length,
      fail: run.failItems.length,
      reasons: run.failItems.flatMap((item) => item.reasons),
    })
  }, [props, run.phase, run.passItems, run.failItems])
  // 打开即开始检查：只对检查模式、跳过选择步的入口生效（会话发起的检查，PRD AC-1）
  const autoStarted = useRef(false)
  useEffect(() => {
    if (!props.autoStart || props.mode !== "check" || run.phase !== "select" || autoStarted.current) return
    autoStarted.current = true
    void run.runCheck()
  }, [props.autoStart, props.mode, run])

  const title =
    props.mode === "submit"
      ? t(`kcode.skillDev.batch.dialog.${route === "personal" ? "install" : "submit"}${single ? "Single" : ""}Title`)
      : props.mode === "check"
        ? t(single ? "kcode.skillDev.batch.dialog.checkSingleTitle" : "kcode.skillDev.batch.dialog.checkTitle")
        : t(props.skills.length > 1 ? "kcode.skillDev.batch.dialog.deleteTitle" : "kcode.skillDev.batch.dialog.deleteSingleTitle")

  const steps = props.mode === "delete" ? [] : [
    t(single ? "kcode.skillDev.batch.step.confirm" : "kcode.skillDev.batch.step.select"),
    t("kcode.skillDev.batch.step.check"),
    t(props.mode === "submit" ? "kcode.skillDev.batch.step.submit" : "kcode.skillDev.batch.step.result"),
  ]
  // 单技能也保留完整三步：首屏确认内容，不再出现没有当前步骤的两步灰态
  const current = PHASE_STEP[run.phase]

  // 上传中点「取消」：执行已经开始又被中止，向外部如实报告「没有提交任何技能」
  const cancelRunning = () => {
    const wasExecuting = run.phase === "uploading" && props.mode !== "delete"
    run.cancel()
    if (wasExecuting) props.onUploadAborted?.()
  }
  const upload = () => {
    props.onExecuting?.()
    void run.runUpload((skills) => props.onSubmitted?.(skills, route, enterprise ? firstScopes() : undefined))
  }
  const cancelButton = (
    <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>
      {t("kcode.skillDev.action.cancel")}
    </BrandButton>
  )
  /** 去修复带的不通过项 + 有提示项（提示项不阻断提交，但也给去修复入口，指令里归提示段）；未检测的项不给去修复（PRD：检测失败只给重试，不提供去修复） */
  const fixableItems = () => [
    ...run.failedItems,
    ...run.passItems.filter((item) => item.failed.some((x) => x.level === "warn")),
  ]
  const goFix = () => {
    // 资源缺失（N3）由会话里的澄清卡处理
    const entries: SkillFixEntry[] = fixableItems().map((item) => ({
      skill: item.skill,
      items: item.failed.map((x) => ({
        checkId: x.id,
        status: x.level === "block" ? ("fail" as const) : ("warn" as const),
        name: x.name,
        reason: x.msg,
        suggestion: x.fix,
      })),
    }))
    props.onGoFix?.(entries)
    dialog.close()
  }
  /** 去修复按钮：有不通过项用红边，只有提示项用橙边（与行下明细同色） */
  const goFixButton = (hasFail: boolean) => (
    <BrandButton
      variant="auxiliary"
      size="normal"
      onClick={goFix}
      className={hasFail ? "!border-[#fca5a5] !text-[#dc2626]" : "!border-[#fdba74] !text-[#a16207]"}
    >
      {t("kcode.skillDev.batch.dialog.goFix")}
    </BrandButton>
  )

  return (
    // 决策步（结果 / 提交确认）每行带提示明细，比一行一个技能的其他步骤高
    <Dialog fit className="w-[600px] !max-w-[calc(100vw-32px)] !self-center !rounded-[24px] overflow-hidden shadow-[0px_6px_16px_0px_rgba(0,0,0,0.12)]" style={{ maxHeight: `min(${run.phase === "decision" ? 640 : 520}px, calc(100vh - 32px))` }}>
      <div className="relative flex flex-col min-h-0 w-full px-5 pt-5 pb-5">
        <button
          type="button"
          aria-label={t("proto.agentInstall.work.close")}
          className="absolute top-4 right-4 z-[2] size-8 flex items-center justify-center rounded-[8px] cursor-pointer border-none bg-transparent hover:bg-[var(--surface-base)]"
          onClick={dialog.close}
          disabled={busy}
        >
          <Icon name="close" size="small" className="size-4 text-text-base" />
        </button>

        <div className="pr-8 mb-4 text-[18px] font-medium leading-[28px] text-text-strong shrink-0">{title}</div>

        {steps.length > 0 && <WizardSteps steps={steps} current={current} />}

        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
          {run.phase === "select" && <SelectStep {...stepProps} scopePicker={scopePicker} />}
          {run.phase === "deleteConfirm" && <DeleteConfirmStep {...stepProps} />}
          {run.phase === "checking" && <CheckingStep {...stepProps} />}
          {run.phase === "decision" && <DecisionStep {...stepProps} />}
          {run.phase === "uploading" && <UploadingStep {...stepProps} />}
          {run.phase === "summary" && <SummaryStep {...stepProps} />}
        </div>

        <div className="flex items-center justify-end gap-3 mt-auto pt-5 shrink-0">
          {run.phase === "select" && (
            <>
              {cancelButton}
              <BrandButton variant="primary" size="normal" onClick={() => void run.runCheck()} disabled={run.selectedCount === 0 || run.selectedCount > BATCH_MAX}>
                {t("kcode.skillDev.batch.dialog.next")}
              </BrandButton>
            </>
          )}
          {run.phase === "deleteConfirm" && (
            <>
              {cancelButton}
              <BrandButton
                variant="primary"
                size="normal"
                className="!bg-[var(--danger-500)] hover:!bg-[var(--danger-600)] !border-[var(--danger-500)] hover:!border-[var(--danger-600)]"
                onClick={() => {
                  props.onExecuting?.()
                  void run.runDelete((skills) => props.onDeleted?.(skills))
                }}
                disabled={!run.items.some((x) => x.selected)}
              >
                {t("kcode.skillDev.batch.dialog.confirmDelete")}
              </BrandButton>
            </>
          )}
          {busy && (
            <>
              <BrandButton variant="auxiliary" size="normal" onClick={cancelRunning} disabled={props.mode === "delete"}>
                {t("kcode.skillDev.action.cancel")}
              </BrandButton>
              {/* 检测期间不显示主按钮：「检测中」顶部固定行已有、行内转圈已表示进行中，按钮再写一遍是第三次重复且像可点；检测完自动进结果步 */}
              {run.phase === "uploading" && (
                <BrandButton variant="primary" size="normal" disabled>
                  {t("kcode.skillDev.batch.dialog.uploading")}
                </BrandButton>
              )}
            </>
          )}
          {run.phase === "decision" && props.mode === "check" && (
            <>
              {fixableItems().length > 0 ? (
                <>
                  {cancelButton}
                  {goFixButton(run.failedItems.length > 0)}
                </>
              ) : (
                <BrandButton variant="primary" size="normal" onClick={dialog.close}>
                  {t("kcode.skillDev.batch.dialog.close")}
                </BrandButton>
              )}
            </>
          )}
          {run.phase === "decision" && props.mode === "submit" && (
            <>
              {cancelButton}
              {fixableItems().length > 0 && goFixButton(run.failedItems.length > 0)}
              <BrandButton variant="primary" size="normal" onClick={upload} disabled={run.confirmCount === 0}>
                {t(route === "personal" ? "kcode.skillDev.batch.dialog.confirmInstallCount" : "kcode.skillDev.batch.dialog.confirmSubmitCount", { count: run.confirmCount })}
              </BrandButton>
            </>
          )}
          {run.phase === "summary" && (
            <BrandButton variant="primary" size="normal" onClick={dialog.close}>
              {t(props.mode === "submit" && route !== "personal" ? "kcode.skillDev.batch.dialog.gotIt" : "kcode.skillDev.batch.dialog.done")}
            </BrandButton>
          )}
        </div>
      </div>
    </Dialog>
  )
}
