import { useState, type ReactNode } from "react"
import { Icon } from "@/ui"
import type { Skill, SkillScope } from "@/mock/fixtures/dev"
import { CurrentScope, SCOPE_HINT_FIRST, ScopeChecks, isFirstSubmission } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { channelStatusOf, submitKindOf, type SubmitKind } from "@/features/skill-publish-scope/channel-status"
import { cx } from "@/lib/cx"
import { useLocaleStore, useT } from "@/i18n"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { skillDetailOf } from "@/mock/fixtures/skill-detail"
import { ReleaseBackupHint } from "@/features/release-backup/ReleaseBackupDialog"
import { conclusionOf, type InspectionScenario } from "@/mock/fixtures/inspection-report"
import { BATCH_MAX, type BatchItem, type BatchMode, type BatchRoute, type BatchRun } from "./use-batch-run"

export const LIST_BOX = "max-h-[220px] min-h-0 overflow-y-auto rounded-[10px] border border-[var(--border-weak-base)]"
const hasWarn = (item: BatchItem) => item.failed.some((x) => x.level === "warn")

/** 选择步行内副标题：检测结论的文案与颜色（与技能头部、检测页签同一套结论） */
const CONCLUSION_LABEL: Record<InspectionScenario, string> = {
  fail: "kcode.skillDev.inspect.fail",
  incomplete: "kcode.skillDev.inspect.incomplete",
  none: "kcode.skillDev.batch.dialog.inspectNone",
  passWarn: "kcode.skillDev.inspect.passWarn",
  pass: "kcode.skillDev.inspect.pass",
}
const CONCLUSION_TONE: Record<InspectionScenario, string> = {
  fail: "text-[#dc2626]",
  incomplete: "text-text-weak",
  none: "text-text-weak",
  passWarn: "text-[#a16207]",
  pass: "text-[#16a34a]",
}
/** 检模式的排序：不通过 → 未检测（含检测失败）→ 通过 */
const CONCLUSION_RANK: Record<InspectionScenario, number> = { fail: 0, incomplete: 1, none: 1, passWarn: 2, pass: 2 }

interface StepProps {
  run: BatchRun
  mode: BatchMode
  route: BatchRoute
}

/** 进度条头部：左边是当前在做什么，右边是百分比 */
export function ProgressHeader(props: { label: string; value: number; right?: string }) {
  return (
    <div className="mb-3 shrink-0">
      <div className="flex items-center justify-between text-[13px] mb-1">
        <span className="text-text-base">{props.label}</span>
        <span className="text-[var(--neutral-500)]">{props.right ?? `${props.value}%`}</span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--neutral-130)] overflow-hidden">
        <div className="h-full bg-[var(--primary-500)] transition-all" style={{ width: `${props.value}%` }} />
      </div>
    </div>
  )
}

/** 第 1 步：勾选技能。行内只显示所选通道一行状态；提交模式按提交成分分三组（一致 / 覆盖 / 首提），组头可收起且恒显示「勾选数/总数」 */

/** 分组列表（第 1 步与确认页共用词汇）：组头 = 箭头 + 组名 + 勾选数/总数，可点击收起 / 展开 */
export function GroupBlock(props: {
  title: string
  tone: "warn" | "neutral" | "fail"
  count: string
  closed: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <div className="border-b border-[var(--border-weak-base)] last:border-b-0">
      <div className="flex items-center gap-2 px-3.5 py-2 cursor-pointer select-none" onClick={props.onToggle}>
        <Icon
          name="chevron-right"
          size="small"
          className="size-3 shrink-0 transition-transform text-text-weak"
          style={{ transform: props.closed ? "rotate(0deg)" : "rotate(90deg)" }}
        />
        <span className={cx("text-[12px] font-semibold truncate flex-1", props.tone === "warn" ? "text-[var(--orange-600)]" : props.tone === "fail" ? "text-[#dc2626]" : "text-text-base")}>
          {props.title}
        </span>
        <span className={cx("text-[11px] shrink-0", props.tone === "warn" ? "text-[var(--orange-600)]" : props.tone === "fail" ? "text-[#dc2626]" : "text-text-weak")}>{props.count}</span>
      </div>
      {!props.closed && props.children}
    </div>
  )
}

/** 提交成分三组（一致 / 覆盖 / 首提）的组头文案；企业与个人对仗 */
const GROUP_TITLES = (route: BatchRoute): Record<SubmitKind, string> =>
  route === "personal"
    ? { same: "proto.skillBatch.group.personalSame", cover: "proto.skillBatch.group.personalCover", first: "proto.skillBatch.group.first" }
    : { same: "proto.skillBatch.group.enterpriseSame", cover: "proto.skillBatch.group.enterpriseCover", first: "proto.skillBatch.group.first" }

/** 组内排序（第 1 步与确认页共用）：企业分发按通道状态紧急度排——审核中 → 已驳回 → 已发布（saved 不会出现在一致 / 覆盖组，兜底排最后）；个人自用通道组内只有「已提交」一种状态，保持列表原序 */
const STATUS_RANK: Record<Skill["enterpriseStatus"], number> = { submitted: 0, rejected: 1, withdrawn: 2, published: 3, saved: 4 }
const byChannelStatus = (route: BatchRoute) => (a: BatchItem, b: BatchItem) =>
  route === "enterprise" ? STATUS_RANK[a.skill.enterpriseStatus] - STATUS_RANK[b.skill.enterpriseStatus] : 0

/** 批量企业分发时，在选择技能这一步一并确定发布范围：首次发布的技能可勾选，已发布的不显示范围 */
export interface ScopePicker {
  scopeOf: (skill: Skill) => SkillScope
  onChange: (skill: Skill, scope: SkillScope) => void
}

export function SelectStep({ run, mode, route, scopePicker }: StepProps & { scopePicker?: ScopePicker }) {
  const t = useT()
  const locale = useLocaleStore((s) => s.locale)
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const groupItems = (kind: SubmitKind) => run.items.filter((x) => submitKindOf(x.skill, route) === kind).sort(byChannelStatus(route))
  const toggleClosed = (key: string) => setClosed((cur) => ({ ...cur, [key]: !cur[key] }))

  /** 单行：勾选框 + 图标 + 名称 + 所选通道的状态行（版本状态 + 比对结论）；首提组不显示状态行——组头「首次提交」已说明 */
  const rowOf = (item: BatchItem) => {
    const status = channelStatusOf(item.skill, route)
    const state = conclusionOf(item.skill, locale, { scope: mode === "check" ? "check" : "submit" }).state
    return (
      <label
        className="flex items-center gap-2.5 px-3.5 py-[9px] transition-colors cursor-pointer hover:bg-[color-mix(in_srgb,var(--primary-600)_10%,transparent)]"
      >
        <input
          type="checkbox"
          className="size-4 accent-[#495DFF] shrink-0"
          checked={item.selected}
          onChange={(e) => run.toggleSelect(item.skill.id, e.currentTarget.checked)}
        />
        <DynamicSkillIcon name={item.skill.displayName} size={30} />
          <div className="flex min-w-0 flex-col gap-px">
            <span className="text-[13px] font-medium text-text-strong truncate" title={item.skill.displayName}>
              {item.skill.displayName}
            </span>
          {mode === "submit" && submitKindOf(item.skill, route) !== "first" && (
            <span className="text-[11px] leading-[16px] truncate text-text-base" title={status.text}>
              {status.text}
            </span>
          )}
          {mode === "check" && (
            <span className={cx("text-[11px] leading-[16px] truncate", CONCLUSION_TONE[state])}>{t(CONCLUSION_LABEL[state])}</span>
          )}
        </div>
        {scopePicker && (
          <div className="ml-auto shrink-0">
            {isFirstSubmission(item.skill) ? (
              <ScopeChecks compact disabled={!item.selected} value={scopePicker.scopeOf(item.skill)} onChange={(value) => scopePicker.onChange(item.skill, value)} />
            ) : (
              <CurrentScope name={item.skill.name} />
            )}
          </div>
        )}
      </label>
    )
  }

  const hintKey = mode === "check" ? "selectHintCheck" : route === "personal" ? "selectHintInstall" : "selectHintSubmit"

  return (
    <>
      <div className="text-[12px] text-text-weak mb-2 shrink-0">
        {t(`kcode.skillDev.batch.dialog.${hintKey}`, { count: run.selectedCount })}
      </div>
      <div className={cx(LIST_BOX, scopePicker && "max-h-[320px]")}>
        {mode === "submit" ? (
          (["same", "cover", "first"] as const)
            .map((kind) => ({ kind, list: groupItems(kind) }))
            .filter(({ list }) => list.length > 0)
            .map(({ kind, list }) => {
              const selN = list.filter((x) => x.selected).length
              return (
                <GroupBlock
                  key={kind}
                  title={t(GROUP_TITLES(route)[kind])}
                  tone={kind === "same" ? "warn" : "neutral"}
                  count={t("proto.skillBatch.countOf", { sel: selN, total: list.length })}
                  closed={!!closed[kind]}
                  onToggle={() => toggleClosed(kind)}
                >
                  {list.map((item) => (
                    <div key={item.skill.id}>{rowOf(item)}</div>
                  ))}
                </GroupBlock>
              )
            })
        ) : (
          // 检模式不分组：按上次检测状态排序（不通过 → 未检测 → 通过），状态由行内副标题着色说明——组头对检测场景没有提交组头那样的去向信息，纯排序更紧凑
          run.items
            .map((item) => ({ item, rank: CONCLUSION_RANK[conclusionOf(item.skill, locale, { scope: mode === "check" ? "check" : "submit" }).state] }))
            .sort((a, b) => a.rank - b.rank)
            .map(({ item }) => (
              <div key={item.skill.id} className="border-b border-[var(--border-weak-base)] last:border-b-0">
                {rowOf(item)}
              </div>
            ))
        )}
      </div>
      {scopePicker && (
        <div className="mt-1.5 text-[12px] leading-4 text-text-weak shrink-0">{t("proto.skillBatch.scopeWithHint", { hint: t(SCOPE_HINT_FIRST) })}</div>
      )}
      {run.selectedCount > BATCH_MAX && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-[8px] bg-[color-mix(in_srgb,var(--warning-600)_12%,transparent)] border border-[rgba(255,119,0,0.25)] mt-2 shrink-0">
          <Icon name="warning-circle" size="small" className="size-4 text-[#FF7700] shrink-0" />
          <span className="text-[12px] leading-[1.5] text-[#FF7700]">{t("kcode.skillDev.batch.dialog.limitWarn")}</span>
        </div>
      )}
    </>
  )
}

/** 删除确认：顶部橙色警告条 + 技能列表表格（复选框 / 技能 / 技能类型 / 状态）*/
export function DeleteConfirmStep({ run }: StepProps) {
  const t = useT()
  const allSelected = run.items.every((x) => x.selected)
  const toggleAll = (checked: boolean) => run.items.forEach((x) => run.toggleSelect(x.skill.id, checked))
  const statusKey = (skill: Skill): string => {
    const key = skill.enterpriseStatus
    if (key === "saved") return "none"
    return key
  }
  const statusLabel = (skill: Skill) => t(`kcode.skillDev.channelStatus.enterprise.${statusKey(skill)}`)
  const statusTone: Record<string, string> = {
    submitted: "bg-[var(--blue-50)] text-[var(--blue-600)]",
    published: "bg-[var(--green-50)] text-[var(--green-600)]",
    rejected: "bg-[var(--red-50)] text-[var(--red-600)]",
    withdrawn: "bg-[var(--neutral-100)] text-text-weak",
    saved: "bg-[var(--neutral-100)] text-text-weak",
  }
  return (
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      {/* 橙色警告条 */}
      <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-[8px] bg-[var(--orange-50)] shrink-0">
        <Icon name="warning-circle" size="small" className="size-4 text-[var(--orange-600)] shrink-0" />
        <span className="text-[12px] leading-[1.5] text-[var(--orange-600)]">{t("kcode.skillDev.batch.dialog.deleteLocalWarn")}</span>
      </div>
      {/* 技能列表表格 */}
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden rounded-[8px] border border-[var(--neutral-100)]">
        {/* 表头 */}
        <div className="grid grid-cols-[40px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] items-center shrink-0 bg-[var(--neutral-50)] px-2 py-2">
          <span className="flex justify-center">
            <input
              type="checkbox"
              className="size-4 accent-[var(--primary-600)] cursor-pointer"
              checked={allSelected}
              onChange={(e) => toggleAll(e.currentTarget.checked)}
            />
          </span>
          <span className="text-[12px] leading-[18px] text-text-weak">{t("kcode.skillDev.batch.dialog.colSkill")}</span>
          <span className="text-[12px] leading-[18px] text-text-weak">{t("kcode.skillDev.batch.dialog.colType")}</span>
          <span className="text-[12px] leading-[18px] text-text-weak">{t("kcode.skillDev.batch.dialog.colStatus")}</span>
        </div>
        {/* 表格内容 */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {run.items.map((item) => {
            const detail = skillDetailOf(item.skill)
            return (
              <div key={item.skill.id} className="grid grid-cols-[40px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] items-center px-2 py-2.5 border-t border-[var(--neutral-100)]">
                <span className="flex justify-center">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary-600)] cursor-pointer"
                    checked={item.selected}
                    onChange={(e) => run.toggleSelect(item.skill.id, e.currentTarget.checked)}
                  />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 pr-2">
                  <span className="flex items-center gap-2">
                    <DynamicSkillIcon name={item.skill.displayName} size={30} />
                    <span className="truncate text-[13px] leading-[20px] text-text-strong" title={item.skill.displayName}>
                      {item.skill.displayName}
                    </span>
                  </span>
                  {detail.location && (
                    <span className="truncate font-mono text-[11px] leading-[16px] text-text-weak pl-8" title={detail.location}>
                      {detail.location}
                    </span>
                  )}
                </span>
                <span className="min-w-0 pr-2">
                  {item.skill.category ? (
                    <span className="inline-block rounded-[4px] bg-[var(--neutral-100)] px-1.5 py-0.5 text-[12px] leading-[16px] text-text-weak truncate max-w-full">
                      {item.skill.category}
                    </span>
                  ) : (
                    <span className="text-[12px] leading-[18px] text-text-weak">—</span>
                  )}
                </span>
                <span>
                  <span className={`inline-block rounded-[4px] px-1.5 py-0.5 text-[12px] leading-[16px] ${statusTone[item.skill.enterpriseStatus] ?? statusTone.saved}`}>
                    {statusLabel(item.skill)}
                  </span>
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** 第 2 步：检测中。一行一个技能，状态只有 待检测 / 检测中 / 检测通过 / 检测不通过——分组是分类，不做逐项打勾。
 *  「在查什么」只给检测中那一行的阶段小字（规范 / 安全 / 资源），标题行固定不换，避免整行文字随阶段刷新。 */
export function CheckingStep({ run }: StepProps) {
  const t = useT()
  const total = run.scoped.length
  const done = run.scoped.filter((x) => x.status === "pass" || x.status === "fail" || x.status === "incomplete").length
  const stageTextOf = (stage: BatchItem["stage"]) =>
    stage === "security"
      ? "kcode.skillDev.batch.dialog.stage.security"
      : stage === "resource"
        ? "kcode.skillDev.batch.dialog.stage.resource"
        : "kcode.skillDev.batch.dialog.stage.spec"
  const statusOf = (item: BatchItem) => {
    if (item.status === "running") return { text: t("kcode.skillDev.batch.dialog.checkRunning"), color: "text-[#495DFF]", loading: true }
    if (item.status === "pass")
      return hasWarn(item)
        ? { text: t("kcode.skillDev.batch.dialog.checkPassedWithWarn"), color: "text-[#a16207]", loading: false }
        : { text: t("kcode.skillDev.batch.dialog.checkPassed"), color: "text-[#16a34a]", loading: false }
    if (item.status === "fail") return { text: t("kcode.skillDev.batch.dialog.checkFailed"), color: "text-[#dc2626]", loading: false }
    if (item.status === "incomplete") return { text: t("kcode.skillDev.inspect.incomplete"), color: "text-text-weak", loading: false }
    return { text: t("kcode.skillDev.batch.dialog.checkWaiting"), color: "text-text-weak", loading: false }
  }

  return (
    <>
      <ProgressHeader
        label={t("kcode.skillDev.batch.dialog.checkHead")}
        value={run.progress}
        right={t("kcode.skillDev.batch.dialog.checkProgress", { done, total })}
      />
      <div className={LIST_BOX}>
        {run.scoped.map((item) => {
          const status = statusOf(item)
          return (
            <div key={item.skill.id} className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--border-weak-base)] last:border-b-0">
              <DynamicSkillIcon name={item.skill.displayName} size={22} />
              <span className="text-[12px] font-semibold text-text-strong truncate">{item.skill.displayName}</span>
              <span className={cx("text-[11px] ml-auto shrink-0 flex items-center gap-1", status.color)}>
                {/* 检测中只给阶段词：转圈 + 蓝字即表示进行中，不再写「检测中」；三个词等宽，换阶段不牵动行高与列宽 */}
                {status.loading ? (
                  <>
                    <Icon name="loading" size="small" className="size-3 animate-spin" />
                    <span>{item.stage ? t(stageTextOf(item.stage)) : status.text}</span>
                  </>
                ) : (
                  status.text
                )}
              </span>
            </div>
          )
        })}
      </div>
    </>
  )
}

/** 第 4 步（决策点 / 确认页）：检查模式展示结果；提交模式按提交成分四组分组 + 逐技能勾选，不通过组不可勾 */
export function DecisionStep({ run, mode, route }: StepProps) {
  const t = useT()
  const [closed, setClosed] = useState<Record<string, boolean>>({})
  const toggleClosed = (key: string) => setClosed((cur) => ({ ...cur, [key]: !cur[key] }))

  /** 检查结果页的构成：不通过＝run.failedItems，未检测单列（不算不通过）；有提示与纯通过只从通过项里分 */
  const warnItems = () => run.scoped.filter((x) => x.status !== "incomplete" && x.reasons.length === 0 && hasWarn(x))
  const passItems = () => run.scoped.filter((x) => x.status === "pass" && x.reasons.length === 0 && !hasWarn(x))

  /** 不通过行（检查结果页与提交确认页共用）：置灰图标 + 名称，行下失败原因按类别分行 + 修复指引——检查模式只出规范/安全类（N3 恒 pending） */
  const failRow = (item: BatchItem) => {
    // 明细直接取判定结果（与检测页签同一份），不再从阶段状态反推
    const failed = Array.from(new Set(item.failed.map((x) => x.groupLabel)))
      .map((label) => {
        const rows = item.failed.filter((x) => x.groupLabel === label)
        return {
          label,
          reasons: rows.map((x) => (x.msg ? `${x.name}：${x.msg}` : x.name)),
          details: rows.map((x) => x.fix).filter(Boolean),
        }
      })
      .filter((x) => x.reasons.length > 0)
    const guides = failed.flatMap((x) => x.details).filter(Boolean)
    return (
      <div className="px-3.5 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="shrink-0" style={{ filter: "grayscale(.6)" }}>
            <DynamicSkillIcon name={item.skill.displayName} size={30} />
          </div>
          <span className="text-[13px] font-medium text-text-strong truncate">{item.skill.displayName}</span>
        </div>
        <div className="pl-[54px] flex flex-col gap-0.5">
          {item.status === "incomplete" && (
            <span className="text-[11px] text-text-weak leading-snug">{t("kcode.skillPreview.check.insp.incomplete")}</span>
          )}
          {failed.map((x) => (
            <span key={x.label} className="text-[11px] text-[#dc2626] leading-snug" title={`${x.label}：${x.reasons.join("；")}`}>
              {x.label}：{x.reasons.join("；")}
            </span>
          ))}
          {guides.length > 0 && (
            <span className="text-[11px] text-text-weak leading-snug" title={t("proto.skillBatch.fixGuideTitle", { guides: guides.join(t("proto.skillBatch.fixGuideSep")) })}>
              {t("proto.skillBatch.fixGuide", { guides: guides.join(t("proto.skillBatch.fixGuideSep")) })}
            </span>
          )}
        </div>
      </div>
    )
  }

  /** 统计行：未检测单独计数，不并入不通过（PRD：检测失败按未检测显示，批量结果里也一样） */
  const summary = () => {
    const total = run.scoped.length
    const pass = run.passItems.length
    const fail = run.failedItems.length
    const unchecked = run.uncheckedItems.length
    if (fail + unchecked === 0) return t("kcode.skillDev.batch.dialog.checkResultAllPass", { count: pass })
    if (unchecked === 0) return t("kcode.skillDev.batch.dialog.checkResultSummary", { total, pass, fail })
    return t("kcode.skillDev.batch.dialog.checkResultSummaryUnchecked", { total, pass, fail, unchecked })
  }

  if (mode === "check")
    return (
      <div className="flex flex-col gap-2 flex-1 min-h-0">
        <span className="text-[13px] text-text-base">{summary()}</span>
        <div className={LIST_BOX}>
          {/* 与提交确认页共用分组形态（GroupBlock 折叠 + failRow 类别行/修复指引）；组顺序＝需处理程度降序：不通过 → 未检测 → 有提示 → 通过 */}
          {run.failedItems.length > 0 && (
            <GroupBlock
              title={t("kcode.skillDev.batch.dialog.resultGroupFail")}
              tone="fail"
              count={t("proto.skillBatch.count", { count: run.failedItems.length })}
              closed={!!closed.fail}
              onToggle={() => toggleClosed("fail")}
            >
              {/* 不通过组内按通道状态排序（需求项 3：审核中 → 已驳回 → 已发布；个人通道保持原序） */}
              {[...run.failedItems].sort(byChannelStatus(route)).map((item) => (
                <div key={item.skill.id}>{failRow(item)}</div>
              ))}
            </GroupBlock>
          )}
          {run.uncheckedItems.length > 0 && (
            <GroupBlock
              title={t("kcode.skillDev.batch.dialog.resultGroupUnchecked")}
              tone="neutral"
              count={t("proto.skillBatch.count", { count: run.uncheckedItems.length })}
              closed={!!closed.unchecked}
              onToggle={() => toggleClosed("unchecked")}
            >
              {run.uncheckedItems.map((item) => (
                <div key={item.skill.id}>{failRow(item)}</div>
              ))}
            </GroupBlock>
          )}
          {warnItems().length > 0 && (
            <GroupBlock
              title={t("kcode.skillDev.batch.dialog.resultGroupWarn")}
              tone="warn"
              count={t("proto.skillBatch.count", { count: warnItems().length })}
              closed={!!closed.warn}
              onToggle={() => toggleClosed("warn")}
            >
              {warnItems().map((item) => {
                const warns = item.failed.filter((x) => x.level === "warn")
                const guides = warns.map((x) => x.fix).filter(Boolean)
                return (
                  <div key={item.skill.id} className="px-3.5 pb-2.5">
                    <div className="flex items-center gap-2.5">
                      <DynamicSkillIcon name={item.skill.displayName} size={30} />
                      <span className="text-[13px] font-medium text-text-strong truncate" title={item.skill.displayName}>
                        {item.skill.displayName}
                      </span>
                    </div>
                    <div className="pl-[54px] flex flex-col gap-0.5">
                      {/* 提示项与不通过项同一套信息：项名 + 现象，行下再给修复建议（报告 suggestion，缺了就不编） */}
                      {warns.map((x, i) => (
                        <span key={`${i}-${x.id}`} className="text-[11px] text-[#a16207] leading-snug">
                          {x.msg ? `${x.name}：${x.msg}` : x.name}
                        </span>
                      ))}
                      {guides.length > 0 && (
                        <span className="text-[11px] text-text-weak leading-snug" title={t("proto.skillBatch.fixGuideTitle", { guides: guides.join(t("proto.skillBatch.fixGuideSep")) })}>
                          {t("proto.skillBatch.fixGuide", { guides: guides.join(t("proto.skillBatch.fixGuideSep")) })}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </GroupBlock>
          )}
          {passItems().length > 0 && (
            <GroupBlock
              title={t("kcode.skillDev.batch.dialog.resultGroupPass")}
              tone="neutral"
              count={t("proto.skillBatch.count", { count: passItems().length })}
              closed={!!closed.pass}
              onToggle={() => toggleClosed("pass")}
            >
              {passItems().map((item) => (
                <div key={item.skill.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                  <DynamicSkillIcon name={item.skill.displayName} size={30} />
                  <span className="text-[13px] font-medium text-text-strong truncate flex-1" title={item.skill.displayName}>
                    {item.skill.displayName}
                  </span>
                </div>
              ))}
            </GroupBlock>
          )}
        </div>
      </div>
    )

  const isPer = route === "personal"
  const titles = GROUP_TITLES(route)
  /** 通过项：勾选框 + 图标 + 名称（勾选联动底部按钮数量）；有提示项（warn，不阻断提交）时行下橙字展开原因，样式与检查结果页警告行一致；不通过项：不可勾 + 失败原因按类别分行 + 修复指引 */
  const passRow = (item: BatchItem) => (
    <div>
      <label className="flex items-center gap-2.5 px-3.5 py-2.5 cursor-pointer select-none hover:bg-[color-mix(in_srgb,var(--primary-600)_10%,transparent)]">
        <input
          type="checkbox"
          className="size-4 accent-[#495DFF] shrink-0"
          checked={run.confirmSet.has(item.skill.id)}
          onChange={() => run.toggleConfirm(item.skill.id)}
        />
        <DynamicSkillIcon name={item.skill.displayName} size={30} />
        <span className="text-[13px] font-medium text-text-strong truncate flex-1" title={item.skill.displayName}>
          {item.skill.displayName}
        </span>
      </label>
      {item.failed.some((x) => x.level === "warn") && (
        <div className="pl-[54px] pr-3.5 pb-2.5 flex flex-col gap-0.5">
          {item.failed
            .filter((x) => x.level === "warn")
            .map((x, i) => (
              <span key={`${i}-${x.id}`} className="text-[11px] text-[#a16207] leading-snug" title={x.msg ?? x.name}>
                {x.msg ? `${x.name}：${x.msg}` : x.name}
              </span>
            ))}
        </div>
      )}
    </div>
  )

  const groups = (["same", "cover", "first"] as const)
    .map((kind) => ({ kind, list: run.passItems.filter((x) => submitKindOf(x.skill, route) === kind).sort(byChannelStatus(route)) }))
    .filter(({ list }) => list.length > 0)

    return (
    <div className="flex flex-col gap-2 flex-1 min-h-0">
      <span className="text-[13px] text-text-base shrink-0">{summary()}</span>
      <span className="text-[12px] text-text-weak shrink-0">
        {/* 去向说明的 N 取勾选数，与主按钮同源；统计行的通过/不通过数按检查结论固定（PRD 需求项 4） */}
        {t(isPer ? "kcode.skillDev.batch.dialog.aboutPersonal" : "kcode.skillDev.batch.dialog.aboutEnterprise", { count: run.confirmCount })}
      </span>
      <div className={LIST_BOX}>
        {groups.map(({ kind, list }) => {
          const selN = list.filter((x) => run.confirmSet.has(x.skill.id)).length
          return (
            <GroupBlock
              key={kind}
              title={t(titles[kind])}
              tone={kind === "same" ? "warn" : "neutral"}
              count={t("proto.skillBatch.countOf", { sel: selN, total: list.length })}
              closed={!!closed[kind]}
              onToggle={() => toggleClosed(kind)}
            >
              {list.map((item) => (
                <div key={item.skill.id}>{passRow(item)}</div>
              ))}
            </GroupBlock>
          )
        })}
        {run.failedItems.length > 0 && (
          <GroupBlock
            title={t(isPer ? "kcode.skillDev.batch.dialog.confirmFailInstall" : "kcode.skillDev.batch.dialog.confirmFailSubmit")}
            tone="fail"
            count={t("proto.skillBatch.count", { count: run.failedItems.length })}
            closed={!!closed.fail}
            onToggle={() => toggleClosed("fail")}
          >
            {/* 不通过组内按通道状态排序（需求项 3：审核中 → 已驳回 → 已发布；个人通道保持原序） */}
            {[...run.failedItems].sort(byChannelStatus(route)).map((item) => (
              <div key={item.skill.id}>{failRow(item)}</div>
            ))}
          </GroupBlock>
        )}
        {run.uncheckedItems.length > 0 && (
          <GroupBlock
            title={t("kcode.skillDev.batch.dialog.confirmUnchecked")}
            tone="neutral"
            count={t("proto.skillBatch.count", { count: run.uncheckedItems.length })}
            closed={!!closed.unchecked}
            onToggle={() => toggleClosed("unchecked")}
          >
            {run.uncheckedItems.map((item) => (
              <div key={item.skill.id}>{failRow(item)}</div>
            ))}
          </GroupBlock>
        )}
      </div>
    </div>
  )
}

/** 提交 / 删除进行中：逐个技能出结果 */
export function UploadingStep({ run, mode }: StepProps) {
  const t = useT()
  const rows = mode === "delete" ? run.items.filter((x) => x.selected) : run.passItems
  const running = rows.find((x) => x.status === "running")
  const label =
    mode === "delete"
      ? t("kcode.skillDev.batch.dialog.deleting")
      : running
        ? t("kcode.skillDev.batch.dialog.uploadingName", { name: running.skill.displayName })
        : t("kcode.skillDev.batch.dialog.uploading")
  return (
    <>
      <ProgressHeader label={label} value={run.progress} />
      <div className="flex flex-col gap-2">
        {rows.map((item) => (
          <div key={item.skill.id} className="flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[var(--neutral-50)]">
            {item.status === "running" && <Icon name="loading" size="small" className="size-4 animate-spin text-[var(--primary-500)] shrink-0" />}
            {item.status === "pass" && <Icon name="circle-check" size="small" className="size-4 text-[var(--success-500)] shrink-0" />}
            {item.status === "fail" && <Icon name="circle-x" size="small" className="size-4 text-[var(--danger-500)] shrink-0" />}
            {item.status === "pending" && <span className="size-4 shrink-0" />}
            <span className="text-[13px] text-text-strong truncate">{item.skill.displayName}</span>
          </div>
        ))}
      </div>
    </>
  )
}

/** 汇总：删除 / 提交各有一套结果文案 */
export function SummaryStep({ run, mode, route }: StepProps) {
  const t = useT()
  const done = mode === "delete" ? run.items.filter((x) => x.selected).length : run.passItems.length
  const danger = mode === "delete"
  const title = danger
    ? t("kcode.skillDev.batch.dialog.deleteDoneTitle")
    : t(route === "personal" ? "kcode.skillDev.batch.dialog.installDoneTitle" : "kcode.skillDev.batch.dialog.submitDoneTitle")
  const text = danger
    ? t("kcode.skillDev.batch.dialog.deleteDoneTxt", { count: done })
    : t(route === "personal" ? "kcode.skillDev.batch.dialog.installDoneTxt" : "kcode.skillDev.batch.dialog.submitDoneTxt", { count: done })
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center">
      <div className={cx("flex size-12 items-center justify-center rounded-full", danger ? "bg-[var(--danger-50)]" : "bg-[var(--success-50)]")}>
        <Icon name="circle-check" size="medium" className={cx("size-6", danger ? "text-[var(--danger-500)]" : "text-[var(--success-500)]")} />
      </div>
      <span className={cx("text-[16px] font-medium", danger ? "text-[var(--danger-600)]" : "text-text-strong")}>{title}</span>
      <span className="text-[13px] text-[var(--neutral-500)]">{text}</span>
      {!danger && route === "enterprise" ? <div className="mt-3 w-full text-left"><ReleaseBackupHint type="skill" /></div> : null}
    </div>
  )
}
