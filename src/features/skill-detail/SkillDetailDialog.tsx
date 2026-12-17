import { useNavigate } from "react-router"
import { EvaluationTabLabel } from "@/features/evaluation/EvaluationTabLabel"
import { ObjectEvaluationReport } from "@/features/evaluation/ObjectEvaluationReport"
import { useMemo, useState } from "react"
import { BrandButton, Dialog, Icon, Markdown, SegmentedControl, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { useLocaleStore, useT } from "@/i18n"
import { useSync } from "@/stores/sync"
import type { Skill } from "@/mock/fixtures/dev"
import { skillDetailOf } from "@/mock/fixtures/skill-detail"
import { CheckTab } from "./CheckTab"
import { SkillHeader, securityFromRisk } from "./SkillHeader"
import { conclusionOf, type FixBrief } from "@/mock/fixtures/inspection-report"
import type { SkillFixItem } from "@/features/skill-batch/fix-prompt"
import { OverviewTab } from "./OverviewTab"
import { RelatedToolsTab } from "./RelatedToolsTab"

type DetailTab = "overview" | "preview" | "tools" | "check" | "evaluation"

/**
 * 技能详情弹窗：标题栏 + 技能头部（SkillHeader：名称 / 状态 / 元数据卡，右侧「编辑」）+ 页签（概述 / 预览 / 检测）。
 * 检测页签里点某条规则的「去修复」，会关掉弹窗并进修复会话（与提交向导的去修复同机制，见 SkillDevPage）。
 * 结构对齐原工程 pages/host-modal/skill-detail.tsx。
 */
export function SkillDetailDialog(props: { skill: Skill; initialTab?: DetailTab; onEdit: () => void; onSubmit?: () => void; onFix: (brief: FixBrief) => void; /** 检查不通过时工具栏整单「去修复」：带全部失败明细与提示项（fix-prompt 按 status 分层） */ onFixAll?: (items: SkillFixItem[]) => void }) {
  const t = useT()
  const dialog = useDialog()
  const navigate = useNavigate()
  const { skill } = props
  const detail = useMemo(() => skillDetailOf(skill), [skill])
  const projectName = useSync((s) => s.projects.find((x) => x.id === skill.projectId)?.name)
  const [tab, setTab] = useState<DetailTab>(props.initialTab ?? "overview")
  // 检测过的技能带着上一次的报告（平台报告 × Build 本地判定的合成视图），没检测过的显示「未检测」
  const locale = useLocaleStore((s) => s.locale)
  const conclusion = useMemo(() => conclusionOf(skill, locale, { scope: "check" }), [skill, locale])
  const [checked, setChecked] = useState(() => conclusion.state !== "none")
  const submitted = skill.enterpriseStatus !== "saved"
  const rejectionReason = skill.reason ? t("ui.tile.rejectionReason", { reason: skill.reason }) : ""

  return (
    <Dialog title={t("kcode.skillDev.detail.title")} fit className="w-[640px] !max-w-[94vw] !rounded-[24px] overflow-hidden shadow-[0px_6px_12px_rgba(0,0,0,0.08)]">
      <div className="relative flex flex-col max-h-[80vh] min-h-0">
        <div className="flex flex-col h-full min-h-0 overflow-hidden">
          {skill.entChanged && submitted && (
            <div
              className={cx(
                "mx-auto mb-4 w-[600px] min-h-[42px] rounded-[24px] pt-[4px] pb-[4px] pl-[12px] pr-[12px] flex items-center gap-[8px] border shrink-0",
                skill.enterpriseStatus === "rejected"
                  ? "bg-[var(--orange-50)] border-[var(--orange-200)]"
                  : "bg-[linear-gradient(to_right,rgba(77,137,255,0.03),rgba(77,137,255,0))] border-[rgba(77,137,255,0.08)]",
              )}
            >
              <Icon
                name="info-fill"
                size="small"
                className={cx("size-5 shrink-0", skill.enterpriseStatus === "rejected" ? "text-[var(--orange-600)]" : "text-[var(--primary-600)]")}
              />
              <span className="text-[16px] leading-[24px] text-[var(--gray-800)]">
                {t(`kcode.skillDev.changedTip.${skill.enterpriseStatus}`)}
                {skill.enterpriseStatus === "rejected" && rejectionReason}
              </span>
            </div>
          )}

          <SkillHeader
            skill={skill}
            detail={detail}
            security={securityFromRisk(checked ? conclusion.state : "none", t)}
            className="px-6 pb-4"
            actions={
              <>
                <BrandButton
                  variant="secondary"
                  size="normal"
                  onClick={() => {
                    dialog.close()
                    props.onEdit()
                  }}
                >
                  {t("kcode.skillDev.action.edit")}
                </BrandButton>
                {props.onSubmit && (
                  <BrandButton
                    variant="primary"
                    size="normal"
                    icon="submit-upload"
                    onClick={() => {
                      dialog.close()
                      props.onSubmit!()
                    }}
                  >
                    {t("kcode.skillPreview.action.submit")}
                  </BrandButton>
                )}
              </>
            }
          />

          <div
            className="light-segmented flex items-center px-6 pb-3 shrink-0"
          >
            <SegmentedControl layout="scroll"
              value={tab}
              onChange={value => setTab(value as DetailTab)}
              items={[
                { value: "overview", label: t("kcode.skillPreview.tab.overview") },
                { value: "preview", label: t("kcode.skillPreview.tab.preview") },
                ...(detail.tools.length > 0 ? [{ value: "tools", label: t("kcode.skillPreview.tab.tools") }] : []),
                { value: "check", label: t("kcode.skillPreview.tab.check") },
                { value: "evaluation", label: <EvaluationTabLabel /> },
              ]}
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
            {tab === "evaluation" && <ObjectEvaluationReport objectId={`skill:${skill.id}`} open={url => { dialog.close(); navigate(url) }} />}
            {tab === "overview" && <OverviewTab skill={skill} detail={detail} />}
            {tab === "preview" && (
              <div className="flex-1 px-6 pb-4 select-text">
                <Markdown text={detail.content.replace(/^---\n[\s\S]*?\n---\n/, "")} className="skill-detail-markdown leading-relaxed" />
              </div>
            )}
            {tab === "tools" && <RelatedToolsTab tools={detail.tools} projectName={projectName} />}
            {tab === "check" && (
              <CheckTab
                view={conclusion.view}
                state={conclusion.state}
                checked={checked}
                onChecked={() => setChecked(true)}
                onFixPrompt={(brief) => {
                  dialog.close()
                  props.onFix(brief)
                }}
                onFixAll={(items) => {
                  dialog.close()
                  props.onFixAll?.(items)
                }}
              />
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
