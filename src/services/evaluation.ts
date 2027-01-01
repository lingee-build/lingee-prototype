import { resolveEvaluationCase, type EvaluationParameters } from "./evaluation-placeholders"
import { qualityOf } from "./evaluation-quality"
import { reviewExecution, judge, profile } from "../mock/evaluation/review"
import { evaluationRegex, matchEvaluationText, normalizeEvaluationText } from "./evaluation-text"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { EvalRunModels } from "./evaluation-models"
export type Source = "tenant" | "thirdParty" | "personal" | "none"
export type EvalEnvironment = "sandbox" | "production"
// 原型环境来源；接入执行器时由本地测试连接上下文提供，不由用例填写。
export const currentEvaluationEnvironment: EvalEnvironment = "sandbox"
export const environmentLabel = (environment?: EvalEnvironment) => environment ? environment === "sandbox" ? "沙箱" : "生产" : "环境未记录"
export const executionIssues = {
  tool_unavailable: { stage: "工具调用", reason: "当前环境未提供所需工具", action: "检查技能依赖的工具是否已配置并可用，再继续评测" },
  connection_failed: { stage: "连接业务服务", reason: "无法连接业务服务，未取得业务数据", action: "检查连接配置和服务状态，恢复后继续评测" },
  timeout: { stage: "等待执行回复", reason: "执行超过默认等待时间，未取得完整回复", action: "检查服务响应情况，稍后重跑" },
  clarification_unmatched: { stage: "澄清回复", reason: "实际追问未匹配到配置的澄清回复", action: "根据实际追问补充澄清回复，再重跑" },
  auth_required: { stage: "追问", reason: "第 1 轮要求登录授权，评测无法代为授权", action: "" },
  journey_unresolved: { stage: "组件操作", reason: "第 1 轮的组件操作描述无法识别，组件操作未执行", action: "" },
  service_unavailable: { stage: "模型服务", reason: "执行模型服务不可用", action: "" },
  component_check_failed: { stage: "业务组件", reason: "第 1 轮没有打开组件「采购单」", action: "" },
  context_overflow: { stage: "执行", reason: "执行内容超出了模型上下文上限", action: "" },
  clarification_limit: { stage: "追问", reason: "第 1 轮追问超过 5 次", action: "" },
  clarification_invalid_option: { stage: "追问", reason: "第 1 轮追问的选项里没有预设答案「华东公司」", action: "" },
  mcp_ambiguous: { stage: "业务组件", reason: "第 1 轮的 MCP 预期能对应多个调用，无法判断是否满足", action: "" },
  clarification_multi_answer: { stage: "追问", reason: "第 1 轮为单选追问配置了多个答案", action: "" },
} as const
export type ExecutionIssue = keyof typeof executionIssues
export type Outcome = "passed" | "failed" | "blocked"
export interface EvalAttachment { id: string; name: string; size: number; data: string }
export type CheckKind = "natural" | "text" | "keyword" | "regex" | "file"
export const checkOperators = { all: "包含全部关键词", any: "包含任一关键词", none: "不包含任一关键词", regex: "匹配正则表达式", not_regex: "不匹配正则表达式", exists: "存在", not_exists: "不存在" }
export interface EvalCheck { kind?: CheckKind; operator?: keyof typeof checkOperators; id: string; text: string; required: boolean; condition?: string; reference?: string; files: EvalAttachment[] }
export interface FileEvidence { path: string; exists: boolean; checkedAt?: number; content?: string }
export interface CheckResult extends EvalCheck { fileEvidence?: FileEvidence; verdict: "passed" | "failed" | "unknown" | "na" | "skipped"; actual: string; evidence: string }
/** 仅原型：预先编写的执行材料与语义依据，不从预期结论倒推回复或文件。 */
export interface DemoJudgment { check: Pick<EvalCheck, "text" | "condition" | "reference">; verdict: CheckResult["verdict"]; actual: string; evidence: string }
export const clarificationFallbackReasons = {
  no_match: "没有匹配的澄清规则",
  timeout: "澄清匹配超时",
  model_error: "澄清匹配调用异常",
}
export type ClarificationFallbackReason = keyof typeof clarificationFallbackReasons
/** 业务组件轨迹的一步：期望、实际和结论。 */
export interface ComponentTraceStep { step: string; expected: string; actual: string; ok: boolean | null }
export interface DemoTurnEvidence { clarificationFailure?: ClarificationFallbackReason; response: string; tool?: string; toolResult?: string; clarification: string; files: string[]; judgments: DemoJudgment[]; componentTrace?: ComponentTraceStep[] }
/** 业务组件交互：打开哪个组件、模拟用户怎么操作、怎样算通过。 */
export interface EvalComponent { name: string; actions: string[]; checks: string[] }
export interface EvalTurn { component?: EvalComponent; placeholderError?: string; sourceFields?: Record<string,string>; checks?: EvalCheck[]; id: string; input: string; expected: string; inherit?: boolean; attachments: EvalAttachment[]; rules: { id: string; match: string; responses: (string | string[])[] }[] }
export function turnsOf(c: EvalCase): EvalTurn[] {
  return c.turns?.length ? c.turns : [{ id: c.id + "-turn", input: c.input, expected: c.expected, attachments: [], rules: [] }]
}
export interface EvalCase {
  code?: string
  demoEvidence?: { turns: DemoTurnEvidence[]; overall: DemoJudgment[] }
  demoQualityFailure?: boolean
  demoJudgingFailure?: "timeout" | "invalid"
  demoJudgingDelayMs?: number
  /** 演示：每轮执行时长（毫秒），默认 2400；慢速演示用例用来观察运行过程。 */
  demoTurnMs?: number
  demoFailure?: ExecutionIssue
  /** 演示评分：issue 和 deductions 指定扣分；improveOnRerun 表示重跑时按已修复评分。 */
  reviewTrace?: {scenario:string; fixed:boolean; artifact?:string; issue?:string; deductions?:Record<string,number>; improveOnRerun?:boolean; noDeductions?:boolean}
  /** 演示：环境问题在继续评测时恢复。 */
  demoRecoverOnRetry?: boolean
  difficulty?: string
  sourceMaterials?: string[]
  sourceProject?: string
  businessId?: string
  checks?: EvalCheck[]
  demo?: boolean
  turns?: EvalTurn[]
  attachments?: EvalAttachment[]
  id: string
  name: string
  input: string
  expected: string
  source: Source
  outcome: Outcome
}
export type PointsAmount = { execution: number; judging: number; missing: boolean; recorded: boolean }
export type PointsStatus = "loading" | "pending" | "complete" | "unavailable" | "missing" | "exhausted"
export interface EvalTurnResult extends EvalTurn {
  toolResult?: string
  componentTrace?: ComponentTraceStep[]
  pointsSnapshot?: PointsAmount
  pointsStatus?: PointsStatus
  pointsValueComplete?: boolean
  points?: { execution: number; judging: number }
  tool?: string
  issue?: ExecutionIssue
  checkResults?: CheckResult[]
  status: Outcome | "pending" | "running" | "cancelled" | "skipped"
  responseRecorded?: boolean
  response: string
  evidence: string
  clarification: string
  clarificationFallbackReason?: ClarificationFallbackReason
}
export interface EvalResult extends EvalCase {
  /** 继续评测时保留原结论的用例，模拟器不再推进。 */
  frozen?: boolean
  /** 继续评测时只重新评分的用例，到点后完成评分。 */
  rescoreAt?: number
  rescored?: boolean
  /** 被中断后重新执行的次数；上一次执行的点数计入 carriedPoints。 */
  interruptedRetries?: number
  /** 执行中断的来源：手动停止或系统中断。 */
  interruptedBy?: "manual" | "system"
  carriedPoints?: { execution: number; judging: number }
  quality?: import("./evaluation-quality").Quality
  /** 仅新运行记录计时；历史缺失不按轮次数反推。 */
  timing?: { started?: number; ended?: number }
  pointsSnapshot?: PointsAmount
  pointsStatus?: PointsStatus
  pointsValueComplete?: boolean
  judging?: boolean
  overallPointsSnapshot?: { amount?: number; complete: boolean }
  overallJudgingPoints?: number
  checkResults?: CheckResult[]
  execution?: "completed" | "error"
  verdict?: "passed" | "failed" | "unknown"
  roundResults?: EvalTurnResult[]
  status: Outcome | "pending" | "running" | "cancelled" | "skipped"
  responseRecorded?: boolean
  response: string
  evidence: string
  tool: string
}
export interface CaseSnapshot { version: string; capturedAt: number; cases: EvalCase[] }
export interface EvalRun {
  buildReport?: import("@/vendor/build-evaluation/report-html").ReportHtmlData
  placeholderData?: EvaluationParameters["data"]
  mcpSource?: string
  batchId?: string
  foundationClarificationFallback?: boolean
  concurrency?: number
  caseStartOffsets?: number[]
  recovery?: boolean
  awaitingContinueAt?: number
  /** 仅原型：中断后后台确认执行状态的截止时间，期间显示「进行中 · 正在确认执行状态」。 */
  verifyingUntil?: number
  /** 仅原型：确认失败时转为「异常 · 无法确认是否已停止」。 */
  demoVerifyFails?: boolean
  /** 仅原型：模型服务异常开始时间，期间显示「进行中 · 等待模型服务恢复」。 */
  modelRecoveringSince?: number
  /** 系统中断的原因；重新确认后仍保留为「未完成 · 系统中断」。 */
  systemInterruption?: string
  pausedDuration?: number
  /** 继续评测时已经执行的时长，用于计算继续后的完成时间。 */
  resumedElapsed?: number
  code?: string
  conversationId?: string
  caseSnapshot?: CaseSnapshot
  sourceRunId?: string
  hardRuleStop?: boolean
  models?: EvalRunModels
  pointsQuery?: { status: PointsStatus; queriedAt?: number; valueComplete?: boolean; amount?: PointsAmount }
  scoring?: {profile:string;judge:string}
  previousQuality?: Record<string,{total:number; evidence:string}>
  objectContentSummary?: string
  checkPolicySnapshot?: string
  environment?: EvalEnvironment
  objectType?: "skill" | "agent"
  id: string
  name: string
  ruleSnapshot?: string
  started: number
  ended?: number
  stopRequestedAt?: number
  stopReason?: string
  demoStopUnconfirmed?: boolean
  status: "running" | "judging" | "stopping" | "stop_unconfirmed" | "completed" | "cancelled" | "error"
  results: EvalResult[]
}
export const deletingEvaluationObjects = new Set<string>()
export const evaluationObjectUnavailable = (key: string) => deletingEvaluationObjects.has(key) || !!useEvaluation.getState().deletedObjects?.[key]
interface State {
  salesDemoLoaded?: boolean
  importSnapshots?: Record<string, { capturedAt: number; cases: EvalCase[] }[]>
  reviewFixes?: Record<string,string[]>
  reportSequences?: Record<string, number>
  caseCodes?: Record<string, Record<string, string>>
  deletedObjects?: Record<string, true>
  drafts: Record<string, EvalCase | undefined>
  cases: Record<string, EvalCase[]>
  runs: Record<string, EvalRun[]>
  error: boolean
}
/** 字段顺序不影响内容；用例顺序保留，运行结果字段不参与版本比较。 */
export function caseContentKey(cases: EvalCase[]): string {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([key, v]) => v !== undefined && key !== "outcome" && key !== "code").sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, canonical(v)])) : value
  return JSON.stringify(canonical(cases))
}
/** 内存中共享不可变快照，旧记录按内容合并，报告编号及结果不变。 */
export function normalizeCaseVersions(runs: Record<string, EvalRun[]>): Record<string, EvalRun[]> {
  return Object.fromEntries(Object.entries(runs).map(([key, records]) => {
    const versions = new Map<string, CaseSnapshot>()
    const snapshots = new Map<string, CaseSnapshot>()
    for (const run of [...records].sort((a, b) => a.started - b.started || (Number(a.caseSnapshot?.version.slice(1)) || 0) - (Number(b.caseSnapshot?.version.slice(1)) || 0))) {
      if (!run.caseSnapshot) continue
      const content = caseContentKey(run.caseSnapshot.cases)
      let snapshot = versions.get(content)
      if (!snapshot) {
        snapshot = { ...run.caseSnapshot, version: `V${versions.size + 1}` }
        versions.set(content, snapshot)
      }
      snapshots.set(run.id, snapshot)
    }
    return [key, records.map(run => snapshots.has(run.id) ? { ...run, caseSnapshot: snapshots.get(run.id) } : run)]
  }))
}
/** 持久化仅保存一份版本内容，运行通过引用关联；兼容旧的内嵌快照。 */
export function packCaseVersions(runs: Record<string, EvalRun[]>) {
  const snapshots: Record<string, CaseSnapshot> = {}
  const packed = Object.fromEntries(Object.entries(runs).map(([key, records]) => [key, records.map(run => {
    if (!run.caseSnapshot) return run
    const ref = JSON.stringify([key, run.caseSnapshot.version])
    snapshots[ref] = run.caseSnapshot
    const { caseSnapshot: _snapshot, ...rest } = run
    return { ...rest, caseSnapshotRef: ref }
  })]))
  return { runs: packed, snapshots }
}
export function unpackCaseVersions(runs: Record<string, EvalRun[]>, snapshots: Record<string, CaseSnapshot> = {}) {
  const restored = Object.fromEntries(Object.entries(runs).map(([key, records]) => [key, records.map(record => {
    const { caseSnapshotRef, ...run } = record as EvalRun & { caseSnapshotRef?: string }
    return caseSnapshotRef && snapshots[caseSnapshotRef] ? { ...run, caseSnapshot: snapshots[caseSnapshotRef] } : run
  })]))
  return normalizeCaseVersions(restored)
}
let storageWriteSucceeded = true
/** 演示：每轮执行时长。 */
const turnMs = (c: { demoTurnMs?: number }) => c.demoTurnMs ?? 2400
/** 演示：包含慢速演示用例时，停止、确认执行状态、等待模型恢复也停留更久。 */
const demoSlow = (run: EvalRun) => run.results.some(r => r.demoTurnMs)
export const isActiveRun = (run: EvalRun) => ["running", "judging", "stopping", "stop_unconfirmed"].includes(run.status)

/** 面向用户的评测状态：进行中 / 已完成 / 未完成 / 异常。由用例结论推导，不照搬后端运行状态。 */
export type RunPhase = "active" | "completed" | "aborted" | "abnormal"
export const runPhaseLabels: Record<RunPhase, string> = { active: "进行中", completed: "已完成", aborted: "未完成", abnormal: "状态待确认" }
export type ConclusionKind = "pass" | "fail" | "error" | "skipped" | "active"
export const conclusionLabels: Record<Exclude<ConclusionKind, "active">, string> = { pass: "通过", fail: "未通过", error: "执行失败", skipped: "未执行" }
/** 执行失败的来源：让用户知道问题出在哪一方。 */
export type ConclusionSource = "手动中止执行" | "评测被系统中断" | "评测环境或服务出错" | "执行过程未授权" | "用例或运行参数有问题"
export interface CaseConclusion { kind: ConclusionKind; label: string; reason?: string; hint?: string; source?: ConclusionSource }
const envIssues: ExecutionIssue[] = ["tool_unavailable", "connection_failed"]
/**
 * 用例结论只有四个：通过 / 未通过 / 执行失败 / 未执行；小字写原因。
 * 提示只写原因，不写操作，不提分数；执行失败的提示以来源开头（ConclusionSource）。
 */
export function caseConclusion(result: EvalResult): CaseConclusion {
  if (result.judging) return { kind: "active", label: "评分中" }
  if (result.status === "pending") return { kind: "active", label: "排队中" }
  if (result.status === "running") return { kind: "active", label: "执行中" }
  const rounds = result.roundResults || []
  const placeholder = rounds.find(turn => turn.placeholderError)
  const failed = (source: ConclusionSource, reason: string, detail: string): CaseConclusion => ({ kind: "error", label: "执行失败", reason, source, hint: `${source}：${detail}` })
  if (result.status === "skipped") return placeholder && rounds.every(turn => turn.placeholderError)
    ? placeholderConclusion(placeholder, rounds)
    : { kind: "skipped", label: "未执行", hint: "还没有发给被测对象。" }
  if (result.status === "cancelled") return result.interruptedBy === "system"
    ? failed("评测被系统中断", "执行中断", "中断时这条用例正在执行。")
    : failed("手动中止执行", "执行中断", "中止时这条用例正在执行。")
  const issue = rounds.find(turn => turn.issue)?.issue ?? (result.status === "blocked" ? result.demoFailure ?? "tool_unavailable" : undefined)
  const quality = qualityOf(result)
  if ((issue && envIssues.includes(issue)) || quality.state === "环境阻塞")
    return failed("评测环境或服务出错", "环境问题", `${executionIssues[issue && envIssues.includes(issue) ? issue : "tool_unavailable"].reason}。`)
  if (issue === "service_unavailable") return failed("评测环境或服务出错", "服务异常", `${executionIssues.service_unavailable.reason}。`)
  if (issue === "auth_required") return failed("执行过程未授权", "需要授权", `${executionIssues.auth_required.reason}。`)
  if (issue === "journey_unresolved") return failed("用例或运行参数有问题", "用例中组件操作描述无法识别", `${executionIssues.journey_unresolved.reason}。`)
  if (issue === "mcp_ambiguous") return failed("用例或运行参数有问题", "用例中 MCP 预期描述有歧义", `${executionIssues.mcp_ambiguous.reason}。`)
  // 单选追问配了多个答案是用例写错，系统能明确识别，归为执行失败；预设答案不在产物给出的选项里才算未通过。
  if (issue === "clarification_multi_answer") return failed("用例或运行参数有问题", "用例中单选追问配置了多个答案", `${executionIssues.clarification_multi_answer.reason}。`)
  const unscoredFailures: Partial<Record<ExecutionIssue, string>> = {
    timeout: "执行超时", component_check_failed: "组件检查未通过", context_overflow: "上下文超限",
    clarification_limit: "追问次数过多", clarification_invalid_option: "追问选项不符",
  }
  if (issue && unscoredFailures[issue]) return { kind: "fail", label: "未通过", reason: unscoredFailures[issue], hint: issue === "timeout" ? "执行超过等待时间，未取得完整回复。" : `${executionIssues[issue].reason}。` }
  // 现在追问没有匹配到自动回复时会提交空答案继续执行并照常评分；只有旧版本运行中因此中止的多轮用例会走到这里，按用例问题显示。
  if (issue === "clarification_unmatched" && turnsOf(result).length > 1) {
    const at = rounds.findIndex(turn => turn.issue === "clarification_unmatched")
    const asked = rounds[at]?.clarification?.match(/实际追问：(.+)/)?.[1]?.trim()
    return failed("用例或运行参数有问题", "用例未配置追问的自动回复", `第 ${at + 1} 轮被测对象追问了「${asked ?? "…"}」，用例没有配置对应的自动回复。`)
  }
  if (quality.total !== undefined) return quality.total >= 60 ? { kind: "pass", label: "通过" }
    : { kind: "fail", label: "未通过", reason: "得分不足", hint: quality.issue ? quality.issue : "未达到预期结果。" }
  if (result.demoQualityFailure || result.demoJudgingFailure) return failed("评测环境或服务出错", "评分失败", "评分服务超时，执行结果已保留。")
  const verdict = verdictLabel(result)
  if (verdict === "通过") return { kind: "pass", label: "通过" }
  if (verdict === "不通过") return { kind: "fail", label: "未通过", reason: "未满足预期结果", hint: resultIssueSummary(result) || "未满足预期结果。" }
  if (placeholder) return placeholderConclusion(placeholder, rounds)
  return failed("评测环境或服务出错", "结果无法确认", "没有取得完整的执行记录。")
}
/** 运行参数相关的执行失败：按来源区分会话变量、用户输入、运行参数。 */
function placeholderConclusion(turn: NonNullable<EvalResult["roundResults"]>[number], rounds: NonNullable<EvalResult["roundResults"]>): CaseConclusion {
  const n = rounds.indexOf(turn) + 1
  const text = turn.placeholderError ?? ""
  const name = /\{\{\s*(?:var\.)?([^}\s]+)\s*\}\}/.exec(text)?.[1] ?? ""
  const source: ConclusionSource = "用例或运行参数有问题"
  const failed = (reason: string, detail: string): CaseConclusion => ({ kind: "error", label: "执行失败", reason, source, hint: `${source}：${detail}` })
  if (/变量未定义/.test(text)) return failed("用例中会话变量未定义", `第 ${n} 轮引用的变量${name ? `「${name}」` : ""}在前面的轮次没有定义。`)
  if (/为空/.test(text)) return failed("用户输入为空", `第 ${n} 轮的用户输入替换参数后为空。`)
  return failed("运行参数缺失", `第 ${n} 轮引用的运行参数${name ? `「${name}」` : ""}没有填写。`)
}
export function conclusionCounts(run: EvalRun) {
  const counts: Record<ConclusionKind, number> = { pass: 0, fail: 0, error: 0, skipped: 0, active: 0 }
  // 评测进行中还在排队的用例也算未执行：一轮都还没有发给产物。
  for (const result of run.results) counts[result.status === "pending" && !result.judging ? "skipped" : caseConclusion(result).kind]++
  return counts
}
export function runPhase(run: EvalRun): RunPhase {
  if (run.status === "stop_unconfirmed") return "abnormal"
  if (run.awaitingContinueAt) return run.verifyingUntil && Date.now() < run.verifyingUntil ? "active" : "aborted"
  if (["running", "judging", "stopping"].includes(run.status)) return "active"
  return run.results.every(result => ["pass", "fail"].includes(caseConclusion(result).kind)) ? "completed" : "aborted"
}
/** 进行中、异常占名额；已完成、未完成不占。异常时用例可能还在执行。 */
export const occupiesSlot = (run: EvalRun) => ["active", "abnormal"].includes(runPhase(run))
/**
 * 未完成、异常的子状态和原因。提示只写原因，不写操作。
 * 未完成只有手动停止、系统中断两个子状态；跑到最后但有用例失败时没有子状态。
 */
export function abortReason(run: EvalRun): { title: string; message: string } {
  if (run.status === "stop_unconfirmed") return run.stopRequestedAt
    ? { title: "停止失败", message: "无法停止正在执行的用例。" }
    : { title: "无法确认是否已停止", message: "无法确认用例是否已停止执行。" }
  // 系统中断不区分具体原因，界面统一提示。
  if (run.awaitingContinueAt || run.status === "error" || run.systemInterruption) return { title: "系统中断", message: "评测被系统中断。" }
  if (run.stopRequestedAt) return { title: "手动停止", message: "" }
  return { title: "", message: "" }
}
/** 子状态：进行中为执行中、评分中、正在停止、正在确认执行状态、等待模型服务恢复；进度只在进度条里显示。 */
export function runSubState(run: EvalRun) {
  const phase = runPhase(run)
  if (phase === "aborted" || phase === "abnormal") return abortReason(run).title
  if (phase !== "active") return ""
  if (run.status === "stopping") return "正在停止"
  if (run.awaitingContinueAt) return "正在确认执行状态"
  if (run.modelRecoveringSince) return "等待模型服务恢复"
  const executed = run.results.every(result => !["pending", "running"].includes(result.status))
  return executed ? "评分中" : "执行中"
}
/** 徽章里「主状态 · 子状态」的子状态：执行中、评分中由进度条图例表达，不写进徽章；正在停止写进徽章，停止按钮只置灰。 */
export function badgeSubState(run: EvalRun) {
  const sub = runSubState(run)
  return sub === "执行中" || sub === "评分中" ? "" : sub
}
/**
 * 计入平均分的得分：有分数按实际得分；环境问题按 0 分（Foundation）；
 * 没有分数的未通过按 0 分（Build 规则）；其他执行失败和未执行不计入。
 */
export function caseScore(result: EvalResult): number | undefined {
  const total = qualityOf(result).total
  if (total !== undefined) return total
  return caseConclusion(result).kind === "fail" ? 0 : undefined
}
/** 没有分数、按 0 分计入的未通过用例。 */
export const zeroScoredFailure = (result: EvalResult) => qualityOf(result).total === undefined && caseConclusion(result).kind === "fail"
/** 不修改用例或产物，重新执行结果多半相同的原因；继续评测前提示。 */
export const unchangedRetryReasons = ["需要授权", "用例中组件操作描述无法识别", "用例中 MCP 预期描述有歧义", "用例中单选追问配置了多个答案", "用例未配置追问的自动回复", "用例中会话变量未定义", "用户输入为空", "运行参数缺失"]
/** 计数悬浮提示：一句话说明结论的意思，下面按类别列出包含的情况；只写原因，不提分数。页面、报告和下载的报告共用这一份。 */
export interface ConclusionScope { summary: string; items: [string, string][] }
export const conclusionScopeDetails: Record<"fail" | "error" | "skipped", ConclusionScope> = {
  fail: { summary: "被测对象的表现没有达到要求。", items: [
    ["得分不足", "得分低于 60 分"],
    ["业务组件", "没有打开或检查未通过、调用工具的方式不符合要求、重复打开或一轮打开超过 5 个"],
    ["追问", "超过 5 次、选项中没有预设答案"],
    ["其他", "执行超时、内容超出模型上下文上限"],
  ] },
  error: { summary: "评测没能完成这条用例，不代表被测对象有问题。", items: [
    ["手动中止执行", "中止时这条用例正在执行"],
    ["评测被系统中断", "应用关闭、账号切换、模型服务长时间不可用等"],
    ["评测环境或服务出错", "业务服务连接失败、工具或组件不可用、组件加载或回传超时、模型或评分服务出错"],
    ["执行过程未授权", "被测对象要求登录或授权"],
    ["用例或运行参数有问题", "组件操作描述无法识别、MCP 预期有歧义、会话变量未定义、缺少组件弹窗步骤、运行参数未填写等"],
  ] },
  skipped: { summary: "用例还在排队，或评测中止时未开始执行，没有发给过被测对象。", items: [] },
}
/** 读屏用的纯文本。 */
export const conclusionScopeText = (scope: ConclusionScope) => [scope.summary, ...scope.items.map(([label, text]) => `${label}：${text}。`)].join("")
export const conclusionScopes = {
  fail: conclusionScopeText(conclusionScopeDetails.fail),
  error: conclusionScopeText(conclusionScopeDetails.error),
  skipped: conclusionScopeText(conclusionScopeDetails.skipped),
} as const
/** 总耗时只统计实际执行的时间，不含中止和等待。 */
export function runActiveDuration(run: EvalRun, now = Date.now()) {
  const end = run.awaitingContinueAt ?? run.ended ?? (runPhase(run) === "active" ? now : undefined)
  return end === undefined ? undefined : Math.max(0, end - run.started - (run.pausedDuration || 0))
}
export const finishedCaseCount = (run: EvalRun) => run.results.filter(c => !c.judging && !["pending", "running"].includes(c.status)).length

/** 查询中的请求不跨页面存活；旧版无点数值快照的查询时间也不能冒充可信快照。 */
export function restorePointQueries(runs: State["runs"]): State["runs"] {
  return Object.fromEntries(Object.entries(runs).map(([key, list]) => [key, list.map(run => {
    const query = run.pointsQuery
    if (!query || query.status !== "loading" && query.amount) return run
    const status: PointsStatus = "unavailable"
    return { ...run, pointsQuery: { ...query, status, queriedAt: query.amount ? query.queriedAt : undefined },
      results: run.results.map(c => ({ ...c, pointsStatus: status,
        roundResults: c.roundResults?.map(t => ({ ...t, pointsStatus: status })) })) }
  })]))
}
// 本地原型按用户要求一次性清空既有运行；新运行及当前用例继续保留。
const localRunReset = "20261104-clear-runs-1"
const isLocalPrototype = () => typeof window !== "undefined" && ["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname)
export const useEvaluation = create<State>()(
  persist((): State => ({ drafts: {}, cases: {}, runs: {}, error: false }), {
    name: "lingee.evaluation.v1",
    partialize: ({ salesDemoLoaded, importSnapshots, cases, runs, drafts, deletedObjects, caseCodes, reportSequences, reviewFixes }) => ({ salesDemoLoaded, importSnapshots, reviewFixes, reportSequences, caseCodes, cases, ...packCaseVersions(restorePointQueries(runs)), drafts, deletedObjects }),
    storage: {
      getItem: (key) => {
        try {
          const value = localStorage.getItem(key)
          if (!value) return null
          const saved = JSON.parse(value)
          if (isLocalPrototype() && saved.localRunReset !== localRunReset) {
            saved.state = { ...saved.state, runs: {}, snapshots: {} }
            saved.localRunReset = localRunReset
            localStorage.setItem(key, JSON.stringify(saved))
          }
          if (saved.state?.runs) saved.state.runs = restorePointQueries(unpackCaseVersions(saved.state.runs, saved.state.snapshots))
          if (saved.state) {
            const state = saved.state as State
            state.caseCodes ||= {}
            state.reportSequences ||= {}
            for (const key of new Set([...Object.keys(state.cases || {}), ...Object.keys(state.runs || {})])) {
              const registry = state.caseCodes[key] ||= {}
              let sequence = Math.max(state.reportSequences[key] || 0, ...(state.runs[key] || []).map(r => Number(r.code?.slice(3)) || 0))
              for (const run of [...(state.runs[key] || [])].sort((a, b) => a.started - b.started)) {
                run.code ||= `ER-${String(++sequence).padStart(4, "0")}`
              }
              state.reportSequences[key] = sequence
              for (const run of [...(state.runs[key] || [])].reverse()) {
                if (run.caseSnapshot) run.caseSnapshot.cases = assignCaseCodes(run.caseSnapshot.cases, registry)
                run.results = assignCaseCodes(run.results, registry)
              }
              if (state.cases[key]) state.cases[key] = assignCaseCodes(state.cases[key], registry)
            }
          }
          return saved
        } catch {
          return null
        }
      },
      setItem: (key, value) => {
        try {
          localStorage.setItem(key, JSON.stringify(isLocalPrototype() ? { ...value, localRunReset } : value))
          storageWriteSucceeded = true
        } catch {
          storageWriteSucceeded = false
          queueMicrotask(() => {
            if (!storageWriteSucceeded && !useEvaluation.getState().error) useEvaluation.setState({ error: true })
          })
        }
      },
      removeItem: (key) => localStorage.removeItem(key),
    },
  }),
)
const salesDemoKey = "skill:sale-order-management-eval-demo"
let salesDemoLoad: Promise<void> | undefined

export function loadSalesEvaluationDemo(objectId: string) {
  if (objectId !== salesDemoKey || useEvaluation.getState().salesDemoLoaded) return
  salesDemoLoad ??= (async () => {
    const local = import.meta.env.DEV && isLocalPrototype()
      ? await fetch("/src/mock/evaluation/sales-evaluation.local.json").then(response =>
          response.ok && response.headers.get("content-type")?.includes("application/json") ? response.json() : undefined,
        ).catch(() => undefined)
      : undefined
    const demo: { cases: EvalCase[]; runs: EvalRun[] } = local ?? (await import("../mock/evaluation/sales-demo.json")).default
    const state = useEvaluation.getState()
    if (state.salesDemoLoaded || evaluationObjectUnavailable(objectId)) return
    const cases = state.cases[objectId] ?? []
    const runs = state.runs[objectId] ?? []
    const caseCodes = { ...state.caseCodes?.[objectId] }
    for (const item of demo.cases) if (item.code) caseCodes[item.id] ??= item.code
    useEvaluation.setState({
      salesDemoLoaded: true,
      cases: { ...state.cases, [objectId]: [...cases, ...demo.cases.filter(item => !cases.some(saved => saved.id === item.id || !!item.code && saved.code === item.code))] },
      runs: { ...state.runs, [objectId]: [...runs, ...demo.runs.filter(item => !runs.some(saved => saved.id === item.id || saved.code === item.code))].sort((a, b) => b.started - a.started) },
      caseCodes: { ...state.caseCodes, [objectId]: caseCodes },
    })
  })().catch(() => {}).finally(() => { salesDemoLoad = undefined })
  return salesDemoLoad
}

/** 注册表保留已删除 ID，确保编码不会被重新分配。导入携带的编码不作为分配依据。 */
export function assignCaseCodes<T extends EvalCase>(cases: T[], registry: Record<string, string>): T[] {
  let sequence = Math.max(0, ...Object.values(registry).map(code => Number(code.slice(3)) || 0))
  return cases.map(item => {
    registry[item.id] ||= `EC-${String(++sequence).padStart(4, "0")}`
    return { ...item, code: registry[item.id] }
  })
}
/** 报告写入失败时回退内存，保持列表与持久存储一致。 */
export function replaceEvaluationReports(key: string, reports: EvalRun[]) {
  const previous = useEvaluation.getState().runs
  useEvaluation.setState({runs:{...previous,[key]:reports}})
  if (storageWriteSucceeded) return true
  useEvaluation.setState({runs:previous,error:true})
  return false
}

export function saveCases(key: string, cases: EvalCase[], overwrite = false) {
  if (evaluationObjectUnavailable(key)) return false
  const previous = useEvaluation.getState()
  const registry = { ...previous.caseCodes?.[key] }
  const assigned = assignCaseCodes(cases, registry)
  const importSnapshots = overwrite ? {
    ...previous.importSnapshots,
    [key]: [...(previous.importSnapshots?.[key] ?? []), { capturedAt: Date.now(), cases: structuredClone(previous.cases[key] ?? []) }],
  } : previous.importSnapshots
  useEvaluation.setState(s => ({ cases: { ...s.cases, [key]: assigned }, caseCodes: { ...s.caseCodes, [key]: registry }, importSnapshots }))
  if (!storageWriteSucceeded) {
    useEvaluation.setState({ cases: previous.cases, caseCodes: previous.caseCodes, importSnapshots: previous.importSnapshots, error: true })
    return false
  }
  useEvaluation.setState({ error: false })
  return true
}
export function failedRunResults(run: EvalRun) {
  return run.results.filter(c => verdictLabel(c) === "不通过")
}
/** 重跑未通过的终态用例；修复仍使用 failedRunResults。 */
export function unsuccessfulRunResults(run: EvalRun) {
  return run.results.filter(c => ["fail", "error", "skipped"].includes(caseConclusion(c).kind))
}
/** 历史结果保留了输入字段；旧记录可查看，但不虚构版本编号。 */
export function runCases(run: EvalRun): EvalCase[] {
  return structuredClone((run.caseSnapshot ? run.results.flatMap(result => run.caseSnapshot!.cases.filter(c => c.id === result.id)) : undefined) ?? run.results.map(c => ({
    id: c.id, code: c.code, businessId: c.businessId, name: c.name, input: c.input, expected: c.expected,
    source: c.source, outcome: c.outcome, turns: c.turns, attachments: c.attachments, checks: c.checks,
    demo: c.demo, demoEvidence: c.demoEvidence, demoFailure: c.demoFailure,
    demoJudgingFailure: c.demoJudgingFailure, demoJudgingDelayMs: c.demoJudgingDelayMs, demoTurnMs: c.demoTurnMs,
  })))
}
export function caseVersionLabel(run: EvalRun) {
  return run.caseSnapshot?.version ?? `历史快照 · ${new Date(run.started).toLocaleString("zh-CN")}`
}
export function snapshotRunCases(run: EvalRun, ids = run.results.map(c => c.id)) {
  return runCases(run).filter(c => ids.includes(c.id))
}
/** 只展示当前会话发起的运行；旧运行不推断归属。 */
export function latestConversationRun(runs: EvalRun[], conversationId?: string) {
  return conversationId ? runs.find(run => run.conversationId === conversationId) : undefined
}
export function startRun(key: string, name: string, cases: EvalCase[], environment: EvalEnvironment = currentEvaluationEnvironment, models?: EvalRunModels, sourceRunId?: string, conversationId?: string, scheduling?: { batchId: string; concurrency: number; offsets: number[]; parameters?: EvaluationParameters }) {
  if (evaluationObjectUnavailable(key) || environment !== "sandbox" || !cases.length || useEvaluation.getState().runs[key]?.some(r => occupiesSlot(r) && (!scheduling || r.batchId !== scheduling.batchId))) return undefined
  if (models && [models.execution, models.judging].some(model => !model?.id?.trim() || !model.name?.trim() || !model.provider?.trim())) return undefined
  const registry = { ...useEvaluation.getState().caseCodes?.[key] }
  cases = assignCaseCodes(cases, registry)
  useEvaluation.setState(s => ({ caseCodes: { ...s.caseCodes, [key]: registry } }))
  const previous = useEvaluation.getState().runs
  const records = normalizeCaseVersions({ [key]: previous[key] || [] })[key]
  const source = sourceRunId ? records.find(run => run.id === sourceRunId) : undefined
  if (sourceRunId && !source) return undefined
  const candidate = assignCaseCodes(source?.caseSnapshot?.cases ?? (source ? runCases(source) : useEvaluation.getState().cases[key] || cases), registry)
  // 调用方提供的实际范围必须与所选版本内容一致。
  const fullCases = cases.every(c => candidate.some(saved => saved.id === c.id && caseContentKey([saved]) === caseContentKey([c]))) ? candidate : cases
  if (source && fullCases === cases && caseContentKey(cases) !== caseContentKey(candidate.filter(c => cases.some(item => item.id === c.id)))) return undefined
  const content = caseContentKey(fullCases)
  const existing = records.find(run => run.caseSnapshot && caseContentKey(run.caseSnapshot.cases) === content)?.caseSnapshot
  const snapshot = existing ?? { version: `V${Math.max(0, ...records.map(run => Number(run.caseSnapshot?.version.slice(1)) || 0)) + 1}`, capturedAt: Date.now(), cases: structuredClone(fullCases) }
  const sequence = Math.max(useEvaluation.getState().reportSequences?.[key] || 0, ...records.map(r => Number(r.code?.slice(3)) || 0)) + 1
  const fixes = useEvaluation.getState().reviewFixes?.[key] || []
  const started = Date.now()
  const parameters = scheduling?.parameters
  const run: EvalRun = {
    placeholderData: parameters?.data,
    mcpSource: parameters?.mcpSource,
    batchId: scheduling?.batchId, foundationClarificationFallback: true, concurrency: scheduling?.concurrency ?? 1, caseStartOffsets: scheduling?.offsets,
    scoring: source?.scoring || {profile, judge},
    objectContentSummary: name + (fixes.length ? " · 已确认修复的演示版本" : " · 当前保存的演示版本"),
    previousQuality: source && Object.fromEntries(source.results.flatMap(r => { const q=qualityOf(r); return q.total == null ? [] : [[r.id,{total:q.total,evidence:q.evidence}]] })),
    code: `ER-${String(sequence).padStart(4, "0")}`,
    id: crypto.randomUUID(),
    caseSnapshot: snapshot,
    sourceRunId,
    conversationId,
    ...(models ? { models: structuredClone(models) } : {}),
    environment,
    objectType: key.startsWith("agent:") ? "agent" : "skill",
    name,
    hardRuleStop: true,
    checkPolicySnapshot: evaluationCheckPolicy,
    ruleSnapshot: "任一标准不通过，用例不通过；无不通过但存在无法判定，或所有标准均不适用时，用例无法判定；执行完整且所有适用标准通过，用例通过；执行异常或停止时保留已确定的不通过，否则无法判定。",
    started,
    status: "running",
    results: cases.map(c => reviewExecution(key,c,fixes.includes(c.businessId || ""))).map(c => source && c.reviewTrace?.improveOnRerun ? { ...c, outcome: "passed" as const, reviewTrace: { ...c.reviewTrace, fixed: true } } : c).map(c => parameters ? resolveEvaluationCase(c, parameters.data, started, scheduling?.batchId ?? "", parameters.reuse ? source?.results.find(item => item.id === c.id) : undefined) : c).map((c) => ({ ...structuredClone(c), timing: {}, overallJudgingPoints: c.demo ? 0 : undefined, verdict: undefined, execution: undefined, checkResults: undefined, roundResults: structuredClone(turnsOf(c)).map((turn, i) => ({ ...turn, points: c.demo ? { execution: 0, judging: 0 } : undefined, checkResults: undefined, expected: i && turn.inherit ? turnsOf(c)[0].expected : turn.expected, status: "pending", responseRecorded: false, response: "", evidence: "", clarification: "" })), status: "pending", responseRecorded: false, response: "", evidence: "", tool: "" })),
  }
  useEvaluation.setState((s) => ({ reportSequences: { ...s.reportSequences, [key]: sequence }, runs: { ...s.runs, [key]: [run, ...records] } }))
  if (!storageWriteSucceeded) {
    useEvaluation.setState({ runs: previous, error: true })
    return undefined
  }
  useEvaluation.setState({ error: false })
  return run.id
}
/** 多模型分别成报告，批次共享 1–5 个执行槽位；原型按示例时长排队。 */
export function startRunBatch(key: string, name: string, cases: EvalCase[], environment: EvalEnvironment, models: EvalRunModels[], concurrency = 1, sourceRunId?: string, conversationId?: string, parameters?: EvaluationParameters) {
  if (!models.length || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 5 || useEvaluation.getState().runs[key]?.some(occupiesSlot)) return undefined
  const before = useEvaluation.getState()
  const batchId = crypto.randomUUID()
  const lanes = Array<number>(concurrency).fill(0)
  const ids: string[] = []
  for (const model of models) {
    const offsets = cases.map(c => {
      const lane = lanes.indexOf(Math.min(...lanes))
      const offset = lanes[lane]
      lanes[lane] += (c.outcome === "blocked" ? 1 : turnsOf(c).length) * turnMs(c) + (c.demoJudgingDelayMs ?? 100)
      return offset
    })
    const id = startRun(key, name, cases, environment, model, sourceRunId, conversationId, {batchId, concurrency, offsets, parameters})
    if (!id) { useEvaluation.setState({runs: before.runs, reportSequences: before.reportSequences, caseCodes: before.caseCodes}); return undefined }
    ids.push(id)
  }
  return ids
}
/** 仅恢复缺失质量评分，新报告引用原执行证据，来源报告保持不变。 */
export function recoverReviewQuality(key:string, id:string) {
  const records=useEvaluation.getState().runs[key] || []
  const run=records.find(r=>r.id===id)
  if (!run || run.status!=="completed" || records.some(isActiveRun) || records.some(r=>r.recovery && r.sourceRunId===id)) return undefined
  let recovered=false
  const results=structuredClone(run.results).map(r=>{
    if (!r.demoQualityFailure || !r.reviewTrace || r.quality?.state!=="评分未完成") return r
    const quality=qualityOf({...r,quality:undefined,demoQualityFailure:false})
    if (quality.total===undefined) return r
    recovered=true
    return {...r,quality}
  })
  if (!recovered) return undefined
  const sequence = Math.max(useEvaluation.getState().reportSequences?.[key] || 0, ...records.map(r => Number(r.code?.slice(3)) || 0)) + 1
  const next: EvalRun = {...structuredClone(run), id:crypto.randomUUID(), code:`ER-${String(sequence).padStart(4,"0")}`, batchId:crypto.randomUUID(), sourceRunId:id, recovery:true, started:Date.now(), ended:Date.now(), results}
  useEvaluation.setState(s=>({reportSequences:{...s.reportSequences,[key]:sequence},runs:{...s.runs,[key]:[next,...records]}}))
  if (!storageWriteSucceeded) { useEvaluation.setState({runs:{...useEvaluation.getState().runs,[key]:records}, error:true}); return undefined }
  return next.id
}
/** 演示进程恢复后等待用户继续，不丢失已经取得的证据。 */
export function simulateAwaitingContinue(key: string, id: string, verifyFails = false) {
  const now = Date.now()
  useEvaluation.setState(s=>({runs:{...s.runs,[key]:(s.runs[key] || []).map(r=>r.id===id && ["running","judging"].includes(r.status) && !r.awaitingContinueAt ? {...r,awaitingContinueAt:now,verifyingUntil:now + (demoSlow(r) ? 8000 : 2500),demoVerifyFails:verifyFails} : r)}}))
}
/** 演示模型服务异常：先「等待模型服务恢复」，约 3 秒后转为「未完成 · 系统中断」。 */
export function simulateModelOutage(key: string, id: string) {
  useEvaluation.setState(s=>({runs:{...s.runs,[key]:(s.runs[key] || []).map(r=>r.id===id && ["running","judging"].includes(r.status) && !r.awaitingContinueAt && !r.modelRecoveringSince ? {...r,modelRecoveringSince:Date.now()} : r)}}))
}
function resetForContinue(result: EvalResult): EvalResult {
  const previous = liveResultPoints(result)
  const interrupted = result.status === "cancelled"
  return {
    ...result, status: "pending", judging: false, frozen: false, quality: undefined, verdict: undefined, execution: undefined,
    checkResults: undefined, response: "", evidence: "", tool: "", responseRecorded: false, timing: result.timing ? {} : undefined,
    pointsSnapshot: undefined, pointsStatus: undefined, pointsValueComplete: undefined, overallJudgingPoints: undefined,
    ...(result.demoRecoverOnRetry && result.status === "blocked" ? { outcome: "passed" as const, demoFailure: undefined } : {}),
    interruptedRetries: (result.interruptedRetries || 0) + (interrupted ? 1 : 0),
    carriedPoints: { execution: (result.carriedPoints?.execution || 0) + previous.execution, judging: (result.carriedPoints?.judging || 0) + previous.judging },
    roundResults: result.roundResults?.map(turn => ({ ...turn, status: "pending", checkResults: undefined, response: "", evidence: "", clarification: "",
      tool: undefined, toolResult: undefined, issue: undefined, responseRecorded: false, points: undefined, pointsSnapshot: undefined, pointsStatus: undefined })),
  }
}
function liveResultPoints(result: EvalResult) {
  const rounds = result.roundResults || []
  return { execution: rounds.reduce((n, t) => n + (t.points?.execution ?? 0), 0), judging: (result.overallJudgingPoints ?? 0) + rounds.reduce((n, t) => n + (t.points?.judging ?? 0), 0) }
}
/** 只重新评分：沿用已有执行证据，重新判定并评分，不重新执行。 */
function rescoreResult(result: EvalResult, run: EvalRun): EvalResult {
  const fixed: EvalResult = { ...result, demoQualityFailure: false, demoJudgingFailure: undefined }
  const rounds = fixed.roundResults?.map((turn, index) => turn.checkResults ? { ...turn, checkResults: evaluateChecks(checksOf(turn, index && turn.inherit ? fixed.roundResults?.[0].expected : undefined), fixed, Date.now(), fixed.demoEvidence?.turns[index], false, !!run.hardRuleStop) } : turn)
  const last = Math.max(0, (rounds?.length || 1) - 1)
  const checkResults = fixed.checks?.length ? evaluateChecks(fixed.checks, fixed, Date.now(), fixed.demoEvidence?.turns[last], true, !!run.hardRuleStop) : fixed.checkResults
  const next: EvalResult = { ...fixed, roundResults: rounds, checkResults, verdict: aggregateChecks([...(checkResults || []), ...(rounds || []).flatMap(t => t.checkResults || [])]),
    judging: false, rescoreAt: undefined, rescored: true, quality: undefined }
  return { ...next, quality: qualityOf(next) }
}
/**
 * 继续评测：在原报告内补完没有结论的用例。
 * 通过、未通过不变；评分失败只重新评分；执行中断、环境问题、未执行从第 1 轮重新执行。
 * 异常状态不能继续，先用 recheckRun 重新确认。
 */
export function continueRun(key: string, id: string): string | undefined {
  const before = (useEvaluation.getState().runs[key] || []).find(r => r.id === id)
  if (!before || runPhase(before) !== "aborted") return "评测不处于未完成状态，无法继续。"
  if ((useEvaluation.getState().runs[key] || []).some(r => r.id !== id && occupiesSlot(r))) return "当前有评测正在进行，结束后才能继续。"
  if (isActiveRun(before)) {
    const interruptedAt = before.awaitingContinueAt
    cancelRun(key, id)
    if (interruptedAt) useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: s.runs[key].map(r => r.id === id ? { ...r, ended: interruptedAt, awaitingContinueAt: undefined } : r) } }))
  }
  const run = useEvaluation.getState().runs[key].find(r => r.id === id)!
  const now = Date.now()
  const pausedDuration = (run.pausedDuration || 0) + Math.max(0, now - (run.ended ?? now))
  const elapsed = now - run.started - pausedDuration
  let cursor = elapsed
  const offsets = [...(run.caseStartOffsets ?? [])]
  const results = run.results.map((result, index): EvalResult => {
    const conclusion = caseConclusion(result)
    if (conclusion.kind === "pass" || conclusion.kind === "fail") return { ...result, frozen: true }
    if (conclusion.reason === "评分失败") return { ...result, frozen: true, judging: true, rescoreAt: now + 1500 }
    offsets[index] = cursor
    cursor += turnsOf(result).length * turnMs(result) + 200
    return resetForContinue(result)
  })
  useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: s.runs[key].map(r => r.id === id ? {
    ...r, status: "running", ended: undefined, pausedDuration, resumedElapsed: elapsed, caseStartOffsets: offsets, results,
    stopRequestedAt: undefined, stopReason: undefined, demoStopUnconfirmed: undefined, pointsQuery: undefined,
    verifyingUntil: undefined, demoVerifyFails: undefined, modelRecoveringSince: undefined, systemInterruption: undefined,
  } : r) } }))
  return undefined
}
/**
 * 重新确认：只用于异常状态。停止失败时再停一次，无法确认时再核实一次；
 * 原型直接确认已停止，转为未完成（手动停止或系统中断）。
 */
export function recheckRun(key: string, id: string): string | undefined {
  const run = (useEvaluation.getState().runs[key] || []).find(r => r.id === id)
  if (!run || runPhase(run) !== "abnormal") return "评测不是「状态待确认」，不需要重新确认。"
  const interruptedAt = run.awaitingContinueAt
  cancelRun(key, id)
  // 确认已停止：手动停止的回到「未完成 · 手动停止」，其余回到「未完成 · 系统中断」。
  if (!run.stopRequestedAt) useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: s.runs[key].map(r => r.id === id ? {
    ...r, awaitingContinueAt: undefined, verifyingUntil: undefined, demoVerifyFails: undefined,
    ended: interruptedAt ?? r.ended, systemInterruption: interruptedAt ? "应用已关闭。" : "评测被系统中断。",
  } : r) } }))
  return undefined
}
/** 请求停止与执行器确认分开；本地模拟器在下一次推进时确认。 */
export function requestCancelRun(key: string, id: string, demoStopUnconfirmed = false) {
  useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: (s.runs[key] || []).map(r => r.id === id && ["running", "judging"].includes(r.status) ? { ...r, status: "stopping", stopRequestedAt: Date.now(), demoStopUnconfirmed } : r) } }))
}
/** 仅在确认不存在活动执行和判定任务后调用；原型辅助入口模拟此确认。 */
export function cancelRun(key: string, id: string, terminal: "cancelled" | "error" = "cancelled") {
  useEvaluation.setState((s) => ({
    runs: {
      ...s.runs,
      [key]: (s.runs[key] || []).map((r) =>
        r.id === id && isActiveRun(r)
          ? {
              ...r,
              status: terminal,
              stopReason: terminal === "error" ? "已核实任务终止，运行级故障导致结束。" : "已核实所有执行与判定任务均已终止。",
              ended: Date.now(),
              results: r.results.map((c) => {
                if (c.status !== "pending" && c.status !== "running" && !c.judging) return c
                const failed = [...(c.checkResults || []), ...(c.roundResults || []).flatMap(t => t.checkResults || [])].some(check => check.verdict === "failed")
                return { ...c, judging: false, status: c.judging ? c.status : c.status === "pending" ? "skipped" : "cancelled", verdict: failed ? "failed" : "unknown",
                  interruptedBy: c.status === "running" ? (r.stopRequestedAt ? "manual" as const : "system" as const) : c.interruptedBy,
                  timing: c.timing?.started !== undefined ? { ...c.timing, ended: Date.now() } : c.timing,
                  checkResults: completeStoppedChecks(c.checks || [], c.checkResults),
                  evidence: c.evidence || (c.status === "pending" ? "运行已停止，本用例未执行。" : "用户停止了本用例，已取得的证据和判定保留。"),
                  roundResults: c.roundResults?.map(t => t.status === "pending" || t.status === "running" ? {
                    ...t, status: t.status === "pending" ? "skipped" : "cancelled",
                    checkResults: completeStoppedChecks(checksOf(t), t.checkResults),
                    evidence: t.evidence || (t.status === "pending" ? "运行已停止，本轮未执行。" : "本轮已停止，已取得的证据保留。"),
                  } : t) }
              }),
            }
          : r,
      ),
    },
  }))
}
// Demo execution is clock-driven so leaving the panel does not lose a run.
// A browser reload preserves the run and completes the remaining simulated steps.
export function advanceRuns() {
  // 模拟执行器已停止确认；真实接入须等待确认，不得按定时器推定。
  for (const [key, runs] of Object.entries(useEvaluation.getState().runs)) {
    for (const run of runs) {
      // 中断后的后台确认结束：确认已停止转为未完成；确认失败转为异常。
      if (run.verifyingUntil && Date.now() >= run.verifyingUntil) useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: s.runs[key].map(r => r.id === run.id
        ? { ...r, verifyingUntil: undefined, ...(r.demoVerifyFails ? { status: "stop_unconfirmed" as const } : {}) } : r) } }))
      // 模型服务连续不可用（原型缩短为约 3 秒）：转为未完成 · 系统中断。
      if (run.modelRecoveringSince && Date.now() - run.modelRecoveringSince >= (demoSlow(run) ? 8000 : 3000)) {
        cancelRun(key, run.id, "error")
        useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: s.runs[key].map(r => r.id === run.id ? { ...r, modelRecoveringSince: undefined } : r) } }))
      }
    }
    for (const run of runs) if (run.status === "stopping") {
      // 原型模拟取消需要一点时间，界面先显示「进行中 · 正在停止」。
      if (!run.demoStopUnconfirmed) { if (Date.now() - (run.stopRequestedAt ?? Date.now()) >= (demoSlow(run) ? 6000 : 1500)) cancelRun(key, run.id) }
      else if (Date.now() - (run.stopRequestedAt ?? Date.now()) >= 1200) {
        useEvaluation.setState(s => ({ runs: { ...s.runs, [key]: s.runs[key].map(r => r.id === run.id ? { ...r, status: "stop_unconfirmed", stopReason: "尚未确认任务已终止，已转入后台核实。请稍后查看；暂不能重跑。" } : r) } }))
      }
    }
  }
  const state = useEvaluation.getState()
  let changed = false
  const runs = Object.fromEntries(
    Object.entries(state.runs).map(([key, list]) => [
      key,
      list.map((run) => {
        if (run.awaitingContinueAt || run.modelRecoveringSince || run.status !== "running" && run.status !== "judging") return run
        const elapsed = Date.now() - run.started - (run.pausedDuration || 0)
        let offset = 0
        let completedAt = run.started + (run.resumedElapsed || 0)
        const results = run.results.map((item, itemIndex): EvalResult => {
          if (item.frozen) {
            if (item.rescoreAt && Date.now() >= item.rescoreAt) { changed = true; return rescoreResult(item, run) }
            return item
          }
          const rounds = item.roundResults
          const count = rounds?.length || 1
          const step = turnMs(item)
          const beginning = run.caseStartOffsets?.[itemIndex] ?? offset
          offset = beginning + count * step
          const fallback = item.demoEvidence?.turns[0]?.clarificationFailure ?? (item.demoFailure === "clarification_unmatched" ? "no_match" : undefined)
          const simulatedFallback = run.foundationClarificationFallback && fallback
          let completion = item.demo && item.outcome === "blocked" && !simulatedFallback ? beginning + step : offset + (item.demoJudgingDelayMs ?? 100)
          if (elapsed < beginning) { completedAt = Math.max(completedAt, run.started + completion); return item }
          const timing = item.timing ? { started: item.timing.started ?? run.started + beginning, ended: elapsed >= completion ? item.timing.ended ?? run.started + completion : undefined } : undefined
          if (timing?.started !== item.timing?.started || timing?.ended !== item.timing?.ended) changed = true
          if (item.demo && item.outcome === "blocked" && !simulatedFallback && elapsed >= beginning + step) {
            completedAt = Math.max(completedAt, run.started + completion)
            const issue = item.demoFailure || "tool_unavailable"
            const detail = executionIssues[issue]
            const evidence = `${detail.stage}：${detail.reason}。${detail.action}`
            // 没有分数的未通过：产物实际执行过，保留回复、工具调用和组件轨迹，可以查看会话。
            const executed = (["component_check_failed", "context_overflow", "clarification_limit", "clarification_invalid_option", "timeout"] as ExecutionIssue[]).includes(issue)
            const trace0 = item.demoEvidence?.turns[0]
            if (item.status !== "blocked") changed = true
            return { ...item, timing, judging: false, status: "blocked", execution: "error", verdict: [...(item.checkResults || []), ...(rounds || []).flatMap(t => t.checkResults || [])].some(c => c.verdict === "failed") ? "failed" : "unknown", response: "", evidence, tool: "",
              checkResults: completeStoppedChecks(item.checks || [], item.checkResults, evidence),
              roundResults: rounds?.map((turn, index) => ({ ...turn, points: { execution: index ? 0 : 0.18, judging: 0 }, status: index ? "skipped" : "blocked", issue: index ? undefined : issue,
                responseRecorded: !index && executed && !!trace0?.response, response: !index && executed ? trace0?.response ?? "" : "", tool: !index && executed ? trace0?.tool ?? "" : "", toolResult: !index && executed ? trace0?.toolResult : undefined,
                componentTrace: !index && executed ? trace0?.componentTrace : undefined,
                clarification: !index && issue === "clarification_unmatched" ? "实际追问：请确认查询所用的核算组织\n未找到匹配的自动回复" : !index && executed ? trace0?.clarification ?? "" : "",
                evidence: index ? "前序轮次执行异常，本轮未执行" : evidence, checkResults: completeStoppedChecks(checksOf(turn), turn.checkResults, index ? "前序轮次执行异常，本轮未执行，缺少所需证据，无法判定。" : evidence) })) }
          }
          let status: EvalResult["status"] = elapsed < offset ? "running" : simulatedFallback ? "passed" : item.outcome
          let hardFailedAt = -1
          const roundResults = rounds?.map((turn, index): EvalTurnResult => {
            if (hardFailedAt >= 0) {
              if (turn.status === "skipped") return turn
              changed = true
              return { ...turn, status: "skipped", response: "", responseRecorded: false, clarification: "", tool: undefined, toolResult: undefined, points: item.demo ? { execution: 0, judging: 0 } : undefined,
                evidence: "前序轮次硬规则不通过，本轮未执行。", checkResults: skippedChecks(checksOf(turn), "前序轮次硬规则不通过，本轮未执行。") }
            }
            const turnStatus = elapsed < beginning + index * step ? "pending" : elapsed < beginning + (index + 1) * step ? "running" : simulatedFallback ? "passed" : item.outcome
            if (turn.placeholderError && turnStatus !== "pending" && turnStatus !== "running") {
              if (turn.status !== "skipped") changed = true
              return { ...turn, status: "skipped", evidence: turn.placeholderError,
                checkResults: skippedChecks(checksOf(turn), turn.placeholderError) }
            }
            if (turnStatus === turn.status) {
              if (run.hardRuleStop && hasHardFailure(turn.checkResults || [])) hardFailedAt = index
              return turn
            }
            changed = true
            const finished = !["running", "pending"].includes(turnStatus)
            const recorded = item.demo ? item.demoEvidence?.turns[index] : undefined
            const trace = simulatedFallback && index === 0
              ? { response: "", files: [], judgments: [], clarification: "实际追问：请确认查询所用的核算组织", clarificationFailure: fallback }
              : recorded
            const evaluated = finished ? evaluateChecks(checksOf(turn, index && turn.inherit ? rounds?.[0].expected : undefined), item, run.started + beginning + (index + 1) * step, trace, false, !!run.hardRuleStop) : undefined
            if (run.hardRuleStop && hasHardFailure(evaluated || [])) hardFailedAt = index
            return { ...turn, status: hardFailedAt === index ? "failed" : turnStatus,
              points: item.demo ? { execution: finished ? Number((0.36 + turn.rules.length * 0.12 + index * 0.04).toFixed(2)) : 0.12, judging: finished ? (evaluated || []).filter(c => checkKind(c) === "natural" && c.verdict !== "skipped").length * 0.08 : 0 } : undefined,
              tool: finished ? trace?.tool : undefined,
              componentTrace: finished ? trace?.componentTrace : undefined,
              toolResult: finished ? trace?.toolResult : undefined,
              checkResults: evaluated,
              responseRecorded: finished && !!trace?.response,
              response: finished ? trace?.response ?? "" : "",
              evidence: finished ? trace?.toolResult || "未取得可核验的执行证据。" : "",
              clarificationFallbackReason: finished && run.foundationClarificationFallback ? trace?.clarificationFailure : undefined,
              clarification: finished
                ? trace?.clarificationFailure && run.foundationClarificationFallback
                  ? `${trace.clarification || "实际追问"}\n${clarificationFallbackReasons[trace.clarificationFailure]}，已提交空答案并继续执行（模拟）。`
                  : trace?.clarification || "未记录实际澄清过程。"
                : "" }
          })
          if (hardFailedAt >= 0) {
            offset = beginning + (hardFailedAt + 1) * step
            completion = offset
            status = "failed"
            if (timing) timing.ended = run.started + completion
          }
          completedAt = Math.max(completedAt, run.started + completion)
          if (status !== item.status) changed = true
          const judging = hardFailedAt < 0 && status !== "running" && elapsed < offset + (item.demoJudgingDelayMs ?? 100)
          if (judging !== !!item.judging) changed = true
          const lastRound = hardFailedAt >= 0 ? hardFailedAt : count - 1
          const finalTrace = item.demo && !rounds?.[lastRound]?.placeholderError ? item.demoEvidence?.turns[lastRound] : undefined
          const checkResults = hardFailedAt >= 0 ? skippedChecks(item.checks || [], "本轮硬规则不通过，当前用例结束，整体判定跳过。") : status === "running" || judging ? undefined : item.checks?.length ? evaluateChecks(item.checks, item, run.started + offset, finalTrace, true, !!run.hardRuleStop) : []
          const allUnsent = !!roundResults?.length && roundResults.every(turn => turn.placeholderError)
          if (allUnsent && status !== "running") status = "skipped"
          const allChecks = [...(checkResults || []), ...(roundResults || []).flatMap(t => t.checkResults || [])]
          return { ...item, timing, roundResults, status, checkResults, judging,
            overallJudgingPoints: item.demo ? status === "running" ? 0 : (checkResults || []).filter(c => checkKind(c) === "natural" && c.verdict !== "skipped").length * 0.08 : undefined,
            execution: status === "running" || allUnsent ? undefined : item.outcome === "blocked" && !simulatedFallback ? "error" : "completed",
            verdict: status === "running" || judging ? undefined : aggregateChecks(allChecks),
            responseRecorded: status !== "running" && !!finalTrace,
            response: status === "running" ? "" : finalTrace?.response ?? "",
            evidence: status === "running" ? "" : finalTrace?.toolResult || "未取得可核验的执行证据。",
            tool: status === "running" ? "" : finalTrace?.tool || "" }
        })
        for (const r of results) {
          if (!r.quality && !r.judging && !["pending","running","skipped","cancelled"].includes(r.status)) r.quality=qualityOf(r)
        }
        const executed = results.every((c) => c.status !== "pending" && c.status !== "running")
        const done = executed && results.every(c => !c.judging)
        const nextStatus = done ? "completed" as const : executed ? "judging" as const : "running" as const
        if (nextStatus !== run.status) changed = true
        return {
          ...run,
          results,
          status: nextStatus,
          ended: done ? completedAt + (run.pausedDuration || 0) : undefined,
        }
      }),
    ]),
  )
  if (changed) useEvaluation.setState({ runs })
}
const timer = setInterval(advanceRuns, 400)
if (import.meta.hot) import.meta.hot.dispose(() => clearInterval(timer))

// Legacy expectations are projected without mutating saved cases or historical snapshots.
export function checksOf(turn: EvalTurn, inherited?: string): EvalCheck[] {
  if (turn.checks !== undefined) return turn.checks
  const text = inherited ?? turn.expected
  return text.trim() ? [{ id: `${turn.id}-legacy`, text, required: true, files: [] }] : []
}
export function aggregateChecks(checks: CheckResult[]): "passed" | "failed" | "unknown" {
  if (checks.some(c => c.verdict === "failed")) return "failed"
  if (!checks.some(c => c.verdict !== "na") || checks.some(c => c.verdict === "unknown" || c.verdict === "skipped")) return "unknown"
  return "passed"
}
export function skippedChecks(checks: EvalCheck[], reason: string): CheckResult[] {
  return checks.map(c => ({ ...c, verdict: "skipped", actual: "未执行", evidence: reason }))
}
export function hasHardFailure(checks: CheckResult[]) {
  return checks.some(c => checkKind(c) !== "natural" && c.verdict === "failed")
}
export function evaluateChecks(checks: EvalCheck[], item: EvalCase, checkedAt: number, trace?: DemoTurnEvidence, overall = false, hardFirst = true): CheckResult[] {
  if (hardFirst) {
    const hard = evaluateChecks(checks.filter(c => checkKind(c) !== "natural"), item, checkedAt, trace, overall, false)
    const semantic = checks.filter(c => checkKind(c) === "natural")
    const results = [...hard, ...(hasHardFailure(hard) ? skippedChecks(semantic, "同一范围的硬规则不通过，跳过语义判定。") : evaluateChecks(semantic, item, checkedAt, trace, overall, false))]
    return checks.map(c => results.find(r => r.id === c.id)!)
  }
  return checks.map(c => {
    if (!trace) return { ...c, verdict: "unknown", actual: "未取得可核验的执行结果。", evidence: item.demo ? "此示例未记录执行材料，无法核对实际表现。" : "缺少回复、工具返回或产物证据，暂无法判定。" }
    if (item.demoJudgingFailure && checkKind(c) === "natural") return { ...c, verdict: "unknown", actual: item.demoJudgingFailure === "timeout" ? "判定服务超时，未取得有效判定。" : "判定服务返回无效结果，未取得有效判定。", evidence: item.demoJudgingFailure === "timeout" ? "判定服务超时，重试结束后仍失败，无法判定；未重新执行业务。" : "判定服务返回无效结果，重试结束后仍无效，无法判定；未重新执行业务。" }
    const kind = checkKind(c)
    if (kind === "keyword" || kind === "regex") {
      const operator = c.operator || (kind === "regex" ? "regex" : "all")
      if (operator === "exists" || operator === "not_exists") return { ...c, verdict: "unknown", actual: "文本检查方式无效。", evidence: "请检查标准配置。" }
      try {
        const matched = matchEvaluationText(trace.response, c.text, operator)
        const words = [...new Set(normalizeEvaluationText(c.text).split("\n").map(v => v.trim()).filter(Boolean))]
        const included = words.filter(word => normalizeEvaluationText(trace.response).includes(word))
        const actual = kind === "regex" ? `${evaluationRegex(c.text).test(normalizeEvaluationText(trace.response)) ? "匹配到" : "未匹配到"}正则表达式：${c.text}`
          : operator === "none" ? included.length ? `出现禁止关键词：${included.join("、")}` : "未出现任何禁止关键词。"
          : matched ? `包含关键词：${included.join("、")}` : `缺少关键词：${words.filter(word => !included.includes(word)).join("、")}`
        return { ...c, verdict: matched === undefined ? "unknown" : matched ? "passed" : "failed", actual, evidence: `${overall ? "最后一轮" : "本轮"}最终回复：${trace.response || "（空回复）"}` }
      } catch { return { ...c, verdict: "unknown", actual: "正则表达式无效，未完成检查。", evidence: "请检查表达式后重跑。" } }
    }
    if (kind === "file") {
      const path = c.text.trim()
      const exists = trace.files.includes(path)
      return { ...c, verdict: exists === (c.operator !== "not_exists") ? "passed" : "failed", fileEvidence: { path, exists, checkedAt },
        actual: exists ? `已找到文件：${path}` : `未找到文件：${path}`,
        evidence: `示例在${overall ? "最后一轮" : "本轮"}结束时记录的产物清单：${trace.files.join("、") || "无产物"}。仅检查路径存在性，未检查文件内容。` }
    }
    const judgment = (overall ? item.demoEvidence?.overall : trace.judgments)?.find(j => j.check.text === c.text && (j.check.condition || "") === (c.condition || "") && (j.check.reference || "") === (c.reference || ""))
    return judgment ? { ...c, verdict: judgment.verdict, actual: judgment.actual, evidence: judgment.evidence }
      : { ...c, verdict: "unknown", actual: "这条标准没有对应的示例判定依据。", evidence: "当前原型未连接真实语义判定服务，不能根据预设结果判为通过。" }
  })
}

/** 只摘取当前运行已记录的原因，不重新判定、不读取最新用例。 */
export function resultIssueSummary(result: EvalResult): string {
  const label = verdictLabel(result)
  if (label !== "不通过" && label !== "无法判定") return ""
  const rounds = result.roundResults || []
  const entries = [...rounds.flatMap((turn, index) => (turn.checkResults || []).map(check => ({ check, scope: `第 ${index + 1} 轮` }))), ...(result.checkResults || []).map(check => ({ check, scope: "整体标准" }))]
  const failed = entries.find(({ check }) => check.verdict === "failed")
  const generic = (text: string) => !text.trim() || /^(示例结果|示例判定|未取得完整执行结果|未取得可核验的执行结果)/.test(text)
  if (failed) return `${failed.scope}：${generic(failed.check.actual) ? `未满足“${checkDescription(failed.check)}”；详情见已有证据。` : failed.check.actual}`
  const issue = rounds.find(turn => turn.issue)?.issue
  if (issue) return `${executionIssues[issue].stage}：${executionIssues[issue].reason}。`
  if (result.status === "skipped") return "运行已停止，本用例未执行。"
  if (result.status === "cancelled") return "执行已停止，尚未取得完整结果。"
  const unknown = entries.find(({ check }) => check.verdict === "unknown")
  if (unknown) return `${unknown.scope}：${!generic(unknown.check.actual) ? unknown.check.actual : !generic(unknown.check.evidence) ? unknown.check.evidence : "缺少可核验的执行证据，请查看详情。"}`
  if (entries.length && entries.every(({ check }) => check.verdict === "na")) return "全部标准均不适用，无法形成通过结论。"
  return "未记录具体原因，请查看已有结果与证据。"
}
export function executionLabel(result: EvalResult) {
  if (result.status === "skipped") return "未执行"
  if (result.status === "pending") return "待执行"
  if (result.status === "running") return "运行中"
  if (result.status === "cancelled") return "已停止"
  return result.execution === "error" || result.status === "blocked" ? "执行异常" : "已完成"
}
export function verdictLabel(result: EvalResult) {
  if (result.judging) return "判定中"
  if (["pending", "running"].includes(result.status)) return "待判定"
  if (!result.verdict) return result.status === "passed" ? "通过" : result.status === "failed" ? "不通过" : "无法判定"
  return { passed: "通过", failed: "不通过", unknown: "无法判定" }[result.verdict]
}

export function checkKind(check: EvalCheck): Exclude<CheckKind, "text"> {
  return check.kind === "text" ? (["regex", "not_regex"].includes(check.operator || "") ? "regex" : "keyword") : check.kind || "natural"
}
export function checkDescription(check: EvalCheck): string {
  if (checkKind(check) === "keyword") return `关键词匹配 · ${checkOperators[check.operator || "all"]}：${check.text.split("\n").map(v => v.trim()).filter(Boolean).join("、")}`
  if (checkKind(check) === "regex") return `正则匹配 · ${checkOperators[check.operator || "regex"]}：${check.text}`
  if (check.kind === "file") return `文件存在性 · ${checkOperators[check.operator || "exists"]}：${check.text}`
  return [check.condition?.trim() ? `适用条件：${check.condition.trim()}` : "", check.text,
    check.reference?.trim() ? `预期结果：${check.reference.trim()}` : ""].filter(Boolean).join("\n")
}

export function checkValidation(check: EvalCheck): string {
  if (!check.text.trim()) return check.kind === "file" ? "请填写文件相对路径，不能仅包含空格。" : ["keyword", "regex"].includes(checkKind(check)) ? "请填写匹配内容，不能仅包含空格。" : "请填写评测标准，不能仅包含空格。"
  if (checkKind(check) === "regex") {
    try { evaluationRegex(check.text) } catch { return "正则表达式格式不正确，请检查括号和转义字符。" }
  }
  if (check.kind === "file" && (/^(?:[\\/]|[a-zA-Z]:)/.test(check.text.trim()) || check.text.split(/[\\/]/).includes(".."))) return "请输入工作区内的相对路径，例如 outputs/report.xlsx。"
  return ""
}

/** 明确记录的空回复与未采集到回复分别展示；非空存量回复仍可读取。 */
/** 页面和报告共用实际澄清记录；配置数量不能证明是否发生过澄清。 */
export function clarificationText(turn: Pick<EvalTurnResult, "clarification" | "status">): string {
  if (turn.clarification?.trim()) return turn.clarification
  if (turn.status === "pending" || turn.status === "skipped") return "本轮未执行，无澄清过程。"
  if (turn.status === "running") return "本轮执行中，尚未记录澄清过程。"
  return "未记录澄清过程。"
}

export function responseText(result: { response: string; responseRecorded?: boolean }, translate: (text: string) => string = text => text) {
  if (result.responseRecorded === false) return "未记录实际回复"
  if (result.response) return translate(result.response)
  return result.responseRecorded === true ? "最终回复为空" : "未记录实际回复"
}
export function fileCheckTime(evidence?: FileEvidence): string {
  return evidence?.checkedAt === undefined ? "未记录" : new Date(evidence.checkedAt).toLocaleString("zh-CN", { hour12: false })
}

export const evaluationCheckPolicy = `硬规则优先：本轮关键词、正则、文件存在性均检查；任一明确不通过，跳过本轮语义判定、后续业务轮次和整体判定，结束当前用例为不通过，其他用例继续。语义不通过不阻止后续轮次；硬规则无法判定不等同明确失败。整体标准同样先检查硬规则。
语义判断：轮次标准读取截至本轮的实际输入、澄清、工具返回及最终回复，不读取后续轮次；整体标准只在业务正常完成后发起，读取完整的实际执行记录；执行异常或用户停止后不发起新的整体判定，已有结论保留，其余为无法判定。仅条件明确未发生时可判不适用，条件证据缺失时无法判定；全部不适用不算通过。附件仅在内容已解析并留存时可作为证据，MVP 不自动读取产物内容。
关键词与正则：轮次检查本轮最终回复，整体检查最后一轮最终回复，不拼入输入、澄清、工具返回或文件内容。保留 Markdown、大小写与空格，仅将 CRLF、CR 统一为 LF。回复缺失为无法判定；明确采集的空回复按空文本检查。
关键词：去除关键词首尾空白，保留内部空格并去重；区分大小写，按字面子串检查全部、任一或不包含任一。
正则：ECMAScript RegExp，默认 flags 为空，查找任意匹配；完整匹配须显式使用锚点。表达式不包含两侧斜杠或外置 flags。
文件存在性：每个用例使用独立工作区，轮次共享；输入附件与产物分开。轮次结束且下一轮开始前检查，整体在最后一轮结束后检查。保存路径、时点与结果；不存在也须成功检查。检查失败、证据缺失或未到检查时点均无法判定，不用停止后的状态替代。
停止或异常：保留已取得的判定，缺失证据的标准无法判定；未开始的轮次未执行，执行不完整的用例不得通过。`;

export function completeStoppedChecks(checks: EvalCheck[], results?: CheckResult[], reason = "运行已停止，缺少所需证据，无法判定。"): CheckResult[] {
  return checks.map(check => results?.find(result => result.id === check.id) || { ...check, verdict: "unknown", actual: "未取得完整判定证据", evidence: reason })
}

/** 手动保存与草稿加入共用的完整性检查。 */
export function caseValidation(value: EvalCase): string {
  if (!value.name.trim()) return "用例名称必填，不能仅包含空白。"
  const turns = turnsOf(value)
  for (const [i, turn] of turns.entries()) {
    if (!turn.input.trim()) return `第 ${i + 1} 轮用户输入必填，不能仅包含空白。`
    if (turn.rules.some(r => !r.match.trim() || !r.responses.length || r.responses.some(v => Array.isArray(v) ? !v.length || v.some(option => !option.trim()) : !v.trim()))) return `第 ${i + 1} 轮澄清追问和自动回复不能为空。`
  }
  const checks = [...(value.checks || []), ...turns.flatMap(t => checksOf(t))]
  if (!checks.length && !turns.some(t => t.component?.checks.some(c => c.trim()))) return "请填写被测对象回复或业务组件的验收条件。"
  return checks.map(checkValidation).find(Boolean) || ""
}

export function clarificationResponses(responses: (string | string[])[]): string {
  const labels = responses.map(answer => Array.isArray(answer) ? answer.join(" & ") : answer)
  return labels.length > 1 ? labels.map((answer, i) => `问题 ${i + 1}：${answer}`).join("\n") : labels[0] || ""
}
