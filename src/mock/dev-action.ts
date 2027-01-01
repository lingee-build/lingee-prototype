import { devStore } from "./dev-store"
import { db } from "./db"
import type { Agent, McpApp, Skill } from "./fixtures/dev"
import { testBlockOf, useEnvScenario } from "@/features/env-source/env-scenario"
import { configMissing, configTarget } from "@/features/artifact-config/config-state"
import { projects } from "./fixtures/projects"
import { componentDirOf } from "@/features/mcp-app-detail/info"

/**
 * 会话方式发起技能 / 业务组件动作（US-2026-094680）的程序侧逻辑。
 * 模型只负责判断「做什么、对谁做」；这里负责对象定位、前置校验、打开现有确认界面、归一结果。
 * 剧本（mock/scenarios/dev-action-*.ts）只消费这里解析出来的结构，不自己猜对象。
 */

export type DevObjectKind = "skill" | "mcpapp" | "agent"
export type DevActionKind =
  | "edit"
  | "localTest"
  | "cloudTest"
  | "check"
  | "install"
  | "submit"
  | "export"
  | "withdraw"
  | "delete"
export type DevActionStatus = "success" | "cancelled" | "failed" | "transfer"

/** 动作执行后程序返回给模型的结构化结果；模型按它组织语言，事实以它为准 */
export interface DevActionResult {
  status: DevActionStatus
  /** 成功时的补充事实（通道、目录、文件数、通过 / 不通过数…） */
  detail?: Record<string, string | number>
  /** 失败 / 未发起的原因 */
  reason?: string
}

export interface DevActionRequest {
  kind: "skill" | "mcpapp" | "agent"
  action: DevActionKind
  /** 技能 id 或业务组件 appCode */
  id: string
  /** 导出时用户在对话里说的路径：只作为选目录窗口的默认位置，不直接写入 */
  exportPath?: string
}

/** 没有动作需要确认界面（与卡片菜单一致，本地 / 云端测试按钮不弹） */
export const CONFIRM_ACTIONS: ReadonlySet<DevActionKind> = new Set(["check", "install", "submit", "export", "withdraw", "delete"])

/* ───────────────────────── 对象定位 ───────────────────────── */

export interface DevCandidate {
  kind: DevObjectKind
  id: string
  name: string
  /** 技能目录名 / 组件编码的第二行 */
  code: string
  status: string
  /** 对象所在目录（业务组件为组件目录）：澄清时列出，让同名的候选分得清 */
  dir?: string
}

const norm = (value: string) => value.trim().toLowerCase().replace(/[\s_-]+/g, "")

/** 按用户说的名字在当前工程里找对象：目录名 / 编码、显示名精确匹配优先，其次模糊匹配 */
export function locateDevObject(kind: DevObjectKind, projectId: string, query: string): DevCandidate[] {
  const q = norm(query)
  if (!q) return []
  const all = candidatesOf(kind, projectId)
  const exact = all.filter((x) => norm(x.code) === q || norm(x.name) === q)
  if (exact.length > 0) return exact
  // 单个字符不作模糊匹配：编码里到处都是它（「c」能命中 3 个 kdcloud_*），这种属于「没找到、给出接近的」，不是候选（PRD AC-37）
  if (q.length < 2) return []
  // 词序容差（PRD 技能篇 v1.5 查找链第 4 环）：字符构成相同、顺序不同（「合同审查」≈「审查合同」）按近名命中
  const sameChars = (a: string, b: string) => a.length === b.length && [...a].sort().join("") === [...b].sort().join("")
  // 名称优先于编码：说「订单摘要」应先认到名称里带它的对象，再轮到编码里碰巧含它的
  const fuzzy = all
    .filter((x) => norm(x.name).includes(q) || norm(x.code).includes(q) || sameChars(norm(x.name), q))
    .sort((a, b) => Number(norm(b.name).includes(q)) - Number(norm(a.name).includes(q)))
  // 模糊匹配到多个时只保留最接近的几个（最多 3 个），避免候选列表过长
  return fuzzy.slice(0, 3)
}

/**
 * 按名字在原话里核对：用户原话完整包含某个对象的名字时，直接认定它。
 * 用途：名字是从原话里切出来的，切的时候可能把名字开头的字当成客套词剥掉
 * （如「请假申请表单」→「假申请表单」，首字「请」撞上了「请帮我…」里的「请」）。
 * 原话本身就是最可靠的依据：只要原话里完整出现了某个对象的名字，就不该再去信切出来的结果。
 * 只有唯一命中才采用；命中多个（如「库存查询」与「库存查询（明细）」）返回空，交给后面的候选流程。
 */
export function matchByNameInText(kind: DevObjectKind, projectId: string, text: string): DevCandidate | undefined {
  if (!text) return undefined
  const all = candidatesOf(kind, projectId)
  // 名字长的优先：原话同时包含「库存查询」与「库存查询（明细）」时，取更具体的那个
  const hits = all.filter((x) => x.name && text.includes(x.name)).sort((a, b) => b.name.length - a.name.length)
  return hits.length > 0 && !(hits.length > 1 && hits[0].name.length === hits[1].name.length) ? hits[0] : undefined
}

/**
 * 名字在其他工程里的命中（跨工程提示用）：当前工程没找到时，程序顺带查其他工程，
 * 查到就如实告知它在哪个工程——对象范围仍是当前工程，不发起跨工程动作（PRD 澄清规则「找不到」）。
 */
export function locateInOtherProjects(kind: DevObjectKind, projectId: string, query: string): Array<DevCandidate & { projectName: string }> {
  const q = norm(query)
  if (q.length < 2) return []
  // 候选连同所属工程一起带出：提示里要写「X 在「工程名」里」
  const withProject = candidatesOf(kind, undefined, projectId)
    .map((cand) => ({ cand, pid: cand.kind === "skill" ? devStore.skills.find((x) => x.id === cand.id)?.projectId : cand.kind === "mcpapp" ? devStore.mcpApps.find((x) => x.appCode === cand.id)?.projectId : devStore.agents.find((x) => x.id === cand.id)?.projectId }))
    .map(({ cand, pid }) => ({ ...cand, projectName: projects.find((p) => p.id === pid)?.name ?? pid ?? "" }))
  const exact = withProject.filter((x) => norm(x.code) === q || norm(x.name) === q)
  if (exact.length > 0) return exact.slice(0, 2)
  return withProject.filter((x) => norm(x.name).includes(q) || norm(x.code).includes(q)).slice(0, 2)
}

/** 对象名的尾部称谓：用户说「X助手」时对象可能叫「X专家」「X智能体」，剥掉后按核心名对 */
const ALIAS_TAIL = /(助手|智能体|专家|助理|团队|机器人|bot|agent)+$/i

/**
 * 称谓容差匹配：剥掉尾部称谓后核心名相等或互相包含（PRD《会话方式发起-智能体》认知表「说『销售周报助手』」）。
 * 核心名至少 2 字才认，避免「销售」这类两字泛词把多个不相关对象都认上。
 */
export function aliasMatch(query: string, name: string): boolean {
  const q = norm(query).replace(ALIAS_TAIL, "")
  const n = norm(name).replace(ALIAS_TAIL, "")
  if (!q || !n || Math.min(q.length, n.length) < 2) return false
  return q === n || q.includes(n) || n.includes(q)
}

/**
 * 语义召回（PRD 技能篇 v1.6「查找与校验」：名称链全没命中时，口语指称按对象描述召回）。
 * 说「查仓库可用量的那个技能」——名称里没有这几个字，描述里有「仓库、可用量」就要能召回。
 * 演示口径：剥掉口语衬字与功能词，剩下的实词（≥2 字）出现在描述里即算命中，按命中词数排序。
 * 实现怎么换（字符串规则 / 语义模型）由研发定，效果见 PRD：口语指称找不到即不达标。
 */
const SEMANTIC_FILLER = /(那个|这个|一下|帮我|给我|请问|麻烦|我想|我要|想要|把|用|搞|弄|做|管|查|看|找|说|的|了|吧|呢|啊|个|技能|组件|智能体|家伙|东西|功能|产品)/g
export function semanticHitsOf(kind: DevObjectKind, projectId: string, query: string): DevCandidate[] {
  const words = query.replace(SEMANTIC_FILLER, " ").split(/\s+/).map((w) => w.trim()).filter((w) => w.length >= 2)
  if (words.length === 0) return []
  const all = candidatesOf(kind, projectId)
  const descOf = (id: string) => {
    if (kind === "skill") return devStore.skills.find((x) => x.id === id)?.desc ?? ""
    if (kind === "mcpapp") return devStore.mcpApps.find((x) => x.appCode === id)?.appDescription ?? ""
    return devStore.agents.find((x) => x.id === id)?.desc ?? ""
  }
  const scored = all
    .map((cand) => ({ cand, score: words.filter((w) => descOf(cand.id).includes(w) || cand.name.includes(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
  return scored.slice(0, 2).map((x) => x.cand)
}

/**
 * 原话里完整出现了名字、但对象不在当前工程的：多对象点名时（「把 A 和 B 都提交了」，B 在别的工程）
 * 解析只会留下当前工程命中的名字，B 会被静默丢掉——这里按原话把 B 找回来，供剧本告知去向。
 * 只认名字完整出现（与 matchByNameInText 同口径），不做模糊匹配，避免误提示。
 */
export function crossNamesInText(kind: DevObjectKind, projectId: string, text: string): Array<{ name: string; projectName: string }> {
  const pidOf = (id: string) =>
    kind === "skill" ? devStore.skills.find((x) => x.id === id)?.projectId : kind === "mcpapp" ? devStore.mcpApps.find((x) => x.appCode === id)?.projectId : devStore.agents.find((x) => x.id === id)?.projectId
  return candidatesOf(kind, undefined, projectId)
    .filter((c) => c.name && text.includes(c.name))
    .map((c) => ({ name: c.name, projectName: projects.find((p) => p.id === pidOf(c.id))?.name ?? pidOf(c.id) ?? "" }))
    .sort((a, b) => b.name.length - a.name.length)
}

export const skillCandidate = (skill: Skill): DevCandidate => ({
  kind: "skill",
  id: skill.id,
  name: skill.displayName,
  code: skill.name,
  status: skill.enterpriseStatus,
  // 技能目录，与个人安装弹窗里展示的路径同一个写法（<工程工作区>/skills/<技能编码>）：同名候选靠它分得清（PRD AC-32）
  dir: `${projects.find((p) => p.id === skill.projectId)?.worktree ?? ""}/skills/${skill.name}`,
})
const appCandidate = (app: McpApp): DevCandidate => ({
  kind: "mcpapp",
  id: app.appCode,
  name: app.appName,
  code: app.appCode,
  status: app.mcpStatus || "saved",
  // 组件目录，与详情页「产物路径」同一个算法：同名候选靠它分得清（PRD AC-38）
  dir: componentDirOf(app, projects.find((p) => p.id === app.projectId)?.worktree),
})

/** 当前工程（或指定工程之外）的某类对象候选：三类对象共用一套定位逻辑 */
function candidatesOf(kind: DevObjectKind, projectId?: string, excludeProjectId?: string): DevCandidate[] {
  if (kind === "skill") {
    const list = projectId ? devStore.skills.filter((x) => x.projectId === projectId) : excludeProjectId ? devStore.skills.filter((x) => x.projectId !== excludeProjectId) : devStore.skills
    return list.map(skillCandidate)
  }
  if (kind === "mcpapp") {
    const list = projectId ? devStore.mcpApps.filter((x) => x.projectId === projectId) : excludeProjectId ? devStore.mcpApps.filter((x) => x.projectId !== excludeProjectId) : devStore.mcpApps
    return list.map(appCandidate)
  }
  // 智能体只认业务智能体（PRD《会话方式发起-智能体》范围：开发 / 团队智能体的发布另行需求）
  const list = projectId ? devStore.agents.filter((x) => x.projectId === projectId && x.purpose === "business") : excludeProjectId ? devStore.agents.filter((x) => x.projectId !== excludeProjectId && x.purpose === "business") : devStore.agents.filter((x) => x.purpose === "business")
  return list.map(agentCandidate)
}

export const agentCandidate = (agent: Agent): DevCandidate => ({
  kind: "agent",
  id: agent.id,
  name: agent.name,
  code: agent.id,
  status: agent.status,
  // 智能体目录（编码即目录名），同名候选靠它分得清
  dir: `${projects.find((p) => p.id === agent.projectId)?.worktree ?? ""}/agents/${agent.id}`,
})

/**
 * 记住本会话最近一次定位 / 选定的对象：用户随后说「提交」「把它导出」时不用再说一遍名字。
 * 写在 session.context 上——与「从开发页点编辑进来」用的是同一个字段，读的时候自然合流。
 * 不跨会话：换一个会话说「提交」仍然会问要对哪个操作。
 */
export function rememberDevObject(sessionId: string | undefined, object: { kind: DevObjectKind; id: string } | undefined) {
  const session = sessionId ? db.sessions.find((x) => x.id === sessionId) : undefined
  if (!session || !object) return
  session.context = { kind: object.kind, id: object.id }
}

/** 当前会话正在开发的对象（用户说「这个技能」「它」时的落点） */
export function contextDevObject(sessionId: string | undefined, projectId: string): DevCandidate | undefined {
  const session = sessionId ? db.sessions.find((x) => x.id === sessionId) : undefined
  if (!session) return undefined
  // 1）编辑会话：地址里带的 kdskill / mcpapp 在 use-edit-session 时写进了 session.context
  const context = session.context
  if (context) {
    const found = context.kind === "skill" ? devStore.skills.find((x) => x.id === context.id) : context.kind === "mcpapp" ? devStore.mcpApps.find((x) => x.appCode === context.id) : devStore.agents.find((x) => x.id === context.id)
    if (found) return context.kind === "skill" ? skillCandidate(found as Skill) : context.kind === "mcpapp" ? appCandidate(found as McpApp) : agentCandidate(found as Agent)
  }
  // 2）本地测试会话：objectId 指向被测对象
  if (session.localTest?.objectId) {
    const [k, id] = session.localTest.objectId.split(":")
    const kind: DevObjectKind | undefined = k === "skill" ? "skill" : k === "mcpapp" ? "mcpapp" : k === "agent" ? "agent" : undefined
    if (!kind) return undefined
    const found = kind === "skill" ? devStore.skills.find((x) => x.id === id) : kind === "mcpapp" ? devStore.mcpApps.find((x) => x.appCode === id) : devStore.agents.find((x) => x.id === id)
    if (found) return kind === "skill" ? skillCandidate(found as Skill) : kind === "mcpapp" ? appCandidate(found as McpApp) : agentCandidate(found as Agent)
  }
  // 3）普通会话：最近一张产物卡片指向的对象（用户刚让 AI 建好 / 改完的那个）
  const messages = db.messages.filter((x) => x.sessionId === sessionId)
  for (let i = messages.length - 1; i >= 0; i--) {
    for (const part of [...messages[i].parts].reverse()) {
      if (part.type !== "text") continue
      const match = part.text.match(/:::render:(kdskill|kdapp-artifact) (\{.*?\}):::/)
      if (!match) continue
      const config = JSON.parse(match[2]) as Record<string, string>
      const found =
        match[1] === "kdskill"
          ? devStore.skills.find((x) => x.name === config.id || x.id === config.id)
          : devStore.mcpApps.find((x) => x.appCode === config.appCode)
      if (found) return match[1] === "kdskill" ? skillCandidate(found as Skill) : appCandidate(found as McpApp)
    }
  }
  return undefined
}

/* ───────────────────────── 提示词解析 ───────────────────────── */

export interface ParsedDevAction {
  kind: DevObjectKind | undefined
  action: DevActionKind | undefined
  /** 用户说的对象名；没说则 undefined（走上下文或澄清） */
  query: string | undefined
  /** 测试类型没说清（只说「测一下」） */
  ambiguousTest: boolean
  /** 业务组件只说「上传」 */
  ambiguousUpload: boolean
  /** 用户一次点了多个对象 / 说「都」「全部」 */
  multiple: boolean
  /** 一句话点名「A 和 B」时拆出的对象名（各自都能在当前工程定位到）；说「都 / 全部」时没有它，候选列工程内全部 */
  multiNames?: string[]
  /** 说了业务组件没有、或不在会话动作集的动作（检查 / 安装 / 撤回 / 构建打包） */
  unsupported?: "check" | "install" | "withdraw" | "package"
  exportPath?: string
  /** 一句话里的多个动作，按说的顺序（如「云端测一下，没问题就提交」） */
  sequence: DevActionKind[]
}

const stripSkill = (prompt: string) => prompt.replace(/^\/\S+\s*/, "").trim()

/** 动作词与指代词：把一句话切成若干段，对象名只可能在这些段里（「沙箱」不作分隔词：有组件以它开头） */
const ACTION_SPLIT = /本地|云端|远程|远端|线上|测试|测一下|测一测|提交|撤回|删除|删掉|删了|导出|检测|检查|安装|上传|打包|一下|这个|那个|它/
/** 抽对象名时要去掉的口语成分：对象类型词、条件与连接词、语气词、标点 */
const FILLER =
  /(这个|那个|该|当前|这些|那些)?(业务智能体|业务组件|卡片组件|智能体|搭档|组件|技能)|这些|那些|该|当前|没问题|可以|通过|成功|的话|如果|然后|之后|以后|ok|okay|好的|好|嗯|[，。,.！!？?、；;：:\s]+/gi
/** 段首的客套与介词、段尾的语气词：只在两头去掉，不碰名字中间的字（如「办理请假申请」里的「请」）。
 *  段首含第一人称代词（我 / 我们 / 您…）：「我要安装技能」这类话剥完只剩动作词与类型词，对象名判为「没说」，
 *  走「没说是哪个」的提问分支，而不是把「我要」当技能名去查。 */
const LEAD = /^(请|帮我|帮忙|麻烦|给我|我|我们|你|您|咱|咱们|俺|要|想|把|将|给|再|就|都|也|到)/
const TAIL = /(到个人技能库|到个人库|到个人|到我的|到企业|到正式环境|到测试环境|一下|吧|呢|啊|呀|了|的|到|就|也|再|都)+$/

/**
 * 一层一层剥段首的客套词，每剥一层先看剩下的整段是不是一个已知对象名——是就停。
 * 客套词里夹着名字开头的字时（「把请假申请表单」剥掉「把」后剩下的正是「请假申请表单」），
 * 一口气用 + 剥会把名字的首字也当成客套词吃掉，剩下「假申请表单」。
 */
function stripLead(segment: string, known: string[]): string {
  let out = segment
  for (let i = 0; i < 5; i++) {
    const next = out.replace(LEAD, "")
    if (next === out) break
    out = next
    if (known.includes(out.trim())) break
  }
  return out
}

/**
 * 从动作词前后抽出对象名：「提交 B」「检查一下 B」「B 提交一下」「把 B 提交了」都认。
 * 各段去掉口语成分后，按阅读顺序取第一个非空的段
 */
function objectNameOf(text: string, known: string[] = []): string | undefined {
  for (const raw of text.split(ACTION_SPLIT)) {
    const name = stripLead(raw.replace(FILLER, ""), known).replace(TAIL, "").trim()
    if (name.length > 0) return name
  }
  return undefined
}

/** 一句话点名多个对象的连接词（「合同和销售」「库存、报销」） */
const MULTI_SPLIT = /和|与|、|以及|还有|跟|加上/
/** 点名多个时的指代与数量尾（「这两个」「俩」）：剥掉后剩下的才是对象名 */
const COUNT_TAIL = /(这两个|这几个|那两个|那些个|两个|三个|四个|多个|几个|俩|仨)+$/
/**
 * 「合同和销售这两个」按连接词拆开、剥掉指代尾，得到用户点名的几个对象名。
 * 拆出的名字由调用方各自定位：至少两个命中才算真的点了多个对象（PRD 澄清规则「一次说了多个」），
 * 一个都没命中时不动，落回「找不到」分支，不误伤只说了一个名字的话。
 */
function splitMultiQuery(query: string): string[] {
  return query
    .split(MULTI_SPLIT)
    .map((seg) => seg.replace(COUNT_TAIL, "").trim())
    .filter((seg) => seg.length >= 2)
}

/** 当前工程里的对象名（显示名、技能目录名 / 组件编码）：判动作词之前先把它们从原话里摘出去，名字里的动作词（「费用报销提交」「提交信息生成」）不算动作 */
export function protectedNamesOf(projectId: string | undefined): string[] {
  if (!projectId) return []
  const skills = devStore.skills.filter((x) => x.projectId === projectId)
  const apps = devStore.mcpApps.filter((x) => x.projectId === projectId)
  const agents = devStore.agents.filter((x) => x.projectId === projectId)
  return [...skills.flatMap((x) => [x.displayName, x.name]), ...apps.flatMap((x) => [x.appName, x.appCode]), ...agents.flatMap((x) => [x.name, x.id])]
    .filter((x) => x && x.trim().length > 0)
    // 长的先替换：短名是长名的一部分时，先摘长的
    .sort((a, b) => b.length - a.length)
}

/** 所有工程里的对象名：抽对象名时只用来判断「剩下的正好是一个名字」，不参与动作词遮罩（遮罩仍只认当前工程） */
const allObjectNames = (): string[] =>
  [...devStore.skills.flatMap((x) => [x.displayName, x.name]), ...devStore.mcpApps.flatMap((x) => [x.appName, x.appCode]), ...devStore.agents.flatMap((x) => [x.name, x.id])].filter((x) => x && x.trim().length > 0)

/**
 * 把原话里出现的已知对象名、引号里的内容换成等长占位：位置不变，动作词的位置和上下文不受影响。
 * 占位符用 U+0000：不是汉字也不是字母数字，动作词、类型词、批量词的正则都匹配不上它。
 */
export function maskDevObjectNames(body: string, projectId: string | undefined): string {
  return maskNames(body, protectedNamesOf(projectId))
}
function maskNames(body: string, names: string[]): string {
  let out = body
  for (const name of names) {
    if (!name || out.length === 0) continue
    out = out.split(name).join("\u0000".repeat(name.length))
  }
  const quoted = body.match(/[「【“"][^」】”"]{1,40}[」】”"]/g) ?? []
  for (const q of quoted) out = out.split(q).join("\u0000".repeat(q.length))
  return out
}

/** 原话里出现的已知对象名（长的先算）：动作词遮罩掉的就是它们，抽对象名时原样还原，不再被名字里的动作词劈开 */
function knownNamesIn(text: string, projectId: string | undefined): Array<{ name: string; at: number }> {
  const found: Array<{ name: string; at: number; order: number }> = []
  for (const name of protectedNamesOf(projectId)) {
    let from = 0
    // 同一个名字出现多次都记下来；已被更长的名字覆盖的位置不重复记
    while (from < text.length) {
      const at = text.indexOf(name, from)
      if (at < 0) break
      if (!found.some((x) => at >= x.at && at < x.at + x.name.length)) found.push({ name, at, order: 0 })
      from = at + name.length
    }
  }
  return found.sort((a, b) => a.at - b.at)
}

/**
 * 口语里的目录说法（「导出到桌面」「放到下载」）→ 选目录窗口里对应的目录（与 PickExportDirDialog 的演示目录一致）。
 * 与写了路径一样，只作为选目录窗口的默认位置，不直接写入。
 */
const SPOKEN_DIRS: Array<[RegExp, string]> = [
  [/下载/, "~/Downloads"],
  [/桌面/, "~/Desktop"],
  [/lingee-export/, "~/Documents/lingee-export"],
  [/供应链技能包/, "~/Desktop/交付/供应链技能包"],
  [/文稿/, "~/Documents"],
]

export function parseDevAction(prompt: string, projectId?: string): ParsedDevAction {
  const body = stripSkill(prompt)
  // 判动作词用遮罩后的文本：已知对象名、引号里的内容不参与动作词匹配
  const masked = maskNames(body, protectedNamesOf(projectId))
  const lower = masked.toLowerCase()
  const has = (re: RegExp) => re.test(masked)
  const result: ParsedDevAction = { kind: undefined, action: undefined, query: undefined, ambiguousTest: false, ambiguousUpload: false, multiple: false, sequence: [] }

  // 每个动作词记下它第一次出现的位置，多个动作按在句子里说的先后排序（「提交，然后导出」→ 先提交后导出）
  const firstIndex = (re: RegExp) => masked.search(re)
  const local = has(/本地/) || /local/i.test(lower)
  // 「沙箱」只在后面跟着「测」时才算云端测试（「沙箱测一下」）：否则对象名以它开头时（如「沙箱异常演示」，对象已被删除、不在保护名单里）会被当成动作词，把名字劈掉一个词
  const cloud = has(/云端|云测|远程|远端|线上/) || has(/沙箱\s*(先|再|帮|给我|去)?\s*测/) || /cloud|remote/i.test(lower)
  const test = has(/测(一下|试|一测|个试|测)?/) && !has(/测试用例|评测|检测/)
  const upload = has(/上传|传上去|传一下|推上去/)
  const withdraw = has(/撤回|撤了|撤销提交|撤回提交|撤回一下/)
  // 「撤回提交 / 撤回X的提交」里「提交」是撤回的宾语，不算另一个动作；「提交，然后撤回」「撤回后再提交」里两个都算（顺序词隔开）
  const submit =
    has(/提交|提审|送审|弄到企业|发到企业|发布到企业/) &&
    !has(/(撤回|撤销|撤了)(一下)?提交/) &&
    !(withdraw && /(撤回|撤销|撤了)[^，。,.]{0,20}提交[一下]?(吧|了|哈|呢)?$/.test(masked) && !/(再|又|然后|之后|而后|接着|重新)/.test(masked))
  const check = has(/检测|检查|检一下|扫一下|体检/) && !has(/环境|预检/)
  const install = has(/安装|装到我的|装到个人|装进个人/)
  const exp = has(/导出|导一下|拿出文件|打包拿走/)
  const remove = has(/删除|删掉|删了|删一下|扔掉|移除|清理掉/) && !has(/评测数据/)
  // 编辑（PRD v1.4）：一等动作但非确认卡动作——只改本地工程文件，定位后把技能载入本会话对话式修改。
  // 词表收紧（「修改」须带指示词），避免「创建一个修改订单的技能」这类创建请求被误当编辑
  const edit = has(/编辑|改一下|改改|优化一下|调整一下|修改(这个|它|一下)/)
  const pack = has(/构建打包|打包一下|打个包|重新打包/)

  // 先收集原始意图（test / upload 是「没说清」的占位，之后再落成具体动作）
  const action: Array<DevActionKind | "test" | "upload"> = []
  if (local && test) action.push("localTest")
  else if (cloud && test) action.push("cloudTest")
  else if (test) action.push("test")
  if (upload && !submit) action.push("upload")
  if (submit) action.push("submit")
  if (check) action.push("check")
  if (install) action.push("install")
  if (exp) action.push("export")
  if (withdraw) action.push("withdraw")
  if (edit) action.push("edit")
  if (remove) action.push("delete")
  // 每个动作在句中的位置：按用户说的先后执行，不按动作类型的固定顺序
  const at: Record<string, number> = {
    localTest: local ? firstIndex(/本地|local/i) : -1,
    cloudTest: cloud ? firstIndex(/云端|云测|远程|远端|线上|沙箱|cloud|remote/i) : -1,
    test: firstIndex(/测(一下|试|一测|个试|测)?/),
    upload: firstIndex(/上传|传上去|传一下|推上去/),
    submit: firstIndex(/提交|提审|送审|弄到企业|发到企业|发布到企业/),
    check: firstIndex(/检测|检查|检一下|扫一下|体检/),
    install: firstIndex(/安装|装到我的|装到个人|装进个人/),
    export: firstIndex(/导出|导一下|拿出文件|打包拿走/),
    withdraw: firstIndex(/撤回|撤了|撤销提交|撤回提交|撤回一下/),
    delete: firstIndex(/删除|删掉|删了|删一下|扔掉|移除|清理掉/),
    edit: firstIndex(/编辑|改一下|改改|优化一下|调整一下|修改(这个|它|一下)/),
  }
  action.sort((a, b) => at[a] - at[b])
  result.sequence = action.filter((x): x is DevActionKind => x !== "test" && x !== "upload")
  result.ambiguousTest = action.includes("test")
  result.ambiguousUpload = action.includes("upload")
  // 没有明确动作、只有占位时，action 留空，由剧本按 ambiguousTest / ambiguousUpload 先问一次
  result.action = result.sequence[0]
  result.unsupported = pack ? "package" : undefined

  // 对象：优先取「」【】引号里的；原话里点名的已知对象原样取（名字里的动作词不劈开）；否则在动作词前后找名字（「提交 B」「检查一下 B」「B 提交一下」都认）
  const quoted = body.match(/[「【“"]([^」】”"]{1,40})[」】”"]/)?.[1]
  // 对话里说的目标目录：写了路径（~/…、/…）原样取；说的是口语目录（「到桌面」「放到下载」）换成窗口里对应的目录。
  // 都没说时为空：选目录窗口用它自己的默认位置
  const spokenDir = SPOKEN_DIRS.find(([re]) => has(re))?.[1]
  result.exportPath = body.match(/(?:导出|导|放到|到)\s*([/~][^\s，。,]+)/)?.[1] ?? spokenDir
  const source = result.exportPath ? body.replace(result.exportPath, " ") : body
  const knownList = knownNamesIn(source, projectId)
  const known = knownList[0]
  // 没点名已知对象、也不在引号里时：按动作词切段抽名字
  result.query = quoted ?? known?.name ?? objectNameOf(source, [...protectedNamesOf(projectId), ...allObjectNames()])
  // 一次点名了多个对象 + 批量词（「把 A 和 B 都提交了」）：原话里完整出现 ≥2 个已知对象名就是多对象点名，
  // 直接按「一次只能对一个」处理（known 只取第一个会漏掉后面的，拆分条件又被 known 挡住）
  result.multiple = has(/都|全部|所有|一起|每个/) && !quoted && (has(/技能|组件|智能体|搭档|这些|那些/) || knownList.length >= 2)
  if (result.multiple && knownList.length >= 2) {
    result.multiNames = [...new Set(knownList.map((x) => x.name))]
  }

  const saysSkill = has(/技能/) && !has(/组件/)
  const saysApp = has(/组件|业务组件|卡片组件/)
  const saysAgent = has(/智能体|搭档/)
  result.kind = saysApp && !saysSkill ? "mcpapp" : saysSkill ? "skill" : saysAgent ? "agent" : undefined
  // 一次点名了「合同和销售这两个」：拆开各自定位，至少两个名字有命中才按「一次只能对一个」处理；
  // 说「都 / 全部」的 multiple 上面已判。点名了引号对象或完整对象名的也不拆（那是明确的一个对象）
  if (projectId && result.kind && result.query && !quoted && !known?.name && !result.multiple) {
    const kind = result.kind
    const hits = splitMultiQuery(result.query).filter((name) => locateDevObject(kind, projectId, name).length > 0)
    if (hits.length >= 2) {
      result.multiple = true
      result.multiNames = hits
    }
  }
  return result
}

/** 动作的中文名（澄清消息里列候选 / 列动作用） */
export const ACTION_LABEL: Record<DevActionKind | "test" | "upload", string> = {
  edit: "编辑",
  localTest: "本地测试",
  cloudTest: "云端测试",
  test: "测试",
  check: "检测",
  install: "安装",
  submit: "提交",
  upload: "上传",
  export: "导出",
  withdraw: "撤回",
  delete: "删除",
}

/* ───────────────────────── 前置校验 ───────────────────────── */

/** 会话发起动作的演示变体开关（只影响「会话发起」这条路径；卡片菜单行为不变）。挂在内存里，刷新恢复默认 */
export interface DevActionEnv {
  /** 个人版客户端：没有技能 / 业务组件开发页 */
  personalEdition: boolean
  /** Web 端：按各动作现状处理 */
  web: boolean
  /** 「确认界面打不开（能力未就绪）」的降级演示 */
  confirmUnavailable: boolean
  /** 「程序超时无结果」的降级演示 */
  timeout: boolean
  /** 「点测试 / 提交撞到未构建时现场打包恒失败」的演示（US-2026-115568 需求项 2 失败分支） */
  onDemandFail: boolean
}
export const devActionEnv: DevActionEnv = { personalEdition: false, web: false, confirmUnavailable: false, timeout: false, onDemandFail: false }

/** URL 直达演示变体（?dev-action=personal-edition,confirm-unavailable…），与 ?env-scenario= 同一种用法：刷新 / 分享链接后仍生效 */
const ENV_QUERY_KEYS: Record<string, keyof DevActionEnv> = {
  "personal-edition": "personalEdition",
  web: "web",
  "confirm-unavailable": "confirmUnavailable",
  timeout: "timeout",
  "on-demand-fail": "onDemandFail",
}
{
  const keys = new URLSearchParams(location.search).get("dev-action")?.split(",") ?? []
  keys.forEach((raw) => { const key = ENV_QUERY_KEYS[raw.trim()]; if (key) devActionEnv[key] = true })
}

/** 测试环境门禁文案（与卡片菜单的 guardTestEnv 同源：US-2026-043955 功能点 4） */
export function testEnvBlock(): string | undefined {
  return testBlockOf(useEnvScenario.getState())
}

/** 产物配置缺失（现有 guardArtifactConfig 同口径）：返回 true 表示被拦下。不弹界面，原因由调用方带回会话 */
export function artifactMissing(kind: DevObjectKind, id: string): boolean {
  const target = configTarget(kind, id)
  return !!target && configMissing(target)
}
/** 上次提交已经结束的状态：这些状态下没有在途的提交可撤 */
const WITHDRAW_ENDED: Partial<Record<Skill["enterpriseStatus"], string>> = { withdrawn: "已撤回", rejected: "已被驳回", published: "已发布" }

/** 技能八个动作的前置（与卡片菜单的置灰条件、菜单项可见条件相同）。返回 undefined 表示满足 */
export function skillPrecheck(skill: Skill, action: DevActionKind): string | undefined {
  if (action === "withdraw" && skill.enterpriseStatus !== "submitted") {
    // 已撤回 / 已驳回 / 已发布的，上次提交已经结束，没有在途的提交可撤；从未提交过的是草稿
    const ended = WITHDRAW_ENDED[skill.enterpriseStatus]
    return ended ? `该技能${ended}，没有可撤回的提交` : "该技能当前是草稿，没有可撤回的提交"
  }
  if (action === "submit" && skill.enterpriseStatus === "submitted") return "该技能正在提交审核中，等审核结束再提交"
  return undefined
}

/** 业务组件五个动作的前置（与 useMcpAppActions 的 ready() 同口径：先构建，再看 info.json 必填项）。返回 undefined 表示满足 */
export function appPrecheck(app: McpApp, action: DevActionKind): string | undefined {
  // 删除只删本地文件，不依赖构建产物，不要求已构建
  if (action === "delete") return undefined
  // 导出只看产物配置（缺配置由程序打开「产物待修复」），不依赖构建状态（PRD v0.8，与 US-2026-115568 核对一致）。
  // 测试 / 提交未构建时不再拦「请先构建打包」：按 US-2026-115568 静默打包口径自动打包后继续（触发器卡流里演示）。
  return undefined
}

/** 变体：个人版一律不可用；Web 端按各动作现状 */
export function variantPrecheck(kind: DevObjectKind, action: DevActionKind, env: DevActionEnv = devActionEnv): string | undefined {
  if (env.personalEdition)
    return kind === "skill" ? "个人版不支持从会话发起技能操作，请在企业版操作" : kind === "mcpapp" ? "个人版不支持从会话发起业务组件操作，请在企业版操作" : "个人版不支持从会话发起智能体操作，请在企业版操作"
  if (env.web) {
    const blocked = kind === "skill" ? ["check", "install", "submit", "export", "withdraw"] : ["export"]
    if (blocked.includes(action)) return action === "export" ? "网页端不支持导出，请前往桌面端" : "网页端不支持当前操作，请前往桌面端"
  }
  return undefined
}

/** 智能体动作自身的前置（与抽屉按钮同一道门，PRD《会话方式发起-智能体》§4 前置）：状态不满足时如实告知，不发起 */
export function agentPrecheck(agent: Agent, action: DevActionKind): string | undefined {
  if (action === "withdraw" && agent.backendStatus !== "submitted")
    return agent.backendStatus === "published" ? "该智能体已发布，没有在途的提交可撤" : agent.backendStatus === "rejected" ? "该智能体已被驳回，没有在途的提交可撤" : "该智能体当前没有在审核中的提交，无可撤回"
  if (action === "submit") {
    if (agent.backendStatus === "submitted") return "该智能体正在提交审核中，等审核结束再提交"
    if (agent.status === "published" && !agent.isChanged) return "该智能体已发布且没有新的修改，改过再提交"
  }
  if (action === "delete" && (agent.backendStatus === "submitted" || agent.backendStatus === "published"))
    return agent.backendStatus === "submitted" ? "该智能体正在审核中，不能删除" : "该智能体已发布，不能删除；先在 Console 下架后再删本地"
  return undefined
}

/**
 * 一句话发起入口处的变体拦截（个人版 / Web 端）。返回拦截语，undefined 表示放行。
 * 与 variantPrecheck 的区别：这一步不依赖对象——个人版下整个入口都不可用，没点名对象时也不该先让人选对象再告知不支持；
 * 多步请求里只要有一个动作在当前端不可用，整句都不发起（逐个报没有意义）。
 */
export function variantBlockOf(kind: DevObjectKind, actions: DevActionKind[]): string | undefined {
  for (const action of actions) {
    const block = variantPrecheck(kind, action)
    if (block) return block
  }
  return undefined
}
