import { completeFromCard } from "@/features/artifact-config/config-state"
import type { Scenario } from "./scenarios/types"
import { resetActionResults, setActionResult } from "./scenarios/types"
import { conversationRepairScenario } from "./scenarios/evaluation-repair-dialog"
import { evaluationRepairTarget } from "@/services/evaluation-repair"
import { CONFIRM_ACTIONS, devActionEnv, type DevActionRequest, type DevActionResult } from "./dev-action"
import { db } from "./db"
import { sleep, uid } from "./latency"
import { pickScenario } from "./scenarios"
import type { DevActionCardData, DevActionCardPart, Message, Part, PermissionReply, SyncEvent, Todo, ToolPart } from "./types"

type Emit = (event: SyncEvent) => void

interface Run {
  controller: AbortController
  /** 回放停在提问 / 权限申请上时，这里存着让它继续的回调 */
  resume?: (value: unknown) => void
  /** 本轮的助手消息与待办：动作结果回来后续写用的就是同一个消息对象 */
  message?: Message
  todos?: Todo[]
  /** 续写时要用的三样东西：会话、事件出口、是否让出过会话（去等确认界面） */
  sessionId?: string
  emit?: Emit
  yielded?: boolean
  /** 已经收尾过（停止生成后循环退出时不能再收一次） */
  finished?: boolean
}

/** 正在进行回放的会话 → 本轮（一个会话同一时间只跑一轮） */
const runs = new Map<string, Run>()

/** 一个在等用户操作确认界面的回合：会话此刻不被占用，结果回来后再接着写 */
interface PendingAction {
  /** 一次等待的票据：结果按它回传，同一会话里多个等待互不串 */
  ticket: string
  sessionId: string
  /** 发起这一步的那一轮（结果回来后接着续写它的消息） */
  run: Run
  /** 这一步的「触发XX」工具卡：等待期间在它上面标出在等什么 */
  card: ToolCard | undefined
  settle: (result: DevActionResult) => void
}
const pendingActions = new Map<string, PendingAction>()

/**
 * 这一步的等待状态变了（程序侧在动作途中又打开了需要用户操作的界面，如「上传前校验未通过」）：
 * 把工具卡的标记从「执行中」改成「等待确认」。只影响显示。
 */
export function markDevActionAwaiting(sessionId: string, ticket: string, awaiting: ToolPart["awaiting"]) {
  const pending = pendingActions.get(ticket)
  if (!pending || pending.sessionId !== sessionId) return
  markAwaiting(pending.run, pending.card, awaiting)
}

/**
 * 程序侧把会话内确认卡 / 结果卡推入发起动作的那一轮（PRD《会话方式发起-技能》v0.8 §5）：
 * 卡片由程序按票据下发，不是模型文本。票据对应的等待还在时才推得进去；返回 partId 供后续
 * patchDevActionCard 增量更新。等待期间用户还能继续对话，卡的更新不受剧本回放节奏影响。
 */
export function pushDevActionCard(ticket: string, init: Omit<DevActionCardPart, "id" | "type">): string | undefined {
  const pending = pendingActions.get(ticket)
  const message = pending?.run.message
  if (!pending?.run.emit || !message) return undefined
  const part: DevActionCardPart = { id: uid("prt"), type: "dev-action-card", ...init }
  message.parts.push(part)
  pending.run.emit({ type: "message.part.updated", sessionId: pending.sessionId, messageId: message.id, part: structuredClone(part) })
  return part.id
}

/** 卡的增量更新：顶层字段覆盖、data 浅合并一层；找不到票据或卡（等待已结束）时静默忽略 */
export function patchDevActionCard(ticket: string, partId: string, patch: Partial<Omit<DevActionCardPart, "id" | "type" | "data">> & { data?: DevActionCardData }) {
  const pending = pendingActions.get(ticket)
  const message = pending?.run.message
  if (!pending?.run.emit || !message) return
  const index = message.parts.findIndex((x) => x.id === partId)
  if (index === -1) return
  const current = message.parts[index] as DevActionCardPart
  const part: DevActionCardPart = { ...current, ...patch, data: { ...current.data, ...patch.data } }
  message.parts[index] = part
  pending.run.emit({ type: "message.part.updated", sessionId: pending.sessionId, messageId: message.id, part: structuredClone(part) })
}

/** 挂起的剧本（会话 → 一次性覆盖）：去修复同项目场景预填指令，用户手动发送后由这里取走接管回放 */
const pendingScenarios = new Map<string, Scenario>()
export function setPendingScenario(sessionId: string, scenario: Scenario) {
  pendingScenarios.set(sessionId, scenario)}
function takePendingScenario(sessionId: string) {
  const scenario = pendingScenarios.get(sessionId)
  pendingScenarios.delete(sessionId)
  return scenario
}

/**
 * 技能编辑态（会话 → 技能 id，PRD v1.4）：承接「编辑某技能」后本会话标记进入编辑模式，
 * 后续修改轮次由 pickScenario 优先路由到编辑剧本；说了其他动作（检测 / 提交…）时不拦，动作剧本照常接管。
 */
const skillEditing = new Map<string, string>()
export function setSkillEditing(sessionId: string, skillId: string) {
  skillEditing.set(sessionId, skillId)
}
export function isSkillEditing(sessionId: string): string | undefined {
  return skillEditing.get(sessionId)
}
/** 会话正在编辑的业务组件（PRD 组件篇 v0.9 编辑态）：承接「编辑」后标记，后续未点对象的动作作用于它 */
const mcpAppEditing = new Map<string, string>()
export function setMcpAppEditing(sessionId: string, appCode: string) {
  mcpAppEditing.set(sessionId, appCode)
}
export function isMcpAppEditing(sessionId: string): string | undefined {
  return mcpAppEditing.get(sessionId)
}

/**
 * 动作宿主：会话页挂载后注册。剧本走到 action 步骤时，由它打开开发页现有的确认界面，
 * 并在界面关闭后把结果回传（resolveDevAction）。没有宿主（如回放时不在会话页）按「确认界面打不开」处理。
 * 第三个参数是这一步的票据：结果按它回传（resolveDevAction 的 ticket）。
 */
const actionHosts = new Map<string, ActionHost>()
export type ActionHost = (request: DevActionRequest, sessionId: string, ticket: string) => void
export function registerActionHost(sessionId: string, host: ActionHost) {
  actionHosts.set(sessionId, host)
  return () => {
    if (actionHosts.get(sessionId) !== host) return
    actionHosts.delete(sessionId)
    // 只摘宿主，不动还开着的等待：确认窗口是全局的，离开会话页它照样开着（PRD「界面一直开着」）。
    // 用户在任何一个页面处理它，结果仍按票据回传（resolveDevAction 不依赖宿主），那一轮如实收尾。
    // 早先在这里按「取消」结算过——会话里写了已取消，窗口却还能点确认并真的执行，与事实不符。
  }
}
/** 此刻这个会话有没有动作承接方（会话页挂着才有）。只读查询：剧本在发起前用它判断这一步发不发得出去 */
export const hasActionHost = (sessionId: string | undefined): boolean => !!sessionId && actionHosts.has(sessionId)
/**
 * 宿主回传动作结果：确认 → success，关闭 / 取消 → cancelled，失败 → failed，去修复 → transfer。
 * ticket 对应发起时给的那一个等待；同一会话里可以有多个等待（用户没处理确认窗口就又发起了一个）。
 */
export function resolveDevAction(sessionId: string, result: DevActionResult, ticket?: string) {
  const pending = ticket ? pendingActions.get(ticket) : [...pendingActions.values()].find((x) => x.sessionId === sessionId)
  if (!pending || pending.sessionId !== sessionId) return
  pendingActions.delete(pending.ticket)
  pending.settle(result)
}

/**
 * 中止某个会话正在进行的回放（对应「停止生成」）。
 * 只停当前这一轮。在等用户操作确认界面的回合不算「进行中」——确认窗口还开着，
 * 用户关掉它才是取消（PRD：用户不动它，界面一直开着）。
 */
export function abortStream(sessionId: string) {
  const run = runs.get(sessionId)
  if (!run) return
  run.controller.abort()
  run.resume?.(undefined)
  // 占用由 finish 收回（它会发 idle 让会话回到可发送）；这里不能先删 runs——
  // finish 按「runs 里还是自己」判断该不该发 idle，先删了它就不发，会话会永远停在「正在回复」。
  // 让出过会话的回合（在等确认界面）不在 runs 里，这里取不到，仍然只停当前这一轮
  finish(run)
}

/** 用户回答了提问（或跳过）/ 对权限申请做了决定：让暂停中的回放继续 */
export function resumeStream(sessionId: string, value: string[][] | PermissionReply) {
  runs.get(sessionId)?.resume?.(value)
}

/**
 * 把剧本回放成一串事件：待办 → 推理 → 工具调用 → 提问 / 权限 → 正文逐字输出 → 产物卡片。
 * 事件形状与真实后端的 SSE 对齐，页面只认事件，不关心来源。
 */
export async function runAssistantStream(sessionId: string, prompt: string, emit: Emit, model?: string, override?: Scenario) {
  const run: Run = { controller: new AbortController(), sessionId, emit }
  runs.set(sessionId, run)
  resetActionResults()
  const aborted = () => run.controller.signal.aborted
  const session = db.sessions.find(x => x.id === sessionId)
  const bound = evaluationRepairTarget(sessionId)
  const scenario = takePendingScenario(sessionId) ?? override ?? (session && !bound && /评测|报告/.test(prompt) && /修复|修改|改进/.test(prompt)
    ? conversationRepairScenario(session, prompt)
    : pickScenario({ prompt, sessionId, repairTarget: bound, projectId: session?.projectId ?? "" }))

  const pause = (ms: number) => sleep(ms, run.controller.signal)
  const pacing = scenario.pacing

  const message: Message = { id: uid("msg"), sessionId, role: "assistant", agent: "build", model, time: { created: Date.now() }, parts: [] }
  run.message = message
  db.messages.push(message)
  emit({ type: "session.status", sessionId, status: "running" })
  emit({ type: "message.updated", message: structuredClone(message) })

  const push = (part: Part) => {
    const index = message.parts.findIndex((x) => x.id === part.id)
    if (index === -1) message.parts.push(part)
    else message.parts[index] = part
    emit({ type: "message.part.updated", sessionId, messageId: message.id, part: structuredClone(part) })
  }

  const typewrite = async <T extends Part & { text: string }>(part: T, full: string, chunk: number, delay: number, unit?: "sentence") => {
    if (unit === "sentence" || pacing?.textUnit === "paragraph") {
      const paragraphs = unit === "sentence" ? (full.match(/[^。！？]+[。！？]?/g) ?? []).map((sentence,index) => `${index ? "\n\n" : ""}${sentence}`) : full.match(/[\s\S]+?(?:\n{2,}|$)/g) ?? []
      for (let index = 0; index < paragraphs.length && !aborted(); index++) {
        part.text += paragraphs[index]
        push(part)
        if (index < paragraphs.length - 1) await pause(unit === "sentence" ? delay : pacing?.textDelayMs ?? delay)
      }
      return
    }
    for (let i = 0; i < full.length && !aborted(); i += chunk) {
      part.text = full.slice(0, i + chunk)
      push(part)
      await pause(delay)
    }
  }

  const todos: Todo[] = scenario.todos.map((content, i) => ({ id: `todo_${i}`, content, status: "pending" }))
  run.todos = todos
  const setTodo = (active: number) =>
    emit({
      type: "todo.updated",
      sessionId,
      todos: todos.map((todo, i) => ({ ...todo, status: i < active ? "completed" : i === active ? "in_progress" : "pending" })),
    })

  /** 暂停回放，等界面调用 resumeStream */
  const wait = (status: "clarification") => {
    emit({ type: "session.status", sessionId, status })
    return new Promise<unknown>((resolve) => (run.resume = resolve)).then((value) => {
      run.resume = undefined
      if (!aborted()) emit({ type: "session.status", sessionId, status: "running" })
      return value
    })
  }

  await pause(500)
  // 用游标而不是 for...of：步骤里的 then 可以在走到它时追加后续步骤（如动作结束后按结果组织回复）
  const steps = [...scenario.steps]
  for (let cursor = 0; cursor < steps.length; cursor++) {
    if (aborted()) break
    const template = steps[cursor]
    // resolve() 按「上一步的动作结果」决定这一步说什么；它自己的 result 不能被 resolve 的返回值冲掉
    const step = { ...template, ...template.resolve?.(template) }
    if (step.todo !== undefined) setTodo(step.todo)
    // 发起前确认（还在写任何字之前）：发不出去就只说这一句并中止——不对没打开的确认界面说「已为你打开」
    if (step.guard) {
      const blocked = step.guard()
      if (blocked) {
        await typewrite({ id: uid("prt"), type: "text", text: "" }, blocked, 4, 24)
        break
      }
    }
    if (step.reasoning) {
      const part: Part = { id: uid("prt"), type: "reasoning", text: "", display: step.reasoningDisplay, time: { start: Date.now() } }
      await typewrite(part, step.reasoning, 3, step.reasoningDelayMs ?? 30, step.reasoningUnit)
      if (step.reasoningDisplay === "scroll") await pause(850)
      part.time.end = Date.now()
      push(part)
    }
    if (step.permission && !aborted()) {
      emit({ type: "permission.asked", request: { id: uid("per"), sessionId, ...step.permission } })
      const waitStart = Date.now()
      const reply = (await wait("clarification")) as PermissionReply | undefined
      message.time.waited = (message.time.waited ?? 0) + Date.now() - waitStart
      emit({ type: "permission.replied", sessionId })
      if (reply === "reject") {
        push({ id: uid("prt"), type: "text", text: "已按你的要求取消执行该命令。需要继续时告诉我即可。" })
        break
      }
    }
    for (const tool of step.tools ?? []) {
      if (aborted()) break
      const part: Part = { id: uid("prt"), type: "tool", ...tool, stageGroup: tool.stageGroup || (step.tools?.length ?? 0) > 1, state: "running" }
      push({ ...part, detail: undefined, output: undefined })
      await pause(pacing?.toolDelayMs ?? (600 + Math.random() * 500))
      if (aborted()) break
      push({ ...part, state: tool.error ? "error" : "completed" })
    }
    if (step.text && !aborted()) {
      await typewrite({ id: uid("prt"), type: "text", text: "" }, step.text, pacing?.textChunk ?? 4, pacing?.textDelayMs ?? 24)
      if (pacing) await pause(pacing.textHoldMs)
    }
    if (step.question && !aborted()) {
      const tool: Part = { id: uid("prt"), type: "tool", tool: "question", title: step.question[0].question, state: "running" }
      push(tool)
      emit({ type: "question.asked", request: { id: uid("que"), sessionId, questions: step.question } })
      const waitStart = Date.now()
      const answers = (await wait("clarification")) as string[][] | undefined
      message.time.waited = (message.time.waited ?? 0) + Date.now() - waitStart
      if (!aborted()) step.onAnswer?.(answers ?? [])
      emit({ type: "question.replied", sessionId })
      const summary = (answers ?? []).map((x) => x.join("、")).filter(Boolean)
      push({ ...tool, state: "completed", detail: summary.join("；") || "已跳过", output: summary.join("\n") || undefined, questionAnswers: step.question.map((question, i) => ({ question: question.question, answers: answers?.[i] ?? [] })) })
    }
    if (step.plan && !aborted()) push({ id: uid("prt"), type: "execution-plan", stages: step.plan })
    if (step.action && !aborted()) {
      // 程序侧：打开开发页现有的确认界面并等结果。没有宿主（能力未就绪）时按「确认界面打不开」降级，不执行
      const request = step.action
      const host = actionHosts.get(sessionId)
      if (!host) {
        step.result = { status: "failed", reason: "暂时无法从这里发起，可以从开发页卡片菜单操作" }
      } else if (devActionEnv.timeout) {
        // 「程序超时无结果」降级（PRD 异常口径）：演示开关，不打开界面
        step.result = { status: "failed", reason: "结果未确认，请到开发页查看" }
      } else {
        step.result = await waitAction(run, request, host)
      }
      if (aborted()) break
      if (step.result) setActionResult(step.result)
    }
    if (step.card && !aborted()) {
      // 卡片指令整段一次推出，避免逐字输出时把半截指令当正文显示
      const card = step.card()
      completeFromCard(card.kind, card.config)
      push({ id: uid("prt"), type: "text", text: `:::render:${card.kind} ${JSON.stringify(card.config)}:::` })
    }
    // 用户中止（停止生成、取消确认界面）时剧本到此为止：后面追加的步骤一并丢弃
    if (aborted()) break
    if (step.stop) break
    const more = step.then?.(step)
    if (more?.length) steps.splice(cursor + 1, 0, ...more)
    if (pacing && !aborted()) await pause(pacing.stepPauseMs)
  }

  finish(run)
}

/** 一轮回放结束：待办置完成、消息收尾、会话回到可发送；并叫醒在等会话空闲的续写 */
function finish(run: Run) {
  const { sessionId, emit, message, todos } = run
  if (!sessionId || !emit || !message || run.finished) return
  run.finished = true
  if (!run.controller.signal.aborted && todos) emit({ type: "todo.updated", sessionId, todos: todos.map((todo) => ({ ...todo, status: "completed" })) })
  message.time.completed = Date.now()
  // 只收回属于自己的占用：续写轮等会话空闲期间，占着会话的是另一轮
  const owned = runs.get(sessionId) === run
  if (owned) runs.delete(sessionId)
  emit({ type: "question.replied", sessionId })
  emit({ type: "permission.replied", sessionId })
  emit({ type: "message.updated", message: structuredClone(message) })
  if (owned) emit({ type: "session.status", sessionId, status: "idle" })
  flushResumes(sessionId)
}

/* ───────────────────────── 动作等待：确认界面开着时会话不阻塞 ─────────────────────────
 * PRD《会话方式发起》「确认界面打开后的规则」：用户不动确认界面，界面一直开着，会话不阻塞。
 * 所以打开确认界面后，这一轮先把手松开——会话回到可发送状态、不算「正在回复」；
 * 用户此刻可以先聊别的（新的一轮照常回放）。结果回来后，再接着写原来那一轮的消息：
 * 会话空闲就立刻续写；正忙就排在后面，等当前这轮结束（同一会话同一时间只回放一轮）。
 */

/** 在等会话空闲的续写：sessionId → 等待者 */
const resuming = new Map<string, Array<() => void>>()
function waitForFree(sessionId: string) {
  return new Promise<void>((resolve) => {
    if (!runs.has(sessionId)) return resolve()
    resuming.set(sessionId, [...(resuming.get(sessionId) ?? []), resolve])
  })
}
function flushResumes(sessionId: string) {
  // 全部叫醒，由它们自己再排一次队：谁先接管谁占住会话，其余的发现会话忙就重新等（同一会话同一时间只回放一轮）
  const list = resuming.get(sessionId)
  resuming.delete(sessionId)
  list?.forEach((go) => go())
}

type ToolCard = Part & { type: "tool"; state: "running" | "completed" | "error"; awaiting?: ToolPart["awaiting"] }

/** 本步的「触发XX」工具卡：取本轮最后一张工具卡（剧本在 action 步骤前一步刚推入的那张） */
const lastToolCard = (message: Message): ToolCard | undefined =>
  [...message.parts].reverse().find((part): part is ToolCard => part.type === "tool")

/**
 * 等待期间在工具卡上标出「这一步在等什么」：等用户操作确认界面（confirm），或程序在后台执行（execute）；结果回来后去掉。
 * 标记只影响显示，不改动作与结果
 */
function markAwaiting(run: Run, card: ToolCard | undefined, awaiting: ToolPart["awaiting"]) {
  const { message, emit } = run
  if (!message || !emit || !card) return
  const index = message.parts.findIndex((part) => part.id === card.id)
  if (index === -1) return
  // 以卡片当前的内容为准，只改等待标记（工具名、参数、输出都不动）
  const current = message.parts[index]
  if (current.type !== "tool") return
  const part: ToolCard = { ...current, awaiting }
  message.parts[index] = part
  emit({ type: "message.part.updated", sessionId: message.sessionId, messageId: message.id, part: structuredClone(part) })
}

/**
 * 打开确认界面并等结果；期间让出会话，结果回来、会话空闲后再交还给调用处继续回放。
 * 交还之前不 resolve：后面的步骤（回复结果、多步请求的下一个动作）必须在拿回会话之后才走。
 */
async function waitAction(run: Run, request: DevActionRequest, host: ActionHost): Promise<DevActionResult> {
  const { sessionId, emit, message } = run
  if (!sessionId || !emit || !message) return { status: "failed", reason: "没有找到要操作的对象" }
  const card = lastToolCard(message)
  const ticket = uid("act")
  return new Promise<DevActionResult>((resolve) => {
    const pending: PendingAction = {
      ticket,
      sessionId,
      run,
      card,
      settle: (result) => {
        markAwaiting(run, card, undefined)
        void (async () => {
          // 会话正忙（用户趁等待期间又聊了一句）：排在它后面，不抢正在回复的那一轮
          await waitForFree(sessionId)
          if (run.controller.signal.aborted) return resolve(result)
          runs.set(sessionId, run)
          emit({ type: "session.status", sessionId, status: "running" })
          resolve(result)
        })()
      },
    }
    pendingActions.set(ticket, pending)
    // 让出会话：这一轮不再占着「正在回复」，用户可以先继续对话
    runs.delete(sessionId)
    run.yielded = true
    emit({ type: "session.status", sessionId, status: "idle" })
    // 会打开确认界面的动作：等用户在窗口里操作。检查（PRD v0.8：会话内不弹确认、直接执行）
    // 与本地 / 云端测试同为后台执行——三者都不是「出错」，但也不能对没在等用户的动作说「等待确认」
    markAwaiting(run, card, request.action === "check" || !CONFIRM_ACTIONS.has(request.action) ? "execute" : "confirm")
    host(request, sessionId, ticket)
  })
}
