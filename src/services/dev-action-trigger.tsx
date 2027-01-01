import type { ReactNode } from "react"
import { devStore } from "@/mock/dev-store"
import { createDemoArtifactPackage } from "@/features/artifact-config/package-export"
import { configMissing, configTarget, openArtifactConfigAwaited, useArtifactConfig } from "@/features/artifact-config/config-state"
import { isFirstSubmission } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { consoleScopeService } from "@/services/console-scope"
import type { SkillFixEntry } from "@/features/skill-batch/fix-prompt"
import { BatchDialog } from "@/features/skill-batch/BatchDialog"
import { useDialogStore } from "@/ui/dialog/dialog-store"
import { ConfirmDialog } from "@/ui/dialog/ConfirmDialog"
import { SkillSubmitPathDialog } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { InstallPersonalSkillDialog, type InstallSource } from "@/features/skill-install/InstallPersonalSkillDialog"
import { PickExportDirDialog } from "@/features/dev-action/PickExportDirDialog"
import { UploadValidationFailedDialog } from "@/features/dev-action/UploadValidationFailedDialog"
import { missingRequired, submitConfirmKey } from "@/features/mcp-app-detail/status"
import { showToast, type IconName } from "@/ui"
import { tSync as t } from "@/i18n"
import { useLayout } from "@/stores/layout"
import { usePersonalSkills } from "@/stores/personal-skills"
import { usePrompt } from "@/stores/prompt"
import { useSync } from "@/stores/sync"
import { sessionService } from "@/services/session"
import { agentService, mcpAppService, skillService } from "@/services/dev"
import { resolveBundle } from "@/features/agent-bundle-submit/bundle"
import { sleep } from "@/mock/latency"
import { patchDevActionCard, pushDevActionCard } from "@/mock/stream-engine"
import type { DevActionCardData, DevActionCardPart, DevCardAction, DevCardState } from "@/mock/types"
import { verdictOf } from "@/mock/fixtures/inspection-report"
import { useLocaleStore } from "@/i18n"
import type { Agent, McpApp, Skill, SkillScope } from "@/mock/fixtures/dev"
import { devActionEnv, type DevActionResult } from "@/mock/dev-action"
import { CONFIRM_ACTIONS } from "@/mock/dev-action"

/** 技能里需要确认界面的动作（PRD《会话方式发起-技能》§3） */
export type SkillConfirmAction = "check" | "install" | "submit" | "export" | "withdraw" | "delete"
/** 业务组件里需要确认界面的动作（PRD《会话方式发起-业务组件》§3） */
export type McpAppConfirmAction = "submit" | "export" | "delete"

/** 「去修复」带出的明细：技能是检测项；业务组件是上传前校验的未通过项 */
export interface FixEntry {
  kind: "skill" | "mcpapp"
  id: string
  items: Array<{ checkId: string; reason?: string; detail?: string; status?: "fail" | "warn" }>
}

export interface TriggerOptions {
  /** 确认界面关闭并有了结论后回传；取消也会回传（status = cancelled） */
  onResult?: (result: DevActionResult) => void
  /** 用户在确认界面里点了「去修复」 */
  onGoFix?: (entries: FixEntry[]) => void
  /** 动作完成后对象状态有变化（卡片菜单入口用它刷新列表） */
  onChanged?: () => void
  /**
   * 确认界面（或途中弹出的校验结果窗口）此刻真的打开了，在等用户操作。
   * 会话入口用它把这一轮的等待标记如实改成「等待确认」——不弹窗的动作（云端测试）也可能在上传前被校验窗口拦下
   */
  onLayerShown?: () => void
  /**
   * 用户已确认、程序开始执行（如上传中）。会话入口用它把这一轮的等待标记从「等待确认」改成「执行中」——
   * 确认窗口已经关了，不能再显示成还在等用户操作。
   */
  onExecuting?: () => void
  /**
   * 是否从会话发起（默认 false = 开发页卡片菜单 / 按钮入口）。
   * 只有会话发起的确认界面才按 PRD 做成非模态：不挡住会话，窗口开着也能继续对话。
   * 卡片菜单入口保持原样（带遮罩的模态框，点遮罩关闭），不改 Web 端既有行为。
   */
  fromSession?: boolean
  /**
   * 会话发起这一步的票据（PRD v0.8 §5）：确认卡 / 结果卡按它推入发起动作的那一轮消息。
   * 卡片菜单入口不传，仍走开发页确认界面。
   */
  ticket?: string
}

/* ───────────────────────── 按链结算 ─────────────────────────
 * 一次「会话发起」= 一条链：路径选择 → 提交向导、选目录 → 覆盖确认 …… 可能连续打开多层。
 * 链有了结论（成功 / 已取消 / 失败 / 已转去修复）即结算，只回传一次。
 *
 * 结算时机只看两件事：
 * - execute()：用户点了确认且程序已开始执行 → 执行结束按结果结算（执行期间界面关了也不算取消）；
 * - layerClosed()：某一层被关闭而链还没结论 → 这是用户取消（含右上角 ×、Esc、遮罩）。
 *
 * 换层（A 关、B 开）整段包在 switching 里：这段时间关掉的旧层不触发结算，结论由后面的层给出。
 */
interface Layer {
  onClose?: () => void
}
interface Chain {
  id: number
  options: TriggerOptions
  /** 本次动作的目标与动作名：登记「进行中」用（互斥规则与卡片菜单一致，跨入口共享） */
  target?: { kind: "skill" | "mcpapp" | "agent"; id: string; action: string }
  /** 正在换层：此时关掉的旧层不算取消 */
  switching: boolean
  /** 用户已确认、程序正在执行 */
  hasTask: boolean
  settled: boolean
  layer?: Layer
  /** 已登记、还没真正打开的层 */
  pendingLayer?: Layer
  /** 会话发起：确认界面非模态（见 TriggerOptions.fromSession） */
  fromSession: boolean
}
let chainSeq = 0
let current: Chain | undefined
/** 此刻确实显示在屏幕上的那一层（结算时据此判断该不该关窗） */
let shownLayer: Layer | undefined

function newChain(options: TriggerOptions): Chain {
  return { id: ++chainSeq, options, switching: false, hasTask: false, settled: false, fromSession: options.fromSession === true }
}

/**
 * 结算：只回传一次。
 * 结算时本链的界面还开着 → 顺手关窗。ConfirmDialog 的取消会自己关，但选目录等自定义界面的取消只回调不关窗；
 * 不在这里关，就会出现「会话里已说已取消、窗口还留着」。执行中的链不关（检测结果页、删除向导汇总页要留给用户看）。
 */
function settle(chain: Chain, result: DevActionResult, options: { keepLayer?: boolean } = {}) {
  if (chain.settled) return
  chain.settled = true
  releaseBusy(chain)
  const ownLayer = chain.layer
  chain.layer = undefined
  chain.pendingLayer = undefined
  // keepLayer：结论已回传，但界面要留给用户看（如检测结果页），由用户自己关；关窗回调里看到链已结算，不会再回传。
  // 这种界面在用户眼里仍是「还没处理完的窗口」：不清 current，期间再发起动作会被 devConfirmPending() 如实拦下，
  // 不顶掉它（PRD：界面一直开着、不重复弹；上一个确认界面关闭后才处理下一个）。关窗时由 layerClosed 清掉。
  if (current === chain && !options.keepLayer) current = undefined
  // keepLayer：结论已回传，但界面要留给用户看（如检测结果页），由用户自己关；关窗回调里看到链已结算，不会再回传
  const closeOwnLayer = !options.keepLayer && !chain.hasTask && ownLayer !== undefined && shownLayer === ownLayer
  chain.options.onResult?.(result)
  if (result.status === "success") chain.options.onChanged?.()
  // 只关确实还显示在屏幕上的本链界面（换层 / 被别的链顶掉时 shownLayer 已不是它）
  if (closeOwnLayer && useDialogStore.getState().active) useDialogStore.getState().close()
}

/**
 * 在链上打开下一层界面。调用时只登记（同步阶段不关旧层、不开新层），真正的「关旧层 → 开新层」
 * 推迟到微任务里做。原因：各确认框关窗与回调的顺序不一致——
 * ConfirmDialog 是「先 onConfirm 再 close」，SkillSubmitPathDialog 是「先 close 再 onConfirm」，
 * 安装窗口是「先回调成功再 close」。统一推迟后，三种顺序里新层都不会被随后的 close 误关。
 */
function show(render: () => ReactNode, chain: Chain, options?: { closeOnOverlayClick?: boolean; onClose?: () => void }) {
  const layer: Layer = {}
  chain.pendingLayer = layer
  queueMicrotask(() => {
    if (chain.settled || chain.pendingLayer !== layer) return
    chain.pendingLayer = undefined
    chain.switching = true
    try {
      // 别的链还挂着时不会走到这里：发起前的 devConfirmPending() 已经拦下并如实告知（不顶掉还开着的窗口）
      if (current === undefined) current = chain
      if (chain.layer) {
        chain.layer = undefined
        useDialogStore.getState().close()
      }
      layer.onClose = options?.onClose
      shownLayer = layer
      markBusy(chain)
      chain.options.onLayerShown?.()
      useDialogStore.getState().show(render, () => {
        if (shownLayer === layer) shownLayer = undefined
        layer.onClose?.()
        queueMicrotask(() => layerClosed(chain, layer))
      }, {
        // 会话发起（PRD「确认界面打开后的规则」）：确认窗口开着时会话不阻塞——不渲染遮罩、不锁页面；
        // 点窗口外面不等于取消——「用户关掉等于取消」只认窗口自己的关闭（取消按钮、右上角 ×、Esc）。
        // 卡片菜单 / 按钮入口不传这两项：保持原工程的模态弹窗，不改 Web 端既有行为。
        ...(chain.fromSession ? { modal: false, closeOnOverlayClick: false } : {}),
        ...options,
      })
    } finally {
      chain.switching = false
    }
    chain.layer = layer
  })
}

/** 某一层被关闭后（微任务里判定）：链已有结论或在换层 → 忽略（但保留给用户看的界面关掉后要放开占用）；执行中 → 记下；否则就是用户取消 */
function layerClosed(chain: Chain, layer: Layer) {
  if (current === chain && chain.settled) current = undefined
  if (chain.settled || chain.layer !== layer) return
  if (chain.switching || chain.pendingLayer) return
  if (chain.hasTask) return
  settle(chain, { status: "cancelled" })
}

/* ───────────────────────── 「进行中」登记（与卡片菜单的置灰同口径，跨入口共享） ─────────────────────────
 * 卡片菜单的 busy 是每张卡片自己的 useState，会话这条路径看不到它；会话发起的动作同样要遵守
 * 「上传进行中不能再发起测试」这类互斥规则（PRD：同一组件的互斥规则与按钮一致）。
 * 所以按对象登记：确认界面打开时登记，链结算（成功 / 取消 / 失败 / 转去修复）时清除。
 */
const busyMap = new Map<string, string>()

/** 「进行中」的互斥口径：与 McpAppBusy 的置灰规则一致——上传 / 测试 / 提交 / 导出进行中时，其它动作都不能再发起 */
const BUSY_LABEL: Record<string, string> = { test: "proto.devAction.busyLabel.test", localTest: "proto.devAction.busyLabel.localTest", submit: "proto.devAction.busyLabel.submit", export: "proto.devAction.busyLabel.export", check: "proto.devAction.busyLabel.check", install: "proto.devAction.busyLabel.install", withdraw: "proto.devAction.busyLabel.withdraw", delete: "proto.devAction.busyLabel.delete" }

function busyKey(kind: string, id: string) {
  return `${kind}:${id}`
}

function markBusy(chain: Chain) {
  if (!chain.target) return
  busyMap.set(busyKey(chain.target.kind, chain.target.id), chain.target.action)
}

function releaseBusy(chain: Chain) {
  if (!chain.target) return
  const key = busyKey(chain.target.kind, chain.target.id)
  if (busyMap.get(key) === chain.target.action) busyMap.delete(key)
}

/**
 * 该对象是否还有会话发起的确认界面没处理（选目录 / 补缺失文件 / 留给用户看的结果页等）。
 * 只挡同一对象（PRD v1.1「按技能挡」）：挡的目的是防同一个对象被两个动作同时改坏，不同对象不连坐。
 * 宿主确认框同一时间只能开一个，所以不等用户处理就对同一对象再发起时：不弹第二个、不顶掉前一个，
 * 如实告知先处理它（PRD：界面一直开着、不重复弹）。
 */
export function devConfirmPending(kind: "skill" | "mcpapp" | "agent", id: string): boolean {
  // 留给用户看的界面（检测结果页等）结算后 current 仍保留到关窗：这类界面也算「还没处理」
  if (current === undefined) return false
  // 没登记对象的窗口（理论不该有）：保守起见仍当全局占用
  if (!current.target) return true
  return current.target.kind === kind && current.target.id === id
}

/**
 * 该对象此刻是否有动作正在进行中；有则返回原因（给会话的前置检测用）。
 * 进行中的动作自己不算（如云端测试 → 提交的多步请求里，上一步已结算，不会自挡）。
 */
export function devObjectBusyReason(kind: "skill" | "mcpapp" | "agent", id: string): string | undefined {
  const action = busyMap.get(`${kind}:${id}`)
  if (!action) return undefined
  const label = BUSY_LABEL[action] ? t(BUSY_LABEL[action]) : action
  return t("proto.devAction.busyReason", { label })
}

/**
 * 登记并执行用户确认过的任务。执行期间链不会被判「取消」（用户关掉界面也一样）。
 * - 返回 DevActionResult（可 Promise）→ 按它结算；
 * - 返回其它值 / 不返回 → 不在这里结算，结论由界面的后续回调给出（如删除向导执行完进入汇总页）；
 * - 抛错 → 按「执行出错」结算。
 */
function execute(chain: Chain, task: () => unknown): Promise<void> {
  if (chain.settled) return Promise.resolve()
  chain.hasTask = true
  // 用户已确认、程序正在执行（如上传中）：这段时间同样登记「进行中」，同一组件不能再发起别的动作（PRD AC-16）
  markBusy(chain)
  chain.options.onExecuting?.()
  const done = (result: DevActionResult | undefined) => {
    chain.hasTask = false
    if (result) settle(chain, result)
    else if (chain.layer === undefined && chain.pendingLayer === undefined) settle(chain, { status: "cancelled" })
  }
  return Promise.resolve()
    .then(task)
    .then((value) => done(isResult(value) ? value : undefined), () => done({ status: "failed", reason: t("proto.devAction.execError") }))
}
const isResult = (value: unknown): value is DevActionResult =>
  !!value && typeof value === "object" && "status" in value && typeof (value as DevActionResult).status === "string"

/**
 * 界面自己推进的执行（提交向导的上传、删除向导的删除）：用户已点确认、程序开始执行，但执行与收尾都在界面里，
 * 不经 execute()。这里把链置为执行态——执行期间链不会被判「取消」（用户关掉界面也一样），并进行中登记；
 * 结论由界面的后续回调给出（onSubmitted / onExecuted）。
 */
function beginExecuting(chain: Chain) {
  if (chain.settled) return
  chain.hasTask = true
  markBusy(chain)
  chain.options.onExecuting?.()
}

/** 执行被界面中止（如上传中点「取消」）：回到未执行，链还没有结论，由调用方按实际情况结算 */
function endExecuting(chain: Chain) {
  chain.hasTask = false
}

/** 界面里的执行有了结果：按它结算。执行中被用户关掉的界面不在这里补关 */
function finishExecuting(chain: Chain, result: DevActionResult) {
  chain.hasTask = false
  settle(chain, result)
}

/* ───────────────────────── 导航与本地测试会话 ───────────────────────── */

let devActionNavigate: ((to: string) => void) | undefined
/** 会话页挂载后注册路由跳转（services 层不直接依赖 react-router） */
export function registerDevActionNavigate(fn: (to: string) => void) {
  devActionNavigate = fn
}

/** 经会话页注册的跳转函数进入会话（services 层与去修复流程不直接依赖 react-router） */
export function navigateFromDevAction(to: string) {
  devActionNavigate?.(to)
}

/**
 * 打开本地测试会话：只新建一个「测试 · 名称」会话，不改任何对象状态。
 * 返回 ok=false 时 reason 是没打开的原因。
 */
export async function openLocalTest(kind: "skill" | "mcpapp" | "agent", id: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!useSync.getState().ready) await useSync.getState().bootstrap()
  const object =
    kind === "skill"
      ? devStore.skills.find((x) => x.id === id)
      : kind === "mcpapp"
        ? devStore.mcpApps.find((x) => x.appCode === id)
        : devStore.agents.find((x) => x.id === id)
  const name = object ? (kind === "skill" ? (object as Skill).displayName : kind === "mcpapp" ? (object as McpApp).appName : (object as Agent).name) : ""
  if (!object) return { ok: false, reason: t(kind === "skill" ? "proto.devAction.skillMissing" : kind === "mcpapp" ? "proto.devAction.mcpAppMissing" : "proto.devAction.agentMissing") }
  const session = await sessionService.create(object.projectId, t("proto.devAction.testSessionTitle", { name }), { objectId: `${kind}:${id}` })
  useSync.getState().apply({ type: "session.updated", session: structuredClone(session) })
  useSync.setState((s) => ({ messages: { ...s.messages, [session.id]: [] } }))
  useLayout.getState().expandGroup(session.projectId)
  if (kind === "skill") usePrompt.getState().setDraft(`/${(object as Skill).name} `, session.id)
  devActionNavigate?.(`/p/${session.projectId}/session/${session.id}`)
  return { ok: true }
}

const wait = (ms: number) => sleep(ms)

/** 结果小工具 */
const ok = (detail?: DevActionResult["detail"]): DevActionResult => ({ status: "success", ...(detail ? { detail } : {}) })
const failed = (reason: string): DevActionResult => ({ status: "failed", reason })

/* ───────────────────────── 技能：六个需要确认界面的动作 ───────────────────────── */

/**
 * 产物配置缺失时打开现有「产物待修复」界面（ConfigPreparationHost 监听这个 store）。返回 true 表示这次导出到此为止。
 * 卡片菜单入口：只打开窗口、立即按「未导出」结算，窗口行为与原来一致。
 * 会话发起：等用户在窗口里处理完（取消 / 关闭 → 未导出；去修复 → 已转到修复会话）再结算——窗口还开着时会话里不能先下结论。
 * 期间这条链算「进行中」：同一对象不能再发起别的动作，也不顶上第二个确认界面。
 */
function openArtifactConfigDialog(chain: Chain, kind: "skill" | "mcpapp", id: string, reason: string): boolean {
  const target = configTarget(kind, id)
  if (!target || !configMissing(target)) return false
  if (!chain.fromSession) {
    useArtifactConfig.setState({ pending: target })
    settle(chain, { status: "failed", reason })
    return true
  }
  markBusy(chain)
  if (current === undefined) current = chain
  openArtifactConfigAwaited(target, (outcome) => {
    settle(chain, outcome === "transfer" ? { status: "transfer" } : { status: "cancelled", reason })
  })
  return true
}

const toFixEntries = (entries: SkillFixEntry[]): FixEntry[] =>
  entries.map((entry) => ({ kind: "skill", id: entry.skill.id, items: entry.items }))

/**
 * 从会话发起技能动作：打开开发页现有的确认界面（与卡片菜单触发的是同一个组件），等用户在里面确认或取消。
 * 这里只负责「打开界面 + 回传结果」；前置校验（变体、测试环境、动作自身的前置）在发起前已经做完。
 */
export function openSkillConfirm(skill: Skill, action: SkillConfirmAction, options: TriggerOptions = {}, exportPath?: string) {
  const chain = newChain(options)
  chain.target = { kind: "skill", id: skill.id, action }
  // 从会话发起（PRD v0.8 §5）：不弹开发页确认界面，改为在发起动作的那一轮消息里推确认卡 / 结果卡。
  // 业务组件暂仍走弹窗（待《会话方式发起-业务组件》篇同步）。
  if (chain.fromSession && options.ticket) return skillCardFlow(chain, skill, action, options.ticket, exportPath)
  switch (action) {
    case "check": return checkFlow(chain, skill)
    case "install": return installFlow(chain, skill)
    case "submit": return submitFlow(chain, skill)
    case "export": return exportFlow(chain, skill, exportPath)
    case "withdraw": return withdrawFlow(chain, skill)
    case "delete": return deleteFlow(chain, skill)
  }
}

/** 检测：「检测技能」向导，打开即开始检测（跳过选择步）。进入结果页即回传结论；不通过可点「去修复」 */
function checkFlow(chain: Chain, skill: Skill) {
  let reported = false
  show(() => (
    <BatchDialog
      mode="check"
      skipSelect
      autoStart
      skills={[skill]}
      onCheckFinished={(summary) => {
        if (reported || chain.settled) return
        reported = true
        const reasons = summary.reasons.filter(Boolean)
        // 结论先回传会话，结果页留给用户看明细（与卡片菜单触发时一样：点「关闭」才走）；
        // 不通过时用户还能在结果页点「去修复」——那时 onGoFix 里看到已结算，由 goFix 自己转去修复
        settle(chain, {
          status: "success",
          detail: { pass: summary.pass, fail: summary.fail, ...(reasons.length ? { reasons: reasons.join("；") } : {}) },
        }, { keepLayer: true })
      }}
      // 结果页上点「去修复」：结论已回传过，这里只负责转去修复会话
      onGoFix={(entries) => {
        const go = () => chain.options.onGoFix?.(toFixEntries(entries))
        if (reported) return go()
        reported = true
        settle(chain, { status: "transfer" }, { keepLayer: true })
        go()
      }}
    />
  ), chain)
}

/** 安装：「个人安装」窗口，来源已预填为该技能。结果按个人技能库的前后快照判定（窗口关闭时） */
function installFlow(chain: Chain, skill: Skill) {
  const installedAt = () => usePersonalSkills.getState().items.find((x) => x.name === skill.name)?.installedAt
  const before = installedAt()
  const source: InstallSource = { kind: "project", skill }
  show(() => <InstallPersonalSkillDialog source={source} />, chain, {
    // 关窗时才判定：装上了（库里的安装时间变了）按成功，否则就是用户取消（取消按钮、右上角 ×、Esc 走同一条路）
    onClose: () => {
      if (chain.settled) return
      const after = installedAt()
      if (after && after !== before) settle(chain, ok())
      else settle(chain, { status: "cancelled" })
    },
  })
}

/** 提交：「选择路径」→（企业分发 / 个人自用）提交向导 */
function submitFlow(chain: Chain, skill: Skill) {
  show(() => (
    <SkillSubmitPathDialog
      skill={skill}
      onConfirm={(route) => skillSubmitWizard(chain, skill, route)}
    />
  ), chain)
}

function skillSubmitWizard(chain: Chain, skill: Skill, route: "enterprise" | "personal") {
  let blockedReported = false
  show(() => (
    <BatchDialog
      mode="submit"
      route={route}
      skipSelect
      skills={[skill]}
      // 用户点了「确认提交」：从这一刻起是执行中（等待卡如实显示「执行中」，同一技能按提交进行中做互斥——PRD AC-15）
      onExecuting={() => beginExecuting(chain)}
      // 上传中点「取消」：向导回到选择步、技能状态没有回写，本次提交确实没有发生
      onUploadAborted={() => {
        if (chain.settled) return
        endExecuting(chain)
        settle(chain, { status: "cancelled" })
      }}
      // 检测不通过、没有任何可提交的：提交不会发起。结论先带回会话（列出不通过项），结果页留给用户看、可点「去修复」
      onCheckFinished={(summary) => {
        if (blockedReported || chain.settled || summary.fail === 0) return
        blockedReported = true
        const reasons = summary.reasons.filter(Boolean)
        settle(chain, { status: "failed", reason: t("proto.devAction.checkFailedReason", { reasons: reasons.join(t("proto.devAction.reasonSep")) }), detail: { pass: summary.pass, fail: summary.fail } }, { keepLayer: true })
      }}
      onSubmitted={(skills, submittedRoute, scopes) => {
        if (chain.settled || !skills.some((x) => x.id === skill.id)) return
        // 与开发页同一套回写：通道状态、首次发布的发布范围
        const scope = scopes?.[skill.name]
        void skillService.patch(skill.id, submittedRoute === "personal" ? { personalInstalled: true, perChanged: false } : { enterpriseStatus: "submitted", entChanged: false, reason: undefined })
        if (submittedRoute === "enterprise" && scope && isFirstSubmission(skill)) void consoleScopeService.submitFirst(skill.name, scope)
        finishExecuting(chain, ok({ route: submittedRoute }))
      }}
      onGoFix={(entries) => {
        const go = () => chain.options.onGoFix?.(toFixEntries(entries))
        // 检测不通过的结论已经回传过：这里只负责转去修复会话
        if (chain.settled) return go()
        settle(chain, { status: "transfer" })
        go()
      }}
    />
  ), chain)
}

/** 撤回：现有「确认撤回提交？」确认框 */
function withdrawFlow(chain: Chain, skill: Skill) {
  show(() => (
    <ConfirmDialog
      title={t("kcode.skillPreview.withdraw.confirmTitle")}
      description={t("kcode.skillPreview.withdraw.confirmContent", { name: skill.displayName })}
      cancelText={t("kcode.skillDev.action.cancel")}
      confirmText={t("kcode.skillPreview.withdraw.confirmBtn")}
      onConfirm={() =>
        void execute(chain, async () => {
          await skillService.patch(skill.id, { enterpriseStatus: "withdrawn", entChanged: false })
          showToast({ variant: "success", title: t("kcode.skillDev.withdraw.success") })
          return ok()
        })
      }
    />
  ), chain)
}

/** 删除：现有「删除技能」向导。点「确认删除」即进入执行；删除完成时按成功结算（汇总页留给用户看，点「完成」关窗） */
function deleteFlow(chain: Chain, skill: Skill) {
  let removing = false
  show(() => (
    <BatchDialog
      mode="delete"
      skipSelect
      skills={[skill]}
      onExecuting={() => beginExecuting(chain)}
      onDeleted={async (skills) => {
        if (chain.settled || removing || !skills.some((x) => x.id === skill.id)) return
        removing = true
        try {
          await skillService.remove(skills.map((x) => x.id))
        } catch {
          removing = false
          finishExecuting(chain, { status: "failed", reason: t("proto.devAction.deleteIncomplete") })
          throw new Error(t("proto.devAction.deleteIncompleteShort"))
        }
        removing = false
        finishExecuting(chain, ok())
      }}
    />
  ), chain, {
    // 关窗时才判定（取消按钮、右上角 ×、Esc 走同一条路）。
    // 还没点「确认删除」= 用户取消；删除进行中关窗 = 不下结论，删除结束后按真实结果结算（不报假「已取消」）。
    // 不交给 layerClosed 兜底：向导关窗时链还在等汇总页，兜底那条路此时不会结算，「进行中」会一直挂着
    onClose: () => {
      if (chain.settled) return
      if (removing) return
      if (chain.hasTask) return settle(chain, ok())
      settle(chain, { status: "cancelled" })
    },
  })
}

/* ───────────────────────── 会话内确认卡（PRD v0.8 §5） ─────────────────────────
 * 从会话发起的技能动作不再弹开发页确认界面：程序按票据在发起动作的那一轮消息里推一张卡——
 * 检测不确认、直接执行（结果卡）；其余五个动作先在卡上确认再执行（确认卡）。
 * 卡片状态都落在卡 part 的 data 里（纯 JSON），由这里的流程增量更新；卡上的按钮 / 勾选
 * 经 devCardAction 按 partId 分发回对应流程。流程结算后卡定格：只有「去修复」还能点。
 */

/** 卡流统一的推卡函数：票据已失效（这一轮不在等待）时按失败结算并返回 undefined */
type CardPush = (init: Omit<DevActionCardPart, "id" | "type">) => string | undefined

/** 等用户在卡上操作的流程：partId → 交互回调。卡在会话里可能重挂载，状态不放这里 */
interface CardFlow {
  onAction: (kind: string, arg?: unknown) => void
}
const cardFlows = new Map<string, CardFlow>()

/** 卡片组件的交互入口（渲染层只分发、不判断）：按 partId 找到对应流程 */
export function devCardAction(partId: string, kind: string, arg?: unknown) {
  cardFlows.get(partId)?.onAction(kind, arg)
}

/** 结束态的卡：只有「去修复」继续可用（结论已带回会话，转去修复不需要再结算什么） */
function freezeCard(partId: string, onGoFix?: () => void) {
  cardFlows.set(partId, { onAction: (kind) => { if (kind === "goFix") onGoFix?.() } })
}

/** 检测结论：与批量向导同口径——reasons 只收 fail（拦截提交），「去修复」条目含 warn */
interface CardCheckSummary {
  pass: number
  fail: number
  reasons: string[]
  fixEntries: FixEntry["items"]
}

/** 检测执行器（卡流用，非 React）：逐项推进并回报进度；提交模式含 Console 实时资源检测，个人自用与企业分发都查 */
async function runCardCheck(skill: Skill, mode: "check" | "submit", onProgress?: (progress: number) => void): Promise<CardCheckSummary> {
  // 判定与检测页签、卡片检测、提交弹窗同一份：不在卡流里另算一套
  const verdict = verdictOf(skill, useLocaleStore.getState().locale)
  const total = verdict.groups.length
  let done = 0
  for (let i = 0; i < total; i++) {
    await sleep(90 + Math.random() * 120)
    onProgress?.(Math.round((++done / total) * 100))
  }
  await sleep(300)
  const reasons = verdict.failed.filter((x) => x.level === "block").map((x) => (x.msg ? `${x.name}：${x.msg}` : x.name))
  const fixEntries: FixEntry["items"] = verdict.failed.map((x) => ({
    checkId: x.id,
    reason: x.msg ? `${x.name}：${x.msg}` : x.name,
    detail: x.fix,
    status: x.level === "block" ? ("fail" as const) : ("warn" as const),
  }))
  return { pass: reasons.length > 0 ? 0 : 1, fail: reasons.length > 0 ? 1 : 0, reasons, fixEntries }
}

/** 会话卡流入口：登记互斥、推卡、按动作走各自流程 */
function skillCardFlow(chain: Chain, skill: Skill, action: SkillConfirmAction, ticket: string, exportPath?: string) {
  // 卡发出即登记「进行中」：与旧 show() 开窗时同口径（同一对象不能再发起别的动作）
  markBusy(chain)
  const push: CardPush = (init) => {
    const partId = pushDevActionCard(ticket, init)
    // 票据已不在等待（这一轮被中止等）：如实按失败结算，不装作卡发出来了
    if (!partId) settle(chain, failed(t("proto.devAction.notWaiting")))
    return partId
  }
  switch (action) {
    case "check": return checkCardFlow(chain, skill, ticket, push)
    case "install": return installCardFlow(chain, skill, ticket, push)
    case "submit": return submitCardFlow(chain, skill, ticket, push)
    case "export": return exportCardFlow(chain, skill, ticket, push, exportPath)
    case "withdraw": return withdrawCardFlow(chain, skill, ticket, push)
    case "delete": return deleteCardFlow(chain, skill, ticket, push)
  }
}

/** 检测（会话卡）：不确认、直接执行；进度与结论写在结果卡上，不通过时卡上可点「去修复」 */
function checkCardFlow(chain: Chain, skill: Skill, ticket: string, push: CardPush) {
  const partId = push({ action: "check", state: "executing", name: skill.displayName, code: skill.name, data: { progress: 0 } })
  if (!partId) return
  beginExecuting(chain)
  void (async () => {
      const summary = await runCardCheck(skill, "check", (progress) => patchDevActionCard(ticket, partId, { data: { progress } }))
    patchDevActionCard(ticket, partId, { state: "done", data: { progress: 100, pass: summary.pass, fail: summary.fail, reasons: summary.reasons, fixEntries: summary.fixEntries } })
    freezeCard(partId, () => chain.options.onGoFix?.([{ kind: "skill", id: skill.id, items: summary.fixEntries }]))
    finishExecuting(chain, ok({ pass: summary.pass, fail: summary.fail, ...(summary.reasons.length ? { reasons: summary.reasons.join("；") } : {}) }))
  })()
}

/** 安装（会话卡）：同名预判后确认；个人技能库有同名时要先勾「确认覆盖」 */
function installCardFlow(chain: Chain, skill: Skill, ticket: string, push: CardPush) {
  const conflict = usePersonalSkills.getState().items.some((x) => x.name === skill.name)
  const partId = push({ action: "install", state: "pending", name: skill.displayName, code: skill.name, data: { conflict, confirmed: false } })
  if (!partId) return
  let confirmed = false
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "toggleConfirm") {
        confirmed = !!arg
        patchDevActionCard(ticket, partId, { data: { confirmed } })
        return
      }
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm") return
      if (conflict && !confirmed) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.install.running") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(900)
        // 与「个人安装」窗口同一套写入：来源工程随技能带过去，覆盖时沿用原启用状态
        const projectName = useSync.getState().projects.find((x) => x.id === skill.projectId)?.name ?? skill.projectId
        usePersonalSkills.getState().install({ name: skill.name, displayName: skill.displayName, desc: skill.desc, projectId: skill.projectId, projectName })
        showToast({ variant: "success", title: t("settings.skills.install.success") })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.install.done") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 技能关联的本机业务组件（联合提交 / 整单撤回的联提成员，US-2026-010540）：PRD v1.3 提交卡上列出清单 */
function jointMembersOf(skill: Skill): DevActionCardData["members"] {
  if (!skill.componentRef) return undefined
  const app = devStore.mcpApps.find((x) => x.appCode === skill.componentRef)
  return app ? [{ kind: "component", id: app.appCode, name: app.appName }] : undefined
}

/** 提交（会话卡）：选路径 →（企业且首次提交）选发布范围 → 检测 → 确认 → 提交 */
function submitCardFlow(chain: Chain, skill: Skill, ticket: string, push: CardPush) {
  const first = isFirstSubmission(skill)
  // 关联了本机业务组件时联合提交（US-2026-010540）：卡上列出「将随本技能一并提交」的组件
  const joint = jointMembersOf(skill)
  const partId = push({ action: "submit", state: "pending", name: skill.displayName, code: skill.name, data: { step: "route", first, scope: { mall: true, build: false }, members: joint } })
  if (!partId) return
  let route: "enterprise" | "personal" | undefined
  let scope: SkillScope = { mall: true, build: false }
  let checked: CardCheckSummary | undefined
  const goFix = () => chain.options.onGoFix?.([{ kind: "skill", id: skill.id, items: checked?.fixEntries ?? [] }])
  const cancel = () => {
    patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
    settle(chain, { status: "cancelled" })
    freezeCard(partId)
  }
  const startCheck = () => {
    if (!route) return
    patchDevActionCard(ticket, partId, { state: "executing", data: { step: "checking", progress: 0 } })
    beginExecuting(chain)
    void (async () => {
      const summary = await runCardCheck(skill, "submit", (progress) => patchDevActionCard(ticket, partId, { data: { progress } }))
      checked = summary
      const data: DevActionCardData = { step: "confirm", pass: summary.pass, fail: summary.fail, reasons: summary.reasons, fixEntries: summary.fixEntries }
      if (summary.fail > 0) {
        // 检测不通过：结论带回会话（列出不通过项），卡留在原地、可点「去修复」（与旧向导结果页同一口径）
        patchDevActionCard(ticket, partId, { state: "failed", data })
        freezeCard(partId, goFix)
        endExecuting(chain)
        settle(chain, { status: "failed", reason: t("proto.devAction.checkFailedReason", { reasons: summary.reasons.join(t("proto.devAction.reasonSep")) }), detail: { pass: summary.pass, fail: summary.fail } })
        return
      }
      // 检测通过：回到确认步等用户点「提交」——等待标记如实改回「等待确认」
      endExecuting(chain)
      chain.options.onLayerShown?.()
      patchDevActionCard(ticket, partId, { state: "pending", data })
    })()
  }
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "cancel") return cancel()
      if (kind === "goFix") {
        // 检测不通过时可能已结算过（failed）：settle 只回传一次，这里只负责转去修复
        settle(chain, { status: "transfer" })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.transferred") } })
        freezeCard(partId)
        goFix()
        return
      }
      if (kind === "route") {
        route = arg === "personal" ? "personal" : "enterprise"
        patchDevActionCard(ticket, partId, { data: { route } })
        return
      }
      if (kind === "next") {
        if (!route) return
        // 企业通道且首次提交：先选发布范围；个人自用 / 非首次提交直接开始检测
        if (route === "enterprise" && first) patchDevActionCard(ticket, partId, { data: { step: "scope" } })
        else startCheck()
        return
      }
      if (kind === "back") {
        patchDevActionCard(ticket, partId, { data: { step: "route" } })
        return
      }
      if (kind === "scope") {
        const value = arg as SkillScope | undefined
        if (value) {
          scope = { mall: !!value.mall, build: !!value.build }
          patchDevActionCard(ticket, partId, { data: { scope } })
        }
        return
      }
      if (kind === "startCheck") return startCheck()
      if (kind === "confirm") {
        if (!route || !checked || checked.fail > 0) return
        patchDevActionCard(ticket, partId, { state: "executing", data: { step: "submitting", note: t("proto.devCard.submit.submitting") } })
        beginExecuting(chain)
        void (async () => {
          await sleep(1000)
          // 与开发页同一套回写：通道状态、首次发布的发布范围
          await skillService.patch(skill.id, route === "personal" ? { personalInstalled: true, perChanged: false } : { enterpriseStatus: "submitted", entChanged: false, reason: undefined })
          // 联合提交（US-2026-010540）：关联组件随技能一并提交，企业分发形成联合审核单（撤回按整单撤，见 withdrawCardFlow）
          if (skill.componentRef) await mcpAppService.patch(skill.componentRef, { mcpStatus: "PENDING_REVIEW" })
          if (route === "enterprise" && first) void consoleScopeService.submitFirst(skill.name, scope)
          const doneKey = route === "personal"
            ? joint ? "proto.devCard.submit.done.personalJoint" : "proto.devCard.submit.done.personal"
            : joint ? "proto.devCard.submit.done.enterpriseJoint" : "proto.devCard.submit.done.enterprise"
          patchDevActionCard(ticket, partId, { state: "done", data: { note: joint ? t(doneKey, { name: joint[0].name }) : t(doneKey) } })
          freezeCard(partId)
          finishExecuting(chain, ok({ route }))
        })()
      }
    },
  })
}

/** 企业分发状态词（撤回复核时如实说它现在是什么状态） */
const CARD_ENT_STATUS: Record<string, string> = { saved: "proto.devAction.entStatus.saved", published: "proto.devAction.entStatus.published", rejected: "proto.devAction.entStatus.rejected", withdrawn: "proto.devAction.entStatus.withdrawn" }

/** 撤回（会话卡）：点确认时程序复核审核状态——可能已被别的入口撤回、或审核状态已变（PRD：前置失效不执行） */
function withdrawCardFlow(chain: Chain, skill: Skill, ticket: string, push: CardPush) {
  // 该技能在联合审核单中（关联了业务组件同单提交）：卡上说明按整单撤回，与开发页菜单一致（PRD v1.1）
  const joint = jointMembersOf(skill)
  const partId = push({ action: "withdraw", state: "pending", name: skill.displayName, code: skill.name, data: joint ? { members: joint } : {} })
  if (!partId) return
  cardFlows.set(partId, {
    onAction: (kind) => {
      if (chain.settled) return
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm") return
      const fresh = devStore.skills.find((x) => x.id === skill.id)
      if (!fresh) {
        patchDevActionCard(ticket, partId, { state: "failed", data: { note: t("proto.devAction.skillMissing") } })
        settle(chain, failed(t("proto.devAction.skillMissing")))
        return
      }
      if (fresh.enterpriseStatus !== "submitted") {
        const status = CARD_ENT_STATUS[fresh.enterpriseStatus] ?? fresh.enterpriseStatus
        patchDevActionCard(ticket, partId, { state: "expired", data: { note: t("proto.devCard.withdraw.expired", { status }) } })
        settle(chain, failed(t("proto.devAction.notInReview", { status })))
        return
      }
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.withdraw.running") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(600)
        await skillService.patch(skill.id, { enterpriseStatus: "withdrawn", entChanged: false })
        // 联合审核单整单撤回（PRD v1.1 / US-2026-010540）：关联组件一并撤回，回到可重新提交的本地态
        if (skill.componentRef) await mcpAppService.patch(skill.componentRef, { mcpStatus: "OFFLINE" })
        showToast({ variant: "success", title: t("kcode.skillDev.withdraw.success") })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: joint ? t("proto.devCard.withdraw.doneJoint", { name: joint[0].name }) : t("proto.devCard.withdraw.done") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 删除（会话卡）：勾选「我确认删除本地工程文件」后才能删除（与开发页删除确认同口径） */
function deleteCardFlow(chain: Chain, skill: Skill, ticket: string, push: CardPush) {
  const partId = push({ action: "delete", state: "pending", name: skill.displayName, code: skill.name, data: { confirmed: false } })
  if (!partId) return
  let confirmed = false
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "toggleConfirm") {
        confirmed = !!arg
        patchDevActionCard(ticket, partId, { data: { confirmed } })
        return
      }
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm") return
      if (!confirmed) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.delete.running") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(700)
        try {
          await skillService.remove([skill.id])
        } catch {
          patchDevActionCard(ticket, partId, { state: "failed", data: { note: t("proto.devAction.deleteIncomplete") } })
          freezeCard(partId)
          finishExecuting(chain, failed(t("proto.devAction.deleteIncomplete")))
          return
        }
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.delete.done") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 导出（会话卡）：先备包（缺配置仍走现有「产物待修复」窗口并等用户处理完），卡上选目录后导出 */
function exportCardFlow(chain: Chain, skill: Skill, ticket: string, push: CardPush, exportPath?: string) {
  void (async () => {
    let pack: { filename: string; bytes: Uint8Array }
    try {
      pack = await createDemoArtifactPackage("skill", skill.id)
    } catch (error) {
      if (openArtifactConfigDialog(chain, "skill", skill.id, t("proto.devAction.configMissingExport"))) return
      settle(chain, failed(error instanceof Error ? error.message : t("proto.devAction.exportIncomplete")))
      return
    }
    // 备包期间链可能已被结算（如会话被中止）：不再推卡
    if (chain.settled) return
    const partId = push({ action: "export", state: "pending", name: skill.displayName, code: skill.name, data: { dir: exportPath ?? "", conflict: !!exportPath && DEMO_OCCUPIED_DIRS.includes(exportPath), confirmed: false } })
    if (!partId) return
    let dir = exportPath ?? ""
    let confirmed = false
    cardFlows.set(partId, {
      onAction: (kind) => {
        if (chain.settled) return
        if (kind === "cancel") {
          patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
          settle(chain, { status: "cancelled" })
          freezeCard(partId)
          return
        }
        if (kind === "toggleConfirm") {
          confirmed = !confirmed
          patchDevActionCard(ticket, partId, { data: { confirmed } })
          return
        }
        if (kind === "pickDir") {
          // 选目录仍用现有窗口（模拟宿主系统目录选择器；对话里说的路径只作默认位置）。
          // 取消＝取消导出；选定后回到卡上继续，关窗不算取消（layerClosed 由 hasTask 拦下）
          show(() => (
            <PickExportDirDialog
              defaultPath={dir || exportPath}
              fromSession
              onCancel={() => {
                if (chain.settled) return
                patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
                settle(chain, { status: "cancelled" })
                freezeCard(partId)
              }}
              onPicked={(pick) => {
                dir = pick.path
                confirmed = false
                patchDevActionCard(ticket, partId, { data: { dir, conflict: DEMO_OCCUPIED_DIRS.includes(dir), confirmed: false } })
                chain.hasTask = true
                useDialogStore.getState().close()
                queueMicrotask(() => { chain.hasTask = false })
              }}
            />
          ), chain)
          return
        }
        if (kind !== "confirm") return
        if (!dir.trim()) return
        if (DEMO_OCCUPIED_DIRS.includes(dir) && !confirmed) return
        patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.export.running") } })
        beginExecuting(chain)
        void (async () => {
          await sleep(400)
          await saveFiles(dir, pack.filename, [{ name: pack.filename, bytes: pack.bytes }])
          patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.export.done", { dir }) } })
          freezeCard(partId)
          // 回复里的 N 与落盘文件数一致（PRD AC-12）：技能导出是 1 个压缩包，不是包内条目数
          finishExecuting(chain, ok({ files: 1, packed: SKILL_PACKAGE_ENTRIES, dir }))
        })()
      },
    })
  })()
}

/* ───────────────────────── 导出：选目录 → 覆盖确认 → 写文件 ───────────────────────── */

/** 原型用固定目录模拟「目标位置已有同名」：导到这些目录会先弹覆盖确认 */
const DEMO_OCCUPIED_DIRS = ["~/Documents/lingee-export"]

/** 选定目录后才做：同名 → 覆盖确认；用户点「取消」＝不导出。返回 false 表示用户取消 */
function confirmOverwrite(chain: Chain, kind: "skill" | "mcpapp", name: string, dir: string, onConfirmed: () => void) {
  const kindLabel = t(kind === "skill" ? "proto.devAction.kind.skill" : "proto.devAction.kind.mcpapp")
  if (!DEMO_OCCUPIED_DIRS.includes(dir)) {
    onConfirmed()
    return
  }
  // 标题里的对象叫法随类型走：技能导出不说「组件」
  const titleKey = kind === "skill" ? "proto.export.conflict.skillTitle" : "proto.export.conflict.title"
  show(() => (
    <ConfirmDialog
      title={t(titleKey)}
      description={t("proto.export.conflict.content", { kind: kindLabel, name, dir })}
      cancelText={t("kcode.skillDev.action.cancel")}
      confirmText={t("proto.export.conflict.confirm")}
      onConfirm={onConfirmed}
    />
  ), chain)
}

/** 技能导出：先在内存里备好包，再让用户选目录；对话里说的路径只作为选目录窗口的默认位置 */
function exportFlow(chain: Chain, skill: Skill, exportPath?: string) {
  void (async () => {
    let pack: { filename: string; bytes: Uint8Array }
    try {
      pack = await createDemoArtifactPackage("skill", skill.id)
    } catch (error) {
      // 产物配置缺失：打开现有「产物待修复」界面（与卡片菜单的导出同一行为）；其余原因带回会话
      if (openArtifactConfigDialog(chain, "skill", skill.id, t("proto.devAction.configMissingExport"))) return
      settle(chain, failed(error instanceof Error ? error.message : t("proto.devAction.exportIncomplete")))
      return
    }
    // 备包期间链可能已被结算（如会话被中止）：不再弹选目录
    if (chain.settled) return
    pickDirAndWrite(chain, "skill", skill.displayName, skill.name, exportPath, async (dir) => {
      const files = [{ name: pack.filename, bytes: pack.bytes }]
      await saveFiles(dir, pack.filename, files)
      // 回复里的 N 必须与目标目录里实际出现的文件数一致（PRD AC-12）：技能导出落盘的是 1 个压缩包，不是包内的条目数
      return ok({ files: files.length, packed: SKILL_PACKAGE_ENTRIES, dir })
    })
  })()
}

/** 写文件：原型触发一次真实的浏览器下载，目标目录在回复里如实说明 */
async function saveFiles(dir: string, filename: string, files: Array<{ name: string; bytes: Uint8Array }>) {
  void dir
  const blob = new Blob(files.map((x) => new Uint8Array(x.bytes)), { type: "application/octet-stream" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 选目录 → 同名覆盖确认 → 写文件 → 结算 */
function pickDirAndWrite(
  chain: Chain,
  kind: "skill" | "mcpapp",
  displayName: string,
  code: string,
  exportPath: string | undefined,
  write: (dir: string) => Promise<DevActionResult>,
) {
  show(() => (
    <PickExportDirDialog
      defaultPath={exportPath}
      fromSession={chain.fromSession}
      onCancel={() => settle(chain, { status: "cancelled" })}
      onPicked={(dir) => {
        const writeIt = () => confirmOverwrite(chain, kind, displayName, dir.path, () => {
          void execute(chain, () => write(dir.path))
        })
        writeIt()
      }}
    />
  ), chain)
}

/** 技能导出包里的条目数（与 createDemoArtifactPackage 打包的内容一致：skill.yaml、i18n/zh-CN.json、SKILL.md、README.txt） */
const SKILL_PACKAGE_ENTRIES = 4

/* ───────────────────────── 业务组件：三个需要确认界面的动作 ───────────────────────── */

/* ───────────────────────── 业务组件：会话内确认卡 / 结果卡（PRD《会话方式发起-业务组件》v0.5 §5） ─────────────────────────
 * 从会话发起的业务组件动作与技能同一套机制：程序按票据把卡推入发起动作的那一轮消息。
 * 提交 / 导出 / 删除先在卡上确认再执行；云端测试不确认、直接执行（与卡片菜单一致）。
 * 与弹窗流的差异：产物未修改、上传前校验未通过都收敛在卡上（勾选提醒、结论与「去修复」），不再连环弹窗。
 */

/** 业务组件交付包内的条目数（与 createDemoMcpAppPackage 打包的内容一致，卡上「内含 N 个文件」用） */
const APP_PACKAGE_ENTRIES = 3

/** 上传前校验的未通过项 → 「去修复」明细（与 validationFailed 的 onGoFix 同一形状） */
const appFixItems = (issues: string[]): FixEntry["items"] =>
  issues.map((field) => ({ checkId: field, reason: t("proto.devAction.fieldMissing", { field }), status: "fail" as const }))

/** 会话卡流入口：登记互斥、推卡、按动作走各自流程（与技能卡流同一套模板） */
function mcpAppCardFlow(chain: Chain, app: McpApp, action: McpAppConfirmAction, ticket: string, exportPath?: string) {
  markBusy(chain)
  const push: CardPush = (init) => {
    const partId = pushDevActionCard(ticket, init)
    // 票据已不在等待（这一轮被中止等）：如实按失败结算，不装作卡发出来了
    if (!partId) settle(chain, failed(t("proto.devAction.notWaiting")))
    return partId
  }
  switch (action) {
    case "submit": return submitAppCardFlow(chain, app, ticket, push)
    case "export": return exportAppCardFlow(chain, app, ticket, push, exportPath)
    case "delete": return deleteAppCardFlow(chain, app, ticket, push)
  }
}

/** 提交（会话卡）：确认（产物未修改时先勾「仍然上传」）→ 上传前校验 → 上传；校验不通过时结论与「去修复」都在卡上 */
function submitAppCardFlow(chain: Chain, app: McpApp, ticket: string, push: CardPush) {
  const unchanged = artifactUnchanged(app)
  const partId = push({ kind: "mcpapp", action: "submit", state: "pending", name: app.appName, code: app.appCode, data: { appStatus: app.mcpStatus, unchanged, confirmed: false } })
  if (!partId) return
  let confirmed = false
  const goFix = () => chain.options.onGoFix?.([{ kind: "mcpapp", id: app.appCode, items: appFixItems(missingRequired(app)) }])
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "toggleConfirm") {
        confirmed = !!arg
        patchDevActionCard(ticket, partId, { data: { confirmed } })
        return
      }
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm") return
      if (unchanged && !confirmed) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.app.submit.checking") } })
      beginExecuting(chain)
      // 上传前校验（与卡片菜单同一道门）：不通过时不再弹「上传前校验未通过」窗口，结论与「去修复」都在卡上
      const issues = missingRequired(app)
      if (issues.length > 0) {
        patchDevActionCard(ticket, partId, { state: "failed", data: { reasons: issues.map((field) => t("proto.devAction.fieldMissing", { field })), fixEntries: appFixItems(issues) } })
        freezeCard(partId, goFix)
        endExecuting(chain)
        settle(chain, { status: "failed", reason: failedValidationReason(app, issues) })
        return
      }
      void (async () => {
        // 未构建：按 US-2026-115568 静默打包口径自动打包后继续，不再拦「请先构建打包」（PRD v0.8）
        if (app.buildStatus !== "success") {
          patchDevActionCard(ticket, partId, { data: { note: t("proto.devAction.autoPacking") } })
          await sleep(1200)
          await mcpAppService.patch(app.appCode, { buildStatus: "success" })
          patchDevActionCard(ticket, partId, { data: { note: t("proto.devAction.autoPacked") } })
        }
        patchDevActionCard(ticket, partId, { data: { note: t("proto.devCard.app.submit.uploading") } })
        await sleep(1200)
        await mcpAppService.patch(app.appCode, { mcpStatus: "PENDING_REVIEW", reviewRemark: undefined })
        showToast({ variant: "success", description: t("kcode.mcpApp.action.submitSuccess") })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("kcode.mcpApp.action.submitSuccess") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 导出（会话卡）：先备包（缺配置仍走现有「产物待修复」窗口），卡上选目录、勾选旧产物提醒与同名覆盖后导出 */
function exportAppCardFlow(chain: Chain, app: McpApp, ticket: string, push: CardPush, exportPath?: string) {
  void (async () => {
    // 导出不依赖构建状态，只看产物配置（PRD v0.8）；缺配置仍走现有「产物待修复」窗口
    let pack: { filename: string; files: string[]; bytes: Uint8Array }
    try {
      if (configMissing(configTarget("mcpapp", app.appCode)!)) throw new Error(t("proto.devAction.configMissing"))
      pack = await createDemoMcpAppPackage(app)
    } catch (error) {
      if (openArtifactConfigDialog(chain, "mcpapp", app.appCode, t("proto.devAction.configMissingBeforeExport"))) return
      settle(chain, failed(error instanceof Error ? error.message : t("proto.devAction.exportIncomplete")))
      return
    }
    if (chain.settled) return
    const partId = push({ kind: "mcpapp", action: "export", state: "pending", name: app.appName, code: app.appCode, data: { dir: exportPath ?? "", conflict: !!exportPath && DEMO_OCCUPIED_DIRS.includes(exportPath), confirmed: false } })
    if (!partId) return
    let dir = exportPath ?? ""
    let confirmed = false
    cardFlows.set(partId, {
      onAction: (kind, arg) => {
        if (chain.settled) return
        if (kind === "cancel") {
          patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
          settle(chain, { status: "cancelled" })
          freezeCard(partId)
          return
        }
        if (kind === "toggleConfirm") {
          confirmed = !!arg
          patchDevActionCard(ticket, partId, { data: { confirmed } })
          return
        }
        if (kind === "pickDir") {
          // 选目录仍用现有窗口（模拟宿主系统目录选择器；对话里说的路径只作默认位置）。
          // 取消＝取消导出；选定后回到卡上继续，关窗不算取消（layerClosed 由 hasTask 拦下）
          show(() => (
            <PickExportDirDialog
              defaultPath={dir || exportPath}
              fromSession
              onCancel={() => {
                if (chain.settled) return
                patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
                settle(chain, { status: "cancelled" })
                freezeCard(partId)
              }}
              onPicked={(pick) => {
                dir = pick.path
                confirmed = false
                patchDevActionCard(ticket, partId, { data: { dir, conflict: DEMO_OCCUPIED_DIRS.includes(dir), confirmed: false } })
                chain.hasTask = true
                useDialogStore.getState().close()
                queueMicrotask(() => { chain.hasTask = false })
              }}
            />
          ), chain)
          return
        }
        if (kind !== "confirm") return
        if (!dir.trim()) return
        if (DEMO_OCCUPIED_DIRS.includes(dir) && !confirmed) return
        patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.export.running") } })
        beginExecuting(chain)
        void (async () => {
          await sleep(400)
          await saveFiles(dir, pack.filename, [{ name: pack.filename, bytes: pack.bytes }])
          patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.export.done", { dir }) } })
          freezeCard(partId)
          // 回复里的 N 与落盘文件数一致：业务组件导出是 1 个交付包，包内条目数单独带回（PRD AC-13）
          finishExecuting(chain, ok({ files: 1, packed: APP_PACKAGE_ENTRIES, dir }))
        })()
      },
    })
  })()
}

/** 删除（会话卡）：勾选确认后删除（警告与按钮文案与开发页删除确认同一组线上 key） */
function deleteAppCardFlow(chain: Chain, app: McpApp, ticket: string, push: CardPush) {
  const partId = push({ kind: "mcpapp", action: "delete", state: "pending", name: app.appName, code: app.appCode, data: { confirmed: false } })
  if (!partId) return
  let confirmed = false
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "toggleConfirm") {
        confirmed = !!arg
        patchDevActionCard(ticket, partId, { data: { confirmed } })
        return
      }
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm") return
      if (!confirmed) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.delete.running") } })
      beginExecuting(chain)
      void (async () => {
        await mcpAppService.remove(app.appCode)
        showToast({ variant: "success", title: t("kcode.mcpApp.delete.success") })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.delete.done") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 云端测试（会话卡）：不确认、直接执行（与卡片菜单一致）；上传前校验不通过时结论与「去修复」都在卡上 */
function cloudTestCardFlow(chain: Chain, app: McpApp, ticket: string) {
  const partId = pushDevActionCard(ticket, { kind: "mcpapp", action: "cloudTest", state: "executing", name: app.appName, code: app.appCode, data: { note: t("proto.devCard.app.cloudTest.running") } })
  if (!partId) {
    settle(chain, failed(t("proto.devAction.notWaiting")))
    return
  }
  beginExecuting(chain)
  // 上传前校验（与卡片菜单同一道门）：不通过时不再弹「上传前校验未通过」窗口，结论与「去修复」都在卡上
  const issues = missingRequired(app)
  if (issues.length > 0) {
    patchDevActionCard(ticket, partId, { state: "failed", data: { reasons: issues.map((field) => t("proto.devAction.fieldMissing", { field })), fixEntries: appFixItems(issues) } })
    freezeCard(partId, () => chain.options.onGoFix?.([{ kind: "mcpapp", id: app.appCode, items: appFixItems(issues) }]))
    settle(chain, failed(failedValidationReason(app, issues)))
    return
  }
  void (async () => {
    // 未构建：按 US-2026-115568 静默打包口径自动打包后继续（PRD v0.8）
    if (app.buildStatus !== "success") {
      patchDevActionCard(ticket, partId, { data: { note: t("proto.devAction.autoPacking") } })
      await sleep(1200)
      await mcpAppService.patch(app.appCode, { buildStatus: "success" })
      patchDevActionCard(ticket, partId, { data: { note: t("proto.devAction.autoPacked") } })
    }
    await sleep(1400)
    await mcpAppService.patch(app.appCode, { tested: true })
    showToast({ variant: "success", description: t("kcode.mcpApp.action.testSandboxSuccess") })
    patchDevActionCard(ticket, partId, { state: "done", data: { note: t("kcode.mcpApp.action.testSandboxSuccess") } })
    freezeCard(partId)
    finishExecuting(chain, ok())
  })()
}

/**
 * 从会话发起业务组件动作：打开开发页现有的确认界面（与卡片菜单触发的是同一个组件、同一套文案）。
 * 提交：确认框 →（产物与上次上传一致时）「产物未修改」→ 上传前校验 → 上传。
 * 导出：选目录 →（打包后代码有改动时）「导出的可能是旧产物」→（同名时）覆盖确认 → 写文件。
 * 删除：「删除确认」。
 */
export function openMcpAppConfirm(app: McpApp, action: McpAppConfirmAction, options: TriggerOptions = {}, exportPath?: string) {
  const chain = newChain(options)
  chain.target = { kind: "mcpapp", id: app.appCode, action }
  // 从会话发起（PRD v0.5 §5）：不弹开发页确认界面，改为在发起动作的那一轮消息里推确认卡 / 结果卡
  if (chain.fromSession && options.ticket) return mcpAppCardFlow(chain, app, action, options.ticket, exportPath)
  switch (action) {
    case "submit": return appSubmitFlow(chain, app)
    case "export": return appExportFlow(chain, app, exportPath)
    case "delete": return appDeleteFlow(chain, app)
  }
}

/** 产物与上次上传（线上版本）是否一致：一致时提交要先过「产物未修改」 */
const artifactUnchanged = (app: McpApp) =>
  !!app.onlineVersion && app.artifacts.at(-1)?.version === app.onlineVersion

/**
 * 业务组件提交：现有「提交业务组件」确认框。点「确认提交」后依次是
 * 产物未修改检测 → 上传前校验 → 上传。任一步取消都按「已取消」回会话。
 */
function appSubmitFlow(chain: Chain, app: McpApp) {
  show(() => (
    <ConfirmDialog
      title={t("kcode.mcpApp.submit.confirmTitle")}
      description={`${t(submitConfirmKey(app.mcpStatus))}\n${t("proto.releaseBackup.hint.mcpApp")}`}
      cancelText={t("kcode.mcpApp.delete.cancel")}
      confirmText={t("kcode.mcpApp.submit.confirmBtn")}
      tone="info"
      onConfirm={() => {
        // 未构建：现场打包后继续提交（US-2026-115568 需求项 2）；失败已弹原因 + 修复入口，不再往下走
        void (async () => {
          if (!(await buildOnDemand(chain, app))) return
          const upload = () => appUpload(chain, app)
          if (artifactUnchanged(app)) confirmUnchanged(chain, app, upload)
          else upload()
        })()
      }}
    />
  ), chain)
}

/** 确认提交后的最后一步：上传前校验 → 上传 → 状态回写（与卡片菜单提交成功后同一套） */
function appUpload(chain: Chain, app: McpApp) {
  if (!passUploadValidation(chain, app)) return
  void execute(chain, async () => {
    await sleep(1200)
    await mcpAppService.patch(app.appCode, { mcpStatus: "PENDING_REVIEW", reviewRemark: undefined })
    showToast({ variant: "success", description: t("kcode.mcpApp.action.submitSuccess") })
    return ok()
  })
}

/** 产物未修改：现有流程的一部分（线上文案 kcode.mcpApp.preview.unchanged.*），点「仍然上传」才继续 */
function confirmUnchanged(chain: Chain, app: McpApp, onConfirmed: () => void) {
  show(() => (
    <ConfirmDialog
      title={t("kcode.mcpApp.preview.unchanged.title")}
      description={t("kcode.mcpApp.preview.unchanged.description")}
      cancelText={t("kcode.mcpApp.preview.unchanged.cancel")}
      confirmText={t("kcode.mcpApp.preview.unchanged.confirm")}
      tone="info"
      onConfirm={onConfirmed}
    />
  ), chain)
}

const failedValidationReason = (app: McpApp, issues: string[]) =>
  t("proto.devAction.validationFailedReason", { count: issues.length, fields: issues.join(t("proto.session.listSeparator")) })

/**
 * 上传前校验不通过：弹现有「上传前校验未通过」（云端测试与提交共用）。
 * 「取消」/ 关闭 → 不上传，原因带回会话；「去修复」→ 已转到修复会话。
 */
function validationFailed(chain: Chain, app: McpApp, issues: string[]) {
  show(() => (
    <UploadValidationFailedDialog
      appCode={app.appCode}
      issues={issues}
      // 「取消」只关窗：结论由 onClose 统一给出（点按钮、右上角 ×、Esc 走同一条路，只结算一次）
      onCancel={() => useDialogStore.getState().close()}
      onGoFix={() => {
        // 先结算再去修复：关窗触发的 onClose 看到链已结算，不会再按取消结算
        settle(chain, { status: "transfer" })
        useDialogStore.getState().close()
        chain.options.onGoFix?.([{ kind: "mcpapp", id: app.appCode, items: issues.map((field) => ({ checkId: field, reason: t("proto.devAction.fieldMissing", { field }), status: "fail" })) }])
      }}
    />
  ), chain, {
    // 关窗（取消按钮、右上角 ×、Esc）= 不上传，原因带回会话；只结算一次
    onClose: () => settle(chain, { status: "cancelled", reason: failedValidationReason(app, issues) }),
  })
}

/**
 * 现场打包（US-2026-115568 需求项 2）：未构建时不再弹「请先构建打包」，按钮转圈、现场打包、打完自动继续原动作。
 * 返回 true = 已构建，可以继续；false = 打包失败（已弹原因 + 「修复」入口并结算），不继续。
 * ?dev-action=on-demand-fail：现场打包恒失败，演示失败分支。
 */
async function buildOnDemand(chain: Chain, app: McpApp): Promise<boolean> {
  const current = devStore.mcpApps.find((x) => x.appCode === app.appCode) ?? app
  if (current.buildStatus === "success") return true
  // 确认框关闭后 layerClosed 会把「没有任务在跑」的链结算成取消；打包期间必须标成执行中
  chain.hasTask = true
  markBusy(chain)
  chain.options.onExecuting?.()
  showToast({ variant: "default", description: t("proto.mcpAppUi.onDemand.building", { name: app.appName }) })
  const action = chain.target?.action ?? "test"
  const next = devActionEnv.onDemandFail
    ? undefined
    : await mcpAppService.package(app.appCode, t("proto.mcpAppUi.onDemand.changeDesc", { action: t(`kcode.mcpApp.action.${action}`) }))
  chain.hasTask = false
  releaseBusy(chain)
  if (!next) {
    const reason = devActionEnv.onDemandFail ? t("proto.mcpAppUi.onDemand.failReasonDemo") : t("kcode.mcpApp.preview.toast.packageFailed")
    chain.options.onChanged?.()
    onDemandBuildFailed(chain, app, reason)
    return false
  }
  chain.options.onChanged?.()
  return true
}

/**
 * 给卡片菜单 / 详情抽屉的动作直接用的现场打包（不经确认链）：未构建就打包，返回是否已构建。
 * 失败时弹原因 + 「修复」，「修复」转到该组件的编辑会话（与产物待修复同一种会话）。
 */
export async function buildMcpAppOnDemand(app: McpApp, action: string, onChanged?: () => void): Promise<boolean> {
  const chain = newChain({ onChanged })
  chain.target = { kind: "mcpapp", id: app.appCode, action }
  return buildOnDemand(chain, app)
}

/** 现场打包失败：弹原因 + 「修复」入口（与上传前校验未通过同一形态）；关闭 = 不继续，原因带回会话 */
function onDemandBuildFailed(chain: Chain, app: McpApp, reason: string) {
  show(() => (
    <ConfirmDialog
      title={t("proto.mcpAppUi.onDemand.failedTitle", { name: app.appName })}
      description={`${t("proto.mcpAppUi.onDemand.failedDesc")}\n${reason}`}
      cancelText={t("kcode.mcpApp.delete.cancel")}
      confirmText={t("kcode.mcpApp.action.fix")}
      tone="warning"
      onConfirm={() => {
        settle(chain, { status: "transfer" })
        useDialogStore.getState().close()
        chain.options.onGoFix?.([{ kind: "mcpapp", id: app.appCode, items: [{ checkId: "build", reason, status: "fail" }] }])
      }}
    />
  ), chain, { onClose: () => settle(chain, { status: "failed", reason }) })
}

/** 上传前的必填字段校验：通过返回 true；不通过时已弹「上传前校验未通过」，返回 false */
function passUploadValidation(chain: Chain, app: McpApp): boolean {
  const issues = missingRequired(app)
  if (issues.length === 0) return true
  validationFailed(chain, app, issues)
  return false
}

/** 业务组件删除：现有「删除确认」（红色删除按钮，正文含不可逆与 Console 不受影响两句） */
function appDeleteFlow(chain: Chain, app: McpApp) {
  show(() => (
    <ConfirmDialog
      variant="danger"
      title={t("kcode.mcpApp.delete.title")}
      description={t("kcode.mcpApp.delete.confirm.uploaded")}
      cancelText={t("kcode.mcpApp.delete.cancel")}
      confirmText={t("kcode.mcpApp.action.delete")}
      onConfirm={() =>
        void execute(chain, async () => {
          await mcpAppService.remove(app.appCode)
          showToast({ variant: "success", title: t("kcode.mcpApp.delete.success") })
          return ok()
        })
      }
    />
  ), chain)
}

/**
 * 业务组件导出：要求已构建打包、有 info.json。
 * 先在内存里备好交付包（dist/ 与 info.json），再让用户选目录；对话里说的路径只作为默认位置。
 */
function appExportFlow(chain: Chain, app: McpApp, exportPath?: string) {
  void (async () => {
    // 未构建打包：不弹选目录窗口（与卡片菜单同一道前置；会话发起时剧本已先拦下并说明）
    if (!isAppBuilt(app)) {
      showToast({ variant: "warning", description: t("proto.devAction.buildFirst") })
      settle(chain, { status: "failed", reason: t("proto.devAction.buildFirst") })
      return
    }
    let pack: { filename: string; files: string[]; bytes: Uint8Array }
    try {
      // 产物配置缺失（登记的演示对象，或组件目录没有 info.json）：与剧本层的判定同口径，弹下面同一个「产物待修复」界面
      if (configMissing(configTarget("mcpapp", app.appCode)!)) throw new Error(t("proto.devAction.configMissing"))
      pack = await createDemoMcpAppPackage(app)
    } catch (error) {
      // 组件目录没有 info.json：打开现有「产物待修复」界面（AC-15）；会话发起时等用户处理完窗口再说明结果
      if (openArtifactConfigDialog(chain, "mcpapp", app.appCode, t("proto.devAction.configMissingBeforeExport"))) return
      settle(chain, failed(error instanceof Error ? error.message : t("proto.devAction.exportIncomplete")))
      return
    }
    if (chain.settled) return
    pickDirAndWrite(chain, "mcpapp", app.appName, app.appCode, exportPath, async (dir) => {
      await saveFiles(dir, pack.filename, [{ name: pack.filename, bytes: pack.bytes }])
      return ok({ dir })
    })
  })()
}

/**
 * 业务组件「已构建打包」的口径（导出用）：success，或打包后代码又有改动的 stale——
 * 后者仍有一份可导出的产物，只是导出前要先提醒「导出的可能是旧产物」。
 */
const isAppBuilt = (app: McpApp) => app.buildStatus === "success" || app.buildStatus === "stale"

/** 业务组件的交付包：原型用 dist/ + info.json 的演示包代替真实产物 */
async function createDemoMcpAppPackage(app: McpApp) {
  if (!app.info) throw new Error(t("proto.devAction.configMissing"))
  const { default: JSZip } = await import("jszip")
  const zip = new JSZip()
  zip.file("info.json", JSON.stringify(app.info, null, 2))
  zip.file("dist/index.html", `<!doctype html><title>${app.appName}</title><p>Build 原型演示产物：${app.appCode}</p>`)
  zip.file("dist/main.js", `// ${app.appCode} ${app.version}（原型演示产物，不可部署）\n`)
  return { filename: `${app.appCode}-demo.zip`, files: ["info.json", "dist/index.html", "dist/main.js"], bytes: await zip.generateAsync({ type: "uint8array" }) }
}

/* ───────────────────────── 云端测试（不弹确认） ───────────────────────── */

/**
 * 业务组件云端测试：与卡片菜单一致，不弹确认，直接走同一道上传前校验后上传。
 * 会话发起时改为结果卡承载（PRD v0.5 §5）：校验不通过时不再弹「上传前校验未通过」窗口，结论与「去修复」都在卡上。
 */
export function runMcpAppCloudTest(app: McpApp, options: TriggerOptions = {}): Promise<DevActionResult> {
  const chain = newChain(options)
  return new Promise((resolve) => {
    chain.target = { kind: "mcpapp", id: app.appCode, action: "test" }
    chain.options = { ...options, onResult: resolve }
    // 从会话发起：结果卡直接开始执行（不确认），结论回写卡上
    if (chain.fromSession && options.ticket) return cloudTestCardFlow(chain, app, options.ticket)
    // 未构建：现场打包后继续（US-2026-115568 需求项 2），不再弹「请先构建打包」
    void (async () => {
      if (!(await buildOnDemand(chain, app))) return
      if (!passUploadValidation(chain, app)) return
      await execute(chain, async () => {
        await sleep(1400)
        await mcpAppService.patch(app.appCode, { tested: true })
        showToast({ variant: "success", description: t("kcode.mcpApp.action.testSandboxSuccess") })
        return ok()
      })
    })()
  })
}

/* ───────────────── 智能体会话卡流（PRD《会话方式发起-智能体》§4） ─────────────────
 * 智能体抽屉按钮不经这里（走 useAgentActions 的现有弹窗）；只有会话发起的请求会进来。
 * 提交是两步：先在卡上选路径（企业分发 / 个人自用），再确认内容（含一并提交的下级）后执行。
 * 撤回连下级一起回滚（与抽屉撤回同一套）；导出、删除与其他对象的会话卡同形态。 */

/** 智能体里需要确认卡的四个动作 */
export type AgentConfirmAction = "submit" | "withdraw" | "export" | "delete"

export function openAgentConfirm(agent: Agent, action: AgentConfirmAction, options: TriggerOptions = {}, exportPath?: string) {
  const chain = newChain(options)
  chain.target = { kind: "agent", id: agent.id, action }
  if (chain.fromSession && options.ticket) return agentCardFlow(chain, agent, action, options.ticket, exportPath)
  // 非会话入口不从这里走（抽屉按钮有现有弹窗）
  settle(chain, failed(t("proto.devAction.unavailable")))
}

/** 一并提交的下级：本地引用的技能与它绑定的组件（role=submit；被占用 / 缺失的由前置口径另行说明） */
function submitMembersOf(agent: Agent): NonNullable<DevActionCardData["members"]> {
  return resolveBundle(agent, devStore.skills, devStore.mcpApps)
    .filter((x) => x.kind !== "agent" && x.role === "submit")
    .map((x) => ({ kind: x.kind === "skill" ? ("skill" as const) : ("component" as const), id: x.id, name: x.name }))
}

function agentCardFlow(chain: Chain, agent: Agent, action: AgentConfirmAction, ticket: string, exportPath?: string) {
  markBusy(chain)
  const push: CardPush = (init) => {
    const partId = pushDevActionCard(ticket, init)
    if (!partId) settle(chain, failed(t("proto.devAction.notWaiting")))
    return partId
  }
  switch (action) {
    case "submit": return submitAgentCardFlow(chain, agent, ticket, push)
    case "withdraw": return withdrawAgentCardFlow(chain, agent, ticket, push)
    case "export": return exportAgentCardFlow(chain, agent, ticket, push, exportPath)
    case "delete": return deleteAgentCardFlow(chain, agent, ticket, push)
  }
}

/** 提交（会话卡两步）：选路径 → 确认内容（含下级）→ 发布前检测 → 提交；结论回写卡上 */
function submitAgentCardFlow(chain: Chain, agent: Agent, ticket: string, push: CardPush) {
  const members = submitMembersOf(agent)
  // 企业分发不可用的原因（审核中 / 已发布无修改由前置拦下，这里只剩下级被别的审核单占用）
  const blocked = resolveBundle(agent, devStore.skills, devStore.mcpApps).find((x) => x.kind !== "agent" && x.role === "blocked")
  const partId = push({ kind: "agent", action: "submit", state: "pending", name: agent.name, code: agent.id,
    data: { step: "route", members, enterpriseDisabled: blocked?.note } })
  if (!partId) return
  let route: "enterprise" | "personal" | undefined
  const cancel = () => {
    patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
    settle(chain, { status: "cancelled" })
    freezeCard(partId)
  }
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "cancel") return cancel()
      if (kind === "chooseRoute") {
        route = arg === "personal" ? "personal" : "enterprise"
        if (route === "enterprise" && blocked) return
        patchDevActionCard(ticket, partId, { data: { step: "confirm", route } })
        return
      }
      if (kind !== "confirm" || !route) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.agent.submit.checking") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(1100) // 发布前检测（规范、依赖、安全）演示
        if (route === "personal") {
          await agentService.patch(agent.id, { status: "published", backendStatus: "published" })
          showToast({ variant: "success", description: t("proto.devCard.agent.submit.personalDone") })
          patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.agent.submit.personalDone") } })
          finishExecuting(chain, ok({ route: "personal" }))
        } else {
          await agentService.patch(agent.id, { status: "submitted", backendStatus: "submitted" })
          for (const m of members) {
            if (m.kind === "skill") await skillService.patch(m.id, { enterpriseStatus: "submitted" })
            else await mcpAppService.patch(m.id, { mcpStatus: "PENDING_REVIEW" })
          }
          patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.agent.submit.enterpriseDone") } })
          finishExecuting(chain, ok({ route: "enterprise" }))
        }
        freezeCard(partId)
      })()
    },
  })
}

/** 撤回（会话卡）：智能体连同一并提交的下级一起回到可编辑，Console 审核单一并撤回 */
function withdrawAgentCardFlow(chain: Chain, agent: Agent, ticket: string, push: CardPush) {
  const members = submitMembersOf(agent)
  const partId = push({ kind: "agent", action: "withdraw", state: "pending", name: agent.name, code: agent.id, data: { members } })
  if (!partId) return
  cardFlows.set(partId, {
    onAction: (kind) => {
      if (chain.settled) return
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm") return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.agent.withdraw.running") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(900)
        for (const m of members) {
          if (m.kind === "skill") await skillService.patch(m.id, { enterpriseStatus: "withdrawn", entChanged: true })
          else await mcpAppService.patch(m.id, { mcpStatus: "" })
        }
        await agentService.withdraw(agent.id)
        showToast({ variant: "success", description: t("kcode.agentDev.withdraw.success") })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("kcode.agentDev.withdraw.success") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 导出（会话卡）：选目录后导出交付包（选目录仍用现有窗口；对话里说的路径只作默认位置） */
function exportAgentCardFlow(chain: Chain, agent: Agent, ticket: string, push: CardPush, exportPath?: string) {
  const partId = push({ kind: "agent", action: "export", state: "pending", name: agent.name, code: agent.id, data: { dir: exportPath ?? "" } })
  if (!partId) return
  let dir = exportPath ?? ""
  cardFlows.set(partId, {
    onAction: (kind) => {
      if (chain.settled) return
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind === "pickDir") {
        show(() => (
          <PickExportDirDialog
            defaultPath={dir || exportPath}
            fromSession
            onCancel={() => {
              if (chain.settled) return
              patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
              settle(chain, { status: "cancelled" })
              freezeCard(partId)
            }}
            onPicked={(pick) => {
              dir = pick.path
              patchDevActionCard(ticket, partId, { data: { dir } })
              chain.hasTask = true
              useDialogStore.getState().close()
              queueMicrotask(() => { chain.hasTask = false })
            }}
          />
        ), chain)
        return
      }
      if (kind !== "confirm" || !dir.trim()) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.export.running") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(500)
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.export.done", { dir }) } })
        freezeCard(partId)
        finishExecuting(chain, ok({ files: 1, dir }))
      })()
    },
  })
}

/** 删除（会话卡）：勾选确认后删本地（警告文案与抽屉删除确认同一组线上 key；云端版本不受影响） */
function deleteAgentCardFlow(chain: Chain, agent: Agent, ticket: string, push: CardPush) {
  const partId = push({ kind: "agent", action: "delete", state: "pending", name: agent.name, code: agent.id, data: { confirmed: false } })
  if (!partId) return
  let confirmed = false
  cardFlows.set(partId, {
    onAction: (kind, arg) => {
      if (chain.settled) return
      if (kind === "toggleConfirm") {
        confirmed = !!arg
        patchDevActionCard(ticket, partId, { data: { confirmed } })
        return
      }
      if (kind === "cancel") {
        patchDevActionCard(ticket, partId, { state: "cancelled", data: { note: t("proto.devCard.cancelled") } })
        settle(chain, { status: "cancelled" })
        freezeCard(partId)
        return
      }
      if (kind !== "confirm" || !confirmed) return
      patchDevActionCard(ticket, partId, { state: "executing", data: { note: t("proto.devCard.delete.running") } })
      beginExecuting(chain)
      void (async () => {
        await sleep(600)
        await agentService.remove(agent.id)
        showToast({ variant: "success", title: t("kcode.agentDev.delete.success") })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.agent.delete.done") } })
        freezeCard(partId)
        finishExecuting(chain, ok())
      })()
    },
  })
}

/** 智能体云端测试（会话发起）：不确认（与按钮一致），推到测试环境；结论写在结果卡上 */
export function runAgentCloudTest(agent: Agent, options: TriggerOptions = {}): Promise<DevActionResult> {
  const chain = newChain(options)
  return new Promise((resolve) => {
    chain.target = { kind: "agent", id: agent.id, action: "test" }
    chain.options = { ...options, onResult: resolve }
    if (chain.fromSession && options.ticket) {
      const ticket = options.ticket
      markBusy(chain)
      const partId = pushDevActionCard(ticket, { kind: "agent", action: "cloudTest", state: "executing", name: agent.name, code: agent.id, data: { note: t("proto.devCard.agent.cloudTest.running") } })
      if (!partId) return settle(chain, failed(t("proto.devAction.notWaiting")))
      void (async () => {
        await sleep(1200)
        await agentService.patch(agent.id, { isChanged: true })
        patchDevActionCard(ticket, partId, { state: "done", data: { note: t("proto.devCard.agent.cloudTest.done") } })
        freezeCard(partId)
        settle(chain, ok())
      })()
      return
    }
    void execute(chain, async () => {
      await sleep(1200)
      await agentService.patch(agent.id, { isChanged: true })
      showToast({ variant: "success", description: t("kcode.agentConfig.test") })
      return ok()
    })
  })
}
