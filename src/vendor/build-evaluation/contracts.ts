import type { averageQuality, outcomeCounts } from "./outcome"
import type { Quality } from "./quality-report"
type WorkspaceSample = { attachmentId: string; digest: string }

export const evaluationAttachmentMaxBytes = 20 * 1024 * 1024

export const evaluationReportZipBase64Type = "application/vnd.lingee.evaluation-zip+base64"

export function isEvaluationDesktopRunCommand(command: unknown) {
  return command === "run.request-continue" || command === "run.recover"
}

export type EvaluationSandboxRefreshResult = "ready" | "unconfigured" | "unavailable"
  | { status: "unavailable"; message: string }

export type Criterion = {
  id: string
  kind: "semantic"
  description: string
}
export type Content = {
  source?: { sessionId?: string; materials: string[] }
  externalCaseId?: string
  project?: string
  difficulty?: string
  name: string
  workspaceSample?: WorkspaceSample
  attachments: string[]
  turns: {
    id?: string
    sourceFields?: Record<string,string>
    input: string
    attachments: string[]
    clarifications: { question: string; answers: (string | string[])[] }[]
    criteria: Criterion[]
    /** 业务组件交互：组件名、模拟用户操作、验收条件。 */
    component?: { name: string; actions: string[]; checks: string[] }
  }[]
}


export type EvaluationReportData = {
  snapshotId?: string
  generatedAt?: number
  targetKind?: "skill" | "agent"
  recovery?: { status: "waiting" | "paused"; startedAt: number; nextRetryAt?: number }
  stopSource?: "ui" | "conversation"
  sourceAppVersion?: string
  lastActivityAt?: number
  scoringPolicy?: { version: string }
  mcpSource?: string | null
  placeholderData?: Record<string, unknown>
  batchId?: string
  concurrency?: number
  id: string
  code: string
  state: string
  stopRequested?: boolean
  revision: number
  sourceRunId?: string
  mode?: "rejudge" | "execution"
  startedAt: number
  endedAt?: number
  executionModel: { configId: string; name: string; providerId: string; modelId: string }
  judgeModel: { configId: string; name: string; providerId: string; modelId: string }
  intervals: { kind: string; start: number; end?: number; startEstimated?: boolean }[]
  cases: {
    executionCredits?: number
    executionElapsedMs?: number
    qualityElapsedMs?: number
    quality?:Quality
    caseId: string
    assetId?: string
    sessionId?: string
    version?: string
    code: string
    state: string
    startedAt?: number
    endedAt?: number
    reason?: string
    checkingInput?: boolean
    clarificationDiagnostics?: { turn: number; [key: string]: unknown }[]
    content: Content
    templateContent?: Content
    evidence: {
      id: string
      turn: number
      input: string
      reply: string | null
      complete: boolean
      endReason?: string
      error?: string
      /** 业务组件轨迹：每一步的期望、实际和结论。 */
      componentTrace?: { step: string; expected: string; actual: string; ok: boolean | null }[]
      environmentDigest?: string
      deliveredAttachments?: { id: string; digest: string; scope: "session" | "turn" }[]
      artifacts?: { id?: string; path: string; text?: string; reason?: string }[]
      records: { id: string; kind: string; value: unknown }[]
    }[]
  }[]
  billing: {
    pending?: boolean
    knownTotal: number | null
    complete: boolean
    breakdown?: { execution?: number; judgment?: number }
    knownBreakdown?: { execution?: number; judgment?: number }
  }
  attachmentNames?: Record<string, string>
  summary?: { total: number; passRate: number | null; completed: number }
}
export type EvaluationReportListItem = Pick<EvaluationReportData,
  "id" | "code" | "revision" | "snapshotId" | "state" | "batchId" | "sourceRunId" | "mode" | "stopRequested" | "recovery" | "stopSource" |
  "startedAt" | "endedAt" | "executionModel" | "judgeModel" | "billing"
> & {
  cases: (Pick<EvaluationReportData["cases"][number], "caseId" | "code" | "state" | "reason" | "quality" | "version" | "content"> &
    { recoverableQuality: boolean })[]
}

export type EvaluationReportListUpdate = {
  entries: { id: string; version: string }[]
  changed: EvaluationReportListItem[]
}

export type EvaluationReportDeleteReferences = {
  reports: string[]
  repairSessions: string[]
  messageSessions: string[]
}

export type EvaluationArchiveCard = {
  startedAt: number
  retest: boolean
  executionModel: EvaluationReportData["executionModel"]
  judgeModel: EvaluationReportData["judgeModel"]
  average: ReturnType<typeof averageQuality>
  summary: {
    total: number
    counts: ReturnType<typeof outcomeCounts>
    passRate: number | null
    durationMs: number | null
  }
  billing: Pick<EvaluationReportData["billing"], "knownTotal" | "complete">
}
