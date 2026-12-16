import { useState } from "react"
import { Icon } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import { CheckIcon, WarningCircle } from "./CheckGroup"
import { itemLevelOf, fixBriefOf, type FixBrief, type InspectionGroup, type InspectionItem, type PlatformReport } from "@/mock/fixtures/inspection-report"

/** 界面只有两级：必检（目录 block，或动态级别本次为 P0）、提示（P1、P2 与未定级的 dynamic）。建议级不单列，P2 归提示；不显示 P0-P2 原值（R7） */
const levelKeyOf = (item: InspectionItem) =>
  itemLevelOf(item) === "block" ? "kcode.skillPreview.check.severity.block" : "kcode.skillPreview.check.severity.warn"

/** 不适用标记：灰色圆圈里一横，不参与通过 / 未通过计数 */
function NaMark(props: { className?: string }) {
  return <span className={cx("flex size-4 shrink-0 items-center justify-center rounded-full border border-[var(--neutral-300)] text-[10px] leading-none text-[var(--neutral-400)]", props.className)}>—</span>
}

/**
 * 检测页签的报告主体：8 组检测项（US-2026-106532 目录全集）。
 * 每条显示状态图标、名称、级别徽标（阻断 / 提示）与说明；来源不展示给用户（目录字段，界面不标）；
 * 未通过的展开「现象 / 位置 / 相关代码 / 建议」（R5：定位用平台 issue、做法先平台建议），并可逐条「去修复」。
 * 界面不显示 ruleId / 英文维度 / P0-P2 原值（R7）。
 */
export function InspectionList(props: {
  groups: InspectionGroup[]
  onFixPrompt?: (brief: FixBrief) => void
}) {
  // 只列未通过与不适用项：通过项不展示（分母不影响结论，且干扰注意力）；没有任何问题时整块不渲染
  const problemGroups = props.groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.status !== "ok") }))
    .filter((group) => group.items.length > 0)
  if (problemGroups.length === 0) return null
  return (
    <div className="flex flex-col">
      {problemGroups.map((group) => (
        <InspectionGroupCard key={group.id} group={group} onFixPrompt={props.onFixPrompt} />
      ))}
    </div>
  )
}

function InspectionGroupCard(props: { group: InspectionGroup; onFixPrompt?: (brief: FixBrief) => void }) {
  const t = useT()
  const { items } = props.group
  const [expanded, setExpanded] = useState(true)
  const [reasons, setReasons] = useState<Record<string, boolean>>({})

  return (
    <div className="overflow-hidden" data-check-has-fail="true">
      <button
        type="button"
        className="w-full flex items-center justify-between px-5 py-3.5 cursor-pointer border-none bg-transparent hover:bg-surface-base-hover transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex size-6 shrink-0 items-center justify-center rounded-[8px] bg-gradient-to-br from-[var(--purple-gray-100)] to-[var(--blue-100)]">
            <CheckIcon name="CheckItemIcon" className="size-4 text-[#3370FF]" />
          </div>
          <span className="text-14-medium leading-none text-text-strong truncate" title={props.group.label}>
            {props.group.label}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* 展开时条目都看得见，条数冗余；收起后只回答「这组还剩几条」，不再用红橙做三级编码 */}
          {!expanded && (
            <span className="flex items-center justify-center rounded-[12px] bg-[var(--neutral-100)] px-2 py-px text-[12px] leading-[22px] whitespace-nowrap text-[var(--neutral-500)]">
              {t("kcode.skillPreview.check.insp.groupProblemCount", { count: items.length })}
            </span>
          )}
          <Icon name="chevron-right-16" size="small" className="size-4 shrink-0 text-[var(--neutral-500)] transition-transform" style={{ transform: expanded ? "rotate(90deg)" : "rotate(0deg)" }} />
        </div>
      </button>
      {expanded && (
        <>
          <div className="mx-4 border-t border-[var(--border-search-base)]" />
          {items.map((item) => {
            const fail = item.status === "fail"
            const notApplicable = item.status === "na"
            const open = !!reasons[item.id]
            return (
              <div key={item.id} className="px-6 py-3.5 flex flex-col">
                <div className="flex items-center gap-3 justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.status === "ok" ? (
                      <CheckIcon name="CheckSuccessIcon" className="size-4 shrink-0" />
                    ) : notApplicable ? (
                      <NaMark />
                    ) : (
                      <WarningCircle className={cx("size-4 shrink-0", fail ? "text-[var(--danger-600)]" : "text-[var(--warning-600)]")} />
                    )}
                    <span className="ms-1 text-[14px] font-medium leading-[20px] truncate" title={item.name}>
                      {item.name}
                    </span>
                    <span className="shrink-0 rounded-[21px] border border-[var(--border-skill-severity)] bg-surface-skill-severity px-2 py-px text-[12px] leading-[18px] text-[var(--gray-blue-700)]">
                      {t(levelKeyOf(item))}
                    </span>
                  </div>
                  {(fail || item.status === "warn") && (
                    <div className="flex items-center gap-4 shrink-0">
                      <button
                        type="button"
                        className="border-none bg-transparent px-0 py-1 text-[14px] font-medium leading-[20px] text-[var(--primary-600)] cursor-pointer hover:text-[var(--primary-700)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
                        onClick={() => setReasons((prev) => ({ ...prev, [item.id]: !open }))}
                      >
                        {t("kcode.skillPreview.check.viewReason")}
                      </button>
                      {props.onFixPrompt && (
                        <button
                          type="button"
                          className="border-none bg-transparent px-0 py-1 text-[14px] font-medium leading-[20px] text-[var(--primary-600)] cursor-pointer hover:text-[var(--primary-700)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
                          onClick={() => {
                            props.onFixPrompt?.(fixBriefOf(item))
                          }}
                        >
                          {t("kcode.skillPreview.check.fixPrompt")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="pl-7 mt-1">
                  <div className="text-[12px] text-[var(--text-tile-desc)]">{item.desc}</div>
                </div>
                {notApplicable && item.msg && (
                  <div className="pl-7 mt-1 text-[12px] leading-[18px] text-[var(--neutral-500)]">
                    {t("kcode.skillPreview.check.insp.na")}：{item.msg}
                  </div>
                )}
                {open && (
                  <div
                    className={cx(
                      "mt-2 ml-7 rounded-[8px] px-3 py-2 flex flex-col gap-1.5 text-[13px] leading-[20px] break-words",
                      fail
                        ? "bg-[linear-gradient(146deg,rgba(255,41,59,0.08)_0%,rgba(255,41,59,0.02)_100%)] text-[var(--danger-600)]"
                        : "bg-[linear-gradient(146deg,rgba(255,109,55,0.08)_0%,rgba(255,109,55,0.02)_100%)] text-[var(--warning-600)]",
                    )}
                  >
                    {(item.msg ?? item.failMsg) && (
                      <div>
                        <span className="opacity-70">{t("kcode.skillPreview.check.insp.phenomenon")}：</span>
                        {item.msg ?? item.failMsg}
                      </div>
                    )}
                    {item.issue?.location && (
                      <div>
                        <span className="opacity-70">{t("kcode.skillPreview.check.insp.location")}：</span>
                        {item.issue.location}
                      </div>
                    )}
                    {item.issue?.sourceSnippet && (
                      <div className="flex flex-col gap-1">
                        <span className="opacity-70">{t("kcode.skillPreview.check.insp.snippet")}：</span>
                        <code className="font-mono text-[12px] leading-[18px] bg-black/5 rounded-[6px] px-2 py-1 break-all">{item.issue.sourceSnippet}</code>
                      </div>
                    )}
                    {(item.issue?.suggestion ?? item.fix) && (
                      <div>
                        <span className="opacity-70">{t("kcode.skillPreview.check.insp.suggestion")}：</span>
                        {item.issue?.suggestion ?? item.fix}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

/** 检测结果区头部：检测总分（平台 report.score / grade 原样展示，十维明细不展示）＋ 未通过项按级别拆分 ＋ 整块折叠开关；没有检查项可列时不做折叠 */
export function InspectionScore(props: { report: PlatformReport; counts: { fail: number; warn: number; blockFail: number }; open: boolean; onToggle: () => void; collapsible?: boolean }) {
  const t = useT()
  const report = props.report.data.report
  // 与列表标签同口径（itemLevelOf）：未通过项按级别拆「必检项 / 提示项」，不适用项不计
  const blockFail = props.counts.blockFail
  const warnFail = Math.max(0, props.counts.fail + props.counts.warn - blockFail)
  const inner = (
    <>
      <span className="flex items-center gap-3 min-w-0">
        <span className="text-[15px] font-medium leading-none text-text-strong">{t("kcode.skillPreview.check.insp.score")}</span>
        <span className="flex items-center gap-1.5 text-[13px] leading-none text-text-weak">
          {blockFail + warnFail === 0 ? (
            <span>{t("kcode.skillPreview.check.insp.noFail")}</span>
          ) : (
            <>
              <span>
                {t("kcode.skillPreview.check.insp.blockFail")}
                <span className="ml-1 font-medium text-[var(--danger-600)]">{blockFail}</span>
              </span>
              <span className="text-text-weaker">·</span>
              <span>
                {t("kcode.skillPreview.check.insp.warnFail")}
                <span className="ml-1 font-medium text-[var(--warning-600)]">{warnFail}</span>
              </span>
            </>
          )}
        </span>
      </span>
      <span className="flex items-center gap-2 shrink-0">
        <span className="rounded-[10px] bg-surface-skill-severity px-2 py-px text-[12px] leading-[20px] text-[var(--gray-blue-700)]">
          {t("kcode.skillPreview.check.insp.scoreBadge", { score: report.score, grade: report.grade })}
        </span>
        {props.collapsible !== false && (
          <Icon
            name="chevron-right-16"
            size="small"
            className="size-4 shrink-0 text-[var(--neutral-500)] transition-transform"
            style={{ transform: props.open ? "rotate(90deg)" : "rotate(0deg)" }}
          />
        )}
      </span>
    </>
  )
  if (props.collapsible === false) {
    return <div className="w-full flex items-center justify-between gap-3 px-5 py-3.5">{inner}</div>
  }
  return (
    <button
      type="button"
      aria-expanded={props.open}
      onClick={props.onToggle}
      className="w-full flex items-center justify-between gap-3 px-5 py-3.5 border-none bg-transparent cursor-pointer text-left hover:bg-surface-base-hover transition-colors"
    >
      {inner}
    </button>
  )
}
