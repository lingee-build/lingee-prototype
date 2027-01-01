import { create } from "zustand"
import type { Agent, McpApp, Skill, StandardOrigin } from "@/mock/fixtures/dev"
import { skillReadiness } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { tSync } from "@/i18n"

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
  /** 平台内置技能：不提交，运行时直接可用 */
  builtin?: boolean
  /** 智能体根节点的头像（会话确认卡树渲染用） */
  avatar?: string
}

export const ROLE_LABEL: Record<ItemRole, string> = {
  submit: "proto.agentBundle.role.submit",
  cloud: "proto.agentBundle.role.cloud",
  blocked: "proto.agentBundle.role.blocked",
}
export const KIND_LABEL: Record<ItemKind, string> = { agent: "proto.agentBundle.kind.agent", skill: "proto.agentBundle.kind.skill", component: "proto.agentBundle.kind.component" }

const componentRole = (app: McpApp | undefined, ref: string): Pick<BundleItem, "role" | "note" | "fix" | "needsBuild"> => {
  if (!app) return { role: "blocked", note: tSync("proto.agentBundle.note.componentMissing", { ref }), fix: "remove" }
  // 租户已发布、本地没有工程：云端引用
  if (app.mcpStatus === "PUBLISHED" && app.packageKind === "dist" && app.buildStatus !== "success") return { role: "cloud" }
  if (app.buildStatus !== "success") return { role: "submit", needsBuild: true }
  if (!app.tested) return { role: "blocked", note: tSync("proto.agentBundle.note.notTested"), fix: "build" }
  return { role: "submit" }
}
/**
 * 审核中的下级：
 * - 在其他智能体的待审审核单中 → 不能再随本智能体提交（提交前直接报错）
 * - 在独立审核单中（或本智能体自己的旧单）→ 随本次提交，覆盖原审核单
 */
function reviewingRole(key: string, name: string, kind: ItemKind, self: string): Pick<BundleItem, "role" | "note" | "owner" | "overrides"> {
  const owner = pendingBundleOf(key)
  if (owner && owner.agentId !== self) return { role: "blocked", owner: owner.agentName, note: tSync("proto.agentBundle.note.inOtherBundle", { name, kind: tSync(KIND_LABEL[kind]), owner: owner.agentName }) }
  return { role: "submit", overrides: true }
}

/** 资源当前所在的待审智能体审核单（随智能体一起提交、仍在审核中） */
export const pendingBundleOf = (key: string) =>
  useBundles.getState().records.find((r) => r.status === "pending" && r.members.some((m) => m.key === key))

/** 解析一个智能体的一并提交清单：智能体 → 技能 → 业务组件，业务组件按 appCode 去重 */
export function resolveBundle(agent: Agent, skills: Skill[], apps: McpApp[]): BundleItem[] {
  const items: BundleItem[] = [{ key: `agent:${agent.id}`, kind: "agent", id: agent.id, name: agent.name, role: "submit", projectId: agent.projectId, avatar: agent.avatar }]
  const components = new Map<string, BundleItem>()
  for (const ref of agent.skills) {
    const skill = skills.find((x) => x.name === ref.skillName)
    let role: ItemRole
    let note: string | undefined
    if (ref.builtin || ref.source === "marketplace") role = "cloud"
    else if (!skill) {
      role = "blocked"
      note = tSync("proto.agentBundle.note.skillMissing")
    } else role = "submit"
    const key = `skill:${ref.skillName}`
    const rv = skill && skillReadiness(skill) === "reviewing" ? reviewingRole(key, ref.name, "skill", agent.id) : undefined
    items.push({ key, kind: "skill", id: skill?.id ?? ref.skillName, name: ref.name, role, note, changed: !!skill && skillReadiness(skill) !== "ready", builtin: ref.builtin, fix: role === "blocked" ? "remove" : undefined, projectId: skill?.projectId ?? agent.projectId, ...rv })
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
  /** 标品二开：来源标品血缘，随整包带给 Console（寻源统计、整包审核用） */
  origin?: StandardOrigin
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
export const SCAN_LABEL: Record<ScanCat, string> = { spec: "proto.agentBundle.scan.spec", security: "proto.agentBundle.scan.security", tool: "proto.agentBundle.scan.tool", info: "proto.agentBundle.scan.info" }
export const scanCats = (kind: ItemKind): ScanCat[] => (kind === "agent" ? ["spec", "security"] : kind === "skill" ? ["spec", "security", "tool"] : ["info", "security"])
export const SCAN_ITEM: Record<ItemKind, Partial<Record<ScanCat, string>>> = {
  agent: { spec: "proto.agentBundle.scanItem.agentSpec", security: "proto.agentBundle.scanItem.secret" },
  skill: { spec: "proto.agentBundle.scanItem.skillSpec", security: "proto.agentBundle.scanItem.secret", tool: "proto.agentBundle.scanItem.tool" },
  component: { info: "proto.agentBundle.scanItem.info", security: "proto.agentBundle.scanItem.componentSecret" },
}

/** 演示检测结果（只检测技能）；修复后再提交视为通过 */
export function runBundleScan(items: BundleItem[], skills: Skill[], fixed: boolean): ScanIssue[] {
  if (fixed) return []
  const issues: ScanIssue[] = []
  for (const item of items) {
    if (item.kind === "skill" && skills.find((x) => x.id === item.id)?.inspect === "fail") {
      issues.push({ key: item.key, cat: "spec", problem: tSync("proto.agentBundle.issue.skillFailed.problem"), suggestion: tSync("proto.agentBundle.issue.skillFailed.suggestion") })
    }
    // 演示：「客户信用评估」首次检测命中规范 + 安全问题
    if (item.kind === "skill" && item.id === "sk_credit") {
      issues.push({ key: item.key, cat: "spec", problem: tSync("proto.agentBundle.issue.specTrigger.problem"), suggestion: tSync("proto.agentBundle.issue.specTrigger.suggestion") })
      issues.push({ key: item.key, cat: "security", problem: tSync("proto.agentBundle.issue.secret.problem"), suggestion: tSync("proto.agentBundle.issue.secret.suggestion") })
    }
  }
  return issues
}
