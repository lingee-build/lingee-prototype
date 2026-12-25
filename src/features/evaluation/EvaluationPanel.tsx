import { Tooltip as HelpTooltip } from "radix-ui"
import {evaluationCaseExportFilename,evaluationDuration} from "@/vendor/build-evaluation/presentation"
import { prepareEvaluationReportPackage } from "@/services/evaluation-report-package"
import { EvaluationActionWithHelp } from "./EvaluationActionWithHelp"
import { EvaluationReportDownload } from "./EvaluationReportDownload"
import { removeEvaluationReport } from "@/services/evaluation-reports"
import { isInLatestReportBatch, latestReportForExecutionModel } from "@/vendor/build-evaluation/report-batch"
import type { EvaluationParameters } from "@/services/evaluation-placeholders"
import { caseContentKey } from "@/services/evaluation"
import { reportGradeStyle } from "@/vendor/build-evaluation/report-grade-style"
import { reviewCases, reviewPrompt } from '@/mock/evaluation/review'
import { startRunBatch, simulateAwaitingContinue, continueRun, conclusionCounts, runPhase, runPhaseLabels, runSubState, abortReason, occupiesSlot, runActiveDuration } from '@/services/evaluation'
import { DownloadReportDialog, ContinueUnavailableDialog, ScoringStandardDialog } from './EvaluationSimplifyDialogs'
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
    } catch (error) { setNotice(error instanceof Error ? error.message : "打开开发对话失败，请重试") }
    finally { repairOpening.current = false; setOpeningRepair(false) }
  }
  const startingRun = useRef(false)
  const t = useT()
  const state = useEvaluation()
  const dialog = useDialog()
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
  function viewRunCases(id: string, origin: "list" | "report" | "run") {
    setCaseSearch(""); setCasePage(1); setSelected([])
    const next = new URLSearchParams(searchParams)
    for (const key of ["run", "case", "view", "version", "scopeRun", "caseRun", "caseFrom", "retestReturn"]) next.delete(key)
    next.set("tab", "reports"); next.set("caseRun", id); next.set("caseFrom", origin)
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
    for (const key of ["tab", "run", "case", "view", "focusCase", "focusSession", "version", "scopeRun", "caseRun", "caseFrom", "retestReturn"]) next.delete(key)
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
  useEffect(() => { panelRef.current?.scrollTo({top:0,behavior:"instant"}) }, [section,importOpen,editorOpen,draft?.id,current?.id,versionId])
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
    if (!target) throw new Error("评测对象不可用")
    if (embedded) {
      const id = startRunBatch(objectId, name, list as EvalCase[], currentEvaluationEnvironment, (configuration?.executions || [models.execution]).map(execution=>({...models,execution})), configuration?.concurrency || 1, setup.original?.id, undefined, configuration?.parameters)?.[0]
      if (!id) throw new Error("评测启动失败，请重试。")
      setRunSetup(undefined)
      openView({ section: "runs", runId: id, report: true })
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
    const id = startRunBatch(objectId, name, list as EvalCase[], currentEvaluationEnvironment, (configuration?.executions || [models.execution]).map(execution=>({...models,execution})), configuration?.concurrency || 1, setup.original?.id, session.id, configuration?.parameters)?.[0]
    if (!id) {
      next.messages = [...next.messages, message("assistant", "本次评测未能启动，请检查运行条件后重试。")]
      publish()
      throw new Error(tr(useEvaluation.getState().error ? "models.storageFailed" : "models.startFailed"))
    }
    const run = useEvaluation.getState().runs[objectId]?.find(r => r.id === id)
    next.runId = undefined
    next.reportContext = [id]
    next.messages = [...next.messages, message("assistant", `已开始评测，共 ${list.length} 条用例，报告 ${run?.code || id}。可在右侧查看运行进度和评测结果。`)]
    publish()
    setRunSetup(undefined)
    setRunPage(1)
    openView({ section: "runs", runId: id, conversationId: session.id })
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
    dialog.show(() => <ConfirmDialog title={ids.length > 1 ? `删除所选 ${ids.length} 条用例？` : "删除这条用例？"}
      description="删除后无法恢复，已有评测报告保留" cancelText="取消" confirmText="删除" variant="danger"
      onConfirm={() => {
        if (!saveCases(objectId, (useEvaluation.getState().cases[objectId] || []).filter(item => !ids.includes(item.id)))) { setNotice("删除失败，请重试"); return }
        setSelected(current => current.filter(id => !ids.includes(id)))
        setNotice(`已删除 ${ids.length} 条用例`, true)
      }} />)
  }
  function samples() {
    const next: EvalCase[] = (["passed", "failed", "blocked"] as Outcome[]).map((outcome, index) => basicEvaluationSample({
      name: tr(`sample.${outcome}`),
      input: t(`proto.eval.input.${outcome}`, { name }),
      expected: tr(`expected.${outcome}`),
      source: sources[index + 1],
      outcome,
    }))
    const blocked = next.find(c => c.outcome === "blocked")!
    const failures = (["tool_unavailable", "timeout", "clarification_unmatched"] as const).map((demoFailure, index) => ({ ...structuredClone(blocked), id: crypto.randomUUID(), demoFailure, name: ["工具不可用", "执行超时", "澄清回复未匹配"][index] }))
    const sample = completeEvaluationSample(name)
    const finalTurn = sample.turns?.at(-1)
    if (finalTurn && sample.checks?.length) {
      finalTurn.checks = [...(finalTurn.checks ?? []), ...sample.checks]
      finalTurn.expected = [finalTurn.expected, ...sample.checks.map(check => check.text)].filter(Boolean).join("\n")
      sample.checks = []
      const evidence = sample.demoEvidence?.turns.at(-1)
      if (evidence && sample.demoEvidence?.overall) {
        evidence.judgments.push(...sample.demoEvidence.overall)
        sample.demoEvidence.overall = []
      }
    }
    const clarificationFailures = (["timeout", "model_error"] as const).map((reason) => ({
      ...structuredClone(blocked),
      id: crypto.randomUUID(),
      name: reason === "timeout" ? "澄清匹配超时" : "澄清匹配调用异常",
      demoFailure: "clarification_unmatched" as const,
      demoEvidence: { overall: [], turns: [{
        response: "", files: [], judgments: [],
        clarification: "实际追问：请确认查询所用的核算组织",
        clarificationFailure: reason,
      }] },
    }))
    if (!saveCases(objectId, [...cases, sample, ...next.filter(c => c.outcome !== "blocked"), { ...structuredClone(next[0]), id: crypto.randomUUID(), name: "判定服务超时（业务执行成功）", demoJudgingFailure: "timeout", demoJudgingDelayMs: 3000 }, ...failures, ...clarificationFailures])) return
    setNotice("已添加 9 条示例用例", true)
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
  function rerunItems(run: EvalRun) {
    const unsuccessful = unsuccessfulRunResults(run)
    const unavailable = busy ? "当前有评测正在进行，结束后再重跑。" : run.status === "stop_unconfirmed" ? "无法确认用例是否已停止执行。请先点「继续评测」完成确认。" : !resolveRerunModels(run.models,useSync.getState().models) ? "来源报告的模型已不可用。请在「评测用例」中运行新的评测。" : undefined
    return <>
        {unavailable && <div className="eval-rerun-unavailable" role="presentation">{unavailable}</div>}
        <DropdownMenu.Item disabled={!!unavailable} aria-description={unavailable} onSelect={() => requestRerun(run)}><DropdownMenu.ItemLabel>全部重跑（{run.results.length}）</DropdownMenu.ItemLabel></DropdownMenu.Item>
        <DropdownMenu.Item disabled={!!unavailable || !unsuccessful.length} aria-description={unavailable} onSelect={() => requestRerun(run, true)}><DropdownMenu.ItemLabel>重跑未通过和执行失败的用例（{unsuccessful.length}）</DropdownMenu.ItemLabel></DropdownMenu.Item>
    </>
  }
  function rerunMenu(run: EvalRun, primary = false, outlined = false) {
    const label = <>重跑 <Icon name="chevron-down" size="small" /></>
    return <DropdownMenu placement="bottom-end" gutter={0}>
      <DropdownMenu.Trigger asChild>
        <Button variant={primary ? "primary" : "secondary"} size="large" className="eval-menu-trigger eval-report-rerun" disabled={busy}>{label}</Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={fullscreen ? reportSurface.current : undefined}><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">
        {rerunItems(run)}
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu>
  }
  function repairAction(run: EvalRun, variant: "ghost" | "secondary") {
    if (runPhase(run) !== "completed") return null
    if (repairDisabledReason(objectId, run, !!evaluationRepairObject(objectId))) return null
    const issues=repairableResults(run)
    if(issues.length>1) return <DropdownMenu placement="bottom-end"><DropdownMenu.Trigger asChild><Button variant={variant} disabled={openingRepair}>{variant === "ghost" ? "修复" : "分析并修复"}</Button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content>
      <DropdownMenu.Item onSelect={()=>void repair(run)}>全部问题（{issues.length}）</DropdownMenu.Item>
      {issues.map(c=><DropdownMenu.Item key={c.id} onSelect={()=>void repair(run,c.id)}>{c.code} · {c.name}</DropdownMenu.Item>)}
    </DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu>
    return <Tooltip value={openingRepair ? "正在打开开发会话" : "先分析问题与修复方案，确认后修改原对象，再手动重跑"}>
      <Button variant={variant} className="eval-repair-action" disabled={openingRepair} onClick={() => void repair(run)}>{variant === "ghost" ? "修复" : "分析并修复"}</Button>
    </Tooltip>
  }
  function deleteReport(run: EvalRun) {
    setReportDeleteError(undefined)
    dialog.show(() => <ConfirmDialog title="删除报告？" description={`确认删除 ${run.code}？删除后无法恢复，已归档或下载的报告保留。`} confirmText="确认删除" cancelText="取消" variant="danger" onConfirm={() => {
      try { removeEvaluationReport(objectId, run.id); if (current?.id === run.id) openView({section:"reports"}) }
      catch (error) { setReportDeleteError({runId:run.id,message:error instanceof Error ? error.message : "删除失败"}) }
    }} />)
  }
  const [demoModelDown, setDemoModelDown] = useState(false)
  function unavailableModelMessage(run: EvalRun) {
    const catalog = demoModelDown ? [] : useSync.getState().models
    if (resolveRerunModels(run.models, catalog)) return undefined
    const available = (model?: EvalRunModels["execution"]) => !!model && catalog.some(item => item.id === model.id && item.provider === model.provider && item.version === model.version)
    const [role, model] = !available(run.models?.execution) ? ["执行模型", run.models?.execution] : ["评分模型", run.models?.judging]
    return `${role}「${model ? evaluationModelText(model) : "未记录"}」当前不可用，无法继续评测。可以稍后再试，或用其他模型运行新的评测。`
  }
  function newRunFrom(run: EvalRun) {
    const saved = useEvaluation.getState().cases[objectId] || []
    const list = saved.filter(item => run.results.some(result => result.id === item.id))
    configureRun(list.length ? list : saved, list.length ? "selected" : "all")
  }
  /** 继续评测：沿用原来的设置，不弹运行弹窗；模型或连接器不可用时本次不继续。 */
  function resumeRun(run: EvalRun) {
    const unavailable = unavailableModelMessage(run)
    if (unavailable) { dialog.show(() => <ContinueUnavailableDialog message={unavailable} close={dialog.close} onNewRun={() => newRunFrom(run)} />); return }
    const error = continueRun(objectId, run.id)
    if (error) { setNotice(error); return }
    setNotice("已继续评测：只处理没有结论的用例，已有结论的用例保持不变。", true)
  }
  /** 停止立即生效，不需要确认。 */
  function stopRun(run: EvalRun) { requestCancelRun(objectId, run.id) }
  function openDownload(run: EvalRun) {
    dialog.show(() => <DownloadReportDialog code={run.code || run.id} close={dialog.close}
      zipUnavailable={run.status === "stop_unconfirmed" ? "无法确认用例是否已停止执行，附件和产物可能不完整，暂时只能下载 HTML。先点「继续评测」完成确认后再打包。" : undefined}
      onDownload={withFiles => withFiles ? void previewReportZip(run) : exportReport(run)} />)
  }
  function showScoringStandard() { dialog.show(() => <ScoringStandardDialog close={dialog.close} />) }
  function archiveReport(run: EvalRun) {
    const next = {...reportArchive, [run.id]: { savedAt: Date.now(), objectId, run: structuredClone(run), phase: runPhase(run) }}
    try {
      localStorage.setItem("lingee.eval-archives.v1", JSON.stringify(next))
      setReportArchive(next)
    } catch { setNotice("归档失败，请检查浏览器存储。") }
  }
  const currentPhase = current ? runPhase(current) : undefined
  const currentCounts = current ? conclusionCounts(current) : undefined
  const currentActions = current && (
    <div className="eval-actions eval-current-actions eval-report-actions">
      {retestReturn && <Button variant="secondary" onClick={() => {restoreRetestFocus.current=true;openView({section:"runs",runId:retestReturn.id,report:true})}}>返回本次重跑</Button>}
      {currentPhase === "active" ? <Button variant="secondary" disabled={current.status === "stopping"} onClick={() => stopRun(current)}>停止评测</Button> : <>
        {currentPhase === "aborted" && <Button variant="primary" size="large" className="eval-report-continue" onClick={() => resumeRun(current)}>继续评测</Button>}
        {current.status !== "stop_unconfirmed" && <div className="eval-archive-action">
          <EvaluationActionWithHelp primary={currentPhase === "completed"} container={fullscreen ? reportSurface.current : undefined} title="归档报告有什么用？" contents="将本次报告与用例、评分标准、执行证据、附件和产物一并保存到项目的 evals/ 目录。归档副本会标明归档时的状态。" sharing="手动提交并推送归档文件后，团队成员拉取项目即可查看。"><Button variant={currentPhase === "completed" ? "primary" : "secondary"} size="large" className="eval-report-archive" onClick={() => archiveReport(current)}><Icon name="archive" size="small" />归档报告</Button></EvaluationActionWithHelp>
          <div className="eval-archive-feedback">{reportArchive[current.id] && <span className="eval-archive-status" role="status"><Icon name="circle-check" size="small" />报告已归档（{runPhaseLabels[(reportArchive[current.id].phase as keyof typeof runPhaseLabels) ?? "completed"] ?? "已完成"}）</span>}</div>
        </div>}
        {current.status !== "stop_unconfirmed" && rerunMenu(current)}
        {repairAction(current, "secondary")}
      </>}
      <DropdownMenu placement="bottom-end" gutter={0}>
        <DropdownMenu.Trigger className="eval-menu-trigger eval-report-detail-more">更多 <Icon name="chevron-down" size="small" /></DropdownMenu.Trigger>
        <DropdownMenu.Portal container={fullscreen ? reportSurface.current : undefined}><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">
          <DropdownMenu.Item onSelect={() => viewRunCases(current.id,"report")}>查看用例</DropdownMenu.Item>
          <DropdownMenu.Item disabled={currentPhase === "active" || preparingDownload} onSelect={() => openDownload(current)}>下载报告</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => void exportDiagnostic(current)}>导出诊断日志</DropdownMenu.Item>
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
      {activeRun && !current && <div className="eval-context-strip" role="status">{activeRun.code} 正在运行 <Button variant="ghost" onClick={() => openView({ section: "runs", runId: activeRun.id, report: true })}>查看进度</Button></div>}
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
                  <Button variant="primary" size="large" className="eval-case-run-button" disabled={busy || !selectedCases.length} onClick={() => configureRun(selectedCases, "selected")}>
                    <svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.6" /><path d="M8 6.8a.8.8 0 0 1 1.24-.67l4.3 3.2a.84.84 0 0 1 0 1.34l-4.3 3.2A.8.8 0 0 1 8 13.2z" /></svg>运行{selectedCases.length ? `（${selectedCases.length}）` : ""}
                  </Button>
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
                    <Button variant="ghost" disabled={busy || exportingCases} onClick={async () => {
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
                      } catch (error) { setNotice(error instanceof Error ? error.message : "用例导出失败") }
                      finally { setExportingCases(false) }
                    }}>导出</Button>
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
                    { value: "aborted", label: "已中止" },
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
                <Button variant="ghost" className="eval-report-standard-entry" onClick={showScoringStandard}>评分标准</Button>
                <IconButton icon="refresh" variant="ghost" className="eval-report-refresh" title="刷新报告列表" aria-label="刷新报告列表" disabled={refreshingReports} aria-busy={refreshingReports} onClick={() => void refreshReports()} />
              </div>
              {invalidRunRange && <p id="eval-date-error" className="eval-field-error" role="alert">开始日期不能晚于结束日期</p>}
</>}</div></div>
      {runSetup && <RunEvaluationDialog objectId={objectId} cases={runSetup.cases} sourceRun={runSetup.original} qualityOnly={runSetup.qualityOnly} name={name} count={runSetup.cases.length} totalCaseCount={currentCases.length} scope={tr(`models.${runSetup.scope}`)}
        breakdown={runSetup.original && runSetup.scope === "unsuccessful" ? `未通过和执行失败的用例 ${runSetup.cases.length} 条` : undefined}
        version={runSetup.original ? `${runSetup.original.code || runTitle(runSetup.original.started)}` : "当前用例"}
        originalModels={runSetup.original?.models} initial={runSetup.initial} defaults={runSetup.defaults} rerun={!!runSetup.original} missingCount={runSetup.missingCount}
        onClose={() => setRunSetup(undefined)} onStart={begin} />}
      <ControlledConfirmDialog open={blocker.state === "blocked"} title="放弃本次修改？" description="离开后，本次未保存的用例修改将被丢弃" confirmText="放弃并离开" cancelText="继续编辑" variant="danger"
        onConfirm={() => { if (blocker.state === "blocked") { setDraft(undefined); setImportOpen(false); blocker.proceed() } }}
        onClose={() => { if (blocker.state === "blocked") blocker.reset() }} />
      <style>{reportGradeStyle}</style><div className="eval-page-content">
      {state.error && <p role="alert">{tr("storageError")}</p>}
      <div aria-live="polite" className="eval-muted">
        {notice.text}
      </div>
      {importOpen ? <ImportCases objectId={objectId} close={() => setImportOpen(false)} onImported={() => { setImportOpen(false); setSelected([]); setCasePage(1) }} /> : locationError ? (
        <div className="eval-empty"><p role="alert">{locationError}</p><Button variant="secondary" onClick={() => openView({ section: "reports" })}>返回报告列表</Button></div>
      ) : editorOpen && draft && section === "cases" ? (
        <CaseEditor draft={draft} update={setDraft} editing={!!savedDraft} cancel={() => {
          if (!draftChanged) { setDraft(undefined); return }
          dialog.show(() => <ConfirmDialog title="放弃本次修改？" description="本次未保存的用例修改将被丢弃" cancelText="继续编辑" confirmText="放弃修改" variant="danger" onConfirm={() => setDraft(undefined)} />)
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
                    ? { section: "reports", runId: historicalRun.id, report: origin === "report" }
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
                  {tr("samples")}（仅原型）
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
                const batch = {id:run.id,batchId:run.batchId,executionModel:run.models ? {configId:run.models.execution.id} : undefined}
                const latest = latestReportForExecutionModel(batch, runs.map(item => ({
                  id:item.id,batchId:item.batchId,executionModel:item.models ? {configId:item.models.execution.id} : undefined,
                })))
                const phase = runPhase(run)
                const counts = conclusionCounts(run)
                const summary = qualitySummary(run.results)
                const elapsed = runActiveDuration(run, durationNow)
                const subState = runSubState(run)
                return (
                <div className="eval-row eval-run-row eval-report-card" key={run.id} data-phase={phase}>
                  <div className="eval-report-heading">
                    <button
                      type="button"
                      className="eval-report-code"
                      aria-label={`${phase === "active" ? "查看进度" : "查看报告"} ${run.code || runTitle(run.started)}`}
                      onClick={() => openView({ section: "runs", runId: run.id, report: phase !== "active" })}
                    >
                      {run.code || runTitle(run.started)}
                    </button>
                    <span className="eval-status" data-status={phase === "active" ? "running" : phase === "completed" ? "ended" : "cancelled"}>{runPhaseLabels[phase]}</span>
                    {subState && <span className="eval-muted eval-report-substate">{subState}</span>}
                    {isInLatestReportBatch(batch, latest) && <span className="eval-report-latest">{run.models?.execution ? `${evaluationModelText(run.models.execution)} · 最新` : "最新"}</span>}
                    {reportArchive[run.id] && <span className="eval-report-latest">已归档</span>}{run.sourceRunId && !run.recovery && <span className="eval-report-latest eval-report-retest">重跑</span>}
                  </div>
                  {phase === "active" && run.results.length > 0 && <ReportProgress run={run} inList onCase={id => openView({section:"runs",runId:run.id,resultId:id,report:true})} />}
                  <div className="eval-report-result">
                    <div className="eval-report-kpi"><span>平均分</span><div className="eval-report-kpi-value"><strong>{summary.mean ?? "—"}</strong>{summary.grade && <span className={`grade grade-${summary.grade}`}>{summary.grade}</span>}</div></div>
                    <div className="eval-report-findings">
                      <div className="eval-report-outcomes eval-report-conclusions" aria-label={`共 ${run.results.length} 条用例`}>
                        <span className="eval-metric-passed">通过 {counts.pass}</span>
                        <span className="eval-metric-failed">未通过 {counts.fail}</span>
                        <span className="eval-metric-unknown">执行失败 {counts.error}</span>
                        <span className="eval-status">未执行 {counts.skipped}</span>
                      </div>
                      {summary.blocked > 0 && <div className="eval-report-lowest">剔除阻塞后均分 {summary.nonblockedMean ?? "—"} · 含 {summary.blocked} 条环境问题用例，按 0 分计入</div>}
                      {phase !== "completed" && summary.count > 0 && <div className="eval-report-lowest">平均分基于 {summary.count} 条有评分的用例</div>}
                      {phase === "aborted" && <div className="eval-report-lowest eval-report-abort-reason" role="status">{abortReason(run).message}</div>}
                    </div>
                  </div>
                  <div className="eval-report-details">
                    <div className="eval-report-models">{run.models?.execution && <span title={run.models.execution.name}>执行模型 {evaluationModelText(run.models.execution)}</span>}</div>
                    <div className="eval-muted eval-report-metadata"><button className="eval-report-case-link" onClick={()=>viewRunCases(run.id,"list")}>{run.results.length} 条用例</button><span title="只统计实际执行的时间，不含中止和等待">总耗时 {elapsed === undefined ? "—" : evaluationDuration(elapsed)}</span><span>总点数 {billing.knownTotal?.toFixed(2) ?? "未记录"}{billing.knownTotal !== null && !billing.complete && " · 统计未完整"}</span></div>
                  </div>
                  <div className="eval-run-actions eval-report-secondary"><span className="eval-report-time">{runTitle(run.started)}</span>
                    {phase === "aborted" && <Button variant="primary" size="large" className="eval-report-continue" onClick={() => resumeRun(run)}>继续评测</Button>}
                    <Button variant={phase === "aborted" ? "secondary" : "primary"} size="large" className="eval-report-open" onClick={()=>openView({section:"runs",runId:run.id,report:phase !== "active"})}>{phase === "active" ? "查看进度" : "查看报告"}</Button>{repairAction(run,"ghost")}<DropdownMenu placement="bottom-end" gutter={0}><DropdownMenu.Trigger className="eval-report-more" aria-label={`更多 ${run.code}`}>更多<Icon name="chevron-down" size="small" /></DropdownMenu.Trigger>
                    <DropdownMenu.Portal><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">{phase !== "active" && rerunItems(run)}
                    <DropdownMenu.Item disabled={phase === "active" || run.status === "stop_unconfirmed" || !liveRuns.some(item => item.id === run.id)} className="eval-report-delete-item" onSelect={() => deleteReport(run)}><DropdownMenu.ItemLabel>删除</DropdownMenu.ItemLabel></DropdownMenu.Item>
                    <DropdownMenu.Item onSelect={() => void exportDiagnostic(run)}><DropdownMenu.ItemLabel>导出诊断日志</DropdownMenu.ItemLabel></DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu></div>{reportDeleteError?.runId === run.id && <p className="eval-report-delete-error" role="alert"><strong>报告删除失败</strong><span>{reportDeleteError.message}</span></p>}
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
              <section className="eval-report-preview eval-report-unified">
                <header className="eval-report-cover"><div className="eval-report-title-row">
                  <div className="eval-report-title-group">
                    <Button variant="ghost" icon="arrow-left" className="eval-report-back" aria-label="返回报告列表" title="返回报告列表" onClick={() => openView({section:"reports"})} />
                    <div className="eval-report-identity">
                    <h2>{name}</h2>
                    <div className="eval-report-identity-meta"><span className="eval-report-identity-code">{current.code}</span>
                      <span className="eval-status" data-status={currentPhase === "active" ? "running" : currentPhase === "completed" ? "ended" : "cancelled"}>{runPhaseLabels[currentPhase!]}</span>
                      {runSubState(current) && <span className="eval-muted eval-report-substate">{runSubState(current)}</span>}
                      <button type="button" className="eval-report-case-link eval-report-standard-link" onClick={showScoringStandard}>评分标准：M2R1 · 查看</button>
                    </div>
                  </div>
                  </div>
                  {currentActions}
                </div>
                {occupiesSlot(current) && <ReportProgress run={current} onCase={id=>{openView({section:"runs",runId:current.id,resultId:id})}}/>}
                </header>
                {currentPhase === "aborted" && currentCounts && <div className="eval-notice eval-abort-block" role="status">
                  <strong>已中止 · {abortReason(current).title}</strong>
                  <span>{abortReason(current).message}</span>
                  {current.stopRequestedAt && current.results.some(item => item.status === "cancelled") && <span>{`${current.results.filter(item => item.status === "cancelled").length} 条用例执行到一半被中断，继续评测时会从第 1 轮重新执行，可能重复写入业务数据；其他已有结果的用例不受影响。`}</span>}
                  <span className="eval-muted">没有结论的用例 {currentCounts.error + currentCounts.skipped} 条：执行失败 {currentCounts.error} · 未执行 {currentCounts.skipped}</span>
                  <div><Button variant="primary" onClick={() => resumeRun(current)}>继续评测</Button></div>
                </div>}
                {!retestSource || !!retestReturn || currentPhase === "active" || current.recovery ? null :
                  <EvaluationRetestComparison key={`retest-${current.id}`} source={retestSource} current={current}
                    open={expandedRetest === current.id} onToggle={() => setExpandedRetest(expandedRetest === current.id ? undefined : current.id)}
                    onSource={id => openView({section:"runs",runId:retestSource.id,resultId:id,report:true,retestReturn:current.id})}
                  />}
                <ReportPreview key={`preview-${current.id}`} html={currentReportHtml} focusSession={focusSession} focusCaseIndex={current.results.findIndex(c=>c.id===(resultId||focusCase))} onSession={id => {
                  const cases = buildReportData(current).cases
                  const index = cases.findIndex(item => item.sessionId === id)
                  if (index < 0) return
                  const [kind, target] = objectId.split(":")
                  const base = `/dev/${kind}/${encodeURIComponent(target)}/evaluation`
                  const query = new URLSearchParams(searchParams)
                  query.set("tab", "runs")
                  query.set("run", current.id)
                  query.set("view", "report")
                  query.set("focusSession",id)
                  if (current.results[index]) query.set("focusCase", current.results[index].id)
                  // 先把当前报告记成"定位到这条用例"，再打开执行会话；返回时直接后退，不新增历史记录。
                  if (!embedded) navigate(`${base}?${query}`, { replace: true })
                  navigate(`${base}/execution/${encodeURIComponent(current.id)}/${encodeURIComponent(id)}?${query}`, { state: { fromEvaluationReport: true } })
                }} />
              </section>
              {showDemoTools && currentPhase !== "completed" && <details className="eval-prototype-tools"><summary>异常恢复演示（仅原型）</summary>{currentPhase === "active" && <><Button variant="ghost" onClick={()=>simulateAwaitingContinue(objectId,current.id)}>模拟应用关闭导致中断</Button><Button variant="ghost" onClick={()=>requestCancelRun(objectId,current.id,true)}>模拟执行状态未确认</Button></>}<Button variant="ghost" onClick={()=>setDemoModelDown(value => !value)}>{demoModelDown ? "恢复模型可用" : "模拟执行模型不可用"}（仅原型）</Button></details>}
            </div>
          )}
        </>
      )}
      </div>
    </section>
    </div>
  )
}
