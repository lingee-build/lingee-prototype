import type { ExecutionPlanPart, PermissionRequest, QuestionInfo, ToolPart } from "../types"
import type { EvaluationRepairTarget } from "@/services/evaluation-repair"
import type { DevActionRequest, DevActionResult } from "../dev-action"

export interface ScenarioStep {
  /** 走到这一步时现算它的内容（按上一步的动作结果决定说什么）。收到本步，上一步的结果已写在 result 上 */
  resolve?: (step?: ScenarioStep) => Partial<ScenarioStep>
  onAnswer?: (answers: string[][]) => void
  /** 进入这一步时，把第几条待办标为进行中（之前的都算完成） */
  todo?: number
  reasoning?: string
  reasoningUnit?: "sentence"
  reasoningDelayMs?: number
  reasoningDisplay?: "scroll"
  tools?: Array<Pick<ToolPart, "tool" | "title" | "detail" | "output" | "stageGroup"> & { error?: boolean }>
  /** 向用户提问，回放暂停直到用户回答或跳过。目前三套开发剧本都不提问，一路做到底；需要演示提问时再加 */
  question?: QuestionInfo[]
  /**
   * 会话发起的技能 / 业务组件动作（PRD「会话方式发起」）：程序打开开发页现有的确认界面，回放暂停直到用户在界面里确认或取消。
   * 结果在 then 里按结果分叉（成功 / 已取消 / 失败 / 已转去修复），通过 actionResultOf(step) 取。
   */
  action?: DevActionRequest
  /**
   * 发起前再确认一次（走到这一步、还没写任何字之前调用）：返回一句话表示这一步发不出去——
   * 只把这句如实说出来并中止，不写「已为你打开」、不出工具卡、不发起动作；返回空表示照常进行。
   * 用在上一步把用户带离了会话页的场合（如云端测试后跳进测试会话）：那时会话页已卸载，确认界面没有承接方。
   */
  guard?: () => string | undefined
  /** 这一步的动作结果（回放引擎在结果回来后写入）：then / resolve 里按它分叉，读 actionResultOf(step) */
  result?: DevActionResult
  /** 这一步走完后，按当时的状态追加后续步骤（如动作结束后按结果组织回复）；返回空数组表示不追加 */
  then?: (step: ScenarioStep) => ScenarioStep[]
  /** 这一步走完后中止剧本（如用户取消了确认界面，多步请求里后面的动作不再发起） */
  stop?: boolean
  permission?: Pick<PermissionRequest, "permission" | "patterns" | "command">
  text?: string
  plan?: ExecutionPlanPart["stages"]
  /** 这一步结束时在回复里追加一张产物卡片（技能 / 智能体 / 业务组件）。走到这一步才执行，产物也在这时落库 */
  card?: () => { kind: string; config: Record<string, string> }
}

export interface Scenario {
  /** Presentation cadence, scoped to this scenario; omitted values retain the normal playback speed. */
  pacing?: {
    textUnit?: "paragraph"
    textChunk: number
    textDelayMs: number
    textHoldMs: number
    toolDelayMs: number
    stepPauseMs: number
  }
  todos: string[]
  steps: ScenarioStep[]
}

export interface ScenarioContext {
  repairTarget?: EvaluationRepairTarget
  prompt: string
  projectId: string
  sessionId?: string
}

/** 上一个 action 步骤的结果（resolve 里按它分叉）。只有一个动作时直接读；多步请求时按数组末尾取最近的 */
let lastActionResult: DevActionResult | undefined
let actionResults: DevActionResult[] = []
export function setActionResult(result: DevActionResult) {
  lastActionResult = result
  actionResults = [...actionResults, result]
}
export function resetActionResults() {
  lastActionResult = undefined
  actionResults = []
}
/**
 * 动作结果：优先取传进来的那一步自己的结果（确认窗口开着时会话可以继续对话，同一会话里可能有几轮都在等结果，
 * 各读各的才不会串）；没传时退回「最近一次结果」。取不到时按失败处理，避免对未知结果报成功。
 */
export const actionResultOf = (step?: ScenarioStep): DevActionResult =>
  step?.result ?? lastActionResult ?? { status: "failed", reason: "结果未确认，请到开发页查看" }
/** 本次回放里所有动作的结果（多步请求「云端测一下，没问题就提交」按顺序取） */
export const allActionResults = () => actionResults

/** 从提示词里猜一个产物名：优先取「」或【】里的字，否则取第一句的前几个字 */
export function entityName(prompt: string, fallback: string) {
  const body = prompt.replace(/^\/\S+\s*/, "").trim()
  const quoted = body.match(/[「【“"]([^」】”"]{2,20})[」】”"]/)?.[1]
  if (quoted) return quoted
  const first = body
    .split(/[，。,.；;：:\n]/)[0]
    .replace(/^(请|帮我|帮忙|我想|我要|需要)?(创建|新建|开发|做|写|生成|设计)?(一个|个)?/, "")
    .trim()
  return first.slice(0, 14) || `新建${fallback}`
}

/** 给产物起一个英文编码：名字里有英文就用它，否则用前缀加时间戳后几位 */
export function slugOf(name: string, prefix: string) {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return ascii.length >= 3 ? ascii : `${prefix}-${Date.now().toString(36).slice(-5)}`
}
