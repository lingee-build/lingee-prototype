import { guardArtifactConfig } from "@/features/artifact-config/config-state"
import { usePanel } from "@/stores/panel"
import { useParams } from "react-router"
import { evaluationRepairTarget } from "@/services/evaluation-repair"
import { EvaluationTabLabel } from "@/features/evaluation/EvaluationTabLabel"
import { ObjectEvaluationReport } from "@/features/evaluation/ObjectEvaluationReport"
import { useEffect, useMemo, useState, type CSSProperties } from "react"
import { useQuery } from "@tanstack/react-query"
import { BrandButton, ConfirmDialog, DropdownMenu, Icon, IconButton, Markdown, SegmentedControl, showToast, useDialog } from "@/ui"
import { useLocaleStore, useT } from "@/i18n"
import { useSync } from "@/stores/sync"
import type { Skill } from "@/mock/fixtures/dev"
import { skillDetailOf } from "@/mock/fixtures/skill-detail"
import { sleep } from "@/mock/latency"
import { consoleScopeService, skillService } from "@/services"
import { isFirstSubmission } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { testBlockOf, useEnvScenario } from "@/features/env-source/env-scenario"
import { SkillHeader, securityFromRisk } from "@/features/skill-detail/SkillHeader"
import { useStartSession } from "@/features/dev-page/use-start-session"
import { BatchDialog } from "@/features/skill-batch/BatchDialog"
import { CheckTab } from "@/features/skill-detail/CheckTab"
import { OverviewTab } from "@/features/skill-detail/OverviewTab"
import { RelatedToolsTab } from "@/features/skill-detail/RelatedToolsTab"
import { useStartFixSessions } from "@/features/dev-page/use-fix-sessions"
import { fixItemOf } from "@/features/skill-batch/fix-prompt"
import { conclusionOf } from "@/mock/fixtures/inspection-report"
import { CloudTestDialog } from "@/features/cloud-test/CloudTestDialog"

type Tab = "overview" | "preview" | "tools" | "check" | "evaluation"

const FADE = "linear-gradient(to bottom, transparent 0, black 24px, black 100%)"
const Spinner = () => (
  <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 1s linear infinite" }} />
)

/**
 * 技能产物抽屉：点会话里的技能卡片、或从技能开发页点「编辑」时打开。头部与技能详情弹窗共用 SkillHeader：
 * - 标题行：「技能产物」；右侧「撤回」（审核中才有）/「测试 ▾」（本地测试、云端测试）/「提交」
 * - 技能头部：图标 + 名称 + 企业状态标签 + 云标记 + 副标题，下方四格元数据卡（开发者 / 检测结论 / 更新时间 / 版本）
 * - 页签：概述 / 预览（SKILL.md）/ 关联工具 / 检测（与技能详情弹窗同一份：结论 + 得分 + 未通过项 + 报告原文）/ 评测
 * working：会话里模型还在输出时按钮不可用。
 */
export function SkillDrawer(props: { id: string; working: boolean }) {
  const t = useT()
  const dialog = useDialog()
  const locale = useLocaleStore((s) => s.locale)
  const startSession = useStartSession()
  const { sessionId: repairSessionId } = useParams()
  const repairTarget = repairSessionId ? evaluationRepairTarget(repairSessionId) : undefined
  const [tab, setTab] = useState<Tab>(() => repairTarget?.objectType === "skill" && repairTarget.objectId === props.id ? "evaluation" : "overview")
  const reportRequest = usePanel(s => s.evaluationReport)
  useEffect(() => {
    if (reportRequest?.objectId === `skill:${props.id}`) setTab("evaluation")
  }, [reportRequest, props.id])
  const [busy, setBusy] = useState<"test" | "withdraw">()
  const query = useQuery({ queryKey: ["skill", props.id, props.working], queryFn: () => skillService.get(props.id), staleTime: 0, placeholderData: (prev) => prev })
  const skill = query.data
  const detail = useMemo(() => (skill ? skillDetailOf(skill) : undefined), [skill])
  const projectName = useSync((s) => s.projects.find((x) => x.id === skill?.projectId)?.name)
  const conclusion = useMemo(() => (skill ? conclusionOf(skill, locale, { scope: "check" }) : null), [skill, locale])
  const startFixSessions = useStartFixSessions()
  // 未检测过时是空态，点过「开始检测」后按已检测展示；其余情况与技能详情弹窗同源（conclusionOf）
  const [rechecked, setRechecked] = useState(false)
  const checked = rechecked || (conclusion?.state ?? "none") !== "none"
  if (!skill || !detail) return null
  const locked = props.working || !!busy

  const patch = (change: Partial<Skill>) => skillService.patch(skill.id, change).then(() => query.refetch())

  /** 测试环境门禁（US-2026-043955 功能点 4）：无测试环境 / 无身份 / 凭据过期时本地与云端测试统一拦截 */
  const guardTestEnv = (): boolean => {
    const block = testBlockOf(useEnvScenario.getState())
    if (block) showToast({ variant: "error", title: block })
    return !!block
  }
  /** 云端测试：卡片、抽屉共用检测与全量上传流程 */
  const cloudTest = () => {
    if (guardArtifactConfig("skill", skill.id)) return
    if (guardTestEnv()) return
    setTab("check")
    dialog.show(() => <CloudTestDialog target={{ kind: "skill", skill }} />, undefined, { closeOnOverlayClick: false })
  }
  /** 提交：走和技能开发页同一个向导（发布范围 → 检查 → 提交，资源存在性在提交时以 Console 实时结果检查），跳过选择技能那一步 */
  const submit = () => {
    if (guardArtifactConfig("skill", skill.id)) return
    setTab("check")
    dialog.show(
      () => (
        <BatchDialog
          mode="submit"
          route="enterprise"
          skills={[skill]}
          skipSelect
          onSubmitted={(_, __, scopes) => {
            const scope = scopes?.[skill.name]
            if (scope && isFirstSubmission(skill)) void consoleScopeService.submitFirst(skill.name, scope)
            void patch({ enterpriseStatus: "submitted", entChanged: false, reason: undefined })
          }}
          onGoFix={() => setTab("check")}
        />
      ),
      undefined,
      { closeOnOverlayClick: false },
    )
  }
  const withdraw = () =>
    dialog.show(() => (
      <ConfirmDialog
        title={t("kcode.skillPreview.withdraw.confirmTitle")}
        description={t("kcode.skillPreview.withdraw.confirmContent", { name: skill.displayName })}
        cancelText={t("kcode.skillDev.action.cancel")}
        confirmText={t("kcode.skillPreview.withdraw.confirmBtn")}
        onConfirm={async () => {
          setBusy("withdraw")
          await sleep(700)
          await patch({ enterpriseStatus: "withdrawn", entChanged: false })
          setBusy(undefined)
        }}
      />
    ))

  return (
    <div className="flex h-full flex-col">
      <div className="pt-3 pb-3 text-[16px] font-[600] leading-[24px] text-text-strong flex items-center justify-between px-6 shrink-0 gap-3">
        <div className="flex-1 flex items-center gap-3 min-w-0">
          <span className="text-[20px] min-w-0 truncate" title={t("kcode.skillPreview.title")}>
            {t("kcode.skillPreview.title")}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {skill.enterpriseStatus === "submitted" && (
            <BrandButton variant="secondary" size="normal" icon={busy === "withdraw" ? undefined : "undo"} disabled={locked} onClick={withdraw}>
              {busy === "withdraw" && <Spinner />}
              {t("kcode.skillPreview.action.withdraw")}
            </BrandButton>
          )}
          <DropdownMenu gutter={4} placement="bottom-end">
            <DropdownMenu.Trigger disabled={locked} data-component="brand-button" data-variant="secondary" data-size="normal">
              {busy === "test" ? <Spinner /> : <Icon name="test-flask" size="small" />}
              {t("kcode.skillPreview.action.testDropdown")}
              <Icon name="chevron-down-16" size="small" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="test-dropdown-menu">
                <DropdownMenu.Item className="flex items-center gap-2 cursor-pointer" onSelect={() => { if (guardArtifactConfig("skill", skill.id)) return; if (guardTestEnv()) return; startSession(`/${skill.name} `, skill.projectId, { objectId: `skill:${skill.id}`, name: skill.displayName }) }}>
                  <Icon name="monitor" size="small" />
                  <DropdownMenu.ItemLabel>{t("kcode.skillPreview.action.localTest")}</DropdownMenu.ItemLabel>
                </DropdownMenu.Item>
                <DropdownMenu.Item className="flex items-center gap-2 cursor-pointer" onSelect={() => void cloudTest()}>
                  <Icon name="cloud-test" size="small" />
                  <DropdownMenu.ItemLabel>{t("kcode.skillPreview.action.test")}</DropdownMenu.ItemLabel>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu>
          <BrandButton variant="primary" size="normal" icon="submit-upload" disabled={locked} onClick={submit}>
            {t("kcode.skillPreview.action.submit")}
          </BrandButton>
        </div>
      </div>

      <SkillHeader skill={skill} detail={detail} security={securityFromRisk(conclusion?.state ?? "none", t)} className="px-6 pb-4" />

      <div
        className="light-segmented flex items-center px-6 h-10 shrink-0"
      >
        <SegmentedControl layout="scroll"
          value={tab}
          onChange={(value) => setTab(value as Tab)}
          items={[
            { value: "overview", label: t("kcode.skillPreview.tab.overview") },
            { value: "preview", label: t("kcode.skillPreview.tab.preview") },
            ...(detail.tools.length > 0 ? [{ value: "tools", label: t("kcode.skillPreview.tab.tools") }] : []),
            { value: "check", label: t("kcode.skillPreview.tab.check") },
            { value: "evaluation", label: <EvaluationTabLabel /> },
          ]}
        />
        <IconButton icon="refresh" variant="ghost" iconSize="small" className="ml-auto h-7 w-7" title={t("session.files.refresh")} onClick={() => void query.refetch()} />
      </div>

      <div className={`flex-1 min-h-0 overflow-y-auto no-scrollbar ${tab === "evaluation" ? "" : "py-6"}`} style={tab === "evaluation" ? undefined : { maskImage: FADE, WebkitMaskImage: FADE }}>
        {tab === "evaluation" && <ObjectEvaluationReport objectId={`skill:${skill.id}`} />}
        {tab === "overview" && <OverviewTab skill={skill} detail={detail} />}
        {tab === "preview" && (
          <div className="px-6 select-text">
            <Markdown text={detail.content.replace(/^---\n[\s\S]*?\n---\n/, "")} className="skill-detail-markdown leading-relaxed" />
          </div>
        )}
        {tab === "tools" && <RelatedToolsTab tools={detail.tools} projectName={projectName} />}
        {tab === "check" && conclusion && (
          <CheckTab
            view={conclusion.view}
            state={conclusion.state}
            checked={checked}
            onChecked={() => setRechecked(true)}
            onFixPrompt={(brief) => void startFixSessions([{ skill, items: [fixItemOf(brief)] }])}
            onFixAll={(items) => void startFixSessions([{ skill, items }])}
          />
        )}
      </div>
    </div>
  )
}
