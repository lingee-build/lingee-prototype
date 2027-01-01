import { devStore } from "../dev-store"
import type { Skill } from "../fixtures/dev"
import {
  ACTION_LABEL, CONFIRM_ACTIONS, artifactMissing,   contextDevObject,
  devActionEnv,
  crossNamesInText,
  locateDevObject,
  locateInOtherProjects,
  maskDevObjectNames,
  matchByNameInText,
  parseDevAction,
  rememberDevObject,
  semanticHitsOf,
  skillPrecheck, skillCandidate, testEnvBlock, variantPrecheck, variantBlockOf,
  type DevActionKind, type DevCandidate, type ParsedDevAction,
} from "../dev-action"
import { devConfirmPending, devObjectBusyReason } from "@/services/dev-action-trigger"
import { hasActionHost, isSkillEditing, setSkillEditing } from "../stream-engine"
import { devActionAgentScenario } from "./dev-action-agent"
import { devActionMcpAppScenario } from "./dev-action-mcpapp"
import { actionResultOf, type Scenario, type ScenarioContext, type ScenarioStep } from "./types"
import type { DevActionResult } from "../dev-action"

/**
 * 会话方式发起技能动作（PRD《会话方式发起-技能》§4 功能点 1–4）。
 * 剧本只扮演「模型」那部分：判断动作与对象、该澄清就问、按程序返回的结构化结果组织语言。
 * 打开哪个确认界面、能不能执行、结果是什么，全在 services/dev-action-trigger.ts（程序侧）里。
 *
 * 剧本里不保存跨回放的状态：对象定位的结果通过 then 返回的闭包往下传，每一步读的都是当时的状态。
 */

/** 一句话里出现技能动作词就进这套剧本（由 pickScenario 调用；业务组件的判断在 dev-action-mcpapp.ts） */
export function isDevActionPrompt(prompt: string, projectId?: string): boolean {
  const body = prompt.replace(/^\/\S+\s*/, "")
  // 对象名里的动作词不算动作（「检测一下费用报销提交技能」）：先按已知对象名遮罩再判
  const masked = maskDevObjectNames(body, projectId)
  return Object.values(ACTION_TEST).some((re) => re.test(masked))
}
const ACTION_TEST = {
  test: /测(一下|试|一测|个试|测)/,
  upload: /上传|传上去|传一下|推上去/,
  submit: /提交|提审|送审|弄到企业|发到企业|发布到企业/,
  check: /检测|检查|检一下|扫一下|体检/,
  install: /安装|装到我的|装到个人|装进个人/,
  export: /导出|导一下|拿出文件|打包拿走/,
  withdraw: /撤回|撤了|撤销提交|撤回提交|撤回一下/,
  delete: /删除|删掉|删了|删一下|扔掉|移除|清理掉/,
  edit: /编辑|改一下|改改|优化一下|调整一下|修改(这个|它|一下)/,
  package: /构建打包|打包一下|打个包|重新打包/,
}

const skillOf = (c: DevCandidate) => devStore.skills.find((x) => x.id === c.id)

/** 当前工程里的技能候选（澄清时列给用户选） */
const projectSkills = (projectId: string): DevCandidate[] =>
  devStore.skills.filter((x) => x.projectId === projectId).map(skillCandidate)

/** 该技能还有没处理完的会话确认窗口（选目录 / 补缺失文件）：拦截时冠技能名（只挡同一技能，其他技能不连坐） */
const PENDING_WINDOW = "还有没处理完的确认窗口（选目录 / 补缺失文件），先在那里确认或取消，再对它发起动作"
const labelOf = (c: DevCandidate) => `${c.name} · ${c.code}`
/** 企业分发通道状态词：与开发页卡片（channelStatus.enterprise.*）一致 */
const ENT_STATUS_TEXT: Record<string, string> = { saved: "待提交", submitted: "审核中", published: "已发布", rejected: "已驳回", withdrawn: "已撤回" }
/** 澄清卡候选的说明：目录 + 状态 + 此刻有没有动作在进行中（与卡片菜单的置灰同口径，让用户选之前就看得到，不用等选完才被拦） */
const describeOf = (c: DevCandidate) => {
  const busy = devObjectBusyReason("skill", c.id)
  return `${c.dir ? `目录：${c.dir} · ` : ""}企业分发：${ENT_STATUS_TEXT[c.status] ?? c.status}${busy ? ` · ${busy}` : ""}`
}

/** 打开确认界面前的那一句（PRD v0.8：程序在会话里下发确认卡，卡出现前会话里说「已在会话里发出确认卡」；直接执行的动作说「已开始」） */
const OPENING: Record<DevActionKind, (skill: Skill) => string> = {
  localTest: (skill) => `好的，本地测试「${skill.displayName}」。这一步不弹确认（与卡片菜单一致），直接打开测试会话。`,
  cloudTest: (skill) => `好的，云端测试「${skill.displayName}」。这一步不弹确认（与卡片菜单一致）；先完成本地检测（含关联组件级联），通过后上传测试环境。`,
  check: (skill) => `好的，检测「${skill.displayName}」。这一步不弹确认（与卡片菜单一致），已开始检测，结果马上在会话里显示。`,
  install: (skill) => `好的，把「${skill.displayName}」安装到个人技能库。已在会话里发出确认卡，你在卡上确认后开始安装。`,
  submit: (skill) => `好的，提交「${skill.displayName}」。已在会话里发出确认卡，通道和发布范围由你在卡上选，检测通过后确认提交。`,
  // 导出先查缺失文件：缺配置时程序打开的是现有「产物待修复」界面（与卡片菜单同一行为），这时不能说「已发出确认卡」
  export: (skill) => artifactMissing("skill", skill.id)
    ? `好的，导出「${skill.displayName}」。先检测缺失文件，缺的文件要先补上才能导出。`
    : `好的，导出「${skill.displayName}」。已在会话里发出确认卡，选好导出目录后开始导出。`,
  withdraw: (skill) => `好的，撤回「${skill.displayName}」的提交。已在会话里发出确认卡。`,
  delete: (skill) => `好的，删除「${skill.displayName}」。已在会话里发出确认卡，请勾选确认后删除。`,
  // 编辑不走发卡路径（剧本内直接承接，见 editSteps），键只为 Record 类型完备
  edit: (skill) => `好的，编辑「${skill.displayName}」。`,
}

/** 按程序返回的结构化结果组织回复。事实以返回值为准：失败不说成功、取消不报完成。
 *  结果由上一步（action 步骤）带过来：不去读「最近一次结果」——那是全局的，确认窗口开着时会话还能继续对话，几轮都在等结果时会串 */
function replyOf(action: DevActionKind, skill: Skill, result?: DevActionResult): ScenarioStep {
  return {
    resolve: () => {
      const r = result ?? { status: "failed" as const, reason: "结果未确认，请到开发页查看" }
      if (r.status === "cancelled") return { text: "已取消。" }
      if (r.status === "transfer") return { text: "已转到修复会话，修完再回来重新发起。" }
      if (r.status === "failed") {
        const d = r.detail ?? {}
        // 提交 / 检测在检测步被拦下：结论与不通过项都在会话里的卡上，提示可以在结果卡上点「去修复」（PRD AC-14）
        const blocked = (action === "submit" || action === "check") && typeof d.fail === "number" && d.fail > 0
        return { text: `${r.reason ?? "操作未完成"}。${blocked ? "不通过项可以在会话里的结果卡上点「去修复」。" : ""}` }
      }
      const d = r.detail ?? {}
      switch (action) {
        case "check": return { text: `检测完成：${d.pass} 项通过，${d.fail} 项不通过。${d.fail ? "不通过项可以在会话里的结果卡上点「去修复」。" : ""}` }
        case "install": return { text: `已把「${skill.displayName}」安装到个人技能库。` }
        case "submit": return { text: d.route === "personal"
          ? (skill.componentRef
            ? `「${skill.displayName}」已提交到个人自用，即时生效；关联的组件已随技能一并提交。`
            : `「${skill.displayName}」已提交到个人自用，即时生效。`)
          : (skill.componentRef
            ? `「${skill.displayName}」已连同关联的组件一并提交，形成联合审核单，等待 Console 管理员审核。`
            : `「${skill.displayName}」已提交到企业分发，等待管理员审核。`) }
        case "export": return { text: `已导出 ${d.files} 个文件到 ${d.dir}${d.packed ? `（压缩包内含 ${d.packed} 个文件）` : ""}。` }
        case "withdraw": return { text: skill.componentRef
          ? `撤回成功，联合审核单中的组件「${devStore.mcpApps.find((x) => x.appCode === skill.componentRef)?.appName ?? "关联组件"}」已一并撤回，可以继续编辑并重新提交。`
          : "撤回成功，可以继续编辑并重新提交。" }
        case "delete": return { text: `「${skill.displayName}」删除完成。` }
        default: return { text: "完成。" }
      }
    },
  }
}

/** 一次回放里逐步落定的上下文：只活在这一次 pickScenario 返回的剧本闭包里 */
interface Run {
  ctx: ScenarioContext
  parsed: ParsedDevAction
  /** 定位到的技能；澄清步的 onAnswer 里写入 */
  skill?: Skill
  /** 「测一下」澄清的回答原文 */
  testAnswer?: string
  /** 澄清卡上选定的跨类型候选（技能 / 业务组件 / 智能体）：选定非技能时转对应类型剧本续跑 */
  picked?: DevCandidate
}

export function devActionSkillScenario(ctx: ScenarioContext): Scenario {
  const parsed = parseDevAction(ctx.prompt, ctx.projectId)
  const run: Run = { ctx, parsed }
  const body = ctx.prompt.replace(/^\/\S+\s*/, "").trim()
  const steps: ScenarioStep[] = [{ todo: 0, reasoning: `用户说：「${body}」。先判断要做哪个动作、对哪个技能做。` }]
  const todos = ["理解要做的动作", "定位技能", "执行并汇报"]

  /* ───────── 变体：个人版 / Web 端 ─────────
   * 排在对象定位之前：个人版下整个入口都不可用，没点名对象时不应先让人选对象；只说「测试」「上传」时也按本地测试 / 提交的口径告知 */
  const variant = variantBlockOf("skill", parsed.sequence.length > 0 ? parsed.sequence : ["localTest"])
  if (variant) return { todos, steps: [...steps, { todo: 2, text: variant, stop: true }] }

  /* ───────── 多个动作：「云端测一下，没问题就提交」按说的顺序逐个处理 ───────── */
  if (parsed.sequence.length > 1) {
    const kinds = parsed.sequence
    return {
      todos: ["理解要做的动作", "定位技能", ...kinds.flatMap((k) => [`执行：${ACTION_LABEL[k]}`, `汇报：${ACTION_LABEL[k]}`])],
      steps: [
        { todo: 0, reasoning: `用户一句话里有两个动作：${kinds.map((k) => `「${ACTION_LABEL[k]}」`).join("、")}。按说的顺序逐个处理，上一个成功后再发起下一个。` },
        ...locateSteps(run, 1, (todo) => sequenceSteps(run, kinds, todo, 0)),
      ],
    }
  }

  /* ───────── 只说「测试」：先定位对象，再问一次本地还是云端 ─────────
   * 必须排在「动作听不出」之前：此时 parsed.action 还是空的，会被下面的兜底先接走，澄清永远走不到 */
  if (parsed.ambiguousTest) {
    // 对象也没说、且当前会话没有正在开发的技能：对象与测试类型合在一次提问里问完，不分两次（PRD 功能点 4）
    if (!parsed.query && contextDevObject(ctx.sessionId, ctx.projectId)?.kind !== "skill") {
      const skills = projectSkills(ctx.projectId)
      if (skills.length === 0) return { todos, steps: [...steps, { todo: 2, text: "当前工程里还没有技能。可以先让我创建一个，或从技能开发页导入。", stop: true }] }
      if (!parsed.multiple) return { todos, steps: [...steps, ...askBoth(run, 2)] }
    }
    steps.push(...locateSteps(run, 1, (todo) => askTestKind(run, todo)))
    return { todos, steps }
  }

  /* ───────── 动作听不出 ───────── */
  if (!parsed.action) {
    if (parsed.ambiguousUpload) {
      steps.push({ todo: 2, text: "技能里没有「上传」这个动作：上传到测试环境对应云端测试，上传审核对应提交。你想做哪一个？这次先不发起。", stop: true })
      return { todos, steps }
    }
    steps.push({
      todo: 2,
      text: parsed.unsupported === "package"
        ? "技能没有独立的「构建打包」动作，打包随提交自动完成。可以直接说「提交」。"
        : `没听出你要对技能做什么。可以试试：本地测试、云端测试、检测、安装、提交、导出、撤回、删除。`,
      stop: true,
    })
    return { todos, steps }
  }

  /* ───────── 编辑（PRD v1.4）：一等动作但不走确认卡——非危险、只改本地工程文件。
   * 定位到技能后直接把工程文件载入本会话（承接语 + 续挂编辑剧本接后续修改轮次），不发起票据、不弹卡 */
  if (parsed.action === "edit") {
    steps.push(...locateSteps(run, 1, (todo) => editSteps(run, todo)))
    return { todos, steps }
  }

  steps.push(...locateSteps(run, 1, (todo) => fireSteps(run, parsed.action!, todo, false)))
  return { todos, steps }
}

/** 编辑承接步：载入技能、标记本会话进入编辑态（PRD v1.4：编辑在当前会话继续，与去修复同口径） */
function editSteps(run: Run, todo: number): ScenarioStep[] {
  return [{
    todo,
    resolve: () => {
      const skill = run.skill
      if (!skill) return { text: "没定位到要编辑的技能。", stop: true }
      // 后续修改轮次由编辑剧本在本会话接管（编辑态标记 + pickScenario 路由），不新开会话
      if (run.ctx.sessionId) setSkillEditing(run.ctx.sessionId, skill.id)
      return { text: `好的，编辑「${skill.displayName}」。已把它的工程文件载入本会话（SKILL.md、references/、scripts/），直接说要改什么；改完想检测或提交，说一句就行。`, stop: true }
    },
  }]
}

/**
 * 多步请求里后一步的发起前检测：上一步（云端 / 本地测试）会把用户带进测试会话，原会话的页面随之卸载，
 * 这时原会话里没有确认界面的承接方——确认窗口弹不出来。那就不能说「已为你打开」，如实说明并停在这里：
 * 云端测试已成功，提交要用户回到原会话再说一句才发起（不替用户决定、不悄悄补发）。
 */
function sequenceGuard(run: Run, action: DevActionKind): (() => string | undefined) | undefined {
  if (action === "localTest" || action === "cloudTest") return undefined
  return () => (hasActionHost(run.ctx.sessionId) ? undefined : `${run.skill?.displayName ?? "这个技能"}的${ACTION_LABEL[action]}没有发起：上一步已打开测试会话，当前不在原来的会话里，确认卡发不出来。测试没问题的话，回到原会话说一句「${ACTION_LABEL[action]}」，我再发确认卡。`)
}

/**
 * 多步请求（PRD：按说的顺序逐个处理；上一个确认界面关闭后才处理下一个；任一步取消或失败，后面的不再发起）。
 * 第 index 个动作结束后，在 then 里才决定下一个动作发不发起——那时才能读到上一步的真实结果。
 */
function sequenceSteps(run: Run, kinds: DevActionKind[], todo: number, index: number): ScenarioStep[] {
  const kind = kinds[index]
  const rest = kinds.slice(index + 1)
  const base = todo + index * 2
  const after = () =>
    // 递归时仍传原数组：rest 已是去掉前面动作的新数组，再用 index + 1 取会越界，动作名会变成 undefined
    rest.length === 0 || actionResultOf().status !== "success" ? [] : sequenceSteps(run, kinds, todo, index + 1)
  const guard = index > 0 ? sequenceGuard(run, kind) : undefined
  // 后一步发不出去（用户已被上一步带进测试会话）：只说 guard 那句话，不写「已为你打开」、不出工具卡
  if (!guard) return fireSteps(run, kind, base, index > 0, undefined, after)
  const fired = fireSteps(run, kind, base, index > 0, undefined, after)
  // guard 只挂在开场白那一步：后面的结果回复（then 追加的）照常说
  return fired.map((step, i) => (i === 0 ? { ...step, guard } : step))
}

/* ───────────────────────── 对象定位与澄清 ───────────────────────── */

/**
 * 对象定位（八个动作通用，PRD 澄清规则）。定位结果写进 run.skill，再由 next 续接后面的步骤；
 * 定不出来时给出澄清提问或直接说明，并中止后续动作。
 */
function locateSteps(run: Run, todo: number, next: (todo: number) => ScenarioStep[]): ScenarioStep[] {
  const { ctx, parsed } = run
  const inProject = projectSkills(ctx.projectId)
  let rescued = false
  let candidates = parsed.query ? locateDevObject("skill", ctx.projectId, parsed.query) : []
  // 切出来的名字可能在原话里被剥了首字（如「请假申请表单」→「假申请表单」）：切不准时按原话核对
  if (candidates.length === 0 && parsed.query) {
    const byName = matchByNameInText("skill", ctx.projectId, ctx.prompt)
    if (byName) { candidates = [byName]; rescued = true }
    else {
      // 语义召回（PRD 技能篇 v1.6 判定表「口语指称」列）：名称链全没命中时按对象描述召回
      //（如「扫描固定资产标签的那个技能」→「资产盘点助手」，名称里没有这几个字）
      const semantic = semanticHitsOf("skill", ctx.projectId, parsed.query)
      if (semantic.length > 0) { candidates = semantic; rescued = true }
    }
  }

  // 当前工程没有技能
  if (inProject.length === 0) return [{ todo, text: "当前工程里还没有技能。可以先让我创建一个，或从技能开发页导入。", stop: true }]
  // 一次多个 / 都、全部：点名「合同和销售这两个」时只列点名域的候选（同名靠编码区分），说「都」时列工程内技能
  if (parsed.multiple) {
    const spoken = (parsed.multiNames ?? []).flatMap((name) => locateDevObject("skill", ctx.projectId, name))
    const pickFrom = [...new Map(spoken.map((c) => [c.id, c])).values()]
    const options = (pickFrom.length > 0 ? pickFrom : inProject).map((c) => ({ label: labelOf(c), description: describeOf(c) }))
    // 点名了但不在当前工程的（解析只留当前工程命中的名字，按原话找回）：按单对象的跨工程口径告知去向，不进选项
    const crossNote = crossNamesInText("skill", ctx.projectId, ctx.prompt)
      .map((c) => `「${c.name}」在「${c.projectName}」工程里，会话发起的动作只对当前工程的对象，请到那个项目的会话里操作。`)
      .join("")
    return [{
      todo,
      reasoning: parsed.multiNames
        ? `用户一次点名了${parsed.multiNames.map((x) => `「${x}」`).join()}多个技能。会话发起一次只能对一个技能操作，不猜，用提问卡让用户在点名的技能里选一个，选了就接着办。`
        : "用户一次点了多个技能。会话发起一次只能对一个技能操作，不猜，用提问卡让用户选一个，选了就接着办。",
      ...(crossNote ? { text: crossNote } : {}),
      question: [{ question: "一次只能对一个技能操作。要对哪一个操作？", options }],
      onAnswer: (answers) => {
        const picked = (pickFrom.length > 0 ? pickFrom : inProject).find((c) => labelOf(c) === answers[0]?.[0])
        run.skill = picked ? skillOf(picked) : undefined
      },
      then: () => (run.skill ? [{ todo, reasoning: `用户选了「${run.skill!.displayName}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个技能操作，本次不发起。", stop: true }]),
    }]
  }
  // 没说是哪个技能：编辑态下优先取正在编辑的技能（PRD v1.4 意图补全：承接编辑后，未点对象的动作默认作用于编辑对象），
  // 其次取当前会话正在开发的技能，都没有上下文就问一次
  if (!parsed.query) {
    const editingId = ctx.sessionId ? isSkillEditing(ctx.sessionId) : undefined
    const editing = editingId ? devStore.skills.find((x) => x.id === editingId) : undefined
    if (editing) {
      run.skill = editing
      return [{ todo, reasoning: `用户没说是哪个技能。当前会话正在编辑「${editing.displayName}」，按它处理。` }, ...next(todo)]
    }
    const context = contextDevObject(ctx.sessionId, ctx.projectId)
    if (context?.kind === "skill") {
      run.skill = skillOf(context)
      return [{ todo, reasoning: `用户没说是哪个技能。当前会话正在开发的技能是「${context.name}」，按它处理。` }, ...next(todo)]
    }
    return [{
      todo,
      reasoning: "用户没说是哪个技能，当前会话也没有正在开发的技能上下文，先问一次。",
      question: [{ question: "要对哪个技能操作？", options: inProject.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
      onAnswer: (answers) => { run.skill = inProject.find((c) => labelOf(c) === answers[0]?.[0]) ? skillOf(inProject.find((c) => labelOf(c) === answers[0]?.[0])!) : undefined },
      then: () => (run.skill ? next(todo) : [{ todo, text: "没有确认要对哪个技能操作，本次不发起。", stop: true }]),
    }]
  }
  if (candidates.length === 1) {
    const found = candidates[0]
    run.skill = skillOf(found)
    if (!run.skill) return [{ todo, text: `没有找到技能「${found.name}」，它可能刚被删除。`, stop: true }]
    // 按原话核对才定位到时，说明里如实写：不把切错的名字（少了首字）当成用户说的名字
    return [{ todo, reasoning: rescued
      ? `用户说的是「${found.name}」，在当前工程里定位到它（目录 ${found.code}），唯一匹配，不用确认对象。`
      : `按「${parsed.query}」定位到技能「${found.name}」（目录 ${found.code}），唯一匹配，不用确认对象。` }, ...next(todo)]
  }
  if (candidates.length > 1) {
    // 同名或多个匹配：列出候选让用户选一个；用户没选之前不发起动作
    return [{
      todo,
      reasoning: `按「${parsed.query}」匹配到 ${candidates.length} 个技能，不能猜，先让用户选。`,
      question: [{ question: `找到 ${candidates.length} 个匹配的技能，要对哪一个操作？`, options: candidates.map((c) => ({ label: labelOf(c), description: describeOf(c) })) }],
      onAnswer: (answers) => {
        const picked = candidates.find((c) => labelOf(c) === answers[0]?.[0])
        run.skill = picked ? skillOf(picked) : undefined
      },
      then: () => (run.skill ? [{ todo, reasoning: `用户选了「${run.skill!.displayName}」。` }, ...next(todo)] : [{ todo, text: "没有确认要对哪个技能操作，本次不发起。", stop: true }]),
    }]
  }
  // 找不到：程序顺带查其他工程——对象在其他工程时如实告知去向（对象范围仍是当前工程，不发起跨工程动作）；
  // 当前工程有接近候选时提问卡照常，附一句跨工程提示。选了候选就续跑动作——不再是一段纯文本长清单
  // 用户没说类型时（fallback 进本剧本），近名候选跨技能 / 业务组件 / 智能体收集合并列出（每类型最多 2 个、总数上限 6，PRD 技能篇 v1.5 判定表「类型不可知」行、AC-45）；
  // 说了「技能」时（类型可知）只在技能内给近候选（判定表「类型可知」行）
  const typed = parsed.kind === "skill"
  const near = typed
    ? locateDevObject("skill", ctx.projectId, parsed.query).slice(0, 3)
    : [
      ...locateDevObject("skill", ctx.projectId, parsed.query).slice(0, 2),
      ...locateDevObject("mcpapp", ctx.projectId, parsed.query).slice(0, 2),
      ...locateDevObject("agent", ctx.projectId, parsed.query).slice(0, 2),
    ].slice(0, 6)
  const cross = locateInOtherProjects("skill", ctx.projectId, parsed.query)
  const apps = devStore.mcpApps.filter((x) => x.projectId === ctx.projectId)
  const appNote = apps.length ? "要对业务组件操作时，带上「组件」再说一遍。" : ""
  const crossNote = cross.length
    ? `「${cross[0].name}」在「${cross[0].projectName}」工程里，会话发起的动作只对当前工程的对象，请到那个项目的会话里操作。`
    : ""
  // 当前工程没有接近候选、对象查实就在其他工程：一句话告知去向，不列一屏无关候选
  if (near.length === 0 && cross.length > 0) {
    return [{
      todo,
      reasoning: `当前工程没有匹配到「${parsed.query}」，但在其他工程查到了它。对象范围是当前工程，如实告知去向，不发起。`,
      text: `当前工程里没有名为「${parsed.query}」的${typed ? "技能" : "对象"}；${crossNote}要对当前工程的对象操作，带上完整名字再说一遍。${appNote}`,
      stop: true,
    }]
  }
  const pickFrom = near.length > 0 ? near : inProject
  const kindLabel = (c: DevCandidate) => (c.kind === "skill" ? "技能" : c.kind === "mcpapp" ? "业务组件" : "智能体")
  return [{
    todo,
    reasoning: `没有匹配到「${parsed.query}」。不猜对象，用提问卡给出${near.length > 0 ? "接近的" : "工程内"}候选让用户选${typed ? "" : "（跨类型，类型放选项说明里）"}${cross.length ? "，并附一句它在其他工程的信息" : ""}。`,
    question: [{ question: `当前工程里没有找到名为「${parsed.query}」的${typed ? "技能" : "对象"}。要对哪个${typed ? "技能" : "对象"}操作？${crossNote}${appNote}`, options: pickFrom.map((c) => ({ label: labelOf(c), description: typed ? describeOf(c) : `${kindLabel(c)}${c.status ? ` · ${c.status}` : ""}` })) }],
    onAnswer: (answers) => {
      const picked = pickFrom.find((c) => labelOf(c) === answers[0]?.[0])
      run.picked = picked
      run.skill = picked?.kind === "skill" ? skillOf(picked) : undefined
    },
    then: () => {
      const picked = run.picked
      if (!picked) return [{ todo, text: "没有确认要对哪个对象操作，本次不发起。", stop: true }]
      // 选了技能：续跑原动作
      if (picked.kind === "skill") return [{ todo, reasoning: `用户选了「${picked.name}」。` }, ...next(todo)]
      // 选了业务组件 / 智能体的近名候选：记住对象、转对应类型剧本续跑（动作词 + 类型词，对象取刚记住的上下文）
      rememberDevObject(ctx.sessionId, { kind: picked.kind, id: picked.id })
      if (!parsed.action) return [{ todo, text: `好的，对${kindLabel(picked)}「${picked.name}」操作。请说要执行的动作（如提交、导出、测试）。`, stop: true }]
      const verb = ACTION_LABEL[parsed.action]
      return picked.kind === "mcpapp" ? devActionMcpAppScenario({ ...ctx, prompt: `${verb}组件` }).steps : devActionAgentScenario({ ...ctx, prompt: `${verb}智能体` }).steps
    },
  }]
}

/** 对象与测试类型都没说：合在一次提问里问完（PRD 功能点 4：不分两次）。只问这一次，回答后不再追问 */
function askBoth(run: Run, todo: number): ScenarioStep[] {
  const skills = projectSkills(run.ctx.projectId)
  return [{
    todo,
    reasoning: "用户只说了「测一下」，没说测哪个技能，也没说本地还是云端。两件事合在一次提问里问完，不分两次。",
    question: [
      { question: "要对哪个技能做什么测试？", options: skills.map((c) => ({ label: labelOf(c), description: describeOf(c) })) },
      { question: "要本地测试还是云端测试？", options: [
        { label: "本地测试", description: "打开一个带这个技能的本机测试会话，连本机服务" },
        { label: "云端测试", description: "上传到测试环境（沙箱），免审核" },
        { label: "都行", description: "按云端测试处理" },
      ] },
    ],
    onAnswer: (answers) => {
      const picked = skills.find((c) => labelOf(c) === answers[0]?.[0])
      run.skill = picked ? skillOf(picked) : undefined
      run.testAnswer = answers[1]?.join("、") ?? ""
    },
    then: () => {
      if (!run.skill) return [{ todo, text: "没有确认要对哪个技能操作，本次不发起。", stop: true }]
      if (/本地/.test(run.testAnswer ?? "")) return fireSteps(run, "localTest", todo, false)
      // 云端 / 远程 / 远端直接做；「都行 / 随便 / 你定」以及听不出的，按云端测试处理并说明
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
        { label: "本地测试", description: "打开一个带这个技能的本机测试会话，连本机服务" },
        { label: "云端测试", description: "上传到测试环境（沙箱），免审核" },
        { label: "都行", description: "按云端测试处理" },
        { label: "不测了", description: "不发起" },
      ],
    }],
    onAnswer: (answers) => { run.testAnswer = answers[0]?.join("、") ?? "" },
    then: () => {
      const skill = run.skill
      if (!skill) return [{ todo, text: "没有确认要对哪个技能操作，本次不发起。", stop: true }]
      const answer = run.testAnswer ?? ""
      if (/不测|取消/.test(answer)) return [{ todo, text: "好的，不测了。", stop: true }]
      if (/本地/.test(answer)) return fireSteps(run, "localTest", todo, false)
      // 云端 / 远程 / 远端直接做；「都行 / 随便 / 你定」以及听不出的，按云端测试处理并说明
      const note = /云端|远程|远端/.test(answer) ? undefined : `按云端测试处理。`
      const steps = fireSteps(run, "cloudTest", todo, false, note)
      return [{ todo, reasoning: `用户选择「${answer}」。` }, ...steps]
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
  const skill = run.skill
  if (!skill) return [{ todo, text: "没有确认要对哪个技能操作，本次不发起。", stop: true }]
  const name = skill.displayName
  // 记住本会话这次定位 / 选定的技能：随后说「提交」「导出」不用再说名字
  rememberDevObject(run.ctx.sessionId, { kind: "skill", id: skill.id })

  // 变体：个人版 / Web 端（PRD §2 变体与异常口径）
  const variant = variantPrecheck("skill", action)
  if (variant) return [{ todo, text: variant, stop: true }]
  // 多步请求里上一步没成功：后面的动作不再发起
  if (inSequence && actionResultOf().status !== "success") return [{ todo, text: `上一步没有成功，「${ACTION_LABEL[action]}」不再发起。`, stop: true }]
  // 前置（与卡片菜单同一道门）：测试环境、产物配置缺失、动作自身的前置
  const pre = precheckOf(skill, action)
  // 「还有确认窗口没处理」说的是全局占用、不是这个技能的问题：不冠对象名，免得读成它自己的状态
  if (pre) return [{ todo, text: `${name}：${pre}`, stop: true }]

  // 确认界面打不开（能力未就绪）时，不能在会话里声称「已为你打开」：开场白如实说成「正在尝试发起」
  const unreachable = CONFIRM_ACTIONS.has(action) && devActionEnv.confirmUnavailable
  const raw = unreachable ? `好的，${ACTION_LABEL[action]}「${skill.displayName}」。` : OPENING[action](skill)
  const opening = note ? `${note}${raw}` : raw
  const request = { kind: "skill" as const, action, id: skill.id, exportPath: run.parsed.exportPath }

  // 本地测试：只打开测试会话、不改任何对象状态，不确认、直接打开
  // 工具卡只表示「已发起」，不提前写结果：结果由程序返回后，在后面的回复里说
  const trigger = { tool: "mcp" as const, title: `触发${ACTION_LABEL[action]}`, detail: `skill=${skill.name}` }
  if (action === "localTest") {
    return [
      { todo, text: OPENING.localTest(skill) },
      { todo, action: request, then: () => [...doneSteps(action, skill), ...(after?.() ?? [])] },
    ]
  }
  // 云端测试：不弹确认（与按钮一致），上传到测试环境并打开测试会话
  if (action === "cloudTest") {
    // 先本地检测（PRD：US-2026-146239 云端测试先完成本地检测；技能关联了组件时组件一并检测、随上传）
    const comp = skill.componentRef ? devStore.mcpApps.find((x) => x.appCode === skill.componentRef) : undefined
    return [
      { todo, text: opening, tools: [trigger] },
      { todo, text: `本地检测通过${comp ? `（关联组件「${comp.appName}」一并检测，随本次上传）` : ""}，开始上传测试环境。` },
      { todo, action: request, then: () => [...doneSteps(action, skill), ...(after?.() ?? [])] },
    ]
  }
  // 需要确认：先说「已为你打开确认窗口」，再由程序打开现有界面并等结果
  return [
    { todo, text: opening, tools: [trigger] },
    { todo, action: request, then: (step) => [replyOf(action, skill, step.result), ...(after?.() ?? [])] },
  ]
}

/** 不弹窗的两个测试动作结束后的一句回复 */
function doneSteps(action: DevActionKind, skill: Skill): ScenarioStep[] {
  const r = actionResultOf()
  if (r.status === "success") {
    return [{
      text: action === "localTest"
        ? `已打开「测试 · ${skill.displayName}」测试会话，原会话保留在会话列表里，可以直接去试。`
        : `已上传到测试环境，并打开了「测试 · ${skill.displayName}」测试会话。`,
    }]
  }
  return [{ text: `${r.reason ?? (action === "localTest" ? "测试会话没有打开" : "云端测试没有完成")}。` }]
}

/** 前置：与卡片菜单同一道门（测试环境门禁、产物配置缺失、动作自身的前置），不满足时不上传、不打开 */
function precheckOf(skill: Skill, action: DevActionKind): string | undefined {
  // 同一技能有动作正在进行中（如提交进行中）：不再发起，与卡片菜单的置灰同口径（PRD AC-15）
  const busy = devObjectBusyReason("skill", skill.id)
  if (busy) return busy
  // 该技能还有会话发起的确认窗口没处理：不弹第二个、不顶掉它。同一技能所有动作都拦，不只拦需要确认的——
  // 云端测试校验不通过时会弹「上传前校验未通过」、本地测试会跳转离开会话页，同样会把没处理的窗口顶掉 / 丢下（PRD AC-17）。
  // 其他技能不受影响，照常发起（按技能挡）
  if (devConfirmPending("skill", skill.id)) return PENDING_WINDOW
  if (action === "localTest" || action === "cloudTest") {
    const block = testEnvBlock()
    if (block) return block
  }
  if (["localTest", "cloudTest", "submit"].includes(action) && artifactMissing("skill", skill.id)) return "产物缺少必要的配置文件，请先修复后再发起"
  // 导出不在这里拦：产物配置缺失时由程序打开现有「产物待修复」界面（与卡片菜单的导出同一行为）
  // 云端测试要把技能上传到测试环境，名称和描述是必填（与卡片菜单的上传前校验同口径）：缺哪个说哪个
  if (action === "cloudTest") {
    const noName = !skill.displayName.trim()
    const noDesc = !skill.desc.trim()
    if (noName || noDesc) return `缺少${noName && noDesc ? "名称和描述" : noName ? "名称" : "描述"}，云端测试前先补上`
  }
  return skillPrecheck(skill, action)
}
