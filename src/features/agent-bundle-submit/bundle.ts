import { create } from "zustand"
import type { Agent, McpApp, Skill } from "@/mock/fixtures/dev"
import { skillReadiness } from "@/features/skill-publish-scope/SkillPublishScopeDialog"

/**
 * 智能体整单提交（企业分发）：展示智能体下全部技能与业务组件（含云端），判定每项处理方式（原型模拟）。
 * - 本地的技能 / 业务组件：全部随智能体提交（已发布的也再次提交；单独审核中的覆盖原审核单）
 * - 云端：技能市场技能、租户已发布且本地无工程的组件，只引用不提交
 * - 业务组件未构建：不拦截，提交时自动构建
 * - 阻断：本地不存在、未测试、已在其他智能体的审核单中
 */
export type ItemKind = "agent" | "skill" | "component"
export type ItemRole = "submit" | "cloud" | "blocked"

export interface BundleItem {
  key: string
  kind: ItemKind
  id: string
  name: string
  role: ItemRole
  /** 引用它的技能（只有业务组件有） */
  usedBy?: string[]
  /** 阻断原因 / 引用说明 */
  note?: string
  /** 阻断时的处理入口 */
  fix?: "build" | "remove"
  version?: string
  projectId?: string
  /** 审核中的资源原属的智能体审核单；为空表示独立审核单 */
  owner?: string
  /** 本次提交会覆盖它原来的独立审核单 */
  overrides?: boolean
  /** 业务组件未构建：提交时自动构建 */
  needsBuild?: boolean
  /** 与线上相比有修改（判断智能体能否再次提交用） */
  changed?: boolean
}

export const ROLE_LABEL: Record<ItemRole, string> = {
  submit: "本次提交",
  cloud: "云端",
  blocked: "无法提交",
}
export const KIND_LABEL: Record<ItemKind, string> = { agent: "智能体", skill: "技能", component: "业务组件" }

const componentRole = (app: McpApp | undefined, ref: string): Pick<BundleItem, "role" | "note" | "fix" | "needsBuild"> => {
  if (!app) return { role: "blocked", note: `业务组件「${ref}」在本地不存在`, fix: "remove" }
  // 租户已发布、本地没有工程：云端引用
  if (app.mcpStatus === "PUBLISHED" && app.packageKind === "dist" && app.buildStatus !== "success") return { role: "cloud" }
  if (app.buildStatus !== "success") return { role: "submit", needsBuild: true }
  if (!app.tested) return { role: "blocked", note: "业务组件未测试，测试通过后才能提交", fix: "build" }
  return { role: "submit" }
}
/**
 * 审核中的下级：
 * - 在其他智能体的待审审核单中 → 不能再随本智能体提交（提交前直接报错）
 * - 在独立审核单中（或本智能体自己的旧单）→ 随本次提交，覆盖原审核单
 */
function reviewingRole(key: string, name: string, kind: ItemKind, self: string): Pick<BundleItem, "role" | "note" | "owner" | "overrides"> {
  const owner = pendingBundleOf(key)
  if (owner && owner.agentId !== self) return { role: "blocked", owner: owner.agentName, note: `【${name}】${KIND_LABEL[kind]}已经在【${owner.agentName}】智能体的审核单据中，先得让之前的单据审核通过` }
  return { role: "submit", overrides: true }
}

/** 资源当前所在的待审智能体审核单（随智能体一起提交、仍在审核中） */
export const pendingBundleOf = (key: string) =>
  useBundles.getState().records.find((r) => r.status === "pending" && r.members.some((m) => m.key === key))

/** 解析一个智能体的一并提交清单：智能体 → 技能 → 业务组件，业务组件按 appCode 去重 */
export function resolveBundle(agent: Agent, skills: Skill[], apps: McpApp[]): BundleItem[] {
  const items: BundleItem[] = [{ key: `agent:${agent.id}`, kind: "agent", id: agent.id, name: agent.name, role: "submit", projectId: agent.projectId }]
  const components = new Map<string, BundleItem>()
  for (const ref of agent.skills) {
    const skill = skills.find((x) => x.name === ref.skillName)
    let role: ItemRole
    let note: string | undefined
    if (ref.builtin || ref.source === "marketplace") role = "cloud"
    else if (!skill) {
      role = "blocked"
      note = `技能「${ref.name}」在本地不存在`
    } else role = "submit"
    const key = `skill:${ref.skillName}`
    const rv = skill && skillReadiness(skill) === "reviewing" ? reviewingRole(key, ref.name, "skill", agent.id) : undefined
    items.push({ key, kind: "skill", id: skill?.id ?? ref.skillName, name: ref.name, role, note, changed: !!skill && skillReadiness(skill) !== "ready", fix: role === "blocked" ? "remove" : undefined, projectId: skill?.projectId ?? agent.projectId, ...rv })
    if (!skill?.componentRef) continue
    const existed = components.get(skill.componentRef)
    if (existed) {
      existed.usedBy!.push(ref.name)
      continue
    }
    const app = apps.find((x) => x.appCode === skill.componentRef)
    const crv = app?.mcpStatus === "PENDING_REVIEW" ? reviewingRole(`component:${skill.componentRef}`, app.appName, "component", agent.id) : undefined
    components.set(skill.componentRef, {
      key: `component:${skill.componentRef}`,
      kind: "component",
      id: skill.componentRef,
      name: app?.appName ?? skill.componentRef,
      version: app?.version,
      projectId: app?.projectId ?? skill.projectId,
      usedBy: [ref.name],
      changed: !!app && !(app.mcpStatus === "PUBLISHED" && (!app.onlineVersion || app.onlineVersion === app.version)),
      ...(crv ?? componentRole(app, skill.componentRef)),
    })
  }
  return [...items, ...components.values()]
}

/** 提交顺序：业务组件 → 技能 → 智能体（下层先进审核，上层提交时资源存在性校验才查得到） */
export const SUBMIT_ORDER: ItemKind[] = ["component", "skill", "agent"]

/** 一次一并提交在 Console 形成的聚合审核单（原型内存数据） */
export interface BundleRecord {
  id: string
  agentId: string
  agentName: string
  submitter: string
  submittedAt: string
  /** 本次随主体提交的下级 */
  members: Array<Pick<BundleItem, "key" | "kind" | "id" | "name" | "version">>
  /** 审核时引用的、仍在审核中的下级（审核主体时一并校验） */
  pendingRefs: Array<Pick<BundleItem, "kind" | "id" | "name">>
  status: "pending" | "approved" | "rejected" | "withdrawn"
  remark?: string
  history: Array<{ at: string; text: string }>
}

interface BundleState {
  records: BundleRecord[]
  /** 演示：检测不通过的问题点「去修复」后视为已修复 */
  fixed: string[]
  add: (record: BundleRecord) => void
  update: (id: string, patch: Partial<BundleRecord>) => void
  markFixed: (agentId: string) => void
  /** 正在提交（含转入后台）的智能体 */
  submitting: string[]
  setSubmitting: (agentId: string, on: boolean) => void
}

export const useBundles = create<BundleState>((set) => ({
  // 演示：「HR 智能助手」审核中，「薪资条查询与解释」随它一起提交 → 「新员工入职指引」不能再带上这个技能提交
  records: [{
    id: "bundle-seed-hr", agentId: "hr-assistant", agentName: "HR 智能助手", submitter: "王敏", submittedAt: "2026-12-10T02:00:00Z",
    members: [{ key: "skill:payslip-explain", kind: "skill", id: "sk_salary", name: "薪资条查询与解释" }],
    pendingRefs: [], status: "pending", history: [],
  }],
  fixed: [],
  add: (record) => set((s) => ({ records: [record, ...s.records] })),
  update: (id, patch) => set((s) => ({ records: s.records.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
  markFixed: (agentId) => set((s) => ({ fixed: [...new Set([...s.fixed, agentId])] })),
  submitting: [],
  setSubmitting: (agentId, on) => set((s) => ({ submitting: on ? [...new Set([...s.submitting, agentId])] : s.submitting.filter((x) => x !== agentId) })),
}))

export interface ScanIssue {
  key: string
  cat: ScanCat
  problem: string
  suggestion: string
}
export type ScanCat = "spec" | "security" | "tool" | "info"
export const SCAN_LABEL: Record<ScanCat, string> = { spec: "规范扫描", security: "安全扫描", tool: "工具存在性", info: "info.json 规范" }
export const scanCats = (kind: ItemKind): ScanCat[] => (kind === "agent" ? ["spec", "security"] : kind === "skill" ? ["spec", "security", "tool"] : ["info", "security"])
export const SCAN_ITEM: Record<ItemKind, Partial<Record<ScanCat, string>>> = {
  agent: { spec: "智能体配置规范", security: "敏感信息与危险代码扫描" },
  skill: { spec: "技能包规范（SKILL.md）", security: "敏感信息与危险代码扫描", tool: "声明的工具在 Build 开发环境中存在" },
  component: { info: "info.json 必填项与 appCode 一致", security: "前端产物敏感信息与危险代码扫描" },
}

/** 演示检测结果（只检测技能）；修复后再提交视为通过 */
export function runBundleScan(items: BundleItem[], skills: Skill[], fixed: boolean): ScanIssue[] {
  if (fixed) return []
  const issues: ScanIssue[] = []
  for (const item of items) {
    if (item.kind === "skill" && skills.find((x) => x.id === item.id)?.inspect === "fail") {
      issues.push({ key: item.key, cat: "spec", problem: "技能检查未通过：存在不符合技能规范的必修项。", suggestion: "对该技能执行「检查」，按提示修复后重新提交。" })
    }
    // 演示：「客户信用评估」首次检测命中规范 + 安全问题
    if (item.kind === "skill" && item.id === "sk_credit") {
      issues.push({ key: item.key, cat: "spec", problem: "SKILL.md 的 description 缺少触发说明。", suggestion: "补充何时使用该技能。" })
      issues.push({ key: item.key, cat: "security", problem: "scripts/credit.py 中包含明文 AccessKey。", suggestion: "删除密钥，改为通过连接器授权获取凭据。" })
    }
  }
  return issues
}
