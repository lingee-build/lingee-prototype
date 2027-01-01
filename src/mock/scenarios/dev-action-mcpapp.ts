import { devStore } from "../dev-store"
import type { McpApp } from "../fixtures/dev"
import { projects } from "../fixtures/projects"
import { componentDirOf, connectorsOf } from "@/features/mcp-app-detail/info"
import {
  ACTION_LABEL,
  CONFIRM_ACTIONS,
  appPrecheck,
  artifactMissing,
  contextDevObject,
  devActionEnv,
  crossNamesInText,
  locateDevObject,
  locateInOtherProjects,
  matchByNameInText,
  parseDevAction,
  rememberDevObject,
  semanticHitsOf,
  testEnvBlock,
  variantPrecheck,
  variantBlockOf,
  type DevActionKind,
  type DevCandidate,
  type ParsedDevAction,
} from "../dev-action"
import { devConfirmPending, devObjectBusyReason } from "@/services/dev-action-trigger"
import { missingRequired } from "@/features/mcp-app-detail/status"
import { hasActionHost, isMcpAppEditing, setMcpAppEditing } from "../stream-engine"
import { actionResultOf, type Scenario, type ScenarioContext, type ScenarioStep } from "./types"
import type { DevActionResult } from "../dev-action"

/**
 * 会话方式发起业务组件动作（PRD《会话方式发起-业务组件》§4 功能点 1–4）。
 * 剧本只扮演「模型」那部分：判断动作与对象、该澄清就问、按程序返回的结构化结果组织语言。
 * 推哪张确认卡 / 结果卡、能不能执行、结果是什么，全在 services/dev-action-trigger.ts（程序侧）里。
 *
 * 与技能篇（dev-action-skill.ts）的差异：
 * - 只有五个动作：本地测试、云端测试、提交、导出、删除。组件没有的动作（检查 / 安装 / 撤回）告知没有及替代做法；构建打包是开发页现有操作、不在会话动作集，告知去开发页操作（本需求不改动其行为）；预览沿用普通会话现有的组件预览（mcp-app-regular-access 剧本，不在本剧本）；
 * - 云端测试、提交、导出要求先构建打包；上传前校验不通过会弹「上传前校验未通过」（程序侧）；
 * - 只说「上传」时要问一次：上传到测试环境（云端测试）还是提交到正式环境（提交）。
 */

/** 一句话里出现业务组件动作词就进这套剧本（由 pickScenario 调用）。要求明确说了「组件」 */
export function isDevActionMcpAppPrompt(prompt: string, projectId?: string): boolean {
  const body = prompt.replace(/^\/\S+\s*/, "")
  const saysApp = /组件|业务组件|卡片组件/.test(body)
  if (!saysApp) return false
  // 跨产物点名（PRD AC-33a：一句话里技能、组件各点了一个，如「把 A 技能和 B 组件各提交一下」）：
  // 原话里完整出现了技能名时不按组件单类型线拦截，交给主路由多边命中 →「一次只能对一个对象」三选一卡
  if (projectId && /技能/.test(body) && matchByNameInText("skill", projectId, body)) return false
  const parsed = parseDevAction(body, projectId)
  return parsed.sequence.length > 0 || parsed.ambiguousTest || parsed.ambiguousUpload || !!parsed.unsupported
}

const appOf = (c: DevCandidate) => devStore.mcpApps.find((x) => x.appCode === c.id)

/** 当前工程里的业务组件候选（澄清时列给用户选）；dir 是组件目录，与详情页「产物路径」同一个算法 */
const projectApps = (projectId: string): DevCandidate[] =>
  devStore.mcpApps.filter((x) => x.projectId === projectId).map((x) => ({
    kind: "mcpapp", id: x.appCode, name: x.appName, code: x.appCode, status: x.mcpStatus || "saved",
    dir: componentDirOf(x, projects.find((p) => p.id === projectId)?.worktree),
  }))

const labelOf = (c: DevCandidate) => `${c.name} · ${c.code}`
/** 澄清卡候选的说明：目录 + 状态 + 此刻有没有动作在进行中（与卡片菜单的置灰同口径，让用户选之前就看得到，不用等选完才被拦）。
 *  目录按 PRD AC-38 列出：同名候选要让人分得清是哪一个 */
const describeOf = (c: DevCandidate) => {
  const busy = devObjectBusyReason("mcpapp", c.id)
  return `${c.dir ? `目录：${c.dir} · ` : ""}状态：${statusText(c.status)}${busy ? ` · ${busy}` : ""}`
}

/** 卡出现前的那一句（PRD v0.5：程序在会话里推确认卡，卡出现前会话里说「已在会话里发出确认卡」；不确认的动作说明「已开始」） */
const OPENING: Partial<Record<DevActionKind, (app: McpApp) => string>> = {
  // 未构建时按 US-2026-115568 静默打包口径自动打包后继续，开场白如实说明「先自动打包」（PRD v0.8）
  localTest: (app) => app.buildStatus === "success"
    ? `好的，本地测试「${app.appName}」。这一步不弹确认（与卡片菜单一致），直接打开测试会话。`
    : `好的，本地测试「${app.appName}」。这一步不弹确认（与卡片菜单一致）；组件还未构建，先自动打包，打完打开测试会话。`,
  // 云端测试不确认、直接走上传前校验再上传：info.json 缺必填项时结果卡会列出未通过项、不上传，
  // 这时开场白不能说「已开始上传到测试环境」，如实说成先做上传前校验
  cloudTest: (app) => missingRequired(app).length > 0
    ? `好的，云端测试「${app.appName}」。这一步不确认（与卡片菜单一致），先做上传前校验，通过后上传到测试环境。`
    : app.buildStatus === "success"
      ? `好的，云端测试「${app.appName}」。这一步不确认（与卡片菜单一致），已开始上传到测试环境。`
      : `好的，云端测试「${app.appName}」。这一步不确认（与卡片菜单一致）；组件还未构建，先自动打包，打完上传到测试环境。`,
  submit: (app) => app.buildStatus === "success"
    ? `好的，提交「${app.appName}」。已在会话里发出确认卡，你在卡上确认后开始上传。`
    : `好的，提交「${app.appName}」。已在会话里发出确认卡，你在卡上确认后先自动打包再上传。`,
  // 导出先查产物配置：缺配置时程序打开的是现有「产物待修复」界面（AC-15，与卡片菜单同一行为），这时不能说「已发出确认卡」
  export: (app) => artifactMissing("mcpapp", app.appCode)
    ? `好的，导出「${app.appName}」。先检查产物配置，缺的文件要先补上才能导出。`
    : `好的，导出「${app.appName}」。已在会话里发出确认卡，选好导出目录后开始导出。`,
  delete: (app) => `好的，删除「${app.appName}」。已在会话里发出确认卡，请勾选确认后删除。`,
}

/** 业务组件没有的动作 → 说明与替代做法（PRD 澄清规则最后一行） */
const UNSUPPORTED: Record<NonNullable<ParsedDevAction["unsupported"]>, string> = {
  check: "业务组件没有独立的「检测」动作，上传前校验会随提交 / 云端测试执行。可以直接说「提交」或「云端测一下」。",
  install: "业务组件没有「安装」动作，不安装到个人技能库。上传到测试环境（云端测试）后，制作技能时就可以使用它。",
  withdraw: "业务组件暂不支持撤回，提交后由 Console 管理员管理版本。",
  package: "会话里暂不支持直接发起构建打包。测试 / 提交遇到未构建时会自动打包后再继续，不用先手动打包；要单独打包请到业务组件开发页点「构建打包」。",
}

/** 一次回放里逐步落定的上下文：只活在这一次 pickScenario 返回的剧本闭包里 */
interface Run {
  ctx: ScenarioContext
  parsed: ParsedDevAction
  /** 定位到的业务组件；澄清步的 onAnswer 里写入 */
  app?: McpApp
  /** 「测一下」澄清的回答原文 */
  testAnswer?: string
}

export function devActionMcpAppScenario(ctx: ScenarioContext): Scenario {
  const parsed = parseDevAction(ctx.prompt, ctx.projectId)
  const run: Run = { ctx, parsed }
  const body = ctx.prompt.replace(/^\/\S+\s*/, "").trim()
  const todos = ["理解要做的动作", "定位业务组件", "执行并汇报"]
  const steps: ScenarioStep[] = [{ todo: 0, reasoning: `用户说：「${body}」。先判断要做哪个动作、对哪个业务组件做。` }]

  /* ───────── 变体：个人版 / Web 端 ─────────
   * 排在对象定位之前：个人版下整个入口都不可用，没点名对象时不应先让人选对象；
   * 只说「测试」「上传」时按本地测试 / 提交的口径判（Web 端这两个都放行，不会误拦） */
  const variant = variantBlockOf("mcpapp", parsed.sequence.length > 0 ? parsed.sequence : ["localTest"])
  if (variant) return { todos, steps: [...steps, { todo: 2, text: variant, stop: true }] }

  // 说了业务组件没有的动作：告知并说明替代做法，不发起
  const unsupported = (["check", "install", "withdraw"] as const).find((x) => parsed.sequence.includes(x)) ?? parsed.unsupported
  if (unsupported) {
    steps.push({ todo: 2, text: UNSUPPORTED[unsupported], stop: true })
    return { todos, steps }
  }

  // 多个动作：「云端测一下，没问题就提交」按说的顺序逐个处理
  if (parsed.sequence.length > 1) {
    const kinds = parsed.sequence
    return {
      todos: ["理解要做的动作", "定位业务组件", ...kinds.flatMap((k) => [`执行：${ACTION_LABEL[k]}`, `汇报：${ACTION_LABEL[k]}`])],
      steps: [
        { todo: 0, reasoning: `用户一句话里有两个动作：${kinds.map((k) => `「${ACTION_LABEL[k]}」`).join("、")}。按说的顺序逐个处理，上一个成功后再发起下一个。` },
        ...locateSteps(run, 1, (todo) => sequenceSteps(run, kinds, todo, 0)),
      ],
    }
  }

  // 只说「测试」：先定位对象，再问一次本地还是云端；只说「上传」：问一次是云端测试还是提交。
  // 这一步必须排在「动作听不出」之前：此时 parsed.action 还是空的，会被下面的兜底先接走，澄清永远走不到
  if (parsed.ambiguousTest || parsed.ambiguousUpload) {
    // 对象也没说、且当前会话没有正在开发的组件：对象与测试类型合在一次提问里问完，不分两次（PRD 功能点 4）
    if (parsed.ambiguousTest && !parsed.query && contextDevObject(ctx.sessionId, ctx.projectId)?.kind !== "mcpapp" && !parsed.multiple) {
      const apps = projectApps(ctx.projectId)
      if (apps.length === 0) return { todos, steps: [...steps, { todo: 2, text: "当前工程里还没有业务组件。可以先让我创建一个，或从业务组件开发页导入。", stop: true }] }
      return { todos, steps: [...steps, ...askBoth(run, 2)] }
    }
    steps.push(...locateSteps(run, 1, (todo) => (parsed.ambiguousTest ? askTestKind(run, todo) : askUploadKind(run, todo))))
    return { todos, steps }
  }

  // 动作听不出
  if (!parsed.action) {
    steps.push({
      todo: 2,
      text: "没听出你要对这个业务组件做什么。可以试试：编辑、本地测试、云端测试、提交、导出、删除。",
      stop: true,
    })
    return { todos, steps }
  }

  /* ───────── 编辑（PRD 组件篇 v0.9）：一等动作但不走确认卡——非危险、只改本地工程文件。
   * 定位到组件后直接载入本会话（承接语 + 标记编辑态接后续修改轮次），不发起票据、不弹卡 */
  if (parsed.action === "edit") {
    steps.push(...locateSteps(run, 1, (todo) => editSteps(run, todo)))
    return { todos, steps }
  }

  steps.push(...locateSteps(run, 1, (todo) => fireSteps(run, parsed.action!, todo, false)))
  return { todos, steps }
}

/** 编辑承接步：载入组件工程文件、标记编辑态（PRD 组件篇 v0.9：编辑在当前会话继续，与去修复同口径） */
function editSteps(run: Run, todo: number): ScenarioStep[] {
  return [{
    todo,
    resolve: () => {
      const app = run.app
      if (!app) return { text: "没定位到要编辑的业务组件。", stop: true }
      // 后续修改轮次由编辑剧本在本会话接管（编辑态标记 + pickScenario 路由），不新开会话
      if (run.ctx.sessionId) setMcpAppEditing(run.ctx.sessionId, app.appCode)
      return { text: `好的，编辑「${app.appName}」。已把它的工程文件载入本会话（info.json、view 脚本、接口描述），直接说要改什么；改完想测试或提交，说一句就行。`, stop: true }
    },
  }]
}

/**
 * 多步请求里后一步的发起前检查：上一步若是本地测试，会把用户带进测试会话，原会话的页面随之卸载，
 * 这时原会话里没有确认界面的承接方——确认窗口弹不出来。那就不能说「已为你打开」，如实说明并停在这里。
 * （业务组件的云端测试只上传、不跳转，用户仍在原会话里，不影响后面的动作。）
 */
function sequenceGuard(run: Run, action: DevActionKind): (() => string | undefined) | undefined {
  if (action === "localTest" || action === "cloudTest") return undefined
  return () => (hasActionHost(run.ctx.sessionId) ? undefined : `${run.app?.appName ?? "这个业务组件"}的${ACTION_LABEL[action]}没有发起：上一步已打开测试会话，当前不在原来的会话里，确认卡发不出来。测试没问题的话，回到原会话说一句「${ACTION_LABEL[action]}」，我再发确认卡。`)
}

/**
 * 多步请求（PRD：按说的顺序逐个处理；上一个确认界面关闭后才处理下一个；任一步取消或失败，后面的不再发起）。
 * 第 index 个动作结束后，在 then 里才决定下一个动作发不发起——那时才能读到上一步的真实结果。
 */
function sequenceSteps(run: Run, kinds: DevActionKind[], todo: number, index = 0): ScenarioStep[] {
  const kind = kinds[index]
  if (!kind) return []
  const rest = kinds.slice(index + 1)
  const base = todo + index * 2
  const after = () =>
    // 递归时仍传原数组：下标按 index + 1 往后走，越界由上面的 !kind 兜住
    rest.length === 0 || actionResultOf().status !== "success" ? [] : sequenceSteps(run, kinds, todo, index + 1)
  const guard = index > 0 ? sequenceGuard(run, kind) : undefined
  // 后一步发不出去（用户已被上一步带进测试会话）：只说 guard 那句话，不写「已为你打开」、不出工具卡
  if (!guard) return fireSteps(run, kind, base, index > 0, undefined, after)
  // guard 只挂在开场白那一步：后面的结果回复（then 追加的）照常说
  return fireSteps(run, kind, base, index > 0, undefined, after).map((step, i) => (i === 0 ? { ...step, guard } : step))
}

/* ───────────────────────── 对象定位与澄清 ───────────────────────── */

/** 对象定位（五个动作通用，PRD 澄清规则）：定位结果写进 run.app，再由 next 续接后面的步骤 */
function locateSteps(run: Run, todo: number, next: (todo: number) => ScenarioStep[]): ScenarioStep[] {
  const { ctx, parsed } = run
  const inProject = projectApps(ctx.projectId)
  let rescued = false
  let candidates = parsed.query ? locateDevObject("mcpapp", ctx.projectId, parsed.query) : []
  // 切出来的名字可能在原话里被剥了首字（如「请假申请表单」→「假申请表单」）：切不准时按原话核对
  if (candidates.length === 0 && parsed.query) {
    const byName = matchByNameInText("mcpapp", ctx.projectId, ctx.prompt)
    if (byName) { candidates = [byName]; rescued = true }
    else {
      // 语义召回（PRD 组件篇 v0.11 AC-50b：名称链全没命中时按组件描述召回口语指称）
      const semantic = semanticHitsOf("mcpapp", ctx.projectId, parsed.query)
      if (semantic.length > 0) { candidates = semantic; rescued = true }
    }
  }

  // 当前工程没有业务组件
  if (inProject.length === 0) return [{ todo, text: "当前工程里还没有业务组件。可以先让我创建一个，或从业务组件开发页导入。", stop: true }]
  // 一次多个 / 都、全部
  // 一次多个 / 都、全部：点名「库存和报销这两个」时只列点名域的候选，说「都」时列工程内组件
  if (parsed.multiple) {
    const spoken = (parsed.multiNames ?? []).flatMap((name) => locateDevObject("mcpapp", ctx.projectId, name))
    const pickFrom = [...new Map(spoken.map((c) => [c.id, c])).values()]
    const options = (pickFrom.length > 0 ? pickFrom : inProject).map((c) => ({ label: labelOf(c), description: describeOf(c) }))
    // 点名了但不在当前工程的（解析只留当前工程命中的名字，按原话找回）：按单对象的跨工程口径告知去向，不进选项
    const crossNote = crossNamesInText("mcpapp", ctx.projectId, ctx.prompt)
      .map((c) => `「${c.name}」在「${c.projectName}」工程里，会话发起的动作只对当前工程的对象，请到那个项目的会话里操作。`)
      .join("")
    return [{
      todo,
      reasoning: parsed.multiNames
        ? `用户一次点名了${parsed.multiNames.map((x) => `「${x}」`).join()}多个组件。会话发起一次只能对一个业务组件操作，不猜，用提问卡让用户在点名的组件里选一个，选了就接着办。`
        : "用户一次点了多个组件。会话发起一次只能对一个业务组件操作，不猜，用提问卡让用户选一个，选了就接着办。",
      ...(crossNote ? { text: crossNote } : {}),
      question: [{ question: "一次只能对一个业务组件操作。要对哪一个操作？", options }],
      onAnswer: (answers) => {
        const picked = (pickFrom.length > 0 ? pickFrom : inProject).find((c) => labelOf(c) === answers[0]?.[0])
        run.app = picked ? appOf(picked) : undefined
      },
      then: () => (run.app ? [{ todo, reasoning: `用户选了「${run.app!.appName}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]),
    }]
  }
  // 没说是哪个组件：编辑态下优先取正在编辑的组件（PRD 组件篇 v0.9 意图补全：承接编辑后，未点对象的动作默认作用于编辑对象），
  // 其次取当前会话正在开发的组件，没有上下文就问一次
  if (!parsed.query) {
    const editingCode = ctx.sessionId ? isMcpAppEditing(ctx.sessionId) : undefined
    const editing = editingCode ? devStore.mcpApps.find((x) => x.appCode === editingCode) : undefined
    if (editing) {
      run.app = editing
      return [{ todo, reasoning: `用户没说是哪个组件。当前会话正在编辑「${editing.appName}」，按它处理。` }, ...next(todo)]
    }
    const context = contextDevObject(ctx.sessionId, ctx.projectId)
    if (context?.kind === "mcpapp") {
      run.app = appOf(context)
      if (run.app) return [{ todo, reasoning: `用户没说是哪个组件。当前会话正在开发的业务组件是「${context.name}」，按它处理。` }, ...next(todo)]
    }
    return [{
      todo,
      reasoning: "用户没说是哪个业务组件，当前会话也没有正在开发的组件上下文，先问一次。",
      question: [{ question: "要对哪个业务组件操作？", options: inProject.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
      onAnswer: (answers) => {
        const picked = inProject.find((c) => labelOf(c) === answers[0]?.[0])
        run.app = picked ? appOf(picked) : undefined
      },
      then: () => (run.app ? next(todo) : [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]),
    }]
  }
  if (candidates.length === 1) {
    const found = candidates[0]
    run.app = appOf(found)
    if (!run.app) return [{ todo, text: `没有找到业务组件「${found.name}」，它可能刚被删除。`, stop: true }]
    // 按原话核对才定位到时，说明里如实写：不把切错的名字（少了首字）当成用户说的名字
    return [{ todo, reasoning: rescued
      ? `用户说的是「${found.name}」，在当前工程里定位到它（编码 ${found.code}），唯一匹配，不用确认对象。`
      : `按「${parsed.query}」定位到业务组件「${found.name}」（编码 ${found.code}），唯一匹配，不用确认对象。` }, ...next(todo)]
  }
  if (candidates.length > 1) {
    // 同名或多个匹配：列出候选（含编码、状态）让用户选一个；用户没选之前不发起动作
    return [{
      todo,
      reasoning: `按「${parsed.query}」匹配到 ${candidates.length} 个业务组件，不能猜，先让用户选。`,
      question: [{ question: `找到 ${candidates.length} 个匹配的业务组件，要对哪一个操作？`, options: candidates.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
      onAnswer: (answers) => {
        const picked = candidates.find((c) => labelOf(c) === answers[0]?.[0])
        run.app = picked ? appOf(picked) : undefined
      },
      then: () => (run.app ? [{ todo, reasoning: `用户选了「${run.app!.appName}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]),
    }]
  }
  // 找不到：程序顺带查其他工程——对象在其他工程时如实告知去向（对象范围仍是当前工程，不发起跨工程动作）；
  // 当前工程有接近候选时提问卡照常，附一句跨工程提示。选了候选就续跑动作——不再是一段纯文本长清单
  const near = locateDevObject("mcpapp", ctx.projectId, parsed.query.slice(0, 2))
  const cross = locateInOtherProjects("mcpapp", ctx.projectId, parsed.query)
  const crossNote = cross.length
    ? `「${cross[0].name}」在「${cross[0].projectName}」工程里，会话发起的动作只对当前工程的对象，请到那个项目的会话里操作。`
    : ""
  // 当前工程没有接近候选、对象查实就在其他工程：一句话告知去向，不列一屏无关候选
  if (near.length === 0 && cross.length > 0) {
    return [{
      todo,
      reasoning: `当前工程没有匹配到「${parsed.query}」，但在其他工程查到了它。对象范围是当前工程，如实告知去向，不发起。`,
      text: `当前工程里没有名为「${parsed.query}」的业务组件；${crossNote}要对当前工程的组件操作，带上名称或 appCode 再说一遍。`,
      stop: true,
    }]
  }
  const pickFrom = near.length > 0 ? near : inProject
  return [{
    todo,
    reasoning: `没有匹配到「${parsed.query}」。不猜对象，用提问卡给出${near.length > 0 ? "接近的" : "工程内"}候选让用户选${cross.length ? "，并附一句它在其他工程的信息" : ""}。`,
    question: [{ question: `当前工程里没有找到名为「${parsed.query}」的业务组件。要对哪一个操作？${crossNote}`, options: pickFrom.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
    onAnswer: (answers) => {
      const picked = pickFrom.find((c) => labelOf(c) === answers[0]?.[0])
      run.app = picked ? appOf(picked) : undefined
    },
    then: () => (run.app ? [{ todo, reasoning: `用户选了「${run.app!.appName}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]),
  }]
}

const statusText = (status: string) =>
  status === "saved" || status === "" ? "待提交" : status === "PENDING_REVIEW" || status === "DRAFT" ? "审核中" : status === "PUBLISHED" ? "已发布" : status === "REJECTED" ? "已驳回" : status === "OFFLINE" ? "已下架" : status

/** 对象与测试类型都没说：合在一次提问里问完（PRD 功能点 4：不分两次）。只问这一次，回答后不再追问 */
function askBoth(run: Run, todo: number): ScenarioStep[] {
  const apps = projectApps(run.ctx.projectId)
  return [{
    todo,
    reasoning: "用户只说了「测一下」，没说测哪个组件，也没说本地还是云端。两件事合在一次提问里问完，不分两次。",
    question: [
      { question: "要对哪个业务组件做什么测试？", options: apps.map((c) => ({ label: labelOf(c), description: describeOf(c) })) },
      { question: "要本地测试还是云端测试？", options: [
        { label: "本地测试", description: "打开一个带这个组件的本机测试会话" },
        { label: "云端测试", description: "上传到测试环境，免审核" },
        { label: "都行", description: "按云端测试处理" },
      ] },
    ],
    onAnswer: (answers) => {
      const picked = apps.find((c) => labelOf(c) === answers[0]?.[0])
      run.app = picked ? appOf(picked) : undefined
      run.testAnswer = answers[1]?.join("、") ?? ""
    },
    then: () => {
      if (!run.app) return [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]
      if (/本地/.test(run.testAnswer ?? "")) return fireSteps(run, "localTest", todo, false)
      const note = /云端|远程|远端/.test(run.testAnswer ?? "") ? undefined : "按云端测试处理。"
      return fireSteps(run, "cloudTest", todo, false, note)
    },
  }]
}

/** 只说「测一下」：问一次本地还是云端（PRD 功能点 4；只问一次，回答后不再追问） */
function askTestKind(run: Run, todo: number): ScenarioStep[] {
  return [{
    todo,
    reasoning: "用户只说了「测试」，没说本地还是云端。本地测试和云端测试是两件事，做错代价大，按规则问一次，不猜。",
    question: [{
      question: "要本地测试还是云端测试？",
      options: [
        { label: "本地测试", description: "打开一个带这个组件的本机测试会话" },
        { label: "云端测试", description: "上传到测试环境，免审核" },
        { label: "都行", description: "按云端测试处理" },
        { label: "不测了", description: "不发起" },
      ],
    }],
    onAnswer: (answers) => { run.testAnswer = answers[0]?.join("、") ?? "" },
    then: () => {
      if (!run.app) return [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]
      const answer = run.testAnswer ?? ""
      if (/不测|取消/.test(answer)) return [{ todo, text: "好的，不测了。", stop: true }]
      if (/本地/.test(answer)) return fireSteps(run, "localTest", todo, false)
      // 云端 / 远程 / 远端直接做；「都行 / 随便 / 你定」以及听不出的，按云端测试处理并说明
      const note = /云端|远程|远端/.test(answer) ? undefined : "按云端测试处理。"
      return [{ todo, reasoning: `用户选择「${answer}」。` }, ...fireSteps(run, "cloudTest", todo, false, note)]
    },
  }]
}

/** 只说「上传」：问一次是上传到测试环境（云端测试）还是提交到正式环境（PRD 功能点 4） */
function askUploadKind(run: Run, todo: number): ScenarioStep[] {
  return [{
    todo,
    reasoning: "用户只说了「上传」。云端测试上传到测试环境、免审核；提交上传到正式环境、要管理员审核，做错代价大，按规则问一次，不猜。",
    question: [{
      question: "要上传到测试环境（云端测试），还是提交到正式环境（提交）？",
      options: [
        { label: "云端测试", description: "上传到测试环境，免审核" },
        { label: "提交", description: "上传到正式环境，要管理员审核" },
        { label: "都不", description: "这次不上传" },
      ],
    }],
    onAnswer: (answers) => { run.testAnswer = answers[0]?.join("、") ?? "" },
    then: () => {
      if (!run.app) return [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]
      const answer = run.testAnswer ?? ""
      if (/不传|取消|都不|算了/.test(answer)) return [{ todo, text: "好的，不上传。", stop: true }]
      if (/^提交/.test(answer) || /正式/.test(answer)) return fireSteps(run, "submit", todo, false)
      return fireSteps(run, "cloudTest", todo, false)
    },
  }]
}

/* ───────────────────────── 执行 ───────────────────────── */

/**
 * 一个动作的完整落地：变体 → 前置 → 打开确认界面（或不弹窗直接执行）→ 按程序返回的结果回复。
 * 所有判断都发生在上一步走完时（then），读的是当时的状态。
 * inSequence：多步请求里不是第一步，上一步没成功就不再发起。
 */
function fireSteps(run: Run, action: DevActionKind, todo: number, inSequence: boolean, note?: string, after?: () => ScenarioStep[]): ScenarioStep[] {
  const app = run.app
  if (!app) return [{ todo, text: "没有确认要对哪个业务组件操作，本次不发起。", stop: true }]
  const name = app.appName
  // 记住本会话这次定位 / 选定的业务组件：随后说「提交」「上传」不用再说名字
  rememberDevObject(run.ctx.sessionId, { kind: "mcpapp", id: app.appCode })

  // 变体：个人版 / Web 端（PRD §2 变体与异常口径）
  const variant = variantPrecheck("mcpapp", action)
  if (variant) return [{ todo, text: variant, stop: true }]
  // 多步请求里上一步没成功：后面的动作不再发起
  if (inSequence && actionResultOf().status !== "success") return [{ todo, text: `上一步没有成功，「${ACTION_LABEL[action]}」不再发起。`, stop: true }]
  // 前置（与卡片菜单同一道门）：测试环境、动作自身的前置
  const pre = precheckOf(app, action)
  if (pre) return [{ todo, text: `${name}：${pre}`, stop: true }]

  // 确认界面打不开（能力未就绪）时，不能在会话里声称「已为你打开」：开场白如实说成「正在尝试发起」
  const unreachable = CONFIRM_ACTIONS.has(action) && devActionEnv.confirmUnavailable
  const raw = unreachable ? `好的，${ACTION_LABEL[action]}「${name}」。` : (OPENING[action]?.(app) ?? `好的，${ACTION_LABEL[action]}「${name}」。`)
  const opening = note ? `${note}${raw}` : raw
  const request = { kind: "mcpapp" as const, action, id: app.appCode, exportPath: run.parsed.exportPath }

  // 工具卡只表示「已发起」，不提前写结果：结果由程序返回后，在后面的回复里说（会话里不报假成功）
  const trigger = { tool: "mcp" as const, title: `触发${ACTION_LABEL[action]}`, detail: `appCode=${app.appCode}` }
  // 本地测试：只打开测试会话、不改任何对象状态，不确认、直接打开
  if (action === "localTest") {
    return [
      { todo, text: opening },
      { todo, action: request, then: () => [...doneSteps(action, app), ...(after?.() ?? [])] },
    ]
  }
  // 云端测试：不确认（与按钮一致），上传到测试环境；上传前校验不通过时结论与「去修复」都在结果卡上
  if (action === "cloudTest") {
    return [
      { todo, text: opening, tools: [trigger] },
      { todo, action: request, then: () => [...doneSteps(action, app), ...(after?.() ?? [])] },
    ]
  }
  // 需要确认：先说「已在会话里发出确认卡」，再由程序推卡并等结果
  return [
    { todo, text: opening, tools: [trigger] },
    { todo, action: request, then: (step) => [replyOf(action, app, step.result), ...(after?.() ?? [])] },
  ]
}

/** 不弹窗的两个测试动作结束后的一句回复 */
function doneSteps(action: DevActionKind, app: McpApp): ScenarioStep[] {
  const r = actionResultOf()
  if (r.status === "success") {
    return [{
      text: action === "localTest"
        ? `已打开「测试 · ${app.appName}」测试会话，原会话保留在会话列表里，可以直接去试。`
        : "上传沙箱成功，你可以开始制作技能使用业务组件。",
    }]
  }
  // 上传前校验不通过：结果卡上已经列出未通过项与「去修复」；用户点「去修复」转走时状态是 transfer
  if (r.status === "cancelled" && r.reason) return [{ text: `${r.reason}，没有上传。` }]
  if (r.status === "transfer") return [{ text: "已转到修复会话，修完再回来重新发起。" }]
  return [{ text: `${r.reason ?? (action === "localTest" ? "测试会话没有打开" : "云端测试没有完成")}。` }]
}

/** 按程序返回的结构化结果组织回复（PRD 功能点 1 的结果回复表）。事实以返回值为准：失败不说成功、取消不报完成。
 *  结果由上一步（action 步骤）带过来：不去读「最近一次结果」——那是全局的，确认窗口开着时会话还能继续对话，几轮都在等结果时会串 */
function replyOf(action: DevActionKind, app: McpApp, result?: DevActionResult): ScenarioStep {
  return {
    resolve: () => {
      const r = result ?? { status: "failed" as const, reason: "结果未确认，请到开发页查看" }
      if (r.status === "cancelled") {
        // 上传前校验未通过后点了取消：原因由程序带回，原样说明（reason 已含「上传前校验未通过」，不重复说）。
        // 只有上传（云端测试）才说「没有上传」；导出 / 提交 / 删除取消时不这么措辞（如导出遇到产物待修复后取消），只说已取消
        if (action === "cloudTest" && r.reason) return { text: `${r.reason}，没有上传。` }
        return { text: "已取消。" }
      }
      if (r.status === "transfer") return { text: "已转到修复会话，修完再回来重新发起。" }
      if (r.status === "failed") return { text: `${r.reason ?? "操作未完成"}。` }
      const d = r.detail ?? {}
      switch (action) {
        case "submit": return { text: `「${app.appName}」已提交，等待 Console 管理员审核，审核通过后正式生效。` }
        case "export": return { text: `已导出「${app.appName}」的产物到 ${d.dir}。` }
        case "delete": return { text: "删除成功。Console 已上传的版本不受影响。" }
        default: return { text: "完成。" }
      }
    },
  }
}

/** 前置：与卡片菜单同一道门（测试环境门禁、动作自身的前置），不满足时不上传、不打开 */
/** 组件是否声明了业务工具（info.json 的 mcpConnector[].relateTools）：声明了，测试会话里才会调沙箱里的工具，才依赖测试环境 */
const declaresBizTools = (app: McpApp) => connectorsOf(app).some((conn) => {
  const tools = (conn as { relateTools?: unknown }).relateTools
  return Array.isArray(tools) && tools.length > 0
})

/** 该组件还有没处理完的会话确认卡或确认窗口（选目录 / 补缺失文件）：拦截时冠组件名（只挡同一组件，其他对象不连坐） */
const PENDING_WINDOW = "还有没处理完的确认卡或确认窗口（选目录 / 补缺失文件），先处理完再对它发起动作"

function precheckOf(app: McpApp, action: DevActionKind): string | undefined {
  // 同一组件有动作正在进行中（如上传进行中）：不再发起，与卡片菜单的置灰同口径（PRD AC-16）
  const busy = devObjectBusyReason("mcpapp", app.appCode)
  if (busy) return busy
  // 该组件还有会话发起的确认窗口没处理：不弹第二个、不顶掉它。同一组件所有动作都拦，不只拦需要确认的——
  // 云端测试校验不通过时会弹「上传前校验未通过」、本地测试会跳转离开会话页，同样会把没处理的窗口顶掉 / 丢下（PRD AC-17）。
  // 其他组件不受影响，照常发起（按对象挡）
  if (devConfirmPending("mcpapp", app.appCode)) return PENDING_WINDOW
  // 测试环境门禁（与卡片菜单的 guardTestEnv 同一句现有提示）：云端测试要上传到测试环境，一律校验；
  // 本地测试按 PRD 功能点 3「环境预检通过，组件声明了业务工具时才校验沙箱环境」——没声明业务工具的组件在测试会话里只跑本地渲染，不依赖沙箱
  if (action === "cloudTest" || (action === "localTest" && declaresBizTools(app))) {
    const block = testEnvBlock()
    if (block) return block
  }
  // 产物配置缺失（现有 guardArtifactConfig 同口径）。导出不在这里拦：由程序打开现有「产物待修复」界面（与卡片菜单的导出同一行为，PRD AC-15）
  if (["localTest", "cloudTest", "submit"].includes(action) && artifactMissing("mcpapp", app.appCode)) return "产物缺少必要的配置文件（如 info.json），请先修复后再发起"
  return appPrecheck(app, action)
}
