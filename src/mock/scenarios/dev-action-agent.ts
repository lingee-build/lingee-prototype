import { devStore } from "../dev-store"
import type { Agent } from "../fixtures/dev"
import {
  ACTION_LABEL,
  CONFIRM_ACTIONS,
  agentPrecheck,
  aliasMatch,
  contextDevObject,
  devActionEnv,
  crossNamesInText,
  locateDevObject,
  locateInOtherProjects,
  matchByNameInText,
  parseDevAction,
  rememberDevObject,
  semanticHitsOf,
  variantPrecheck,
  variantBlockOf,
  type DevActionKind,
  type DevCandidate,
  type ParsedDevAction,
} from "../dev-action"
import { devConfirmPending, devObjectBusyReason } from "@/services/dev-action-trigger"
import { hasActionHost } from "../stream-engine"
import { actionResultOf, type Scenario, type ScenarioContext, type ScenarioStep } from "./types"
import type { DevActionResult } from "../dev-action"

/**
 * 会话方式发起智能体动作（PRD《会话方式发起-智能体》§4 功能点 1–4，范围锁定业务智能体）。
 * 剧本只扮演「模型」那部分：判断动作与对象、该澄清就问、按程序返回的结构化结果组织语言。
 * 推哪张确认卡 / 结果卡、能不能执行、结果是什么，全在 services/dev-action-trigger.ts（程序侧）里。
 *
 * 与技能篇 / 业务组件篇的差异：
 * - 六个动作：本地测试、云端测试、提交、撤回、导出、删除。智能体没有的动作（检查 / 安装）告知没有及替代：
 *   检测随提交执行、个人安装走「提交 → 个人自用」路径；构建打包对智能体不存在，直接说明；
 * - 提交是 bundle 级：企业分发连同引用的技能与业务组件一并提交、Console 聚合审核；撤回也连级；
 * - 对象只认业务智能体（Work 使用）：开发 / 团队智能体的发布不覆盖，如实告知（PRD 非目标）。
 */

/** 一句话里出现智能体动作词并说了「智能体 / 搭档」就进这套剧本（由 pickScenario 调用） */
export function isDevActionAgentPrompt(prompt: string, projectId?: string): boolean {
  const body = prompt.replace(/^\/\S+\s*/, "")
  const saysAgent = /智能体|搭档/.test(body)
  if (!saysAgent) return false
  // 跨产物点名（PRD AC-33a：一句话里点了技能 / 业务组件和智能体各一个）：
  // 原话里完整出现了技能名或组件名时不按智能体单类型线拦截，交给主路由多边命中 →「一次只能对一个对象」三选一卡
  if (projectId && ((/技能/.test(body) && matchByNameInText("skill", projectId, body)) || (/组件/.test(body) && matchByNameInText("mcpapp", projectId, body)))) return false
  const parsed = parseDevAction(body, projectId)
  return parsed.sequence.length > 0 || parsed.ambiguousTest || parsed.ambiguousUpload || !!parsed.unsupported
}

const agentOf = (c: DevCandidate) => devStore.agents.find((x) => x.id === c.id)

/** 当前工程里的业务智能体候选（澄清时列给用户选）；目录按「编码即目录名」列，同名候选靠它分得清 */
const projectAgents = (projectId: string): DevCandidate[] =>
  devStore.agents
    .filter((x) => x.projectId === projectId && x.purpose === "business")
    .map((x) => ({ kind: "agent" as const, id: x.id, name: x.name, code: x.id, status: x.status, dir: `agents/${x.id}` }))

const labelOf = (c: DevCandidate) => `${c.name} · ${c.code}`
/** 澄清卡候选的说明：目录 + 状态 + 此刻有没有动作在进行中（与抽屉按钮的置灰同口径） */
const describeOf = (c: DevCandidate) => {
  const busy = devObjectBusyReason("agent", c.id)
  return `状态：${statusText(c.status)}${busy ? ` · ${busy}` : ""}`
}

/** 卡出现前的那一句（口径与两篇一致：不确认的动作说明「已开始」，确认卡说明「已在会话里发出确认卡」） */
const OPENING: Partial<Record<DevActionKind, (agent: Agent) => string>> = {
  localTest: (agent) => `好的，本地测试「${agent.name}」。这一步不弹确认（与抽屉按钮一致），直接打开测试会话。`,
  cloudTest: (agent) => `好的，云端测试「${agent.name}」。这一步不确认（与抽屉按钮一致）；先完成本地检测（bundle 内本地技能及其引用的组件一并检测），通过后按组件 → 本地技能 → 智能体的顺序推送到测试环境。`,
  submit: (agent) => `好的，提交「${agent.name}」。已在会话里发出提交路径卡，选好路径并确认后开始。`,
  withdraw: (agent) => `好的，撤回「${agent.name}」。已在会话里发出确认卡，确认后连同一并提交的技能 / 业务组件一起撤回。`,
  export: (agent) => `好的，导出「${agent.name}」。已在会话里发出确认卡，选好导出目录后开始导出。`,
  delete: (agent) => `好的，删除「${agent.name}」。已在会话里发出确认卡，请勾选确认后删除。`,
}

const UNSUPPORTED: Record<NonNullable<ParsedDevAction["unsupported"]>, string> = {
  check: "智能体没有独立的「检测」动作，发布前检测随提交执行（规范、依赖、安全）。可以直接说「提交」。",
  install: "智能体没有单独的「安装」动作：提交时选「个人自用」，检测通过后会直接装进你的 Work。可以直接说「提交」。",
  withdraw: "智能体有撤回动作，但只在企业审核中可用；当前对象不满足时会先告知。",
  package: "智能体没有「构建打包」这个动作，提交时会自动整理智能体与引用的技能、业务组件。可以直接说「提交」。",
}

/** 一次回放里逐步落定的上下文：只活在这一次 pickScenario 返回的剧本闭包里 */
interface Run {
  ctx: ScenarioContext
  parsed: ParsedDevAction
  /** 定位到的业务智能体；澄清步的 onAnswer 里写入 */
  agent?: Agent
  /** 「测一下」澄清的回答原文 */
  testAnswer?: string
}

export function devActionAgentScenario(ctx: ScenarioContext): Scenario {
  const parsed = parseDevAction(ctx.prompt, ctx.projectId)
  const run: Run = { ctx, parsed }
  const body = ctx.prompt.replace(/^\/\S+\s*/, "").trim()
  const todos = ["理解要做的动作", "定位智能体", "执行并汇报"]
  const steps: ScenarioStep[] = [{ todo: 0, reasoning: `用户说：「${body}」。先判断要做哪个动作、对哪个智能体做。` }]

  /* 变体：个人版 / Web 端（与两篇同口径：排在对象定位之前） */
  const variant = variantBlockOf("agent", parsed.sequence.length > 0 ? parsed.sequence : ["localTest"])
  if (variant) return { todos, steps: [...steps, { todo: 2, text: variant, stop: true }] }

  // 说了智能体没有的动作：告知并说明替代做法，不发起
  const unsupported = (["check", "install"] as const).find((x) => parsed.sequence.includes(x)) ?? parsed.unsupported
  if (unsupported) {
    steps.push({ todo: 2, text: UNSUPPORTED[unsupported], stop: true })
    return { todos, steps }
  }

  // 多个动作：「本地测一下，没问题就提交」按说的顺序逐个处理
  if (parsed.sequence.length > 1) {
    const kinds = parsed.sequence
    return {
      todos: ["理解要做的动作", "定位智能体", ...kinds.flatMap((k) => [`执行：${ACTION_LABEL[k]}`, `汇报：${ACTION_LABEL[k]}`])],
      steps: [
        { todo: 0, reasoning: `用户一句话里有两个动作：${kinds.map((k) => `「${ACTION_LABEL[k]}」`).join("、")}。按说的顺序逐个处理，上一个成功后再发起下一个。` },
        ...locateSteps(run, 1, (todo) => sequenceSteps(run, kinds, todo, 0)),
      ],
    }
  }

  // 只说「测试」：先定位对象，再问一次本地还是云端；只说「上传」：问一次是云端测试还是提交
  if (parsed.ambiguousTest || parsed.ambiguousUpload) {
    if (parsed.ambiguousTest && !parsed.query && contextDevObject(ctx.sessionId, ctx.projectId)?.kind !== "agent" && !parsed.multiple) {
      const agents = projectAgents(ctx.projectId)
      if (agents.length === 0) return { todos, steps: [...steps, { todo: 2, text: "当前工程里还没有业务智能体。可以先让我创建一个，或从智能体开发页导入。", stop: true }] }
      return { todos, steps: [...steps, ...askBoth(run, 2)] }
    }
    steps.push(...locateSteps(run, 1, (todo) => (parsed.ambiguousTest ? askTestKind(run, todo) : askUploadKind(run, todo))))
    return { todos, steps }
  }

  // 动作听不出
  if (!parsed.action) {
    steps.push({
      todo: 2,
      text: "没听出你要对这个智能体做什么。可以试试：本地测试、云端测试、提交、撤回、导出、删除。",
      stop: true,
    })
    return { todos, steps }
  }

  steps.push(...locateSteps(run, 1, (todo) => fireSteps(run, parsed.action!, todo, false)))
  return { todos, steps }
}

/** 多步请求里后一步的发起前检查：上一步若是本地测试，用户已进测试会话，原会话里确认卡发不出来，如实说明并停在这里 */
function sequenceGuard(run: Run, action: DevActionKind): (() => string | undefined) | undefined {
  if (action === "localTest" || action === "cloudTest") return undefined
  return () => (hasActionHost(run.ctx.sessionId) ? undefined : `${run.agent?.name ?? "这个智能体"}的${ACTION_LABEL[action]}没有发起：上一步已打开测试会话，当前不在原来的会话里，确认卡发不出来。测试没问题的话，回到原会话说一句「${ACTION_LABEL[action]}」，我再发确认卡。`)
}

function sequenceSteps(run: Run, kinds: DevActionKind[], todo: number, index = 0): ScenarioStep[] {
  const kind = kinds[index]
  if (!kind) return []
  const rest = kinds.slice(index + 1)
  const base = todo + index * 2
  const after = () =>
    rest.length === 0 || actionResultOf().status !== "success" ? [] : sequenceSteps(run, kinds, todo, index + 1)
  const guard = index > 0 ? sequenceGuard(run, kind) : undefined
  if (!guard) return fireSteps(run, kind, base, index > 0, undefined, after)
  return fireSteps(run, kind, base, index > 0, undefined, after).map((step, i) => (i === 0 ? { ...step, guard } : step))
}

/* ───────────────────────── 对象定位与澄清 ───────────────────────── */

function locateSteps(run: Run, todo: number, next: (todo: number) => ScenarioStep[]): ScenarioStep[] {
  const { ctx, parsed } = run
  const inProject = projectAgents(ctx.projectId)
  let rescued = false
  let candidates = parsed.query ? locateDevObject("agent", ctx.projectId, parsed.query) : []
  if (candidates.length === 0 && parsed.query) {
    const byName = matchByNameInText("agent", ctx.projectId, ctx.prompt)
    if (byName) { candidates = [byName]; rescued = true }
    else {
      // 称谓容差：说「销售周报助手」认到「销售周报专家」（核心名相同）；唯一相近才直接认，多个仍走候选流程
      const alias = inProject.filter((c) => aliasMatch(parsed.query!, c.name))
      if (alias.length === 1) { candidates = alias; rescued = true }
      else {
        // 语义召回（PRD 智能体篇 v0.4 AC-A20b：名称链全没命中时按智能体描述召回口语指称）
        const semantic = semanticHitsOf("agent", ctx.projectId, parsed.query)
        if (semantic.length > 0) { candidates = semantic; rescued = true }
      }
    }
  }

  // 当前工程没有业务智能体
  if (inProject.length === 0) {
    // 名字查实是本工程的开发 / 团队智能体：如实说明范围不覆盖，不列候选
    const devAgent = parsed.query ? devStore.agents.find((x) => x.projectId === ctx.projectId && x.purpose !== "business" && (x.name === parsed.query || x.id === parsed.query || (parsed.query !== undefined && aliasMatch(parsed.query, x.name)))) : undefined
    if (devAgent) return [{ todo, text: `「${devAgent.name}」是开发智能体，会话发起暂只覆盖业务智能体；它的发布请在智能体开发页的发布向导操作。`, stop: true }]
    return [{ todo, text: "当前工程里还没有业务智能体。可以先让我创建一个，或从智能体开发页导入。", stop: true }]
  }
  // 一次多个 / 都、全部
  if (parsed.multiple) {
    const spoken = (parsed.multiNames ?? []).flatMap((name) => locateDevObject("agent", ctx.projectId, name))
    const pickFrom = [...new Map(spoken.map((c) => [c.id, c])).values()]
    const options = (pickFrom.length > 0 ? pickFrom : inProject).map((c) => ({ label: labelOf(c), description: describeOf(c) }))
    // 点名了但不在当前工程的（解析只留当前工程命中的名字，按原话找回）：按单对象的跨工程口径告知去向，不进选项
    const crossNote = crossNamesInText("agent", ctx.projectId, ctx.prompt)
      .map((c) => `「${c.name}」在「${c.projectName}」工程里，会话发起的动作只对当前工程的对象，请到那个项目的会话里操作。`)
      .join("")
    return [{
      todo,
      reasoning: parsed.multiNames
        ? `用户一次点名了${parsed.multiNames.map((x) => `「${x}」`).join()}多个智能体。会话发起一次只能对一个智能体操作，不猜，用提问卡让用户在点名的智能体里选一个，选了就接着办。`
        : "用户一次点了多个智能体。会话发起一次只能对一个智能体操作，不猜，用提问卡让用户选一个，选了就接着办。",
      ...(crossNote ? { text: crossNote } : {}),
      question: [{ question: "一次只能对一个智能体操作。要对哪一个操作？", options }],
      onAnswer: (answers) => {
        const picked = (pickFrom.length > 0 ? pickFrom : inProject).find((c) => labelOf(c) === answers[0]?.[0])
        run.agent = picked ? agentOf(picked) : undefined
      },
      then: () => (run.agent ? [{ todo, reasoning: `用户选了「${run.agent!.name}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]),
    }]
  }
  // 没说是哪个智能体：取当前会话正在开发的智能体，没有上下文就问一次
  if (!parsed.query) {
    const context = contextDevObject(ctx.sessionId, ctx.projectId)
    if (context?.kind === "agent") {
      run.agent = agentOf(context)
      if (run.agent) return [{ todo, reasoning: `用户没说是哪个智能体。当前会话正在开发的智能体是「${context.name}」，按它处理。` }, ...next(todo)]
    }
    return [{
      todo,
      reasoning: "用户没说是哪个智能体，当前会话也没有正在开发的智能体上下文，先问一次。",
      question: [{ question: "要对哪个智能体操作？", options: inProject.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
      onAnswer: (answers) => {
        const picked = inProject.find((c) => labelOf(c) === answers[0]?.[0])
        run.agent = picked ? agentOf(picked) : undefined
      },
      then: () => (run.agent ? next(todo) : [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]),
    }]
  }
  if (candidates.length === 1) {
    const found = candidates[0]
    run.agent = agentOf(found)
    if (!run.agent) return [{ todo, text: `没有找到智能体「${found.name}」，它可能刚被删除。`, stop: true }]
    return [{ todo, reasoning: rescued
      ? `用户说的是「${found.name}」，在当前工程里定位到它（编码 ${found.code}），唯一匹配，不用确认对象。`
      : `按「${parsed.query}」定位到智能体「${found.name}」（编码 ${found.code}），唯一匹配，不用确认对象。` }, ...next(todo)]
  }
  if (candidates.length > 1) {
    return [{
      todo,
      reasoning: `按「${parsed.query}」匹配到 ${candidates.length} 个智能体，不能猜，先让用户选。`,
      question: [{ question: `找到 ${candidates.length} 个匹配的智能体，要对哪一个操作？`, options: candidates.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
      onAnswer: (answers) => {
        const picked = candidates.find((c) => labelOf(c) === answers[0]?.[0])
        run.agent = picked ? agentOf(picked) : undefined
      },
      then: () => (run.agent ? [{ todo, reasoning: `用户选了「${run.agent!.name}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]),
    }]
  }
  // 找不到：程序顺带查其他工程与其他用途——对象在其他工程时如实告知去向；是开发 / 团队智能体时告知范围不覆盖
  const query = parsed.query
  const near = locateDevObject("agent", ctx.projectId, query.slice(0, 2))
  const cross = locateInOtherProjects("agent", ctx.projectId, query)
  const devAgent = devStore.agents.find((x) => x.purpose !== "business" && (x.name.includes(query) || query.includes(x.name) || x.id === query || aliasMatch(query, x.name)))
  // devAgent 是名字级命中（精确 / 互含 / 称谓容差），优先于 near 的前两字切片候选——切片会撞编码（「ER」匹配 sales-order-track*er*）
  if (devAgent) {
    return [{ todo, text: `「${devAgent.name}」是${devAgent.purpose === "devTeam" ? "团队" : "开发"}智能体，会话发起暂只覆盖业务智能体；它的发布请在智能体开发页的发布向导操作。`, stop: true }]
  }
  const crossNote = cross.length
    ? `「${cross[0].name}」在「${cross[0].projectName}」工程里，会话发起的动作只对当前工程的对象，请到那个项目的会话里操作。`
    : ""
  if (near.length === 0 && cross.length > 0) {
    return [{
      todo,
      reasoning: `当前工程没有匹配到「${parsed.query}」，但在其他工程查到了它。对象范围是当前工程，如实告知去向，不发起。`,
      text: `当前工程里没有名为「${parsed.query}」的业务智能体；${crossNote}要对当前工程的智能体操作，带上名称再说一遍。`,
      stop: true,
    }]
  }
  const pickFrom = near.length > 0 ? near : inProject
  return [{
    todo,
    reasoning: `没有匹配到「${parsed.query}」。不猜对象，用提问卡给出${near.length > 0 ? "接近的" : "工程内"}候选让用户选${cross.length ? "，并附一句它在其他工程的信息" : ""}。`,
    question: [{ question: `当前工程里没有找到名为「${parsed.query}」的业务智能体。要对哪一个操作？${crossNote}`, options: pickFrom.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
    onAnswer: (answers) => {
      const picked = pickFrom.find((c) => labelOf(c) === answers[0]?.[0])
      run.agent = picked ? agentOf(picked) : undefined
    },
    then: () => (run.agent ? [{ todo, reasoning: `用户选了「${run.agent!.name}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]),
  }]
}

const statusText = (status: string) =>
  status === "saved" ? "待提交" : status === "submitted" ? "审核中" : status === "published" ? "已发布" : status === "rejected" ? "已驳回" : status

/** 对象与测试类型都没说：合在一次提问里问完（口径与两篇一致，只问这一次） */
function askBoth(run: Run, todo: number): ScenarioStep[] {
  const agents = projectAgents(run.ctx.projectId)
  return [{
    todo,
    reasoning: "用户只说了「测一下」，没说测哪个智能体，也没说本地还是云端。两件事合在一次提问里问完，不分两次。",
    question: [
      { question: "要对哪个智能体做什么测试？", options: agents.map((c) => ({ label: labelOf(c), description: describeOf(c) })) },
      { question: "要本地测试还是云端测试？", options: [
        { label: "本地测试", description: "打开一个带这个智能体的本机测试会话" },
        { label: "云端测试", description: "推到测试环境（沙箱），免审核" },
        { label: "都行", description: "按云端测试处理" },
      ] },
    ],
    onAnswer: (answers) => {
      const picked = agents.find((c) => labelOf(c) === answers[0]?.[0])
      run.agent = picked ? agentOf(picked) : undefined
      run.testAnswer = answers[1]?.join("、") ?? ""
    },
    then: () => {
      if (!run.agent) return [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]
      if (/本地/.test(run.testAnswer ?? "")) return fireSteps(run, "localTest", todo, false)
      const note = /云端|远程|远端/.test(run.testAnswer ?? "") ? undefined : "按云端测试处理。"
      return fireSteps(run, "cloudTest", todo, false, note)
    },
  }]
}

/** 只说「测一下」：问一次本地还是云端（智能体的云端测试是推沙箱，与本地测试是两件事） */
function askTestKind(run: Run, todo: number): ScenarioStep[] {
  return [{
    todo,
    reasoning: "用户只说了「测试」，没说本地还是云端。本地测试和云端测试是两件事，做错代价大，按规则问一次，不猜。",
    question: [{
      question: "要本地测试还是云端测试？",
      options: [
        { label: "本地测试", description: "打开一个带这个智能体的本机测试会话" },
        { label: "云端测试", description: "推到测试环境（沙箱），免审核" },
        { label: "都行", description: "按云端测试处理" },
        { label: "不测了", description: "不发起" },
      ],
    }],
    onAnswer: (answers) => { run.testAnswer = answers[0]?.join("、") ?? "" },
    then: () => {
      if (!run.agent) return [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]
      const answer = run.testAnswer ?? ""
      if (/不测|取消/.test(answer)) return [{ todo, text: "好的，不测了。", stop: true }]
      if (/本地/.test(answer)) return fireSteps(run, "localTest", todo, false)
      const note = /云端|远程|远端/.test(answer) ? undefined : "按云端测试处理。"
      return [{ todo, reasoning: `用户选择「${answer}」。` }, ...fireSteps(run, "cloudTest", todo, false, note)]
    },
  }]
}

/** 只说「上传」：问一次是推测试环境（云端测试）还是提交发布（提交） */
function askUploadKind(run: Run, todo: number): ScenarioStep[] {
  return [{
    todo,
    reasoning: "用户只说了「上传」。云端测试推到测试环境、免审核；提交走正式发布（企业审核或个人自用），做错代价大，按规则问一次，不猜。",
    question: [{
      question: "要推到测试环境（云端测试），还是提交发布（提交）？",
      options: [
        { label: "云端测试", description: "推到测试环境，免审核" },
        { label: "提交", description: "正式发布：企业分发（Console 审核）或个人自用（进个人 Work）" },
        { label: "都不", description: "这次不上传" },
      ],
    }],
    onAnswer: (answers) => { run.testAnswer = answers[0]?.join("、") ?? "" },
    then: () => {
      if (!run.agent) return [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]
      const answer = run.testAnswer ?? ""
      if (/不传|取消|都不|算了/.test(answer)) return [{ todo, text: "好的，不上传。", stop: true }]
      if (/^提交|正式|发布/.test(answer)) return fireSteps(run, "submit", todo, false)
      return fireSteps(run, "cloudTest", todo, false)
    },
  }]
}

/* ───────────────────────── 执行 ───────────────────────── */

function fireSteps(run: Run, action: DevActionKind, todo: number, inSequence: boolean, note?: string, after?: () => ScenarioStep[]): ScenarioStep[] {
  const agent = run.agent
  if (!agent) return [{ todo, text: "没有确认要对哪个智能体操作，本次不发起。", stop: true }]
  const name = agent.name
  // 记住本会话这次定位 / 选定的智能体：随后说「提交」「撤回」不用再说名字
  rememberDevObject(run.ctx.sessionId, { kind: "agent", id: agent.id })

  // 变体：个人版 / Web 端（PRD §2 变体与异常口径）
  const variant = variantPrecheck("agent", action)
  if (variant) return [{ todo, text: variant, stop: true }]
  if (inSequence && actionResultOf().status !== "success") return [{ todo, text: `上一步没有成功，「${ACTION_LABEL[action]}」不再发起。`, stop: true }]
  // 前置（与抽屉按钮同一道门）：进行中互斥、确认卡占用、动作自身前置
  const pre = precheckOf(agent, action)
  if (pre) return [{ todo, text: `${name}：${pre}`, stop: true }]

  const unreachable = CONFIRM_ACTIONS.has(action) && devActionEnv.confirmUnavailable
  const raw = unreachable ? `好的，${ACTION_LABEL[action]}「${name}」。` : (OPENING[action]?.(agent) ?? `好的，${ACTION_LABEL[action]}「${name}」。`)
  const opening = note ? `${note}${raw}` : raw
  const request = { kind: "agent" as const, action, id: agent.id, exportPath: run.parsed.exportPath }
  const trigger = { tool: "mcp" as const, title: `触发${ACTION_LABEL[action]}`, detail: `agent=${agent.id}` }

  if (action === "localTest") {
    return [
      { todo, text: opening },
      { todo, action: request, then: () => [...doneSteps(action, agent), ...(after?.() ?? [])] },
    ]
  }
  if (action === "cloudTest") {
    // 先本地检测（PRD：US-2026-146239 云端测试先完成本地检测，bundle 内技能级联）
    const members = agent.skills.filter((s) => !s.builtin)
    // 随传组件（PRD《云端测试前置本地检测》§2：智能体发起时，随传=绑定本地非内置技能引用的本机业务组件 + 全部本地技能 + 智能体）
    // AgentSkill.id 存的是技能目录名（skill.name），按 skillName 回查源技能取 componentRef
    const comps = [...new Set(members.flatMap((s) => devStore.skills.find((x) => x.name === s.skillName)?.componentRef).filter(Boolean))]
      .map((code) => devStore.mcpApps.find((x) => x.appCode === code)?.appName ?? code)
    return [
      { todo, text: opening, tools: [trigger] },
      { todo, text: `本地检测通过${members.length ? `（bundle 内下级一并检测：${members.map((s) => s.name).join("、")}${comps.length ? `；关联组件「${comps.join("」「")}」一并检测并随传` : ""}）` : ""}，按组件 → 本地技能 → 智能体的顺序推送到测试环境。` },
      { todo, action: request, then: () => [...doneSteps(action, agent), ...(after?.() ?? [])] },
    ]
  }
  return [
    { todo, text: opening, tools: [trigger] },
    { todo, action: request, then: (step) => [replyOf(action, agent, step.result), ...(after?.() ?? [])] },
  ]
}

/** 不弹窗的两个测试动作结束后的一句回复 */
function doneSteps(action: DevActionKind, agent: Agent): ScenarioStep[] {
  const r = actionResultOf()
  if (r.status === "success") {
    return [{
      text: action === "localTest"
        ? `已打开「测试 · ${agent.name}」测试会话，原会话保留在会话列表里，可以直接去试。`
        : "已推送到测试环境，可以在测试环境里试用这个智能体。",
    }]
  }
  if (r.status === "cancelled" && r.reason) return [{ text: `${r.reason}，没有推送。` }]
  return [{ text: `${r.reason ?? (action === "localTest" ? "测试会话没有打开" : "云端测试没有完成")}。` }]
}

/** 按程序返回的结构化结果组织回复（事实以返回值为准：失败不说成功、取消不报完成） */
function replyOf(action: DevActionKind, agent: Agent, result?: DevActionResult): ScenarioStep {
  return {
    resolve: () => {
      const r = result ?? { status: "failed" as const, reason: "结果未确认，请到智能体开发页查看" }
      if (r.status === "cancelled") return { text: "已取消。" }
      if (r.status === "transfer") return { text: "已转到修复会话，修完再回来重新发起。" }
      if (r.status === "failed") return { text: `${r.reason ?? "操作未完成"}。` }
      const d = r.detail ?? {}
      switch (action) {
        case "submit":
          return d.route === "personal"
            ? { text: `「${agent.name}」已提交个人自用，检测通过并已装进你的 Work，马上就能用。` }
            : { text: `「${agent.name}」已连同引用的技能 / 业务组件一并提交，等待 Console 管理员审核，审核通过后正式生效。` }
        case "withdraw": return { text: `「${agent.name}」已撤回，一并提交的技能 / 业务组件一起撤回，智能体回到可编辑状态。` }
        case "export": return { text: `已导出「${agent.name}」的交付文件到 ${d.dir}。` }
        case "delete": return { text: "删除成功。Console 已上传的版本不受影响。" }
        default: return { text: "完成。" }
      }
    },
  }
}

/** 该智能体还有没处理完的会话确认卡或确认窗口（选目录等）：拦截时冠智能体名（只挡同一对象，其他对象不连坐） */
const PENDING_WINDOW_TEXT = "还有没处理完的确认卡或确认窗口，先处理完再对它发起动作"

/** 前置：与抽屉按钮同一道门（进行中互斥、确认卡占用、动作自身前置），不满足时不发起 */
function precheckOf(agent: Agent, action: DevActionKind): string | undefined {
  const busy = devObjectBusyReason("agent", agent.id)
  if (busy) return busy
  // 该智能体还有会话发起的确认卡没处理：先处理完再对它发起。其他智能体不受影响，照常发起（按对象挡）
  if (devConfirmPending("agent", agent.id)) return PENDING_WINDOW_TEXT
  return agentPrecheck(agent, action)
}
