import { evaluationErrorText } from "@/services/evaluation-text"
import { Tooltip as HelpTooltip, Dialog as PanelDialog } from "radix-ui"
import {evaluationCaseExportFilename,evaluationDuration} from "@/vendor/build-evaluation/presentation"
import { prepareEvaluationReportPackage } from "@/services/evaluation-report-package"
import { EvaluationActionWithHelp } from "./EvaluationActionWithHelp"
import { EvaluationReportDownload } from "./EvaluationReportDownload"
import { removeEvaluationReport } from "@/services/evaluation-reports"
import type { EvaluationParameters } from "@/services/evaluation-placeholders"
import { caseContentKey } from "@/services/evaluation"
import { demoScenarioCases, demoSlowCase } from "@/services/evaluation-demo-scenarios"
import { reportGradeStyle } from "@/vendor/build-evaluation/report-grade-style"
import { reviewCases, reviewPrompt } from '@/mock/evaluation/review'
import { badgeSubState, startRunBatch, simulateAwaitingContinue, simulateModelOutage, continueRun, recheckRun, caseConclusion, unchangedRetryReasons, conclusionCounts, conclusionScopes, conclusionScopeDetails, runPhase, runPhaseLabels, runSubState, abortReason, occupiesSlot, runActiveDuration } from '@/services/evaluation'
import { DownloadReportDialog, ContinueUnavailableDialog, ScoringStandardLink } from './EvaluationSimplifyDialogs'
import { qualityOf, qualitySummary } from "@/services/evaluation-quality"
import { db } from "@/mock/db"
import type { Message } from "@/mock/types"
import type { PromptDraft } from "@/features/prompt-input/PromptInput"
import { createEditSession } from "@/features/dev-page/use-edit-session"
import { usePrompt } from "@/stores/prompt"
import { formatEvaluationTime as runTitle } from "./format-time"
import { EvaluationSplitter, useEvaluationSplit } from "./EvaluationSplitter"
import { sessionService } from "@/services/session"
import { saveEvaluationConversation, useEvaluationConversations } from "@/services/evaluation-conversations"
import { SessionToggleButton } from "@/features/side-panel/SessionToggleButton"
import { DatePicker } from "@/ui/date-picker/DatePicker"
import { basicEvaluationSample, completeEvaluationSample } from "@/services/evaluation-samples"
import { runPoints, pointsComplete, pointsText, refreshRunPoints, resumeRunPoints, updateAutomaticPoints } from "@/services/evaluation-points"
import { devStore } from "@/mock/dev-store"
import { evaluationRepairObject, repairableResults, repairDisabledReason, repairPrompt, registerEvaluationRepair, findRepairSession, useEvaluationRepairs } from "@/services/evaluation-repair"
import { EvaluationSelect } from "./EvaluationSelect"
import { EvaluationRetestComparison } from "./EvaluationRetestComparison"
import { RunEvaluationDialog } from "./RunEvaluationDialog"
import { ImportCases } from "./ImportCases"
import { resolveRerunModels, defaultJudgingModelId, evaluationExecutionDefault, evaluationModelText, initialEvaluationModelIds, type EvalModelIds, type EvalRunModels } from "@/services/evaluation-models"
import { useBlocker, useSearchParams, useNavigate, createSearchParams, type SetURLSearchParams } from "react-router"
import { EvaluationChat } from "./EvaluationChat"
import { ControlledConfirmDialog } from "@/ui/dialog/ConfirmDialog"
import { useSync } from "@/stores/sync"
import { CaseDetail } from "./CaseDetail"
import { CaseEditor } from "./CaseEditor"

import { useEvaluationClock } from "./EvaluationDuration"
import { ReportProgress } from "./ReportProgress"
import { ReportPreview } from "./ReportPreview"
import { buildReportData, buildReportDocument } from "./report-document"
import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from "react"
import { ConclusionScopeTip, InfoTip } from "./InfoTip"
import { MessageTimeline } from "@/pages/session/timeline/MessageTimeline"
import { hydrateExecutionSession } from "@/services/evaluation-execution-session"
import { Empty, SegmentedControl, Button, IconButton, ConfirmDialog, Tooltip, DropdownMenu, Icon, useDialog } from "@/ui"
import { useT } from "@/i18n"
import {
  turnsOf,
  runCases, snapshotRunCases, caseVersionLabel,
  unsuccessfulRunResults,
  currentEvaluationEnvironment,
  environmentLabel,
  type EvalEnvironment,
  executionLabel,
  verdictLabel,
  resultIssueSummary,
  useEvaluation,
  saveCases,
  startRun,
  requestCancelRun,
  cancelRun,
  finishedCaseCount,
  type EvalCase,
  type EvalRun,
  type Source,
  type Outcome,
} from "@/services/evaluation"
import "./evaluation.css"
import "@/vendor/build-evaluation/evaluation.css"
import "./build-fidelity.css"

export function EvaluationLabel() {
  const t = useT()
  return (
    <span>
      {t("proto.eval.title")}
      <span className="eval-beta">Beta</span>
    </span>
  )
}
/** 导出文件名使用无非法字符的时间编码。 */
function runFileTime(time: number) {
  const value = new Date(time)
  const pad = (part: number, width = 2) => String(part).padStart(width, "0")
  return `${pad(value.getFullYear(), 4)}${pad(value.getMonth() + 1)}${pad(value.getDate())}-${pad(value.getHours())}${pad(value.getMinutes())}${pad(value.getSeconds())}-${pad(value.getMilliseconds(), 3)}`
}
/** 不可用的操作：按钮保留、置灰，悬浮或聚焦时说明原因。 */
function Unavailable({ reason, container, children }: { reason?: string; container?: HTMLElement | null; children: ReactNode }) {
  if (!reason) return <>{children}</>
  return <HelpTooltip.Root delayDuration={150}>
    <HelpTooltip.Trigger asChild><span className="eval-unavailable" tabIndex={0}>{children}</span></HelpTooltip.Trigger>
    <HelpTooltip.Portal container={container ?? undefined}><HelpTooltip.Content className="eval-action-help" side="top" sideOffset={6} collisionPadding={8}>{reason}</HelpTooltip.Content></HelpTooltip.Portal>
  </HelpTooltip.Root>
}
/** 报告状态徽章：「主状态 · 子状态」写在同一个徽章里，颜色跟主状态。 */
export function PhaseBadge({ phase, sub }: { phase: ReturnType<typeof runPhase>; sub?: string }) {
  return <span className="eval-phase-badge" data-phase={phase}>{runPhaseLabels[phase]}{sub && <span className="eval-phase-badge-sub"> · {sub}</span>}</span>
}
/** 原型的 SaaS 连接器清单，与运行评测弹窗一致。 */
const prototypeConnectors = (objectId: string) => ["skill:query-sales-order", "skill:sale-order-management-eval-demo"].includes(objectId) ? ["sit_test", "xkmcp_test"] : []
const evaluationDrafts = new Map<string, PromptDraft>()
const sources: Source[] = ["none", "tenant", "thirdParty", "personal"]
export function EvaluationPanel({ objectId, name, heading, onEnvironmentChange, embedded }: { embedded?: { initialRunId?: string; repairSessionId?: string }; objectId: string; name: string; heading?: ReactNode; onEnvironmentChange?: (environment: EvalEnvironment | undefined) => void }) {
  const split = useEvaluationSplit()
  const panelRef = useRef<HTMLElement>(null)
  const reportSurface = useRef<HTMLDivElement>(null)
  const downloadRequest = useRef(0)
  const [preparingDownload,setPreparingDownload] = useState(false)
  useEffect(() => () => { downloadRequest.current++ }, [objectId])
  async function previewReportZip(run: EvalRun) {
    if (preparingDownload) return
    const request = ++downloadRequest.current
    const href = window.location.href
    const snapshot = structuredClone(run)
    const archivedAt = reportArchive[run.id]?.savedAt
    setPreparingDownload(true)
    try {
      if (document.fullscreenElement === reportSurface.current) await document.exitFullscreen()
      const contents = await prepareEvaluationReportPackage(snapshot,archivedAt ?? Date.now())
      if (request !== downloadRequest.current || window.location.href !== href) return
      dialog.show(() => <EvaluationReportDownload run={snapshot} archivedAt={archivedAt} contents={contents} close={dialog.close} />)
    } catch { if (request === downloadRequest.current) setNotice("下载失败，请重新打开下载预览。") }
    finally { if (request === downloadRequest.current) setPreparingDownload(false) }
  }
  const [reportArchive, setReportArchive] = useState<Record<string, { savedAt: number; objectId: string; run: EvalRun; phase?: string }>>(() => { try { return JSON.parse(localStorage.getItem("lingee.eval-archives.v1") || "{}") } catch { return {} } })
  const [exportingCases,setExportingCases] = useState(false)
  const [reportDeleteError,setReportDeleteError] = useState<{runId:string;message:string}>()
  const [fullscreen, setFullscreen] = useState(false)
  const [expandedRetest, setExpandedRetest] = useState<string>()
  useEffect(()=>{ const update=()=>setFullscreen(!!reportSurface.current && document.fullscreenElement === reportSurface.current); document.addEventListener("fullscreenchange",update);return()=>document.removeEventListener("fullscreenchange",update) },[])
  const chatDrafts = useRef(evaluationDrafts)
  const navigate = useNavigate()
  const [openingRepair, setOpeningRepair] = useState(false)
  const repairOpening = useRef(false)
  useEvaluationRepairs(s => s.items) // 关联新修复会话后，列表与详情同步更新入口文案。
  async function repair(run: EvalRun, resultId?: string) {
    const target = evaluationRepairObject(objectId)
    if (!target || repairOpening.current || repairDisabledReason(objectId, run, true, resultId)) return
    repairOpening.current = true
    setOpeningRepair(true)
    try {
      const draft = repairPrompt(objectId, run, resultId)
      const existing = findRepairSession(objectId, run)
      const scopeChanged = !!existing && (existing.target?.runId !== run.id || (existing.target && "resultId" in existing.target ? existing.target.resultId : undefined) !== resultId)
      if (embedded?.repairSessionId && existing?.session.id === embedded.repairSessionId) {
        if (useSync.getState().sessions.find(s => s.id === existing.session.id)?.status === "running") { setNotice("请先完成或停止当前修复分析。"); return }
        if (scopeChanged) {
          registerEvaluationRepair(existing.session, draft, { objectType: target.objectType, objectId: target.objectId, runId: run.id, resultId })
          sessionService.prompt(existing.session.id, draft, useSync.getState().apply, usePrompt.getState().modelId)
        } else {
          document.querySelector<HTMLElement>('[data-component="prompt-input"][role="textbox"]')?.focus()
        }
        return
      }
      if (existing && useSync.getState().sessions.find(s => s.id === existing.session.id)?.status === "running" && scopeChanged) { setNotice("修复会话仍在处理上一轮，请先完成或停止后继续。"); return }
      const session = existing?.session || await createEditSession({ title: `修复 ${name} · ${run.code || run.id} · ${runTitle(run.started)}`, draft: "", projectId: target.projectId, target: target.editTarget, requireProject: true })
      if (!session) { setNotice("对象所属项目不可用，无法打开开发对话"); return }
      const needsAnalysis = !existing || scopeChanged
      registerEvaluationRepair(session, draft, { objectType: target.objectType, objectId: target.objectId, runId: run.id, resultId })
      useSync.getState().apply({ type: "session.updated", session })
      if (!existing) useSync.setState(s => ({ messages: { ...s.messages, [session.id]: [] } }))
      const back = new URLSearchParams({ view: "report", run: run.id })
      if (resultId) back.set("focusCase",resultId)
      if (conversationId) back.set("conversation", conversationId)
      const returnTo = `/dev/${target.objectType}/${encodeURIComponent(target.objectId)}/evaluation?${back}`
      const query = new URLSearchParams({ [target.objectType === "skill" ? "kdskill" : "agent"]: target.objectId, returnTo })
      navigate(`/p/${session.projectId}/session/${session.id}?${query}`)
      if (needsAnalysis) sessionService.prompt(session.id, draft, useSync.getState().apply, usePrompt.getState().modelId)
    } catch (error) { setNotice(evaluationErrorText(error, "打开开发会话失败，请稍后重试。")) }
    finally { repairOpening.current = false; setOpeningRepair(false) }
  }
  const startingRun = useRef(false)
  const t = useT()
  const state = useEvaluation()
  const dialog = useDialog()
  const [panelDialogEntry, setPanelDialogEntry] = useState<{ id: number; render: () => ReactNode }>()
  /** 评测区的弹窗：报告全屏时挂到全屏区域里，否则挂到页面上。 */
  const panelDialogTrigger = useRef<HTMLElement | null>(null)
  /** 关闭后焦点回到打开弹窗的按钮；按钮已不在页面上时不处理。 */
  const panelDialog = {
    show: (render: () => ReactNode) => { if (!panelDialogEntry) panelDialogTrigger.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null; setPanelDialogEntry({ id: Date.now() + Math.random(), render }) },
    close: () => { setPanelDialogEntry(undefined); const trigger = panelDialogTrigger.current; panelDialogTrigger.current = null; if (trigger) window.setTimeout(() => { if (trigger.isConnected) trigger.focus() }, 0) },
  }
  const overlayContainer = fullscreen ? reportSurface.current : undefined
  const currentCases = state.cases[objectId] || []
  const liveRuns = state.runs[objectId] || []
  const runs = [...liveRuns, ...Object.values(reportArchive).filter(item => item.objectId === objectId).map(item => item.run).filter(run => !liveRuns.some(live => live.id === run.id))].sort((a,b) => b.started-a.started)
  const baseline = useMemo(() => {
    const previous = new Map<string, EvalCase>()
    for (const run of state.runs[objectId] ?? [])
      for (const item of runCases(run)) if (!previous.has(item.id)) previous.set(item.id, item)
    return previous
  }, [objectId, state.runs])
  const [routeParams, setRouteParams] = useSearchParams()
  const [localParams, setLocalParams] = useState(() => new URLSearchParams(embedded?.initialRunId ? { run: embedded.initialRunId, view: "report" } : { tab: "reports" }))
  const searchParams = embedded ? localParams : routeParams
  const showDemoTools = routeParams.get("demo") === "1"
  const setSearchParams: SetURLSearchParams = embedded ? (next) => setLocalParams(previous => createSearchParams(typeof next === "function" ? next(previous) : next)) : setRouteParams
  const versionId = searchParams.get("caseRun") || searchParams.get("version")
  const historicalRun = runs.find(r => r.id === versionId)
  const historical = !!versionId
  const cases = historicalRun ? runCases(historicalRun) : historical ? [] : currentCases
  const [chatPreference, setChatPreference] = useState<boolean>()
  const requestedConversationId = searchParams.get("conversation") || undefined
  const conversations = useEvaluationConversations(s => s.items)
  const restoredConversation = Object.values(conversations).filter(c => c.objectId === objectId).sort((a, b) => (b.lastVisited || b.session.time.updated) - (a.lastVisited || a.session.time.updated))[0]
  const conversationRecord = requestedConversationId ? conversations[requestedConversationId] : restoredConversation
  const conversationId = conversationRecord?.objectId === objectId ? conversationRecord.session.id : undefined
  useEffect(() => {
    if (!conversationId || embedded) return
    const record = useEvaluationConversations.getState().items[conversationId]
    if (record) useEvaluationConversations.getState().put({ ...record, lastVisited: Date.now() })
    // 会话归属已从对象恢复，避免在此覆盖运行详情导航。
  }, [conversationId])
  async function newConversation() {
    if (unsaved) { setNotice("请先保存或取消右侧编辑。"); return }
    const target = evaluationRepairObject(objectId)
    if (!target) return
    const session = await sessionService.create(target.projectId, `评测 ${name}`)
    saveEvaluationConversation({ session, objectId, objectName: name, messages: [], request: "", rule: "", files: [], drafts: [], adopted: {}, lastVisited: Date.now() })
    useSync.getState().apply({ type: "session.updated", session })
    setConversation(session.id)
    setNotice("已开启新评测会话，原会话草稿、用例和报告均已保留。", true)
  }
  function setConversation(id?: string) {
    if (id && !conversationId) {
      const initial = chatDrafts.current.get(`${objectId}:initial`)
      if (initial) chatDrafts.current.set(`${objectId}:${id}`, initial)
    }
    setSearchParams(previous => { const next = new URLSearchParams(previous); if (id) next.set("conversation", id); else next.delete("conversation"); return next }, { replace: true })
  }
  /** focusResult：从报告里某条用例进入时记下，返回报告详情时定位并展开这条用例。 */
  function viewRunCases(id: string, origin: "list" | "report" | "run", focusResult?: string) {
    setCaseSearch(""); setCasePage(1); setSelected([])
    const next = new URLSearchParams(searchParams)
    for (const key of ["run", "case", "view", "version", "scopeRun", "caseRun", "caseFrom", "retestReturn", "focusCase", "focusSession", "execSession"]) next.delete(key)
    next.set("tab", "reports"); next.set("caseRun", id); next.set("caseFrom", origin)
    if (focusResult) next.set("focusCase", focusResult)
    setSearchParams(next)
  }
  const runId = searchParams.get("run") || undefined
  const resultId = searchParams.get("case") || undefined
  const reportRequested = searchParams.get("view") === "report"
  const section = historical || runId || resultId || reportRequested || ["runs", "reports"].includes(searchParams.get("tab") || "") ? "runs" : "cases"
  useEffect(() => {
    if (!conversationId || embedded) return
    const record = useEvaluationConversations.getState().items[conversationId]
    const query = searchParams.toString()
    if (record && record.lastView !== query) useEvaluationConversations.getState().put({ ...record, lastView: query })
  }, [conversationId, searchParams.toString()])
  const draftKey = `${objectId}:${conversationId || "initial"}`
  if (!chatDrafts.current.has(draftKey)) chatDrafts.current.set(draftKey, {})
  const chatOpen = !embedded && (chatPreference ?? true)
  function openView(view: { section: "cases" | "runs" | "reports"; runId?: string; resultId?: string; report?: boolean; conversationId?: string; retestReturn?: string }) {
    const next = new URLSearchParams(searchParams)
    for (const key of ["tab", "run", "case", "view", "focusCase", "focusSession", "execSession", "version", "scopeRun", "caseRun", "caseFrom", "retestReturn"]) next.delete(key)
    if (view.conversationId) next.set("conversation", view.conversationId)
    if (view.section !== "cases") next.set("tab", view.section)
    if (view.runId) {
      next.set("run", view.runId)
      if (view.retestReturn) next.set("retestReturn", view.retestReturn)
      if (view.report) {
        next.set("view", "report")
        if (view.resultId) next.set("focusCase", view.resultId)
      }
      else if (view.resultId) next.set("case", view.resultId)
    }
    setSearchParams(next)
  }
  const [runPage, setRunPage] = useState(1)
  /** 多模型一次开始多份报告：回到报告列表并标出这一批。 */
  const [highlightRuns, setHighlightRuns] = useState<string[]>([])
  useEffect(() => { if (!highlightRuns.length) return; const timer = setTimeout(() => setHighlightRuns([]), 8000); return () => clearTimeout(timer) }, [highlightRuns])
  function showBatchInList(ids: string[], conversationSessionId?: string) {
    setRunStatusFilter("all"); applyRunRange("all"); setRunPage(1); setHighlightRuns(ids)
    openView({ section: "reports", conversationId: conversationSessionId })
  }
  const [runRangePreset, setRunRangePreset] = useState("all")
  const [runStatusFilter, setRunStatusFilter] = useState("all")
  const runStatusGroups: Record<string, readonly EvalRun["status"][]> = {
    active: ["running", "judging", "stopping"],
    completed: ["completed"],
    cancelled: ["cancelled"],
    abnormal: ["error", "stop_unconfirmed"],
  }
  function applyRunRange(preset: string) {
    setRunRangePreset(preset)
    setRunPage(1)
    if (preset === "custom") return
    if (preset === "all") { setRunStartDate(""); setRunEndDate(""); return }
    const end = new Date()
    end.setHours(0, 0, 0, 0)
    if (preset === "yesterday") end.setDate(end.getDate() - 1)
    const start = new Date(end)
    if (preset === "7" || preset === "30") start.setDate(start.getDate() - Number(preset) + 1)
    const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    setRunStartDate(localDate(start)); setRunEndDate(localDate(end))
  }
  const [runStartDate, setRunStartDate] = useState("")
  const [runEndDate, setRunEndDate] = useState("")
  const invalidRunRange = !!runStartDate && !!runEndDate && runStartDate > runEndDate
  const startTime = runStartDate ? new Date(`${runStartDate}T00:00:00`).getTime() : -Infinity
  const endTime = runEndDate ? (() => { const end = new Date(`${runEndDate}T00:00:00`); end.setDate(end.getDate() + 1); return end.getTime() })() : Infinity
  const filteredRuns = invalidRunRange ? [] : runs.filter(run => run.started >= startTime && run.started < endTime && (runStatusFilter === "all" || runPhase(run) === runStatusFilter))
  const runPageSize = 10
  const runPageCount = Math.max(1, Math.ceil(filteredRuns.length / runPageSize))
  const [refreshingReports, setRefreshingReports] = useState(false)
  const currentRunPage = Math.min(runPage, runPageCount)
  const visibleRuns = filteredRuns.slice((currentRunPage - 1) * runPageSize, currentRunPage * runPageSize)
  async function refreshReports() {
    if (refreshingReports) return
    setRefreshingReports(true)
    try {
      for (const run of visibleRuns) {
        const points = runPoints(run)
        if (occupiesSlot(run) || !points.recorded || pointsComplete(points)) continue
        await refreshRunPoints(objectId, run.id)
      }
    } finally {
      setRefreshingReports(false)
    }
  }
  const [caseSearch, setCaseSearch] = useState("")
  const [casePage, setCasePage] = useState(1)
  const casePageSize = 10
  const filteredCases = cases.filter(c => `${c.businessId || c.code || ""} ${c.name}`.toLocaleLowerCase().includes(caseSearch.trim().toLocaleLowerCase()))
  const casePageCount = Math.max(1, Math.ceil(filteredCases.length / casePageSize))
  const currentCasePage = Math.min(casePage, casePageCount)
  const visibleCases = filteredCases.slice((currentCasePage - 1) * casePageSize, currentCasePage * casePageSize)
  const [selected, setSelected] = useState<string[]>([])
  const [runSetup, setRunSetup] = useState<{ cases: EvalCase[]; scope: string; qualityOnly?: boolean; original?: EvalRun; initial: EvalModelIds; defaults: EvalModelIds; missingCount: number; conversationSessionId?: string }>()
  const [expandedCases, setExpandedCases] = useState<string[]>([])
  const [importOpen, setImportOpen] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const draft = state.drafts[objectId]
  const setDraft = (value: EvalCase | undefined) => {
    setEditorOpen(!!value)
    useEvaluation.setState((s) => ({ drafts: { ...s.drafts, [objectId]: value } }))
  }
  const [notice, updateNotice] = useState({ text: "", transient: false })
  function setNotice(text: string, transient = false) { updateNotice({ text, transient }) }
  function hasSelectedText(element: HTMLElement) {
    const selection = window.getSelection()
    return !!selection && !selection.isCollapsed && !!selection.toString()
      && (element.contains(selection.anchorNode) || element.contains(selection.focusNode))
  }
  function caseMeta(c: EvalCase) {
    const prior = baseline.get(c.id)
    const change = historical ? "" : !prior ? " · 新增" : caseContentKey([prior]) !== caseContentKey([c]) ? " · 已修改" : ""
    const code = c.businessId || c.code
    return <>{code && <><span className="eval-case-code">{code}</span>{" · "}</>}{turnsOf(c).length} 轮对话{change}</>
  }
  useEffect(() => {
    if (!notice.text || !notice.transient) return
    const timer = setTimeout(() => updateNotice({ text: "", transient: false }), 3000)
    return () => clearTimeout(timer)
  }, [notice])
  const current = runs.find((r) => r.id === runId)
  const execSessionId = searchParams.get("execSession") || undefined
  useEffect(() => { panelRef.current?.scrollTo({top:0,behavior:"instant"}) }, [section,importOpen,editorOpen,draft?.id,current?.id,versionId,execSessionId])
  /** 查看会话：在报告区内打开执行会话，左侧评测对话保持可见；返回时回到同一份报告和用例。 */
  const execSession = useSync(s => execSessionId ? s.sessions.find(item => item.id === execSessionId) : undefined)
  const execMessages = useSync(s => execSessionId ? s.messages[execSessionId] : undefined)
  const [execMissing, setExecMissing] = useState(false)
  useEffect(() => { if (!execSessionId || !current) return; setExecMissing(!hydrateExecutionSession(objectId, current.id, execSessionId)) }, [execSessionId, current?.id, objectId])
  const [paneHeight, setPaneHeight] = useState<number>()
  useEffect(() => {
    const element = panelRef.current
    if (!element || !execSessionId) return
    const update = () => setPaneHeight(element.clientHeight)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [execSessionId])
  const sessionOpenedHere = useRef(false)
  useEffect(() => { if (!execSessionId) sessionOpenedHere.current = false }, [execSessionId])
  function openExecutionSession(id: string) {
    if (!current) return
    const index = buildReportData(current).cases.findIndex(item => item.sessionId === id)
    if (index < 0) return
    // 先把当前报告记成「定位到这条用例」，再打开会话；返回时后退到这一条。
    const focused = new URLSearchParams(searchParams)
    focused.set("focusSession", id)
    if (current.results[index]) focused.set("focusCase", current.results[index].id)
    focused.delete("execSession")
    setSearchParams(focused, { replace: true })
    const next = new URLSearchParams(focused)
    next.set("execSession", id)
    sessionOpenedHere.current = !embedded
    setSearchParams(next)
  }
  function closeExecutionSession() {
    if (sessionOpenedHere.current) { sessionOpenedHere.current = false; navigate(-1); return }
    const next = new URLSearchParams(searchParams)
    next.delete("execSession")
    setSearchParams(next, { replace: true })
  }
  const retestReturn = runs.find(run => run.id === searchParams.get("retestReturn"))
  const retestSource = runs.find(run => run.id === current?.sourceRunId)
  const focusCase = searchParams.get("focusCase")
  const focusSession = searchParams.get("focusSession") || undefined
  const restoreRetestFocus = useRef(false)
  useEffect(()=>{if(!restoreRetestFocus.current || retestReturn)return;const frame=requestAnimationFrame(()=>{panelRef.current?.querySelector<HTMLButtonElement>(".eval-retest-disclosure")?.focus();restoreRetestFocus.current=false});return()=>cancelAnimationFrame(frame)},[current?.id,retestReturn])
  useEffect(() => {
    for (const run of useEvaluation.getState().runs[objectId] || []) resumeRunPoints(objectId, run.id)
    void updateAutomaticPoints()
  }, [objectId, runId])
  const report = !!current
  const durationNow = useEvaluationClock(section === "runs" && (current ? occupiesSlot(current) : visibleRuns.some(occupiesSlot)))
  const currentReportHtml = useMemo(
    () => current ? buildReportDocument(current, t, durationNow, "embedded", focusSession) : "",
    [current, t, durationNow, focusSession],
  )
  useEffect(() => { onEnvironmentChange?.(section === "runs" && current ? current.environment : currentEvaluationEnvironment) }, [section, current?.id, current?.environment, onEnvironmentChange])
  const result = current?.results.find((c) => c.id === resultId)
  const locationError = historical && !historicalRun ? "该次评测记录不存在，请通过“评测报告”页签重新选择。" : !runId && (resultId || reportRequested) ? "详情链接缺少运行编号，请从“评测报告”页签重新打开报告。"
    : runId && !current ? "这份评测报告不存在或已被删除。请从“评测报告”页签重新选择。"
    : resultId && !result ? "本次运行中不存在指定用例结果，请通过“评测报告”页签重新选择报告。"
    : ""
  const selectedCases = cases.filter((c) => selected.includes(c.id))
  const selectedOutsideSearch = selectedCases.filter(c => !filteredCases.some(item => item.id === c.id)).length
  const selectionDetails = selectedOutsideSearch ? `搜索结果外 ${selectedOutsideSearch} 条` : ""
  const savedDraft = draft ? cases.find((c) => c.id === draft.id) : undefined
  const draftChanged = !!draft && (savedDraft ? JSON.stringify(draft) !== JSON.stringify(savedDraft) : !!(draft.checks?.length || draft.name.trim() || turnsOf(draft).some(t => t.input.trim() || t.checks?.length || t.expected.trim() || t.attachments.length || t.rules.length) || draft.attachments?.length))
  const unsaved = (editorOpen && draftChanged) || importOpen
  const blocker = useBlocker(unsaved)
  const activeRun = runs.find(occupiesSlot)
  const busy = !!activeRun
  const tr = (key: string) => t(`proto.eval.${key}`)
  useEffect(() => {
    if (!unsaved) return
    const handler = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [unsaved])
  function configureRun(list: EvalCase[], scope: string, original?: EvalRun, missingCount = 0, conversationSessionId?: string) {
    if (!list.length || busy) return
    const catalog = useSync.getState().models
    const demoModel = objectId === "skill:sale-order-management-eval-demo"
      ? catalog.find(model => model.id === "lg:production/build/fast/default/default") : undefined
    const defaults = { execution: demoModel?.id ?? evaluationExecutionDefault(catalog), judging: demoModel?.id ?? defaultJudgingModelId(catalog) }
    const setup = { cases: structuredClone(list), scope, original, defaults, missingCount, conversationSessionId, initial: initialEvaluationModelIds(defaults, undefined, original) }
    if (document.fullscreenElement === reportSurface.current && reportSurface.current) void document.exitFullscreen().catch(() => {})
    setRunSetup(setup)
  }
  async function begin(models: EvalRunModels, configuration?: {concurrency: number; executions: EvalRunModels["execution"][]; parameters?: EvaluationParameters}, setup = runSetup) {
    if (!setup || startingRun.current) return
    startingRun.current = true
    try {
    if (useEvaluation.getState().runs[objectId]?.some(occupiesSlot)) throw new Error(tr("models.busy"))
    if (setup.original) {
      const locked = resolveRerunModels(setup.original.models, useSync.getState().models)
      if (!locked) throw new Error("来源报告模型未记录或已不可用，请从当前用例新建运行")
      models = locked
    }
    const saved = useEvaluation.getState().cases[objectId] || []
    const list = setup.original ? setup.cases : setup.cases.map(item => saved.find(c => c.id === item.id))
    if (list.some(item => !item)) throw new Error(tr("models.casesChanged"))
    const target = evaluationRepairObject(objectId)
    if (!target) throw new Error("找不到被测对象，请刷新页面后重试。")
    if (embedded) {
      const ids = startRunBatch(objectId, name, list as EvalCase[], currentEvaluationEnvironment, (configuration?.executions || [models.execution]).map(execution=>({...models,execution})), configuration?.concurrency || 1, setup.original?.id, undefined, configuration?.parameters)
      if (!ids?.length) throw new Error("评测启动失败，请重试。")
      setRunSetup(undefined)
      // 一份报告直接打开详情；多模型多份报告回到列表并标出这一批。
      if (ids.length > 1) showBatchInList(ids)
      else openView({ section: "runs", runId: ids[0], report: true })
      return
    }
    const candidate = useEvaluationConversations.getState().items[setup.conversationSessionId || conversationId || ""]
    const existing = candidate?.objectId === objectId ? candidate : undefined
    const session = existing?.session || await sessionService.create(target.projectId, `评测 ${name}`)
    const conversation = existing || { session, objectId, objectName: name, messages: [], request: "", rule: "", files: [], drafts: [], adopted: {} }
    const scopeText = setup.original ? `报告 ${setup.original.code || setup.original.id} 保存的${tr(`models.${setup.scope}`)}` : tr(`models.${setup.scope}`)
    const message = (role: Message["role"], text: string): Message => ({ id: crypto.randomUUID(), sessionId: session.id, role, time: { created: Date.now(), completed: Date.now() }, parts: [{ id: crypto.randomUUID(), type: "text", text }] })
    // 确认后留存操作记录，不替用户伪造聊天指令。
    const userMessage = message("assistant", `已确认运行：${scopeText}，共 ${list.length} 条。`)
    const next = { ...conversation, messages: [...(useSync.getState().messages[session.id] || conversation.messages), userMessage] }
    const publish = () => {
      saveEvaluationConversation(next)
      for (const item of next.messages) if (!db.messages.some(m => m.id === item.id)) db.messages.push(structuredClone(item))
      useSync.getState().apply({ type: "session.updated", session })
      useSync.setState(s => ({ messages: { ...s.messages, [session.id]: next.messages } }))
    }
    publish()
    setChatPreference(true)
    if (!conversationId && chatDrafts.current.has(draftKey)) chatDrafts.current.set(objectId+":"+session.id,chatDrafts.current.get(draftKey)!)
    const ids = startRunBatch(objectId, name, list as EvalCase[], currentEvaluationEnvironment, (configuration?.executions || [models.execution]).map(execution=>({...models,execution})), configuration?.concurrency || 1, setup.original?.id, session.id, configuration?.parameters) ?? []
    const id = ids[0]
    if (!id) {
      next.messages = [...next.messages, message("assistant", "本次评测未能启动，请检查运行条件后重试。")]
      publish()
      throw new Error(tr(useEvaluation.getState().error ? "models.storageFailed" : "models.startFailed"))
    }
    const codes = ids.map(item => useEvaluation.getState().runs[objectId]?.find(r => r.id === item)?.code || item).join("、")
    next.runId = undefined
    next.reportContext = ids
    next.messages = [...next.messages, message("assistant", `已开始评测，共 ${list.length} 条用例，报告 ${codes}。可在右侧查看运行进度和评测结果。`)]
    publish()
    setRunSetup(undefined)
    setRunPage(1)
    // 一份报告直接打开详情；多模型多份报告回到列表并标出这一批。
    if (ids.length > 1) showBatchInList(ids, session.id)
    else openView({ section: "runs", runId: id, report: true, conversationId: session.id })
    } finally { startingRun.current = false }
  }
  function rerun(run: EvalRun, ids = run.results.map(c => c.id), scope = "rerunAll", conversationSessionId?: string) {
    if (!ids.length || busy) return
    configureRun(snapshotRunCases(run, ids), scope, run, 0, conversationSessionId)
  }
  useEffect(() => {
    if (searchParams.get("action") !== "retest" || !current) return
    const next = new URLSearchParams(searchParams); next.delete("action"); setSearchParams(next, { replace: true })
    const ids = unsuccessfulRunResults(current).map(c => c.id)
    rerun(current, ids.length ? ids : current.results.map(c => c.id), ids.length ? "unsuccessful" : "rerunAll")
  }, [current?.id, searchParams.get("action")])
  function removeCases(ids: string[]) {
    panelDialog.show(() => <ConfirmDialog title={ids.length > 1 ? `删除所选 ${ids.length} 条用例？` : "删除这条用例？"} onClose={panelDialog.close}
      description="删除后无法恢复，已有评测报告保留" cancelText="取消" confirmText="删除" variant="danger"
      onConfirm={() => {
        if (!saveCases(objectId, (useEvaluation.getState().cases[objectId] || []).filter(item => !ids.includes(item.id)))) { setNotice("删除失败，请重试"); return }
        setSelected(current => current.filter(id => !ids.includes(id)))
        setNotice(`已删除 ${ids.length} 条用例`, true)
      }} />)
  }
  /** 原型演示用例：覆盖正常与异常流程，名称里标明演示场景。 */
  function samples() {
    const next = demoScenarioCases()
    if (!saveCases(objectId, [...cases, ...next])) return
    setNotice(`已添加 ${next.length} 条演示用例，名称里的（…场景）说明各自演示什么。`, true)
  }
  /** 慢速演示用例：每轮停留更久，单独运行用来观察运行过程。 */
  function slowSample() {
    const next = demoSlowCase()
    if (!saveCases(objectId, [...cases, next])) return
    setNotice("已添加慢速演示用例。只勾选这一条运行，可以看清每个运行阶段。", true)
  }
  async function exportDiagnostic(run: EvalRun) {
    if (occupiesSlot(run)) return
    try {
      const {default: JSZip} = await import("jszip")
      const zip = new JSZip()
      zip.file("diagnostic.json", JSON.stringify({code:run.code,status:run.status,startedAt:run.started,endedAt:run.ended,concurrency:run.concurrency,models:run.models,source:"prototype",engineLogsAvailable:false}, null, 2))
      zip.file("summary.md", `# 评测诊断\n\n报告 ${run.code}，状态 ${run.status}。原型仅保存本地模拟执行记录。`)
      zip.file("timeline.jsonl", run.results.map(item => JSON.stringify({caseId:item.id,code:item.code,status:item.status,timing:item.timing})).join("\n"))
      const url = URL.createObjectURL(await zip.generateAsync({type:"blob"}))
      const a = document.createElement("a"); a.href=url; a.download=`evaluation-diagnostic-${run.code || run.id}.zip`; a.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
      setNotice("诊断日志已导出。",true)
    } catch { setNotice("诊断日志导出失败，请重试。") }
  }
  function exportReport(run: EvalRun) {
    if (occupiesSlot(run)) return
    const content = buildReportDocument(run, t)
    const url = URL.createObjectURL(new Blob([content], { type: "text/html;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${run.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")}-评测报告-${run.code || runFileTime(run.started)}.html`
    a.click()
    setNotice("报告已下载。", true)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const status = (value: string) => (
    <span className="eval-status" data-status={value}>
      {tr(value)}
    </span>
  )
  function requestRerun(run: EvalRun, unsuccessful = false) {
    if (busy) return
    rerun(run, (unsuccessful ? unsuccessfulRunResults(run) : run.results).map(c => c.id), unsuccessful ? "unsuccessful" : "rerunAll")
  }
  /** 只在归档里、不在当前评测记录里的报告：只能查看和下载。 */
  const archiveOnly = (run: EvalRun) => !liveRuns.some(item => item.id === run.id)
  function rerunUnavailable(run: EvalRun) {
    return busy ? "当前有评测正在进行，结束后才能重跑"
      : run.status === "stop_unconfirmed" ? "无法确认用例是否已停止执行"
      : !resolveRerunModels(run.models, useSync.getState().models) ? "来源报告的模型已不可用"
      : undefined
  }
  function rerunItems(run: EvalRun) {
    const unsuccessful = unsuccessfulRunResults(run)
    const unavailable = rerunUnavailable(run)
    // 未完成的报告：还有能靠继续评测补完的用例时，提醒先继续，不拦截重跑。
    const open = !unavailable && runPhase(run) === "aborted" ? run.results.filter(result => ["error", "skipped"].includes(caseConclusion(result).kind) && !unchangedRetryReasons.includes(caseConclusion(result).reason ?? "")).length : 0
    const noUnsuccessful = unsuccessful.length ? undefined : "没有未通过和执行失败的用例"
    return <>
        {open > 0 && <div className="eval-rerun-unavailable" role="presentation">{`还有 ${open} 条执行失败和未执行的用例。如果没有修改被测对象，建议先继续评测。`}</div>}
        <DropdownMenu.Item disabled={!!unavailable} title={unavailable} aria-description={unavailable} onSelect={() => requestRerun(run)}><DropdownMenu.ItemLabel>全部重跑（{run.results.length}）</DropdownMenu.ItemLabel></DropdownMenu.Item>
        <DropdownMenu.Item disabled={!!(unavailable ?? noUnsuccessful)} title={unavailable ?? noUnsuccessful} aria-description={unavailable ?? noUnsuccessful} onSelect={() => requestRerun(run, true)}><DropdownMenu.ItemLabel>重跑未通过和执行失败的用例（{unsuccessful.length}）</DropdownMenu.ItemLabel></DropdownMenu.Item>
    </>
  }
  function rerunMenu(run: EvalRun, primary = false) {
    const label = <>重跑 <Icon name="chevron-down" size="small" /></>
    const unavailable = rerunUnavailable(run)
    return <span className="eval-rerun-group">{unavailable
      ? <Unavailable reason={unavailable} container={overlayContainer}><Button variant={primary ? "primary" : "secondary"} size="large" className="eval-menu-trigger eval-report-rerun" disabled>{label}</Button></Unavailable>
      : <DropdownMenu placement="bottom-end" gutter={0}>
      <DropdownMenu.Trigger asChild>
        <Button variant={primary ? "primary" : "secondary"} size="large" className="eval-menu-trigger eval-report-rerun">{label}</Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={overlayContainer}><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">
        {rerunItems(run)}
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu>}
</span>
  }
  function repairAction(run: EvalRun, variant: "ghost" | "secondary") {
    // 已完成、未完成的报告都显示「分析并修复」；不能修复时置灰并说明原因。
    if (archiveOnly(run) || !["completed", "aborted"].includes(runPhase(run))) return null
    const reason = repairDisabledReason(objectId, run, !!evaluationRepairObject(objectId)) || undefined
    if (reason) return <Unavailable reason={reason} container={overlayContainer}><Button variant="secondary" className="eval-repair-action eval-action-disabled" disabled>分析并修复</Button></Unavailable>
    const issues=repairableResults(run)
    if(issues.length>1) return <DropdownMenu placement="bottom-end"><DropdownMenu.Trigger asChild><Button variant={variant} disabled={openingRepair}>分析并修复</Button></DropdownMenu.Trigger><DropdownMenu.Portal container={overlayContainer}><DropdownMenu.Content>
      <DropdownMenu.Item onSelect={()=>void repair(run)}>全部问题（{issues.length}）</DropdownMenu.Item>
      {issues.map(c=><DropdownMenu.Item key={c.id} onSelect={()=>void repair(run,c.id)}>{c.code} · {c.name}</DropdownMenu.Item>)}
    </DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu>
    return <Tooltip value={openingRepair ? "正在打开开发会话" : "先分析问题与修复方案，确认后修改被测对象，再手动重跑"}>
      <Button variant={variant} className="eval-repair-action" disabled={openingRepair} onClick={() => void repair(run)}>分析并修复</Button>
    </Tooltip>
  }
  function deleteReport(run: EvalRun) {
    setReportDeleteError(undefined)
    panelDialog.show(() => <ConfirmDialog onClose={panelDialog.close} title="删除报告？" description={`确认删除 ${run.code}？删除后无法恢复，已归档或下载的报告保留。`} confirmText="确认删除" cancelText="取消" variant="danger" onConfirm={() => {
      try { removeEvaluationReport(objectId, run.id); if (current?.id === run.id) openView({section:"reports"}) }
      catch (error) { setReportDeleteError({runId:run.id,message:evaluationErrorText(error, "请稍后重试。")}) }
    }} />)
  }
  const [demoModelDown, setDemoModelDown] = useState(false)
  const [demoConnectorDown, setDemoConnectorDown] = useState(false)
  function unavailableModelMessage(run: EvalRun) {
    const catalog = demoModelDown ? [] : useSync.getState().models
    if (resolveRerunModels(run.models, catalog)) return undefined
    const available = (model?: EvalRunModels["execution"]) => !!model && catalog.some(item => item.id === model.id && item.provider === model.provider && item.version === model.version)
    const [role, model] = !available(run.models?.execution) ? ["执行模型", run.models?.execution] : ["评分模型", run.models?.judging]
    return `${role}「${model ? evaluationModelText(model) : "未记录"}」当前不可用，无法继续评测。`
  }
  /** 报告记录的 SaaS 连接器已不在原型的连接器清单里时，不能继续评测。 */
  function unavailableConnectorMessage(run: EvalRun) {
    if (!run.mcpSource) return undefined
    const available = demoConnectorDown ? [] : prototypeConnectors(objectId)
    return available.includes(run.mcpSource) ? undefined : `SaaS 连接器「${run.mcpSource}」当前不可用，无法继续评测。`
  }
  /** 其他评测占着名额时，继续评测置灰。 */
  const continueDisabledReason = (run: EvalRun) => liveRuns.some(item => item.id !== run.id && occupiesSlot(item)) ? "当前有评测正在进行，结束后才能继续" : undefined
  function newRunFrom(run: EvalRun) {
    const saved = useEvaluation.getState().cases[objectId] || []
    const list = saved.filter(item => run.results.some(result => result.id === item.id))
    configureRun(list.length ? list : saved, list.length ? "selected" : "all")
  }
  /** 继续评测：沿用原来的设置，不弹运行弹窗；模型或 SaaS 连接器不可用时本次不继续。 */
  function resumeRun(run: EvalRun) {
    if (continueDisabledReason(run)) return
    const unavailable = unavailableModelMessage(run) ?? unavailableConnectorMessage(run)
    if (unavailable) { panelDialog.show(() => <ContinueUnavailableDialog message={unavailable} close={panelDialog.close} onNewRun={() => newRunFrom(run)} />); return }
    // 不修改用例或产物、结果多半相同的用例：先提醒，用户仍可继续。
    const unchanged = run.results.filter(result => unchangedRetryReasons.includes(caseConclusion(result).reason ?? ""))
    if (unchanged.length) {
      // 只提示不拦截：写明是哪几条、大致原因，并说明仍可继续（原则 6、9；RV-17，2027-01-01 产品确认）。
      const kindOf = (reason = "") => reason === "需要授权" ? "授权" : ["用户输入为空", "运行参数缺失"].includes(reason) ? "运行参数" : "用例写法"
      const kinds = [...new Set(unchanged.map(result => kindOf(caseConclusion(result).reason)))].join("或")
      const codes = unchanged.map(result => result.code).join("、")
      panelDialog.show(() => <ConfirmDialog title="继续评测" tone="info" onClose={panelDialog.close} description={`${codes} 上次因${kinds}问题执行失败，不修改的话结果可能相同。这只是提示，仍然可以继续评测。`}
        confirmText="继续" cancelText="取消" variant="primary" onConfirm={() => doResume(run)} />)
      return
    }
    doResume(run)
  }
  function doResume(run: EvalRun) {
    const error = continueRun(objectId, run.id)
    if (error) { setNotice(error); return }
    setNotice("已继续评测：只处理执行失败和未执行的用例，通过和未通过的用例保持不变。", true)
  }
  /** 异常状态下重新确认用例是否已停止；确认后转为未完成。 */
  function recheck(run: EvalRun) {
    const error = recheckRun(objectId, run.id)
    setNotice(error ?? "已确认用例已停止。", !error)
  }
  /** 停止立即生效，不需要确认。 */
  function stopRun(run: EvalRun) {
    requestCancelRun(objectId, run.id)
    // 停下后提醒：被中断的用例继续评测时会从第 1 轮重新执行。
    window.setTimeout(() => {
      const stopped = useEvaluation.getState().runs[objectId]?.find(item => item.id === run.id)
      const count = stopped?.results.filter(item => item.status === "cancelled").length ?? 0
      if (stopped && runPhase(stopped) === "aborted" && count)
        setNotice(`已停止。${count} 条用例执行到一半被中断，继续评测时这 ${count} 条会再执行一次，可能重复写入业务数据；其他已有结果的用例不受影响。`)
    }, 2200)
  }
  function openDownload(run: EvalRun) {
    panelDialog.show(() => <DownloadReportDialog code={run.code || run.id} close={panelDialog.close}
      zipUnavailable={run.status === "stop_unconfirmed" ? "无法确认用例是否已停止执行，附件和产物可能不完整，暂时只能下载 HTML。先点「重新确认」后再打包。" : undefined}
      onDownload={withFiles => withFiles ? void previewReportZip(run) : exportReport(run)} />)
  }
  function archiveReport(run: EvalRun) {
    const next = {...reportArchive, [run.id]: { savedAt: Date.now(), objectId, run: structuredClone(run), phase: runPhase(run) }}
    try {
      localStorage.setItem("lingee.eval-archives.v1", JSON.stringify(next))
      setReportArchive(next)
    } catch { setNotice("归档失败，请检查浏览器存储。") }
  }
  /** 状态颜色：卡片和详情页共用。 */
  const phaseStatus = (phase: ReturnType<typeof runPhase>) => phase === "active" ? "running" : phase === "completed" ? "ended" : phase === "abnormal" ? "error" : "cancelled"
  const currentPhase = current ? runPhase(current) : undefined
  const currentCounts = current ? conclusionCounts(current) : undefined
  const downloadDisabledReason = (run: EvalRun) => runPhase(run) === "active" ? "评测结束后才能下载报告" : preparingDownload ? "正在准备下载" : undefined
  const diagnosticDisabledReason = (run: EvalRun) => runPhase(run) === "active" ? "评测结束后才能导出诊断日志" : runPhase(run) === "abnormal" ? "无法确认用例是否已停止执行，暂时不能导出诊断日志" : undefined
  const currentArchiveOnly = !!current && archiveOnly(current)
  const currentActions = current && (
    <div className="eval-actions eval-current-actions eval-report-actions">
      {retestReturn && <Button variant="secondary" onClick={() => {restoreRetestFocus.current=true;openView({section:"runs",runId:retestReturn.id,report:true})}}>返回本次重跑</Button>}
      {currentPhase === "active" ? <Button variant="secondary" disabled={current.status === "stopping"} title={current.status === "stopping" ? "正在停止" : undefined} onClick={() => stopRun(current)}>停止评测</Button> : currentArchiveOnly ? (
        reportArchive[current.id] && <span className="eval-archive-status" role="status"><Icon name="circle-check" size="small" />报告已归档（{runPhaseLabels[(reportArchive[current.id].phase as keyof typeof runPhaseLabels) ?? "completed"] ?? "已完成"}）</span>
      ) : <>
        {currentPhase === "aborted" && <Unavailable reason={continueDisabledReason(current)} container={overlayContainer}><Button variant="primary" size="large" className="eval-report-continue" disabled={!!continueDisabledReason(current)} onClick={() => resumeRun(current)}>继续评测</Button></Unavailable>}
        {currentPhase === "abnormal" && <Button variant="primary" size="large" className="eval-report-continue" onClick={() => recheck(current)}>重新确认</Button>}
        {current.status !== "stop_unconfirmed" && <div className="eval-archive-action">
          <EvaluationActionWithHelp primary={currentPhase === "completed"} container={overlayContainer} title="归档报告有什么用？" contents="将本次报告与用例、评分标准、执行证据、附件和产物一并保存到项目的 evals/ 目录。归档副本会标明归档时的状态。" sharing="手动提交并推送归档文件后，团队成员拉取项目即可查看。"><Button variant={currentPhase === "completed" ? "primary" : "secondary"} size="large" className="eval-report-archive" onClick={() => archiveReport(current)}><Icon name="archive" size="small" />归档报告</Button></EvaluationActionWithHelp>
          <div className="eval-archive-feedback">{reportArchive[current.id] && <span className="eval-archive-status" role="status"><Icon name="circle-check" size="small" />报告已归档（{runPhaseLabels[(reportArchive[current.id].phase as keyof typeof runPhaseLabels) ?? "completed"] ?? "已完成"}）</span>}</div>
        </div>}
        {current.status !== "stop_unconfirmed" && rerunMenu(current)}
        {repairAction(current, "secondary")}
      </>}
      <DropdownMenu placement="bottom-end" gutter={0}>
        <DropdownMenu.Trigger className="eval-menu-trigger eval-report-detail-more eval-more-icon" aria-label="更多" title="更多"><Icon name="dot-grid" size="small" /></DropdownMenu.Trigger>
        <DropdownMenu.Portal container={overlayContainer}><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">
          <DropdownMenu.Item onSelect={() => viewRunCases(current.id,"report")}>查看用例</DropdownMenu.Item>
          <DropdownMenu.Item disabled={!!downloadDisabledReason(current)} title={downloadDisabledReason(current)} aria-description={downloadDisabledReason(current)} onSelect={() => openDownload(current)}>下载报告</DropdownMenu.Item>
          {!currentArchiveOnly && <DropdownMenu.Item disabled={!!diagnosticDisabledReason(current)} title={diagnosticDisabledReason(current)} aria-description={diagnosticDisabledReason(current)} onSelect={() => void exportDiagnostic(current)}>导出诊断日志</DropdownMenu.Item>}
        </DropdownMenu.Content></DropdownMenu.Portal>
      </DropdownMenu>
      {document.fullscreenEnabled && <Button variant="ghost" className="eval-report-fullscreen-toggle" aria-label={fullscreen ? "退出全屏" : "全屏"} title={fullscreen ? "退出全屏" : "全屏"} onClick={() => { void (fullscreen ? document.exitFullscreen() : reportSurface.current?.requestFullscreen()) }}><Icon name={fullscreen ? "fullscreen-exit" : "fullscreen-enter"} size="small" className="eval-fullscreen-icon" /></Button>}
    </div>
  )

  return (
    <div ref={split.container} className={`eval-workbench${embedded ? " eval-embedded-report" : ""}`} data-chat-open={chatOpen || undefined} data-resizing={split.dragging || undefined} style={{ "--eval-chat-width": `${split.width}px` } as CSSProperties}>
      {!embedded && <EvaluationChat onNewConversation={() => void newConversation()} viewDraft={chatDrafts.current.get(draftKey)!} hidden={!chatOpen} objectId={objectId} name={name} key={draftKey} sessionId={conversationId} operation={section} currentRun={historicalRun || current} onSession={setConversation}
        onRepair={repair}
        readOnly={historical} disabled={!!(editorOpen && draft) || importOpen}
        onRerun={(run, ids, sessionId) => {
          const unsuccessful = unsuccessfulRunResults(run)
          const scope = !ids ? "rerunAll" : ids.length === unsuccessful.length && unsuccessful.every(item => ids.includes(item.id)) ? "unsuccessful" : "selected"
          rerun(run, ids, scope, sessionId)
        }} onLocate={(run, id) => openView({ section: "runs", runId: run.id, resultId: id })}
        onReports={() => openView({ section: "reports" })} onRun={(all, ids, sessionId) => {
          const saved = useEvaluation.getState().cases[objectId] || []
          const scope = ids
          configureRun(scope ? saved.filter(c => scope.includes(c.id)) : saved, scope ? "selected" : "all", undefined, 0, sessionId)
        }} onViewRun={run => openView({ section: "runs", runId: run.id, report: !occupiesSlot(run) })} />}
    {chatOpen && <EvaluationSplitter {...split.splitter} />}
    <section ref={panelRef} className="eval-panel eval-build-panel eval-scrollbars report-grade-theme" data-view={section} data-importing={importOpen || undefined} aria-label="评测工作区">
      {activeRun && !current && (() => {
        // 顶部提示跟随报告状态：进行中提示正在运行（多模型时说明几份），异常时说明原因。
        if (runPhase(activeRun) === "abnormal") return <div className="eval-context-strip" role="status">{activeRun.code} 状态待确认：{abortReason(activeRun).title} <Button variant="ghost" onClick={() => openView({ section: "runs", runId: activeRun.id, report: true })}>查看报告</Button></div>
        const batch = activeRun.batchId ? runs.filter(run => run.batchId === activeRun.batchId && runPhase(run) === "active") : [activeRun]
        if (batch.length > 1) return <div className="eval-context-strip" role="status">{batch.length} 份报告正在运行（{batch.map(run => run.code || runTitle(run.started)).join("、")}） <Button variant="ghost" onClick={() => showBatchInList(batch.map(run => run.id))}>查看进度</Button></div>
        return <div className="eval-context-strip" role="status">{activeRun.code} 正在运行 <Button variant="ghost" onClick={() => openView({ section: "runs", runId: activeRun.id, report: true })}>查看进度</Button></div>
      })()}
<div className="eval-list-chrome" data-pinned={!current && !editorOpen && !importOpen || undefined}>      {!embedded && !current && <header className="eval-panel-header"><SessionToggleButton collapsed={!chatOpen} onToggle={() => setChatPreference(!chatOpen)} />{heading || <span>{name}</span>}</header>}<div className="eval-list-chrome-content">      {!embedded && !current && !editorOpen && <div className="eval-tabs">
        <SegmentedControl className="dev-page-tabs" aria-label="评测页签" value={section}
          items={[{value:"cases",label:`评测用例 (${currentCases.length})`,disabled:editorOpen},{value:"runs",label:`评测报告 (${runs.length})`,disabled:editorOpen}]}
          onChange={value => {
            setImportOpen(false)
            if (value === "cases") { setCaseSearch(""); setCasePage(1) }
            openView({ section: value === "cases" ? "cases" : "reports" })
          }} />
      </div>}
{!editorOpen && !importOpen && !current && !historical && section === "cases" && <>              <div className="eval-case-controls" data-current={!historical || undefined}>
              {!!cases.length && !historical && <input className="eval-case-search" type="search" aria-label="搜索用例名称或ID" placeholder="搜索用例名称或ID" value={caseSearch} onChange={e => { setCaseSearch(e.target.value); setCasePage(1); setSelected([]) }} />}
              {!!cases.length && !historical && <div className="eval-toolbar eval-case-toolbar">
                <div className="eval-actions eval-case-toolbar-actions">
                  <EvaluationActionWithHelp title="导入的用例保存在哪里？" contents="确认导入后，用例、附件和样本会保存到项目根目录的 evals/。" sharing="通过 Git 提交并推送后，团队成员拉取项目即可使用。"><Button variant="secondary" size="large" className="eval-case-import-button" aria-label="导入用例" onClick={() => setImportOpen(true)}><svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-1M10 3v10.5m-3-3 3 3 3-3" /></svg>导入</Button></EvaluationActionWithHelp>
                  <Unavailable reason={busy ? "当前有评测正在进行，结束后才能运行" : !selectedCases.length ? "未选择用例" : undefined}><Button variant="primary" size="large" className="eval-case-run-button" disabled={busy || !selectedCases.length} onClick={() => configureRun(selectedCases, "selected")}>
                    <svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.6" /><path d="M8 6.8a.8.8 0 0 1 1.24-.67l4.3 3.2a.84.84 0 0 1 0 1.34l-4.3 3.2A.8.8 0 0 1 8 13.2z" /></svg>运行{selectedCases.length ? `（${selectedCases.length}）` : ""}
                  </Button></Unavailable>
                </div>
              </div>}

              </div>
              {!!cases.length && !historical && <>
                  <div className="eval-selection-bar"><label className="eval-check">
                    <input
                      type="checkbox"
                      ref={node => { if (node) node.indeterminate = filteredCases.some(c => selected.includes(c.id)) && !filteredCases.every(c => selected.includes(c.id)) }}
                      disabled={!cases.length}
                      checked={!!filteredCases.length && filteredCases.every(c => selected.includes(c.id))}
                      onChange={(e) => setSelected(e.target.checked ? filteredCases.map(c => c.id) : [])}
                    />
                    {caseSearch ? `筛选结果（${filteredCases.length}）` : tr("selectAll")}
                  </label>

                  {!!selectedCases.length && <><span aria-live="polite">已选 {selectedCases.length} 条</span><Button variant="ghost" onClick={() => setSelected([])}>取消选择</Button></>}
                  {!!selectedCases.length && <div className="eval-selection-actions">
                    <Button variant="ghost" className="eval-danger-action" onClick={() => removeCases(selectedCases.map(c => c.id))}>删除</Button>
                    <Unavailable reason={busy ? "当前有评测正在进行，结束后才能导出" : exportingCases ? "正在导出" : undefined}><Button variant="ghost" disabled={busy || exportingCases} onClick={async () => {
                      if (exportingCases) return
                      setExportingCases(true)
                      try {
                        const {exportEvaluationCases} = await import("@/services/evaluation-export")
                        const blob = await exportEvaluationCases(selectedCases)
                        const url = URL.createObjectURL(blob)
                        const link = document.createElement("a")
                        link.href=url
                        link.download=evaluationCaseExportFilename("灵基Build",name,objectId.split(":").slice(1).join(":"),blob.type === "application/zip" ? "zip" : "xlsx")
                        link.click()
                        setTimeout(() => URL.revokeObjectURL(url),1000)
                      } catch (error) { setNotice(evaluationErrorText(error, "用例导出失败，请稍后重试。")) }
                      finally { setExportingCases(false) }
                    }}>导出</Button></Unavailable>
                  </div>}
                  </div>
              </>}
</>}{!editorOpen && !importOpen && !current && !historical && section === "runs" && <>              <div className="eval-date-filter" role="group" aria-label="评测报告筛选">
                <EvaluationSelect id="eval-run-status" title="按评测状态筛选" label="评测状态" value={runStatusFilter}
                  onChange={value => { setRunStatusFilter(value); setRunPage(1) }}
                  options={[
                    { value: "all", label: "全部状态" },
                    { value: "active", label: "进行中" },
                    { value: "completed", label: "已完成" },
                    { value: "aborted", label: "未完成" },
                    { value: "abnormal", label: "状态待确认" },
                  ]} />
                <EvaluationSelect id="eval-run-range" title="按运行开始时间筛选" label="运行开始时间" value={runRangePreset} onChange={applyRunRange} options={[
                  { value: "all", label: "全部时间" }, { value: "today", label: "今天" }, { value: "yesterday", label: "昨天" },
                  { value: "7", label: "最近 7 天" }, { value: "30", label: "最近 30 天" }, { value: "custom", label: "自定义" },
                ]} />
                {runRangePreset === "custom" ? <div className="eval-custom-date-range">
                <DatePicker label="开始日期" value={runStartDate} max={runEndDate || undefined} onChange={value => { setRunStartDate(value); setRunPage(1) }} />
                <span className="eval-muted">至</span>
                <DatePicker label="结束日期" value={runEndDate} min={runStartDate || undefined} onChange={value => { setRunEndDate(value); setRunPage(1) }} />
                <Button variant="ghost" onClick={() => applyRunRange("all")}>清除筛选</Button>
                </div> : runRangePreset !== "all" && <span className="eval-muted">{runStartDate} 至 {runEndDate}</span>}
                <div className="eval-report-list-tools">
                  <ScoringStandardLink />
                  <IconButton icon="refresh" variant="ghost" className="eval-report-refresh" title="刷新报告列表" aria-label="刷新报告列表" disabled={refreshingReports} aria-busy={refreshingReports} onClick={() => void refreshReports()} />
                </div>
              </div>
              {invalidRunRange && <p id="eval-date-error" className="eval-field-error" role="alert">开始日期不能晚于结束日期</p>}
</>}</div></div>
      {runSetup && <RunEvaluationDialog objectId={objectId} cases={runSetup.cases} sourceRun={runSetup.original} qualityOnly={runSetup.qualityOnly} name={name} count={runSetup.cases.length} totalCaseCount={currentCases.length} scope={tr(`models.${runSetup.scope}`)}
        breakdown={runSetup.original && runSetup.scope === "unsuccessful" ? `未通过和执行失败的用例 ${runSetup.cases.length} 条` : undefined}
        version={runSetup.original ? `${runSetup.original.code || runTitle(runSetup.original.started)}` : "当前用例"}
        originalModels={runSetup.original?.models} initial={runSetup.initial} defaults={runSetup.defaults} rerun={!!runSetup.original} missingCount={runSetup.missingCount}
        onClose={() => setRunSetup(undefined)} onStart={begin} />}
      {panelDialogEntry && <PanelDialog.Root key={panelDialogEntry.id} open modal onOpenChange={open => { if (!open) panelDialog.close() }}>
        <PanelDialog.Portal container={overlayContainer}><PanelDialog.Overlay data-component="dialog-overlay" />{panelDialogEntry.render()}</PanelDialog.Portal>
      </PanelDialog.Root>}
      <ControlledConfirmDialog open={blocker.state === "blocked"} title="放弃本次修改？" description="离开后，本次未保存的用例修改将被丢弃" confirmText="放弃并离开" cancelText="继续编辑" variant="danger"
        onConfirm={() => { if (blocker.state === "blocked") { setDraft(undefined); setImportOpen(false); blocker.proceed() } }}
        onClose={() => { if (blocker.state === "blocked") blocker.reset() }} />
      <style>{reportGradeStyle}</style><div className="eval-page-content">
      {state.error && <p role="alert">{tr("storageError")}</p>}
      {/* 报告详情里，提示放进报告区，全屏时也能看到。 */}
      {!(current && section === "runs" && !locationError && !importOpen) && <div aria-live="polite" className="eval-muted">
        {notice.text}
      </div>}
      {importOpen ? <ImportCases objectId={objectId} close={() => setImportOpen(false)} onImported={() => { setImportOpen(false); setSelected([]); setCasePage(1) }} /> : locationError ? (
        <div className="eval-empty"><p role="alert">{locationError}</p><Button variant="secondary" onClick={() => openView({ section: "reports" })}>返回报告列表</Button></div>
      ) : editorOpen && draft && section === "cases" ? (
        <CaseEditor draft={draft} update={setDraft} editing={!!savedDraft} cancel={() => {
          if (!draftChanged) { setDraft(undefined); return }
          panelDialog.show(() => <ConfirmDialog onClose={panelDialog.close} title="放弃本次修改？" description="本次未保存的用例修改将被丢弃" cancelText="继续编辑" confirmText="放弃修改" variant="danger" onConfirm={() => setDraft(undefined)} />)
        }} save={value => {
          if (!saveCases(objectId, savedDraft ? cases.map(c => c.id === value.id ? value : c) : [...cases, value])) return
          setDraft(undefined); setNotice(tr("saved"), true)
        }} />
      ) : (
        <>

          {(section === "cases" || historical) && (
            <div className="eval-case-list">
              {historicalRun && <header className="eval-case-history-header">
                <Button variant="ghost" className="eval-case-history-back" onClick={() => {
                  const origin = searchParams.get("caseFrom")
                  openView(origin === "report" || origin === "run"
                    ? { section: "reports", runId: historicalRun.id, report: origin === "report", resultId: searchParams.get("focusCase") || undefined }
                    : { section: "reports" })
                }}><Icon name="arrow-left" size="small" />{searchParams.get("caseFrom") === "list" ? "返回报告列表" : "返回报告详情"}</Button>
                <h3>本次评测用例 <span className="eval-case-history-code">{historicalRun.code}</span></h3>
              </header>}

              {filteredCases.length ? (
                <>
                  {visibleCases.map((c) => (
                    <div className="eval-current-case" data-selected={selected.includes(c.id) || undefined} key={c.id}><div className="eval-row">
                      {!historical && <label className="eval-check">
                        <input
                          type="checkbox"
                          aria-label={`${tr("select")} ${c.businessId || c.code || c.name}`}
                          checked={selected.includes(c.id)}
                          onChange={(e) => setSelected(e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id))}
                        />
                      </label>}
                      <div className="eval-grow">
                        <button type="button" className="eval-list-name eval-title eval-case-toggle" aria-expanded={expandedCases.includes(c.id)} aria-controls={`case-content-${c.id}`} onClick={e => { if (e.detail > 0 && hasSelectedText(e.currentTarget)) return; setExpandedCases(ids => ids.includes(c.id) ? ids.filter(id => id !== c.id) : [...ids, c.id]) }}><Icon name="chevron-down-16" size="small" /><span className="eval-case-name" title={c.name}>{c.name}</span></button>
                        <div className="eval-current-meta eval-muted">{caseMeta(c)}</div>
                      </div>
                      {!historical && <div className="eval-case-row-actions"><Tooltip value="编辑"><IconButton variant="ghost" size="large" iconSize="small" className="eval-neutral-icon-action" icon="pencil" aria-label="编辑" onClick={() => setDraft(draft?.id === c.id ? draft : structuredClone(c))} /></Tooltip><Tooltip value="删除"><IconButton variant="ghost" size="large" iconSize="small" className="eval-neutral-icon-action" icon="delete" aria-label="删除" onClick={() => removeCases([c.id])} /></Tooltip></div>}
                    </div>
                    {expandedCases.includes(c.id) && <div id={`case-content-${c.id}`} className="eval-history-content"><CaseDetail value={c} embedded history={historicalRun ? buildReportData(historicalRun).cases[historicalRun.results.findIndex(item => item.id === c.id)] : undefined} /></div>}
                    </div>
                  ))}
                </>
              ) : (
                <div className="eval-empty">
                  {!cases.length && !historical ? <>
                    <Empty description="" />
                    <p className="eval-empty-description">在左侧对话中描述具体要求，AI 会帮你生成评测用例；也可以导入已有用例。</p>
                    <div className="eval-actions eval-empty-actions">
                      <EvaluationActionWithHelp title="导入的用例保存在哪里？" contents="确认导入后，用例、附件和样本会保存到项目根目录的 evals/。" sharing="通过 Git 提交并推送后，团队成员拉取项目即可使用。"><Button variant="secondary" size="large" className="eval-case-import-button" aria-label="导入用例" onClick={() => setImportOpen(true)}><svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-1M10 3v10.5m-3-3 3 3 3-3" /></svg>导入</Button></EvaluationActionWithHelp>
                    </div>
                  </> : <Empty description={cases.length ? "未找到匹配的用例" : "还没有评测用例"} />}
                </div>
              )}

              {!!filteredCases.length && <nav className="eval-pagination" aria-label="评测用例分页">
                <span className="eval-muted">共 {filteredCases.length} 条 · 每页 {casePageSize} 条</span>
                <div className="eval-actions">
                  <Button variant="ghost" disabled={currentCasePage === 1} onClick={() => setCasePage(currentCasePage - 1)}>上一页</Button>
                  <span aria-live="polite">{currentCasePage} / {casePageCount}</span>
                  <Button variant="ghost" disabled={currentCasePage === casePageCount} onClick={() => setCasePage(currentCasePage + 1)}>下一页</Button>
                </div>
              </nav>}
              {showDemoTools && !historical && <details className="eval-prototype-tools" aria-label="原型辅助">
                <summary>原型演示工具</summary>
                <Tooltip value="用于演示，不纳入正式功能"><Button variant="ghost" className="eval-prototype-action" onClick={samples}>
                  添加演示用例（正常与异常场景，仅原型）
                </Button></Tooltip>
                <Tooltip value="每轮执行 10 秒、评分 8 秒，单独运行用来观察运行过程"><Button variant="ghost" className="eval-prototype-action" onClick={slowSample}>
                  添加慢速演示用例（观察运行过程，仅原型）
                </Button></Tooltip>
                {reviewPrompt(objectId) && <Button variant="ghost" disabled={busy} onClick={()=>{
                  const sample=reviewCases(objectId)[0]
                  if(saveCases(objectId,[...currentCases,{...sample,name:sample.name+"（模拟评分中断）",demoQualityFailure:true}])) setNotice("示例就绪。运行后可在报告中恢复质量评分。",true)
                }}>添加评分中断用例（仅原型）</Button>}
                {!!state.reviewFixes?.[objectId]?.length && <Button variant="ghost" disabled={busy} onClick={()=>{
                  useEvaluation.setState(s=>({reviewFixes:{...s.reviewFixes,[objectId]:[]}}))
                  setNotice("示例已切回修复前的表现，已有用例和报告保留。",true)
                }}>重演修复前的示例</Button>}
              </details>}
            </div>
          )}
          {section === "runs" && !historical && !current && (
            <>
              {!filteredRuns.length && !invalidRunRange && (
                <div className="eval-empty">
                  <Empty description={runStartDate || runEndDate || runStatusFilter !== "all" ? "暂无符合筛选条件的评测报告" : "还没有评测报告，先到“评测用例”选择用例并运行"} />
                </div>
              )}
              {visibleRuns.map((run) => {
                const points = run.buildReport ? undefined : runPoints(run)
                const billing = run.buildReport?.billing ?? {
                  knownTotal: points?.recorded ? points.execution + points.judging : null,
                  complete: !!points && pointsComplete(points),
                }
                const phase = runPhase(run)
                const counts = conclusionCounts(run)
                const summary = qualitySummary(run.results)
                const elapsed = runActiveDuration(run, durationNow)
                const subState = badgeSubState(run)
                // 有进度条时，平均分和四个计数由进度条图例表达，结束后再显示。
                const showProgress = occupiesSlot(run) && run.results.length > 0
                const archived = archiveOnly(run)
                const scoreNotes = [
                  (summary.blocked > 0 || summary.zeroed > 0) && `含 ${[summary.blocked && `${summary.blocked} 条环境问题用例`, summary.zeroed && `${summary.zeroed} 条没有分数的未通过用例`].filter(Boolean).join("、")}，按 0 分计入。`,
                  phase !== "completed" && summary.count > 0 && `平均分基于 ${summary.count} 条用例。`,
                ].filter(Boolean)
                const deleteReason = phase === "active" ? "评测进行中，不能删除" : run.status === "stop_unconfirmed" ? "无法确认用例是否已停止执行，不能删除" : undefined
                const diagnosticReason = diagnosticDisabledReason(run)
                return (
                <div className="eval-row eval-run-row eval-report-card" key={run.id} data-phase={phase} data-highlight={highlightRuns.includes(run.id) || undefined}>
                  <div className="eval-report-heading">
                    
                    <button
                      type="button"
                      className="eval-report-code"
                      aria-label={`${phase === "active" ? "查看进度" : "查看报告"} ${run.code || runTitle(run.started)}`}
                      onClick={() => openView({ section: "runs", runId: run.id, report: phase !== "active" })}
                    >
                      {run.code || runTitle(run.started)}
                    </button>
                    <PhaseBadge phase={phase} sub={subState} />
                    {reportArchive[run.id] && <span className="eval-report-latest">已归档</span>}{run.sourceRunId && !run.recovery && <span className="eval-report-latest eval-report-retest">重跑</span>}
                  </div>
                  {showProgress && <ReportProgress run={run} inList onCase={id => openView({section:"runs",runId:run.id,resultId:id,report:true})} />}
                  {!showProgress && <div className="eval-report-result">
                    <div className="eval-report-kpi"><span className="eval-report-kpi-label">平均分{scoreNotes.length > 0 && <InfoTip label="平均分说明" text={<>{scoreNotes.map(note => <p key={String(note)}>{note}</p>)}</>} />}</span><div className="eval-report-kpi-value"><strong>{summary.mean ?? "—"}</strong>{summary.grade && <span className={`grade grade-${summary.grade}`}>{summary.grade}</span>}</div></div>
                    <div className="eval-report-findings">
                      <div className="eval-report-outcomes eval-report-conclusions" aria-label={`共 ${run.results.length} 条用例`}>
                        <span className="eval-metric-passed">通过 {counts.pass}</span>
                        <InfoTip className="eval-metric-failed" label={conclusionScopes.fail} text={<ConclusionScopeTip scope={conclusionScopeDetails.fail} />}>未通过 {counts.fail}</InfoTip>
                        <InfoTip className="eval-metric-unknown" label={conclusionScopes.error} text={<ConclusionScopeTip scope={conclusionScopeDetails.error} />}>执行失败 {counts.error}</InfoTip>
                        <InfoTip className="eval-status" label={conclusionScopes.skipped} text={<ConclusionScopeTip scope={conclusionScopeDetails.skipped} />}>未执行 {counts.skipped}</InfoTip>
                      </div>
                      {abortReason(run).message && phase !== "active" && phase !== "completed" && <div className="eval-report-lowest eval-report-abort-reason" role="status">{abortReason(run).message}</div>}
                    </div>
                  </div>}
                  {showProgress && abortReason(run).message && phase === "abnormal" && <div className="eval-report-lowest eval-report-abort-reason" role="status">{abortReason(run).message}</div>}
                  <div className="eval-report-details">
                    <div className="eval-report-models">{run.models?.execution && <span title={run.models.execution.name}>执行模型 {evaluationModelText(run.models.execution)}</span>}</div>
                    <div className="eval-muted eval-report-metadata"><button className="eval-report-case-link" title="查看这次评测用的用例" onClick={()=>viewRunCases(run.id,"list")}>{run.results.length} 条用例</button><span title="只统计实际执行的时间，不含中止和等待">总耗时 {elapsed === undefined ? "—" : evaluationDuration(elapsed)}</span><span>总点数 {billing.knownTotal?.toFixed(2) ?? "未记录"}{billing.knownTotal !== null && !billing.complete && (phase === "active" ? " · 统计中" : " · 统计未完整")}</span></div>
                  </div>
                  <div className="eval-run-actions eval-report-secondary"><span className="eval-report-time">{runTitle(run.started)}</span>
                    {!archived && phase === "aborted" && <Unavailable reason={continueDisabledReason(run)}><Button variant="primary" size="large" className="eval-report-continue" disabled={!!continueDisabledReason(run)} onClick={() => resumeRun(run)}>继续评测</Button></Unavailable>}
                    {!archived && phase === "abnormal" && <Button variant="primary" size="large" className="eval-report-continue" onClick={() => recheck(run)}>重新确认</Button>}
                    <Button variant={!archived && (phase === "aborted" || phase === "abnormal") ? "secondary" : "primary"} size="large" className="eval-report-open" onClick={()=>openView({section:"runs",runId:run.id,report:phase !== "active"})}>{phase === "active" ? "查看进度" : "查看报告"}</Button>
                    {archived ? <Unavailable reason={downloadDisabledReason(run)}><Button variant="ghost" disabled={!!downloadDisabledReason(run)} onClick={() => openDownload(run)}>下载报告</Button></Unavailable> : <>{repairAction(run,"secondary")}<DropdownMenu placement="bottom-end" gutter={0}><DropdownMenu.Trigger className="eval-report-more eval-more-icon" aria-label={`更多 ${run.code}`} title="更多"><Icon name="dot-grid" size="small" /></DropdownMenu.Trigger>
                    <DropdownMenu.Portal><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">{phase !== "active" && rerunItems(run)}
                    <DropdownMenu.Item disabled={!!deleteReason} title={deleteReason} aria-description={deleteReason} className="eval-report-delete-item" onSelect={() => deleteReport(run)}><DropdownMenu.ItemLabel>删除</DropdownMenu.ItemLabel></DropdownMenu.Item>
                    <DropdownMenu.Item disabled={!!diagnosticReason} title={diagnosticReason} aria-description={diagnosticReason} onSelect={() => void exportDiagnostic(run)}><DropdownMenu.ItemLabel>导出诊断日志</DropdownMenu.ItemLabel></DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu></>}</div>{reportDeleteError?.runId === run.id && <p className="eval-report-delete-error" role="alert"><strong>报告删除失败</strong><span>{reportDeleteError.message}</span></p>}
                </div>
                )
              })}
              {!!filteredRuns.length && <nav className="eval-pagination" aria-label="评测报告分页">
                <span className="eval-muted">共 {filteredRuns.length} 条 · 每页 {runPageSize} 条</span>
                <div className="eval-actions">
                  <Button variant="ghost" disabled={currentRunPage === 1} onClick={() => setRunPage(currentRunPage - 1)}>上一页</Button>
                  <span aria-live="polite">{currentRunPage} / {runPageCount}</span>
                  <Button variant="ghost" disabled={currentRunPage === runPageCount} onClick={() => setRunPage(currentRunPage + 1)}>下一页</Button>
                </div>
              </nav>}
            </>
          )}
          {current && section === "runs" && (
            <div className="eval-report-surface" ref={reportSurface}>
              <div aria-live="polite" className="eval-muted">{notice.text}</div>
              {execSessionId && <div className="eval-execution-embed" style={fullscreen ? undefined : { height: paneHeight ? Math.max(400, paneHeight - 48) : "75vh" }}>
                {execSession && execMessages ? <MessageTimeline session={execSession} messages={execMessages} preserveLineBreaks
                  titlePrefix={<Button variant="ghost" icon="arrow-left" className="eval-execution-embed-back" onClick={closeExecutionSession}>返回报告 {current.code}</Button>} />
                  : <div className="eval-empty" role="status">{execMissing ? <><p>找不到该用例的执行会话。</p><Button variant="secondary" onClick={closeExecutionSession}>返回报告</Button></> : "正在打开执行会话…"}</div>}
              </div>}
              <section className="eval-report-preview eval-report-unified" style={execSessionId ? { display: "none" } : undefined}>
                <header className="eval-report-cover"><div className="eval-report-title-row">
                  <div className="eval-report-title-group">
                    <Button variant="ghost" className="eval-report-back eval-return-to-list" onClick={() => openView({section:"reports"})}><Icon name="arrow-left" size="small" />返回报告列表</Button>
                    <div className="eval-report-identity">
                    {/* 用例数、状态、评分标准在报告头部已有，这里只保留报告编号。 */}
                    <h2><span className="eval-report-name" title={name}>{name}</span><span className="eval-report-identity-code">{current.code}</span><PhaseBadge phase={currentPhase!} sub={badgeSubState(current)} /></h2>
                  </div>
                  </div>
                  {currentActions}
                </div>
                {occupiesSlot(current) && current.results.length > 0 && <ReportProgress run={current} container={overlayContainer} onCase={id=>{openView({section:"runs",runId:current.id,resultId:id})}}/>}
                </header>
                {(currentPhase === "aborted" || currentPhase === "abnormal") && currentCounts && abortReason(current).message && <div className="eval-notice eval-abort-block eval-abort-line" role="status">
                  <span>{abortReason(current).message}</span>
                  <InfoTip container={overlayContainer} label="说明" text={<>
                    <p>执行失败和未执行的用例 {currentCounts.error + currentCounts.skipped} 条：执行失败 {currentCounts.error} · 未执行 {currentCounts.skipped}。</p>
                    {currentPhase === "abnormal" && <p>用例可能还在执行，暂时不能重跑、删除和归档。</p>}
                  </>} />
                </div>}
                {!retestSource || !!retestReturn || currentPhase === "active" || currentPhase === "abnormal" || current.recovery ? null :
                  <EvaluationRetestComparison key={`retest-${current.id}`} source={retestSource} current={current}
                    open={expandedRetest === current.id} onToggle={() => setExpandedRetest(expandedRetest === current.id ? undefined : current.id)}
                    onSource={id => openView({section:"runs",runId:retestSource.id,resultId:id,report:true,retestReturn:current.id})}
                  />}
                <ReportPreview key={`preview-${current.id}`} html={currentReportHtml} onCase={index => { const target = current.results[index]; if (!target) return; viewRunCases(current.id, "report", target.id); setExpandedCases([target.id]); setCasePage(Math.floor(Math.max(0, runCases(current).findIndex(item => item.id === target.id)) / casePageSize) + 1); setTimeout(() => document.getElementById(`case-content-${target.id}`)?.scrollIntoView({ block: "center" }), 150) }} focusSession={focusSession} focusCaseIndex={current.results.findIndex(c=>c.id===(resultId||focusCase))} onSession={openExecutionSession} />
              </section>
              {showDemoTools && !execSessionId && !currentArchiveOnly && (currentPhase === "active" || currentPhase === "aborted") && <details className="eval-prototype-tools"><summary>异常恢复演示（仅原型）</summary>
                {currentPhase === "active" && <>
                  <Button variant="ghost" onClick={()=>simulateAwaitingContinue(objectId,current.id,false)}>模拟应用关闭（正在确认执行状态 → 系统中断场景）</Button>
                  <Button variant="ghost" onClick={()=>simulateAwaitingContinue(objectId,current.id,true)}>模拟中断后无法确认（状态待确认 · 无法确认是否已停止场景）</Button>
                  <Button variant="ghost" onClick={()=>simulateModelOutage(objectId,current.id)}>模拟模型服务中断（等待模型服务恢复 → 系统中断场景）</Button>
                  <Button variant="ghost" onClick={()=>requestCancelRun(objectId,current.id,true)}>模拟停止失败（状态待确认 · 停止失败场景）</Button>
                </>}
                <Button variant="ghost" onClick={()=>setDemoModelDown(value => !value)}>{demoModelDown ? "恢复模型可用" : "模拟执行模型不可用（无法继续评测场景）"}</Button>
                {current.mcpSource && <Button variant="ghost" onClick={()=>setDemoConnectorDown(value => !value)}>{demoConnectorDown ? "恢复 SaaS 连接器可用" : "模拟 SaaS 连接器不可用（无法继续评测场景）"}</Button>}
              </details>}
            </div>
          )}
        </>
      )}
      </div>
    </section>
    </div>
  )
}
