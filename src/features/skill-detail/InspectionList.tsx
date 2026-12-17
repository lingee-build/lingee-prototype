import { useState } from "react"
import { Icon } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import { CheckIcon, WarningCircle } from "./CheckGroup"
import { itemLevelOf, fixBriefOf, type FixBrief, type InspectionGroup, type InspectionItem, type PlatformReport } from "@/mock/fixtures/inspection-report"

/** 界面只有两级：必检（报告 P0）、提示（P1、P2）；不显示 P0-P2 原值（R7） */
const levelKeyOf = (item: InspectionItem) =>
  itemLevelOf(item) === "block" ? "kcode.skillPreview.check.severity.block" : "kcode.skillPreview.check.severity.warn"

/** 报告没给该字段时的占位 */
const EMPTY = "—"

/**
 * 检测页签的报告主体：报告 issues 按维度分组，只列有问题的那几条。
 * 名称、级别、建议常显，点「查看原因」展开现象、位置、相关代码（三项恒显示，报告没给的写「—」）；全部取报告 issue。
 * 每条另有「去修复」，条目与修复指令的字段同源（R5）。
 * 界面不显示 ruleId / 英文维度 / P0-P2 原值（R7）。
 */
export function InspectionList(props: {
  groups: InspectionGroup[]
  onFixPrompt?: (brief: FixBrief) => void
}) {
  // 分组里只有报告报出的问题项；没有问题时整块不渲染
  if (props.groups.length === 0) return null
  return (
    <div className="flex flex-col">
      {props.groups.map((group) => (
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
            const open = !!reasons[item.id]
            return (
              <div key={item.id} className="px-6 py-3.5 flex flex-col">
                <div className="flex items-center gap-3 justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <WarningCircle className={cx("size-4 shrink-0", fail ? "text-[var(--danger-600)]" : "text-[var(--warning-600)]")} />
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
                {item.issue?.suggestion && (
                  <div className="pl-7 mt-1 text-[12px] leading-[18px] text-[var(--text-tile-desc)]">{item.issue.suggestion}</div>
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
                    {/* 三项恒显示：报告没给的写「—」，不用本地数据补 */}
                    <div>
                      <span className="opacity-70">{t("kcode.skillPreview.check.insp.phenomenon")}：</span>
                      {item.msg || EMPTY}
                    </div>
                    <div>
                      <span className="opacity-70">{t("kcode.skillPreview.check.insp.location")}：</span>
                      {item.issue?.location || EMPTY}
                    </div>
                    {/* 有代码时标签单独一行、代码块跟在下面；没有代码就与标签同行写「—」 */}
                    {item.issue?.sourceSnippet ? (
                      <div className="flex flex-col gap-1">
                        <span className="opacity-70">{t("kcode.skillPreview.check.insp.snippet")}：</span>
                        <code className="font-mono text-[12px] leading-[18px] bg-black/5 rounded-[6px] px-2 py-1 break-all">{item.issue.sourceSnippet}</code>
                      </div>
                    ) : (
                      <div>
                        <span className="opacity-70">{t("kcode.skillPreview.check.insp.snippet")}：</span>
                        {EMPTY}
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

/** 检测结果区头部：结论行（未通过项按级别拆分，不展示分数与评级）＋ 整块折叠开关；没有检查项可列时不做折叠 */
export function InspectionScore(props: { report: PlatformReport; counts: { fail: number; warn: number; blockFail: number }; open: boolean; onToggle: () => void; collapsible?: boolean }) {
  const t = useT()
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
