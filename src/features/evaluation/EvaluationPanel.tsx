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
import { recoverReviewQuality, startRunBatch, simulateAwaitingContinue, continueRun } from '@/services/evaluation'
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
  isActiveRun,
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
  const t = useT()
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
    } catch { if (request === downloadRequest.current) setNotice(t("proto.evalUi.report.downloadFailed")) }
    finally { if (request === downloadRequest.current) setPreparingDownload(false) }
  }
  const [reportArchive, setReportArchive] = useState<Record<string, { savedAt: number; objectId: string; run: EvalRun }>>(() => { try { return JSON.parse(localStorage.getItem("lingee.eval-archives.v1") || "{}") } catch { return {} } })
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
        if (useSync.getState().sessions.find(s => s.id === existing.session.id)?.status === "running") { setNotice(t("proto.evalUi.repair.busy")); return }
        if (scopeChanged) {
          registerEvaluationRepair(existing.session, draft, { objectType: target.objectType, objectId: target.objectId, runId: run.id, resultId })
          sessionService.prompt(existing.session.id, draft, useSync.getState().apply, usePrompt.getState().modelId)
        } else {
          document.querySelector<HTMLElement>('[data-component="prompt-input"][role="textbox"]')?.focus()
        }
        return
      }
      if (existing && useSync.getState().sessions.find(s => s.id === existing.session.id)?.status === "running" && scopeChanged) { setNotice(t("proto.evalUi.repair.sessionBusy")); return }
      const session = existing?.session || await createEditSession({ title: t("proto.evalUi.repair.sessionTitle", { name, code: run.code || run.id, time: runTitle(run.started) }), draft: "", projectId: target.projectId, target: target.editTarget, requireProject: true })
      if (!session) { setNotice(t("proto.evalUi.repair.projectUnavailable")); return }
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
    } catch (error) { setNotice(error instanceof Error ? error.message : t("proto.evalUi.repair.openFailed")) }
    finally { repairOpening.current = false; setOpeningRepair(false) }
  }
  const startingRun = useRef(false)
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
    if (unsaved) { setNotice(t("proto.evalUi.case.saveFirst")); return }
    const target = evaluationRepairObject(objectId)
    if (!target) return
    const session = await sessionService.create(target.projectId, t("proto.evalUi.chat.sessionTitle", { name }))
    saveEvaluationConversation({ session, objectId, objectName: name, messages: [], request: "", rule: "", files: [], drafts: [], adopted: {}, lastVisited: Date.now() })
    useSync.getState().apply({ type: "session.updated", session })
    setConversation(session.id)
    setNotice(t("proto.evalUi.case.newConversationNotice"), true)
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
  const filteredRuns = invalidRunRange ? [] : runs.filter(run => run.started >= startTime && run.started < endTime && (runStatusFilter === "all" || (runStatusFilter === "needs_attention" ? !!run.awaitingContinueAt || run.status === "stop_unconfirmed" : runStatusFilter === "ended" ? !isActiveRun(run) : isActiveRun(run) && !run.awaitingContinueAt && run.status !== "stop_unconfirmed")))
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
        if (isActiveRun(run) || !points.recorded || pointsComplete(points)) continue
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
    const change = historical ? "" : !prior ? t("proto.evalUi.case.newSuffix") : caseContentKey([prior]) !== caseContentKey([c]) ? t("proto.evalUi.case.modifiedSuffix") : ""
    const code = c.businessId || c.code
    return <>{code && <><span className="eval-case-code">{code}</span>{" · "}</>}{t("proto.evalUi.case.turnCount", { count: turnsOf(c).length })}{change}</>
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
  const durationNow = useEvaluationClock(section === "runs" && (current ? isActiveRun(current) : visibleRuns.some(isActiveRun)))
  const currentReportHtml = useMemo(
    () => current ? buildReportDocument(current, t, durationNow, "embedded", focusSession) : "",
    [current, t, durationNow, focusSession],
  )
  useEffect(() => { onEnvironmentChange?.(section === "runs" && current ? current.environment : currentEvaluationEnvironment) }, [section, current?.id, current?.environment, onEnvironmentChange])
  const result = current?.results.find((c) => c.id === resultId)
  const locationError = historical && !historicalRun ? t("proto.evalUi.location.historicalMissing") : !runId && (resultId || reportRequested) ? t("proto.evalUi.location.runIdMissing")
    : runId && !current ? t("proto.evalUi.location.runMissing")
    : resultId && !result ? t("proto.evalUi.location.resultMissing")
    : ""
  const selectedCases = cases.filter((c) => selected.includes(c.id))
  const selectedOutsideSearch = selectedCases.filter(c => !filteredCases.some(item => item.id === c.id)).length
  const selectionDetails = selectedOutsideSearch ? t("proto.evalUi.case.selectedOutsideSearch", { count: selectedOutsideSearch }) : ""
  const savedDraft = draft ? cases.find((c) => c.id === draft.id) : undefined
  const draftChanged = !!draft && (savedDraft ? JSON.stringify(draft) !== JSON.stringify(savedDraft) : !!(draft.checks?.length || draft.name.trim() || turnsOf(draft).some(t => t.input.trim() || t.checks?.length || t.expected.trim() || t.attachments.length || t.rules.length) || draft.attachments?.length))
  const unsaved = (editorOpen && draftChanged) || importOpen
  const blocker = useBlocker(unsaved)
  const activeRun = runs.find(isActiveRun)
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
    if (useEvaluation.getState().runs[objectId]?.some(isActiveRun)) throw new Error(tr("models.busy"))
    if (setup.original) {
      const locked = resolveRerunModels(setup.original.models, useSync.getState().models)
      if (!locked) throw new Error(t("proto.evalUi.rerun.modelMissing"))
      models = locked
    }
    if(setup.qualityOnly && setup.original){const id=recoverReviewQuality(objectId,setup.original.id);if(!id)throw Error(t("proto.evalUi.rerun.recoverFailed"));setRunSetup(undefined);openView({section:"runs",runId:id});return}
    const saved = useEvaluation.getState().cases[objectId] || []
    const list = setup.original ? setup.cases : setup.cases.map(item => saved.find(c => c.id === item.id))
    if (list.some(item => !item)) throw new Error(tr("models.casesChanged"))
    const target = evaluationRepairObject(objectId)
    if (!target) throw new Error(t("proto.evalUi.chat.targetUnavailable"))
    if (embedded) {
      const id = startRunBatch(objectId, name, list as EvalCase[], currentEvaluationEnvironment, (configuration?.executions || [models.execution]).map(execution=>({...models,execution})), configuration?.concurrency || 1, setup.original?.id, undefined, configuration?.parameters)?.[0]
      if (!id) throw new Error(t("proto.evalUi.start.failed"))
      setRunSetup(undefined)
      openView({ section: "runs", runId: id, report: true })
      return
    }
    const candidate = useEvaluationConversations.getState().items[setup.conversationSessionId || conversationId || ""]
    const existing = candidate?.objectId === objectId ? candidate : undefined
    const session = existing?.session || await sessionService.create(target.projectId, t("proto.evalUi.chat.sessionTitle", { name }))
    const conversation = existing || { session, objectId, objectName: name, messages: [], request: "", rule: "", files: [], drafts: [], adopted: {} }
    const scopeText = setup.original ? t("proto.evalUi.runScope.saved", { code: setup.original.code || setup.original.id, scope: tr(`models.${setup.scope}`) }) : tr(`models.${setup.scope}`)
    const message = (role: Message["role"], text: string): Message => ({ id: crypto.randomUUID(), sessionId: session.id, role, time: { created: Date.now(), completed: Date.now() }, parts: [{ id: crypto.randomUUID(), type: "text", text }] })
    // 确认后留存操作记录，不替用户伪造聊天指令。
    const userMessage = message("assistant", t("proto.evalUi.runScope.confirmed", { scope: scopeText, count: list.length }))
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
      next.messages = [...next.messages, message("assistant", t("proto.evalUi.start.notStarted"))]
      publish()
      throw new Error(tr(useEvaluation.getState().error ? "models.storageFailed" : "models.startFailed"))
    }
    const run = useEvaluation.getState().runs[objectId]?.find(r => r.id === id)
    next.runId = undefined
    next.reportContext = [id]
    next.messages = [...next.messages, message("assistant", t("proto.evalUi.start.started", { count: list.length, code: run?.code || id }))]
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
    dialog.show(() => <ConfirmDialog title={ids.length > 1 ? t("proto.evalUi.case.deleteSelected", { count: ids.length }) : t("proto.evalUi.case.deleteOne")}
      description={t("proto.evalUi.case.deleteDescription")} cancelText={t("proto.eval.cancel")} confirmText={t("proto.eval.delete")} variant="danger"
      onConfirm={() => {
        if (!saveCases(objectId, (useEvaluation.getState().cases[objectId] || []).filter(item => !ids.includes(item.id)))) { setNotice(t("proto.evalUi.case.deleteFailed")); return }
        setSelected(current => current.filter(id => !ids.includes(id)))
        setNotice(t("proto.evalUi.case.deleted", { count: ids.length }), true)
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
    setNotice(t("proto.evalUi.samples.added"), true)
  }
  async function exportDiagnostic(run: EvalRun) {
    if (isActiveRun(run)) return
    try {
      const {default: JSZip} = await import("jszip")
      const zip = new JSZip()
      zip.file("diagnostic.json", JSON.stringify({code:run.code,status:run.status,startedAt:run.started,endedAt:run.ended,concurrency:run.concurrency,models:run.models,source:"prototype",engineLogsAvailable:false}, null, 2))
      zip.file("summary.md", t("proto.evalUi.diagnostic.summary", { code: run.code ?? "", status: run.status }))
      zip.file("timeline.jsonl", run.results.map(item => JSON.stringify({caseId:item.id,code:item.code,status:item.status,timing:item.timing})).join("\n"))
      const url = URL.createObjectURL(await zip.generateAsync({type:"blob"}))
      const a = document.createElement("a"); a.href=url; a.download=`evaluation-diagnostic-${run.code || run.id}.zip`; a.click()
      setTimeout(()=>URL.revokeObjectURL(url),1000)
      setNotice(t("proto.evalUi.report.diagnosticExported"),true)
    } catch { setNotice(t("proto.evalUi.report.diagnosticFailed")) }
  }
  function exportReport(run: EvalRun) {
    if (isActiveRun(run)) return
    const content = buildReportDocument(run, t)
    const url = URL.createObjectURL(new Blob([content], { type: "text/html;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = t("proto.evalUi.report.htmlFilename", { name: run.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_"), code: run.code || runFileTime(run.started) })
    a.click()
    setNotice(t("proto.evalUi.report.downloaded"), true)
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
    const unavailable = busy ? t("proto.evalUi.rerun.busy") : !resolveRerunModels(run.models,useSync.getState().models) ? t("proto.evalUi.rerun.modelMissing") : undefined
    return <>
        {unavailable && <div className="eval-rerun-unavailable" role="presentation">{unavailable}</div>}
        {!run.stopRequestedAt && run.results.some(r=>r.demoQualityFailure && r.reviewTrace && r.quality?.state==="评分未完成") && <HelpTooltip.Root delayDuration={150}><HelpTooltip.Trigger asChild><DropdownMenu.Item disabled={!!unavailable} aria-description={unavailable} onSelect={()=>{configureRun(runCases(run),"all",run);setRunSetup(previous=>previous?{...previous,qualityOnly:true,cases:previous.cases.filter(c=>run.results.some(r=>r.id===c.id && r.quality?.state==="评分未完成"))}:previous)}}><DropdownMenu.ItemLabel>{t("proto.evalUi.rerun.recoverQuality")}</DropdownMenu.ItemLabel><Icon name="help" size="small" containerClass="eval-rejudge-help-icon" /></DropdownMenu.Item></HelpTooltip.Trigger><HelpTooltip.Portal container={fullscreen ? reportSurface.current : undefined}><HelpTooltip.Content className="eval-action-help eval-rejudge-help" side="top" sideOffset={6}>{t("proto.evalUi.rerun.recoverQualityHelp")}</HelpTooltip.Content></HelpTooltip.Portal></HelpTooltip.Root>}
        <DropdownMenu.Item disabled={!!unavailable} aria-description={unavailable} onSelect={() => requestRerun(run)}><DropdownMenu.ItemLabel>{t("proto.evalUi.rerun.all", { count: run.results.length })}</DropdownMenu.ItemLabel></DropdownMenu.Item>
        <DropdownMenu.Item disabled={!!unavailable || !unsuccessful.length} aria-description={unavailable} onSelect={() => requestRerun(run, true)}><DropdownMenu.ItemLabel>{t("proto.evalUi.rerun.failed", { count: unsuccessful.length })}</DropdownMenu.ItemLabel></DropdownMenu.Item>
    </>
  }
  function rerunMenu(run: EvalRun, primary = false, outlined = false) {
    const label = <>{t("proto.evalUi.rerun.label")} <Icon name="chevron-down" size="small" /></>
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
    if (repairDisabledReason(objectId, run, !!evaluationRepairObject(objectId))) return null
    const issues=repairableResults(run)
    if(issues.length>1) return <DropdownMenu placement="bottom-end"><DropdownMenu.Trigger asChild><Button variant={variant} disabled={openingRepair}>{variant === "ghost" ? t("proto.evalUi.repair.fix") : t("proto.evalUi.repair.analyze")}</Button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content>
      <DropdownMenu.Item onSelect={()=>void repair(run)}>{t("proto.evalUi.repair.all", { count: issues.length })}</DropdownMenu.Item>
      {issues.map(c=><DropdownMenu.Item key={c.id} onSelect={()=>void repair(run,c.id)}>{c.code} · {c.name}</DropdownMenu.Item>)}
    </DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu>
    return <Tooltip value={openingRepair ? t("proto.evalUi.repair.opening") : t("proto.evalUi.repair.help")}>
      <Button variant={variant} className="eval-repair-action" disabled={openingRepair} onClick={() => void repair(run)}>{variant === "ghost" ? t("proto.evalUi.repair.fix") : t("proto.evalUi.repair.analyze")}</Button>
    </Tooltip>
  }
  function deleteReport(run: EvalRun) {
    setReportDeleteError(undefined)
    dialog.show(() => <ConfirmDialog title={t("proto.evalUi.report.deleteTitle")} description={t("proto.evalUi.report.deleteDescription", { code: run.code ?? "" })} confirmText={t("proto.evalUi.report.deleteConfirm")} cancelText={t("proto.eval.cancel")} variant="danger" onConfirm={() => {
      try { removeEvaluationReport(objectId, run.id); if (current?.id === run.id) openView({section:"reports"}) }
      catch (error) { setReportDeleteError({runId:run.id,message:error instanceof Error ? error.message : t("proto.evalUi.report.deleteFailed")}) }
    }} />)
  }
  function archiveReport(run: EvalRun) {
    const next = {...reportArchive, [run.id]: { savedAt: Date.now(), objectId, run: structuredClone(run) }}
    try {
      localStorage.setItem("lingee.eval-archives.v1", JSON.stringify(next))
      setReportArchive(next)
    } catch { setNotice(t("proto.evalUi.report.archiveFailed")) }
  }
  const currentActions = current && (
    <div className="eval-actions eval-current-actions eval-report-actions">
      {retestReturn && <Button variant="secondary" onClick={() => {restoreRetestFocus.current=true;openView({section:"runs",runId:retestReturn.id,report:true})}}>{t("proto.evalUi.report.backToRetest")}</Button>}
      {isActiveRun(current) ? <Button variant="secondary" disabled={["stopping","stop_unconfirmed"].includes(current.status)} onClick={() => requestCancelRun(objectId,current.id)}>{t("proto.evalUi.report.stopRun")}</Button> : <>
        <div className="eval-archive-action">
          <EvaluationActionWithHelp primary container={fullscreen ? reportSurface.current : undefined} title={t("proto.evalUi.report.archiveHelpTitle")} contents={t("proto.evalUi.report.archiveHelpContents")} sharing={t("proto.evalUi.report.archiveHelpSharing")}><Button variant="primary" size="large" className="eval-report-archive" onClick={() => archiveReport(current)}><Icon name="archive" size="small" />{t("proto.evalUi.report.archive")}</Button></EvaluationActionWithHelp>
          <div className="eval-archive-feedback">{reportArchive[current.id] && <span className="eval-archive-status" role="status"><Icon name="circle-check" size="small" />{t("proto.evalUi.report.archived")}</span>}</div>
        </div>
        {rerunMenu(current)}
        {repairAction(current, "secondary")}
      </>}
      {current.awaitingContinueAt && <Button variant="primary" onClick={() => continueRun(objectId,current.id)}>{t("proto.evalUi.report.continueRun")}</Button>}
      <DropdownMenu placement="bottom-end" gutter={0}>
        <DropdownMenu.Trigger className="eval-menu-trigger eval-report-detail-more">{t("proto.evalUi.more")} <Icon name="chevron-down" size="small" /></DropdownMenu.Trigger>
        <DropdownMenu.Portal container={fullscreen ? reportSurface.current : undefined}><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">
          <DropdownMenu.Item onSelect={() => viewRunCases(current.id,"report")}>{t("proto.evalUi.report.viewCases")}</DropdownMenu.Item>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger disabled={isActiveRun(current)}>{t("proto.evalUi.report.download")} <Icon name="chevron-right" size="small" /></DropdownMenu.SubTrigger>
            <DropdownMenu.Portal container={fullscreen ? reportSurface.current : undefined}><DropdownMenu.SubContent className="eval-report-more-menu eval-scrollbars">
              <DropdownMenu.Item onSelect={() => exportReport(current)}>{t("proto.evalUi.report.downloadHtml")}</DropdownMenu.Item>
              <DropdownMenu.Item disabled={preparingDownload} onSelect={() => void previewReportZip(current)}>{t("proto.evalUi.report.downloadZip")}</DropdownMenu.Item>
            </DropdownMenu.SubContent></DropdownMenu.Portal>
          </DropdownMenu.Sub>
          <DropdownMenu.Item onSelect={() => void exportDiagnostic(current)}>{t("proto.evalUi.report.exportDiagnostic")}</DropdownMenu.Item>
        </DropdownMenu.Content></DropdownMenu.Portal>
      </DropdownMenu>
      {document.fullscreenEnabled && <Button variant="ghost" className="eval-report-fullscreen-toggle" aria-label={fullscreen ? t("proto.evalUi.report.exitFullscreen") : t("proto.evalUi.report.fullscreen")} title={fullscreen ? t("proto.evalUi.report.exitFullscreen") : t("proto.evalUi.report.fullscreen")} onClick={() => { void (fullscreen ? document.exitFullscreen() : reportSurface.current?.requestFullscreen()) }}><Icon name={fullscreen ? "fullscreen-exit" : "fullscreen-enter"} size="small" className="eval-fullscreen-icon" /></Button>}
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
        }} onViewRun={run => openView({ section: "runs", runId: run.id, report: !isActiveRun(run) })} />}
    {chatOpen && <EvaluationSplitter {...split.splitter} />}
    <section ref={panelRef} className="eval-panel eval-build-panel eval-scrollbars report-grade-theme" data-view={section} data-importing={importOpen || undefined} aria-label={t("proto.evalUi.workspace")}>
      {activeRun && !current && <div className="eval-context-strip" role="status">{t("proto.evalUi.run.running", { code: activeRun.code ?? "" })} <Button variant="ghost" onClick={() => openView({ section: "runs", runId: activeRun.id, report: true })}>{t("proto.evalUi.run.viewProgress")}</Button></div>}
<div className="eval-list-chrome" data-pinned={!current && !editorOpen && !importOpen || undefined}>      {!embedded && !current && <header className="eval-panel-header"><SessionToggleButton collapsed={!chatOpen} onToggle={() => setChatPreference(!chatOpen)} />{heading || <span>{name}</span>}</header>}<div className="eval-list-chrome-content">      {!embedded && !current && !editorOpen && <div className="eval-tabs">
        <SegmentedControl className="dev-page-tabs" aria-label={t("proto.evalUi.tabs.aria")} value={section}
          items={[{value:"cases",label:t("proto.evalUi.tabs.cases",{count:currentCases.length}),disabled:editorOpen},{value:"runs",label:t("proto.evalUi.tabs.reports",{count:runs.length}),disabled:editorOpen}]}
          onChange={value => {
            setImportOpen(false)
            if (value === "cases") { setCaseSearch(""); setCasePage(1) }
            openView({ section: value === "cases" ? "cases" : "reports" })
          }} />
      </div>}
{!editorOpen && !importOpen && !current && !historical && section === "cases" && <>              <div className="eval-case-controls" data-current={!historical || undefined}>
              {!!cases.length && !historical && <input className="eval-case-search" type="search" aria-label={t("proto.evalUi.case.searchAria")} placeholder={t("proto.evalUi.case.search")} value={caseSearch} onChange={e => { setCaseSearch(e.target.value); setCasePage(1); setSelected([]) }} />}
              {!!cases.length && !historical && <div className="eval-toolbar eval-case-toolbar">
                <div className="eval-actions eval-case-toolbar-actions">
                  <EvaluationActionWithHelp title={t("proto.evalUi.case.importHelpTitle")} contents={t("proto.evalUi.case.importHelpContents")} sharing={t("proto.evalUi.case.importHelpSharing")}><Button variant="secondary" size="large" className="eval-case-import-button" aria-label={t("proto.evalUi.case.importAria")} onClick={() => setImportOpen(true)}><svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-1M10 3v10.5m-3-3 3 3 3-3" /></svg>{t("proto.evalUi.case.import")}</Button></EvaluationActionWithHelp>
                  <Button variant="primary" size="large" className="eval-case-run-button" disabled={busy || !selectedCases.length} onClick={() => configureRun(selectedCases, "selected")}>
                    <svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.6" /><path d="M8 6.8a.8.8 0 0 1 1.24-.67l4.3 3.2a.84.84 0 0 1 0 1.34l-4.3 3.2A.8.8 0 0 1 8 13.2z" /></svg>{t("proto.evalUi.case.run")}{selectedCases.length ? t("proto.evalUi.countParen",{count:selectedCases.length}) : ""}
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
                    {caseSearch ? t("proto.evalUi.case.filtered",{count:filteredCases.length}) : tr("selectAll")}
                  </label>

                  {!!selectedCases.length && <><span aria-live="polite">{t("proto.evalUi.case.selected",{count:selectedCases.length})}</span><Button variant="ghost" onClick={() => setSelected([])}>{t("proto.evalUi.case.clearSelection")}</Button></>}
                  {!!selectedCases.length && <div className="eval-selection-actions">
                    <Button variant="ghost" className="eval-danger-action" onClick={() => removeCases(selectedCases.map(c => c.id))}>{t("proto.eval.delete")}</Button>
                    <Button variant="ghost" disabled={busy || exportingCases} onClick={async () => {
                      if (exportingCases) return
                      setExportingCases(true)
                      try {
                        const {exportEvaluationCases} = await import("@/services/evaluation-export")
                        const blob = await exportEvaluationCases(selectedCases)
                        const url = URL.createObjectURL(blob)
                        const link = document.createElement("a")
                        link.href=url
                        link.download=evaluationCaseExportFilename(t("proto.evalUi.case.exportProduct"),name,objectId.split(":").slice(1).join(":"),blob.type === "application/zip" ? "zip" : "xlsx")
                        link.click()
                        setTimeout(() => URL.revokeObjectURL(url),1000)
                      } catch (error) { setNotice(error instanceof Error ? error.message : t("proto.evalUi.case.exportFailed")) }
                      finally { setExportingCases(false) }
                    }}>{t("proto.evalUi.case.export")}</Button>
                  </div>}
                  </div>
              </>}
</>}{!editorOpen && !importOpen && !current && !historical && section === "runs" && <>              <div className="eval-date-filter" role="group" aria-label={t("proto.evalUi.run.filters")}>
                <EvaluationSelect id="eval-run-status" title={t("proto.evalUi.run.statusFilterTitle")} label={t("proto.evalUi.run.status")} value={runStatusFilter}
                  onChange={value => { setRunStatusFilter(value); setRunPage(1) }}
                  options={[
                    { value: "all", label: t("proto.evalUi.run.allStatus") },
                    { value: "active", label: t("proto.evalUi.run.active") },
                    { value: "needs_attention", label: t("proto.evalUi.run.needsAttention") },
                    { value: "ended", label: t("proto.evalUi.run.ended") },
                  ]} />
                <EvaluationSelect id="eval-run-range" title={t("proto.evalUi.run.rangeTitle")} label={t("proto.evalUi.run.range")} value={runRangePreset} onChange={applyRunRange} options={[
                  { value: "all", label: t("proto.evalUi.run.allTime") }, { value: "today", label: t("proto.evalUi.run.today") }, { value: "yesterday", label: t("proto.evalUi.run.yesterday") },
                  { value: "7", label: t("proto.evalUi.run.last7") }, { value: "30", label: t("proto.evalUi.run.last30") }, { value: "custom", label: t("proto.evalUi.run.custom") },
                ]} />
                {runRangePreset === "custom" ? <div className="eval-custom-date-range">
                <DatePicker label={t("proto.evalUi.run.startDate")} value={runStartDate} max={runEndDate || undefined} onChange={value => { setRunStartDate(value); setRunPage(1) }} />
                <span className="eval-muted">{t("proto.evalUi.run.rangeSeparator")}</span>
                <DatePicker label={t("proto.evalUi.run.endDate")} value={runEndDate} min={runStartDate || undefined} onChange={value => { setRunEndDate(value); setRunPage(1) }} />
                <Button variant="ghost" onClick={() => applyRunRange("all")}>{t("proto.evalUi.run.clearFilter")}</Button>
                </div> : runRangePreset !== "all" && <span className="eval-muted">{runStartDate} {t("proto.evalUi.run.rangeSeparator")} {runEndDate}</span>}
                <IconButton icon="refresh" variant="ghost" className="eval-report-refresh" title={t("proto.evalUi.run.refresh")} aria-label={t("proto.evalUi.run.refresh")} disabled={refreshingReports} aria-busy={refreshingReports} onClick={() => void refreshReports()} />
              </div>
              {invalidRunRange && <p id="eval-date-error" className="eval-field-error" role="alert">{t("proto.evalUi.run.invalidRange")}</p>}
</>}</div></div>
      {runSetup && <RunEvaluationDialog objectId={objectId} cases={runSetup.cases} sourceRun={runSetup.original} qualityOnly={runSetup.qualityOnly} name={name} count={runSetup.cases.length} totalCaseCount={currentCases.length} scope={tr(`models.${runSetup.scope}`)}
        breakdown={runSetup.original && runSetup.scope === "unsuccessful" ? t("proto.evalUi.start.breakdown", { count: runSetup.cases.length }) : undefined}
        version={runSetup.original ? `${runSetup.original.code || runTitle(runSetup.original.started)}` : t("proto.evalUi.start.currentCases")}
        originalModels={runSetup.original?.models} initial={runSetup.initial} defaults={runSetup.defaults} rerun={!!runSetup.original} missingCount={runSetup.missingCount}
        onClose={() => setRunSetup(undefined)} onStart={begin} />}
      <ControlledConfirmDialog open={blocker.state === "blocked"} title={t("proto.evalUi.case.discardTitle")} description={t("proto.evalUi.case.discardBlockedDescription")} confirmText={t("proto.evalUi.case.discardLeave")} cancelText={t("proto.evalUi.case.continueEditing")} variant="danger"
        onConfirm={() => { if (blocker.state === "blocked") { setDraft(undefined); setImportOpen(false); blocker.proceed() } }}
        onClose={() => { if (blocker.state === "blocked") blocker.reset() }} />
      <style>{reportGradeStyle}</style><div className="eval-page-content">
      {state.error && <p role="alert">{tr("storageError")}</p>}
      <div aria-live="polite" className="eval-muted">
        {notice.text}
      </div>
      {importOpen ? <ImportCases objectId={objectId} close={() => setImportOpen(false)} onImported={() => { setImportOpen(false); setSelected([]); setCasePage(1) }} /> : locationError ? (
        <div className="eval-empty"><p role="alert">{locationError}</p></div>
      ) : editorOpen && draft && section === "cases" ? (
        <CaseEditor draft={draft} update={setDraft} editing={!!savedDraft} cancel={() => {
          if (!draftChanged) { setDraft(undefined); return }
          dialog.show(() => <ConfirmDialog title={t("proto.evalUi.case.discardTitle")} description={t("proto.evalUi.case.discardDescription")} cancelText={t("proto.evalUi.case.continueEditing")} confirmText={t("proto.evalUi.case.discard")} variant="danger" onConfirm={() => setDraft(undefined)} />)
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
                }}><Icon name="arrow-left" size="small" />{searchParams.get("caseFrom") === "list" ? t("proto.evalUi.report.backToList") : t("proto.evalUi.report.backToDetail")}</Button>
                <h3>{t("proto.evalUi.case.historyTitle")} <span className="eval-case-history-code">{historicalRun.code}</span></h3>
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
                      {!historical && <div className="eval-case-row-actions"><Tooltip value={t("proto.eval.edit")}><IconButton variant="ghost" size="large" iconSize="small" className="eval-neutral-icon-action" icon="pencil" aria-label={t("proto.eval.edit")} onClick={() => setDraft(draft?.id === c.id ? draft : structuredClone(c))} /></Tooltip><Tooltip value={t("proto.eval.delete")}><IconButton variant="ghost" size="large" iconSize="small" className="eval-neutral-icon-action" icon="delete" aria-label={t("proto.eval.delete")} onClick={() => removeCases([c.id])} /></Tooltip></div>}
                    </div>
                    {expandedCases.includes(c.id) && <div id={`case-content-${c.id}`} className="eval-history-content"><CaseDetail value={c} embedded history={historicalRun ? buildReportData(historicalRun).cases[historicalRun.results.findIndex(item => item.id === c.id)] : undefined} /></div>}
                    </div>
                  ))}
                </>
              ) : (
                <div className="eval-empty">
                  {!cases.length && !historical ? <>
                    <Empty description={t("proto.eval.emptyCases")} />
                    <p className="eval-empty-description">{t("proto.evalUi.case.emptyHint")}</p>
                    <div className="eval-actions eval-empty-actions">
                      <EvaluationActionWithHelp title={t("proto.evalUi.case.importHelpTitle")} contents={t("proto.evalUi.case.importHelpContents")} sharing={t("proto.evalUi.case.importHelpSharing")}><Button variant="secondary" size="large" className="eval-case-import-button" aria-label={t("proto.evalUi.case.importAria")} onClick={() => setImportOpen(true)}><svg className="eval-case-action-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-1M10 3v10.5m-3-3 3 3 3-3" /></svg>{t("proto.evalUi.case.import")}</Button></EvaluationActionWithHelp>
                    </div>
                  </> : <Empty description={cases.length ? t("proto.evalUi.case.emptySearch") : t("proto.eval.cases")} />}
                </div>
              )}

              {!!filteredCases.length && <nav className="eval-pagination" aria-label={t("proto.evalUi.case.pagination")}>
                <span className="eval-muted">{t("proto.evalUi.case.pageSummary",{total:filteredCases.length,size:casePageSize})}</span>
                <div className="eval-actions">
                  <Button variant="ghost" disabled={currentCasePage === 1} onClick={() => setCasePage(currentCasePage - 1)}>{t("proto.evalUi.prev")}</Button>
                  <span aria-live="polite">{currentCasePage} / {casePageCount}</span>
                  <Button variant="ghost" disabled={currentCasePage === casePageCount} onClick={() => setCasePage(currentCasePage + 1)}>{t("proto.evalUi.next")}</Button>
                </div>
              </nav>}
              {showDemoTools && !historical && <details className="eval-prototype-tools" aria-label={t("proto.evalUi.samples.aria")}>
                <summary>{t("proto.evalUi.samples.title")}</summary>
                <Tooltip value={t("proto.evalUi.samples.hint")}><Button variant="ghost" className="eval-prototype-action" onClick={samples}>
                  {tr("samples")}{t("proto.evalUi.samples.onlyPrototype")}
                </Button></Tooltip>
                {reviewPrompt(objectId) && <Button variant="ghost" disabled={busy} onClick={()=>{
                  const sample=reviewCases(objectId)[0]
                  if(saveCases(objectId,[...currentCases,{...sample,name:sample.name+t("proto.evalUi.samples.scoreInterruptedSuffix"),demoQualityFailure:true}])) setNotice(t("proto.evalUi.samples.scoreInterruptedNotice"),true)
                }}>{t("proto.evalUi.samples.scoreInterrupted")}</Button>}
                {!!state.reviewFixes?.[objectId]?.length && <Button variant="ghost" disabled={busy} onClick={()=>{
                  useEvaluation.setState(s=>({reviewFixes:{...s.reviewFixes,[objectId]:[]}}))
                  setNotice(t("proto.evalUi.samples.replayNotice"),true)
                }}>{t("proto.evalUi.samples.replay")}</Button>}
              </details>}
            </div>
          )}
          {section === "runs" && !historical && !current && (
            <>
              {!filteredRuns.length && !invalidRunRange && (
                <div className="eval-empty">
                  <Empty description={runStartDate || runEndDate || runStatusFilter !== "all" ? t("proto.evalUi.run.emptyFiltered") : t("proto.evalUi.run.emptyList")} />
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
                return (
                <div className="eval-row eval-run-row eval-report-card" key={run.id}>
                  <div className="eval-report-heading">
                    <button
                      type="button"
                      className="eval-report-code"
                      aria-label={t("proto.evalUi.run.aria",{action:isActiveRun(run) ? t("proto.evalUi.run.viewProgress") : t("proto.evalUi.run.viewReport"),code:run.code || runTitle(run.started)})}
                      onClick={() => openView({ section: "runs", runId: run.id, report: !isActiveRun(run) })}
                    >
                      {run.code || runTitle(run.started)}
                    </button>
                    <span className="eval-status" data-status={!isActiveRun(run) ? "ended" : run.status}>{run.awaitingContinueAt ? t("proto.evalUi.run.pendingContinue") : !isActiveRun(run)?t("proto.evalUi.run.ended"):run.status==="stop_unconfirmed"?t("proto.evalUi.run.statusUnconfirmed"):run.status==="judging"?t("proto.evalUi.progress.judging"):status(run.status)}</span>
                    {isInLatestReportBatch(batch, latest) && <span className="eval-report-latest">{run.models?.execution ? `${evaluationModelText(run.models.execution)} · ${t("proto.evalUi.run.latest")}` : t("proto.evalUi.run.latest")}</span>}
                    {reportArchive[run.id] && <span className="eval-report-latest">{t("proto.evalUi.report.archived")}</span>}{run.sourceRunId && !run.recovery && <span className="eval-report-latest eval-report-retest">{t("proto.evalUi.run.retest")}</span>}
                    {isActiveRun(run) && <strong className="eval-report-completion">{t("proto.evalUi.run.finished",{done:finishedCaseCount(run),total:run.results.length})}</strong>}
                  </div>
                  {isActiveRun(run) && run.results.length > 0 && <ReportProgress run={run} inList onCase={id => openView({section:"runs",runId:run.id,resultId:id,report:true})} />}
                  <div className="eval-report-result">
                    <div className="eval-report-kpi"><span>{t("proto.evalUi.run.meanScore")}</span><div className="eval-report-kpi-value"><strong>{qualitySummary(run.results).mean ?? "—"}</strong>{qualitySummary(run.results).grade && <span className={`grade grade-${qualitySummary(run.results).grade}`}>{qualitySummary(run.results).grade}</span>}</div></div>
                    <div className="eval-report-kpi"><span>{t("proto.evalUi.run.passRate")}</span><div className="eval-report-kpi-value"><strong>{qualitySummary(run.results).count ? `${Math.round(qualitySummary(run.results).passed/qualitySummary(run.results).count*100)}%` : "—"}</strong>{qualitySummary(run.results).count>0 && <span>{qualitySummary(run.results).passed}/{qualitySummary(run.results).count}</span>}</div></div>
                    <div className="eval-report-findings">
                      {run.results.filter(r=>qualityOf(r).state==="质量未通过").sort((a,b)=>(qualityOf(a).total??100)-(qualityOf(b).total??100)).slice(0,1).map(r=><div key={r.id} className="eval-report-lowest"><span>{t("proto.evalUi.run.lowest",{code:r.code ?? "",score:qualityOf(r).total ?? "—"})}</span><span className="eval-report-reason">{qualityOf(r).issue}</span></div>)}
                      {qualitySummary(run.results).count<run.results.length && <div className="eval-report-lowest">{t("proto.evalUi.run.partiallyScored",{done:qualitySummary(run.results).count,total:run.results.length})}</div>}
                      <div className="eval-report-outcomes">{run.results.filter(r=>qualityOf(r).state==="质量未通过").length>0 && <span className="eval-metric-failed">{t("proto.evalUi.run.failedCount",{count:run.results.filter(r=>qualityOf(r).state==="质量未通过").length})}</span>}{qualitySummary(run.results).blocked>0 && <span className="eval-metric-unknown">{t("proto.evalUi.run.blockedCount",{count:qualitySummary(run.results).blocked})}</span>}{run.results.some(r=>qualityOf(r).total==null) && <span className="eval-status">{isActiveRun(run)?t("proto.evalUi.run.awaitingScore"):t("proto.evalUi.run.notScored")} {run.results.length-qualitySummary(run.results).count}</span>}</div>
                    </div>
                  </div>
                  <div className="eval-report-details">
                    <div className="eval-report-models">{run.models?.execution && <span title={run.models.execution.name}>{t("proto.evalUi.run.executionModel",{model:evaluationModelText(run.models.execution)})}</span>}{run.models?.judging && <span title={run.models.judging.name}>{t("proto.evalUi.run.judgingModel",{model:evaluationModelText(run.models.judging)})}</span>}</div>
                    <div className="eval-muted eval-report-metadata"><button className="eval-report-case-link" onClick={()=>viewRunCases(run.id,"list")}>{t("proto.eval.models.count",{count:run.results.length})}</button><span title={t("proto.evalUi.run.durationTitle")}>{t("proto.evalUi.run.duration",{duration:run.ended === undefined && !isActiveRun(run) ? "—" : evaluationDuration(Math.max(0, (run.ended ?? durationNow) - run.started))})}</span><span>{t("proto.evalUi.run.points",{points:billing.knownTotal?.toFixed(2) ?? t("proto.evalUi.run.notRecorded")})}{billing.knownTotal !== null && !billing.complete && t("proto.evalUi.run.pointsPartial")}</span></div>
                  </div>
                  <div className="eval-run-actions eval-report-secondary"><span className="eval-report-time">{runTitle(run.started)}</span><Button variant="primary" size="large" className="eval-report-open" onClick={()=>openView({section:"runs",runId:run.id,report:!isActiveRun(run)})}>{isActiveRun(run)?t("proto.evalUi.run.viewProgress"):t("proto.evalUi.run.viewReport")}</Button>{repairAction(run,"ghost")}<DropdownMenu placement="bottom-end" gutter={0}><DropdownMenu.Trigger className="eval-report-more" aria-label={t("proto.evalUi.run.moreAria",{code:run.code ?? ""})}>{t("proto.evalUi.more")}<Icon name="chevron-down" size="small" /></DropdownMenu.Trigger>
                    <DropdownMenu.Portal><DropdownMenu.Content className="eval-report-more-menu eval-scrollbars">{!isActiveRun(run) && rerunItems(run)}
                    <DropdownMenu.Item disabled={isActiveRun(run) || !liveRuns.some(item => item.id === run.id)} className="eval-report-delete-item" onSelect={() => deleteReport(run)}><DropdownMenu.ItemLabel>{t("proto.eval.delete")}</DropdownMenu.ItemLabel></DropdownMenu.Item>
                    <DropdownMenu.Item onSelect={() => void exportDiagnostic(run)}><DropdownMenu.ItemLabel>{t("proto.evalUi.report.exportDiagnostic")}</DropdownMenu.ItemLabel></DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu></div>{reportDeleteError?.runId === run.id && <p className="eval-report-delete-error" role="alert"><strong>{t("proto.evalUi.report.deleteFailed")}</strong><span>{reportDeleteError.message}</span></p>}
                </div>
                )
              })}
              {!!filteredRuns.length && <nav className="eval-pagination" aria-label={t("proto.evalUi.run.pagination")}>
                <span className="eval-muted">{t("proto.evalUi.run.pageSummary",{total:filteredRuns.length,size:runPageSize})}</span>
                <div className="eval-actions">
                  <Button variant="ghost" disabled={currentRunPage === 1} onClick={() => setRunPage(currentRunPage - 1)}>{t("proto.evalUi.prev")}</Button>
                  <span aria-live="polite">{currentRunPage} / {runPageCount}</span>
                  <Button variant="ghost" disabled={currentRunPage === runPageCount} onClick={() => setRunPage(currentRunPage + 1)}>{t("proto.evalUi.next")}</Button>
                </div>
              </nav>}
            </>
          )}
          {current && section === "runs" && (
            <div className="eval-report-surface" ref={reportSurface}>
              <section className="eval-report-preview eval-report-unified">
                <header className="eval-report-cover"><div className="eval-report-title-row">
                  <div className="eval-report-title-group">
                    <Button variant="ghost" icon="arrow-left" className="eval-report-back" aria-label={t("proto.evalUi.report.backToList")} title={t("proto.evalUi.report.backToList")} onClick={() => openView({section:"reports"})} />
                    <div className="eval-report-identity">
                    <h2>{name}</h2>
                    <div className="eval-report-identity-meta"><span className="eval-report-identity-code">{current.code}</span>
                      {!isActiveRun(current) && <span className="eval-status" data-status="ended">{t("proto.evalUi.run.ended")}</span>}
                    </div>
                  </div>
                  </div>
                  {currentActions}
                </div>
                {isActiveRun(current) && <ReportProgress run={current} onCase={id=>{openView({section:"runs",runId:current.id,resultId:id})}}/>}
                </header>
                {current.awaitingContinueAt && <p className="eval-notice" role="status">{t("proto.evalUi.report.awaitingContinue")}</p>}
                {current.status==="cancelled" && <p className="eval-notice">{t("proto.evalUi.report.cancelled")}</p>}
                {!retestSource || !!retestReturn || current.status !== "completed" || current.recovery ? null :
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
                  navigate(`${base}/execution/${encodeURIComponent(current.id)}/${encodeURIComponent(id)}?${query}`)
                }} />
              </section>
              {showDemoTools && isActiveRun(current) && <details className="eval-prototype-tools"><summary>{t("proto.evalUi.demo.recoverTitle")}</summary><Button variant="ghost" onClick={()=>simulateAwaitingContinue(objectId,current.id)}>{t("proto.evalUi.demo.awaitContinue")}</Button><Button variant="ghost" onClick={()=>requestCancelRun(objectId,current.id,true)}>{t("proto.evalUi.demo.stopUnconfirmed")}</Button></details>}
            </div>
          )}
        </>
      )}
      </div>
    </section>
    </div>
  )
}
