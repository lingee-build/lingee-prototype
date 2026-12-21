import { useState } from "react"
import { BrandButton, Empty, Icon, Tag, showToast } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import { sleep } from "@/mock/latency"
import { CheckIcon } from "./CheckGroup"
import { InspectionList, InspectionScore } from "./InspectionList"
import { fixBriefOf, type FixBrief, type InspectionScenario, type InspectionView } from "@/mock/fixtures/inspection-report"
import { fixItemOf, type SkillFixItem } from "@/features/skill-batch/fix-prompt"

const stamp = (date: Date) =>
  `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`

/**
 * 详情弹窗里的「检测」页签（US-2026-106532）：平台 Foundation 报告 ＋ Build 本地判定的合成视图（R4）。
 * 工具栏（上次检测时间、结论、通过数、开始 / 重新检测、整单去修复）＋ 检测总分 ＋ 8 组检测项 ＋ 默认折叠的报告原文。
 * 未检过的技能先显示空态，工具栏按钮是「开始检测」，点后才有报告；检测失败时按未检测展示（R2：status ≠ done），只提示「检测服务暂时不可用」并给重试，不列检测项、不给去修复；
 * 未通过项可逐条「去修复」（R5：定位用平台 issue、做法先平台建议，缺失时用 Build 做法）；整单去修复与提交向导同机制。
 */
export function CheckTab(props: {
  /** 合成视图：目录全集 × 平台报告 issues ＋ Build 本地判定 */
  view: InspectionView
  /** 是否已经检查过；没检查过时先不展示报告 */
  checked: boolean
  /** 检测结论：与技能头部、批量选择步同一份（conclusionOf），页签不再自己按平台 passed 判 */
  state: InspectionScenario
  onChecked: () => void
  onFixPrompt: (brief: FixBrief) => void
  /** 工具栏整单「去修复」：带全部未通过项（含提示项）进修复会话；不传时按钮不显示 */
  onFixAll?: (items: SkillFixItem[]) => void
}) {
  const t = useT()
  const [checking, setChecking] = useState(false)
  const [rawOpen, setRawOpen] = useState(false)
  // 结果区（检测得分＋各组检测项）默认展开，收起后只剩得分与结论
  const [resultsOpen, setResultsOpen] = useState(true)
  const result = props.view.report.data
  const report = result.report
  const incomplete = result.status !== "done"
  const [checkedAt, setCheckedAt] = useState<string | null>(props.checked ? stamp(new Date(report.timestamp)) : null)
  const counts = props.view.counts
  // 全部通过时报告里没有问题项、分组为空，得分头也不用给折叠箭头
  const hasProblem = props.view.groups.length > 0

  // 整单去修复：带全部未通过项（阻断 + 提示），阻断归必修段、提示项单列成段，分层口径同 PRD §6
  const fixAllItems = () =>
    props.view.groups
      .flatMap((group) => group.items)
      .filter((item) => item.status === "fail" || item.status === "warn")
      .map((item) => fixItemOf(fixBriefOf(item)))
  const fixAll = () => {
    const items = fixAllItems()
    if (items.length === 0) return
    props.onFixAll?.(items)
  }
  // 有不通过项红边，只有提示项橙边（与行内级别标签、批量弹窗同色）
  const hasFail = () => props.view.groups.some((group) => group.items.some((item) => item.status === "fail"))
  const showFixAll = () => props.checked && props.state !== "incomplete" && !!props.onFixAll && fixAllItems().length > 0

  const recheck = async () => {
    setChecking(true)
    await sleep(1200)
    props.onChecked()
    setCheckedAt(stamp(new Date()))
    setChecking(false)
    // 检测失败不报「检测通过」：按未检测展示，只说服务不可用
    if (props.state === "incomplete") {
      showToast({ variant: "error", title: t("kcode.skillPreview.check.insp.incomplete") })
      return
    }
    showToast({ variant: props.state === "fail" ? "warning" : "success", title: t(props.state === "fail" ? "kcode.skillPreview.check.recheckHasFail" : "kcode.skillPreview.check.recheckPass") })
  }

  return (
    <div className="px-6 pb-4">
      <div className={cx("flex items-center justify-between gap-3", props.checked && "mb-4")}>
        <div className="flex items-center gap-2 min-w-0">
          {checkedAt && (
            <span className="text-[13px] leading-[20px] text-[var(--neutral-500)] truncate">{t("kcode.skillPreview.check.lastCheckedAt", { time: checkedAt })}</span>
          )}
          {props.checked && (
            <Tag type={props.state === "fail" ? "error" : props.state === "incomplete" ? "normal" : props.state === "passWarn" ? "warning" : "success"} className="shrink-0">
              {t(
                props.state === "fail"
                  ? "kcode.skillPreview.check.statusFail"
                  : props.state === "incomplete"
                    ? "kcode.skillPreview.check.statusIncomplete"
                    : props.state === "passWarn"
                      ? "kcode.skillPreview.check.statusPassWarn"
                      : "kcode.skillPreview.check.statusPass",
              )}
            </Tag>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {showFixAll() && (
            <BrandButton
              variant="auxiliary"
              size="normal"
              className={hasFail() ? "!border-[var(--danger-200)] !text-[var(--danger-600)]" : "!border-[var(--orange-200)] !text-[var(--orange-600)]"}
              onClick={fixAll}
            >
              {t("kcode.skillPreview.check.fixPrompt")}
            </BrandButton>
          )}
          {props.checked && (
            <BrandButton variant="secondary" size="normal" disabled={checking} onClick={() => void recheck()}>
              {checking ? (
                <span className="flex items-center gap-1">
                  <Icon name="loading" size="small" className="size-4 animate-spin" />
                  {t("kcode.skillPreview.check.rechecking")}
                </span>
              ) : (
                t("kcode.skillPreview.check.recheck")
              )}
            </BrandButton>
          )}
        </div>
      </div>

      {!props.checked ? (
        // 未检测态：「开始检测」内联在空态文案后面（主题蓝、可点击），不在工具栏孤立着
        <div className="flex flex-col items-center justify-center gap-2 py-10">
          {checking ? (
            <>
              <Icon name="loading" size="small" className="size-4 animate-spin text-[var(--primary-500)]" />
              <span className="text-[13px] text-[var(--neutral-500)]">{t("kcode.skillPreview.check.rechecking")}</span>
            </>
          ) : (
            <Empty
              description={
                <>
                  {t("kcode.skillPreview.check.empty")}
                  <button
                    type="button"
                    className="ml-1 border-none bg-transparent p-0 text-[var(--primary-600)] font-[500] cursor-pointer hover:text-[var(--primary-700)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
                    onClick={() => void recheck()}
                  >
                    {t("kcode.skillPreview.check.run")}
                  </button>
                </>
              }
            />
          )}
        </div>
      ) : incomplete ? (
        // R2 检测失败：按未检测展示，不展示报告，只给提示与重试（重试按钮复用工具栏的「重新检测」）
        <div className="rounded-[16px] border border-[var(--orange-200)] bg-[var(--orange-50)] px-5 py-3 flex items-center gap-2">
          <Icon name="info-fill" size="small" className="size-5 shrink-0 text-[var(--orange-600)]" />
          <span className="text-[14px] leading-[22px] text-[var(--gray-800)]">{t("kcode.skillPreview.check.insp.incomplete")}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="rounded-[16px] border border-[var(--neutral-130)] bg-[color-mix(in_srgb,var(--surface-raised-stronger-non-alpha)_60%,transparent)] overflow-hidden">
            <InspectionScore report={props.view.report} counts={props.view.counts} open={resultsOpen} collapsible={hasProblem} onToggle={() => setResultsOpen((v) => !v)} />
            {resultsOpen && hasProblem && (
              <div className="border-t border-[var(--border-search-base)]">
                <InspectionList groups={props.view.groups} onFixPrompt={props.onFixPrompt} />
              </div>
            )}
          </div>
          {/* 报告原文放最下面、默认折叠：排障与对账用，不是日常查看路径 */}
          <div className="rounded-[16px] border border-[var(--neutral-130)] bg-[color-mix(in_srgb,var(--surface-raised-stronger-non-alpha)_60%,transparent)] overflow-hidden">
            <button
              type="button"
              className="w-full flex items-center justify-between gap-2 px-5 py-3.5 border-none bg-transparent cursor-pointer text-left"
              aria-expanded={rawOpen}
              onClick={() => setRawOpen(!rawOpen)}
            >
              <span className="text-[15px] font-medium leading-none text-text-strong">{t("kcode.skillPreview.check.insp.rawTitle")}</span>
              <Icon
                name="arrow-down-12"
                size="small"
                className={cx("size-4 shrink-0 text-[var(--neutral-500)] transition-transform", rawOpen && "rotate-180")}
              />
            </button>
            {rawOpen && (
              <pre className="m-0 max-h-64 overflow-auto border-t border-[var(--border-search-base)] px-5 py-3 text-[12px] leading-[18px] font-mono text-[var(--neutral-600)] whitespace-pre-wrap break-all">
                {JSON.stringify(props.view.report, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
