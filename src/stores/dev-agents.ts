import { create } from "zustand"
import { tSync } from "@/i18n"
import { SPACES, type DemoRole } from "@/features/dev-agent/catalog"

/**
 * 开发智能体的发布、审核、共享、安装与会话选择（演示用内存状态，刷新恢复初始数据，与 mock 资产库一致）。
 * 一个智能体只有一份源资产；个人 / 团队 / 租户各有独立的发布记录，分别记录生效版本与待审版本。
 */
const LAST_USED_KEY = "proto:dev-agent-last-used"
function loadLastUsed(): Record<string, number> {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(LAST_USED_KEY)
    return raw ? (JSON.parse(raw) as Record<string, number>) : {}
  } catch {
    return {}
  }
}
function saveLastUsed(value: Record<string, number>) {
  try {
    localStorage.setItem(LAST_USED_KEY, JSON.stringify(value))
  } catch {
    // 隐私模式等场景写不进去，只影响排序记忆
  }
}
export type PublishScope = "personal" | "team" | "tenant"
export interface PendingVersion {
  version: string
  state: "reviewing" | "rejected"
  reason?: string
  note?: string
  submitter: string
  submittedAt: string
  /** 提交时的版本快照：后续修改草稿不影响待审内容 */
  snapshot: { name: string; desc: string; devTools: string[] }
}
export interface PublishRecord {
  id: string
  agentId: string
  scope: PublishScope
  spaceId?: string
  activeVersion?: string
  pending?: PendingVersion
  /** 取消发布 / 移除共享 / Console 撤销 */
  revoked?: boolean
  /** 租户级：Console 设置的可见范围，"all" 或团队空间 id */
  visibility?: string
  updatedAt: string
}
export type RecordStatus = "pending" | "rejected" | "active" | "revoked"
export const recordStatus = (r: PublishRecord): RecordStatus =>
  r.pending?.state === "reviewing" ? "pending" : r.pending?.state === "rejected" ? "rejected" : r.revoked || !r.activeVersion ? "revoked" : "active"
export const RECORD_STATUS_LABEL: Record<RecordStatus, string> = { pending: "proto.devAgentUi.recordStatus.pending", rejected: "proto.devAgentUi.recordStatus.rejected", active: "proto.devAgentUi.recordStatus.active", revoked: "proto.devAgentUi.recordStatus.revoked" }
export const SCOPE_LABEL: Record<PublishScope, string> = { personal: "proto.devAgentUi.scope.personal", team: "proto.devAgentUi.scope.team", tenant: "proto.devAgentUi.scope.tenant" }

/** 发布记录：哪个版本发布到了哪个位置 */
export interface PublishLog {
  id: string
  agentId: string
  version: string
  scope: PublishScope
  spaceId?: string
  at: string
  by: string
  state: "published" | "reviewing" | "rejected" | "withdrawn" | "removed"
  reason?: string
}
export const LOG_STATE_LABEL: Record<PublishLog["state"], string> = { published: "proto.devAgentUi.logState.published", reviewing: "proto.devAgentUi.logState.reviewing", rejected: "proto.devAgentUi.logState.rejected", withdrawn: "proto.devAgentUi.logState.withdrawn", removed: "proto.devAgentUi.logState.removed" }

/** 空间发布申请：发布到具体空间，由该空间管理员审核；审核通过即加入空间。管理员本人发布到自己管理的空间直接加入 */
export interface SpaceRequest {
  id: string
  agentId: string
  spaceId: string
  version: string
  state: "reviewing" | "joined" | "rejected" | "removed"
  reason?: string
  note?: string
  submitter: string
  at: string
}
export const SPACE_STATE_LABEL: Record<SpaceRequest["state"], string> = { reviewing: "proto.devAgentUi.spaceState.reviewing", joined: "proto.devAgentUi.spaceState.joined", rejected: "proto.devAgentUi.spaceState.rejected", removed: "proto.devAgentUi.spaceState.removed" }

export interface Install {
  agentId: string
  version: string
  installedAt: string
}
export type AgentSource = "system" | "personal" | "team" | "installed" | "agentTeam"
export interface SessionAgent {
  agentId: string
  name: string
  version: string
  source: AgentSource
  spaceId: string
}

const now = () => new Date().toISOString()
const uid = () => Math.random().toString(36).slice(2, 10)
const snap = (name: string, desc: string, devTools: string[] = []) => ({ name, desc, devTools })

const seedRecords = (): PublishRecord[] => [
  { id: "t-cosmic-product", agentId: "cosmic-product", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-cosmic-app", agentId: "cosmic-app", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-cosmic-quality", agentId: "cosmic-quality", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-cosmic-api", agentId: "cosmic-api", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-app-deploy", agentId: "app-deploy", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-pur-rule-dev", agentId: "pur-rule-dev", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-voucher-plugin-dev", agentId: "voucher-plugin-dev", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-mobile-form-dev", agentId: "mobile-form-dev", scope: "tenant", activeVersion: "1.0.0", visibility: "all", updatedAt: "2026-11-21T08:00:00Z" },
  // 空间共享：发布到 Build 共享资源，检测通过即生效；不指定空间，由空间管理员按需添加
  { id: "s1", agentId: "pur-delivery-team", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-26T08:00:00Z" },
  { id: "s2", agentId: "erp-skill-expert", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-24T09:00:00Z" },
  { id: "s3", agentId: "erp-bill-check", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-18T08:00:00Z" },
  { id: "s4", agentId: "report-dev-expert", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-25T08:00:00Z" },
  { id: "s5", agentId: "team:erp-delivery", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-20T08:00:00Z" },
  { id: "s6", agentId: "team:scm-delivery", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-26T04:00:00Z" },
  { id: "s7", agentId: "team:data", scope: "team", activeVersion: "1.0.0", updatedAt: "2026-11-22T04:00:00Z" },
  // 租户级：Console 审核通过后租户全员可见
  { id: "r6", agentId: "code-dev-expert", scope: "tenant", activeVersion: "1.3.0", updatedAt: "2026-11-20T08:00:00Z" },
  { id: "r7", agentId: "api-doc-expert", scope: "tenant", activeVersion: "1.0.0", updatedAt: "2026-11-19T08:00:00Z" },
  { id: "t-team-cosmic", agentId: "team:cosmic-app", scope: "tenant", activeVersion: "1.0.0", updatedAt: "2026-11-21T08:00:00Z" },
  { id: "t-team-general", agentId: "team:general-app", scope: "tenant", activeVersion: "1.0.0", updatedAt: "2026-11-21T08:00:00Z" },
  {
    id: "r3", agentId: "auto-test-expert", scope: "tenant", updatedAt: "2026-11-23T10:00:00Z",
    pending: { version: "1.0.0", state: "rejected", reason: "依赖技能「测试数据生成」未发布，租户用户无法使用，请修复依赖后重新提交。", submitter: "张乐", submittedAt: "2026-11-23T08:00:00Z", snapshot: snap("自动化测试专家", "根据需求与代码生成自动化测试用例并执行。", ["file-rw", "script-exec", "test-run"]) },
  },
  {
    id: "r8", agentId: "data-migration-expert", scope: "tenant", updatedAt: "2026-11-25T09:00:00Z",
    pending: { version: "1.0.0", state: "reviewing", submitter: "钱工", submittedAt: "2026-11-25T09:00:00Z", snapshot: snap("数据迁移专家", "生成历史数据迁移脚本，并在沙箱内校验迁移结果。", ["script-exec", "file-rw", "test-run"]) },
  },
]

interface DevAgentState {
  role: DemoRole
  /** 当前开发空间："personal" 或团队空间 id */
  space: string
  records: PublishRecord[]
  installs: Install[]
  logs: PublishLog[]
  /** 已正式发布过的版本及对应草稿修订号 */
  versions: Record<string, Array<{ version: string; rev: number }>>
  /** 草稿修订号：每次保存草稿 +1 */
  draftRev: Record<string, number>
  /** 新建会话时选中的开发智能体（undefined = Build 默认智能体） */
  picked?: { agentId: string; source: AgentSource }
  sessionAgents: Record<string, SessionAgent>
  /** 开发智能体 / 团队的最后使用时间（毫秒），用它发起过会话才记录；按用户保存在本地 */
  lastUsed: Record<string, number>
  clearLastUsed: () => void
  /** 我添加的开发智能体团队 */
  addedTeams: string[]
  /** 从「我添加的」移除的个人 / 空间智能体（不影响发布记录与源资产） */
  hiddenAdded: string[]
  hideAdded: (id: string) => void
  unhideAdded: (id: string) => void
  addTeam: (id: string) => void
  removeTeam: (id: string) => void
  setRole: (role: DemoRole) => void
  setSpace: (space: string) => void
  pick: (picked?: DevAgentState["picked"]) => void
  bumpDraft: (agentId: string) => void
  /** 本次发布的版本号：草稿与最近版本一致则沿用，否则生成新版本 */
  nextVersion: (agentId: string) => string
  publish: (input: { agentId: string; scope: PublishScope; spaceId?: string; note?: string; submitter: string; snapshot: PendingVersion["snapshot"] }) => "active" | "pending"
  withdraw: (recordId: string) => void
  approve: (recordId: string, visibility?: string) => void
  reject: (recordId: string, reason: string) => void
  revoke: (recordId: string) => void
  install: (agentId: string) => void
  spaceLinks: Record<string, string[]>
  spaceRequests: SpaceRequest[]
  /** 发布到选定空间：生成新版本，已加入的空间直接用新版本；新选的空间生成审核申请（管理员自己的空间直接加入） */
  publishToSpaces: (input: { agentId: string; spaceIds: string[]; note?: string; submitter: string }) => { joined: string[]; reviewing: string[] }
  approveSpace: (requestId: string) => void
  rejectSpace: (requestId: string, reason: string) => void
  removeFromSpace: (spaceId: string, agentId: string) => void
  linkSpace: (spaceId: string, agentId: string) => void
  unlinkSpace: (spaceId: string, agentId: string) => void
  /** 管理员把已有的开发智能体 / 团队直接添加到空间 */
  shareDirect: (agentId: string, spaceId: string, version: string) => void
  uninstall: (agentId: string) => void
  bindSession: (sessionId: string, info: SessionAgent) => void
  reset: () => void
}

const seedRequests = (): SpaceRequest[] => [
    { id: "q1", agentId: "report-dev-expert", spaceId: "erp", version: "1.0.0", state: "reviewing", note: "支持凭证类报表取数", submitter: "赵工", at: "2026-11-25T08:00:00Z" },
    { id: "q2", agentId: "voucher-plugin-dev", spaceId: "erp", version: "1.0.0", state: "reviewing", note: "凭证插件生成后自动补单元测试", submitter: "钱工", at: "2026-11-26T03:00:00Z" },
    { id: "q3", agentId: "team:scm-delivery", spaceId: "erp", version: "1.0.0", state: "reviewing", note: "规则 → 插件 → 测试", submitter: "孙工", at: "2026-11-26T04:00:00Z" },
    { id: "q4", agentId: "erp-skill-expert", spaceId: "erp", version: "1.0.0", state: "joined", submitter: "张乐", at: "2026-11-24T09:00:00Z" },
    { id: "q5", agentId: "pur-delivery-team", spaceId: "erp", version: "1.0.0", state: "joined", submitter: "张乐", at: "2026-11-26T08:00:00Z" },
    { id: "q6", agentId: "pur-delivery-team", spaceId: "scm", version: "1.0.0", state: "rejected", reason: "成员「自动化测试专家」依赖未发布，请修复后重新提交", submitter: "张乐", at: "2026-11-26T09:00:00Z" },
  ]

const initial = () => ({
  // 原型只按空间管理员视角演示
  role: "teamAdmin" as DemoRole,
  space: "personal",
  records: seedRecords(),
  // 安装统一到个人固定目录，不区分空间；团队与智能体同一套安装记录
  installs: [
    { agentId: "code-dev-expert", version: "1.2.0", installedAt: "2026-11-10T08:00:00Z" },
    { agentId: "erp-bill-check", version: "1.0.0", installedAt: "2026-11-19T08:00:00Z" },
    { agentId: "team:erp-delivery", version: "1.0.0", installedAt: "2026-11-21T08:00:00Z" },
    { agentId: "team:general-app", version: "1.0.0", installedAt: "2026-11-22T08:00:00Z" },
  ],
  spaceRequests: seedRequests(),
  /** 空间管理员添加的关联：只代表向空间成员开放安装，云端仍是同一份资产 */
  spaceLinks: { erp: ["erp-skill-expert", "erp-bill-check", "team:erp-delivery", "pur-delivery-team"], appdev: ["team:data"] } as Record<string, string[]>,
  logs: [
    ...seedRequests().map((q): PublishLog => ({ id: `${q.id}-l`, agentId: q.agentId, version: q.version, scope: "team", spaceId: q.spaceId, at: q.at, by: q.submitter, state: q.state === "joined" ? "published" : q.state === "reviewing" ? "reviewing" : q.state === "rejected" ? "rejected" : "removed", reason: q.reason })),
    ...seedRecords().filter((r) => r.scope !== "team").flatMap((r): PublishLog[] => [
    ...(r.activeVersion ? [{ id: `${r.id}-a`, agentId: r.agentId, version: r.activeVersion, scope: r.scope, spaceId: r.spaceId, at: r.updatedAt, by: "张乐", state: "published" as const }] : []),
    ...(r.pending ? [{ id: `${r.id}-p`, agentId: r.agentId, version: r.pending.version, scope: r.scope, spaceId: r.spaceId, at: r.pending.submittedAt, by: r.pending.submitter, state: r.pending.state === "rejected" ? "rejected" as const : "reviewing" as const }] : []),
  ])],
  versions: { "pur-delivery-team": [{ version: "1.0.0", rev: 0 }], "erp-skill-expert": [{ version: "1.0.0", rev: 0 }] } as Record<string, Array<{ version: string; rev: number }>>,
  draftRev: {} as Record<string, number>,
  picked: undefined,
  sessionAgents: {} as Record<string, SessionAgent>,
  lastUsed: loadLastUsed(),
  addedTeams: [] as string[],
  hiddenAdded: [] as string[],
})

export const isMember = (role: DemoRole, spaceId: string) => !!SPACES.find((x) => x.id === spaceId)?.members.includes(role)
export const isAdmin = (role: DemoRole, spaceId: string) => !!SPACES.find((x) => x.id === spaceId)?.admins.includes(role)
export const memberSpaces = (role: DemoRole) => SPACES.filter((x) => x.members.includes(role))
const bump = (v: string) => {
  const [major = 1, minor = 0] = v.split(".").map(Number)
  return `${major}.${minor + 1}.0`
}

export const useDevAgents = create<DevAgentState>()((set, get) => {
  /** 审核结果回写到该范围最近一条待审记录 */
  const markLog = (recordId: string, state: PublishLog["state"]) => {
    const r = get().records.find((x) => x.id === recordId)
    if (!r?.pending) return
    const hit = get().logs.find((l) => l.agentId === r.agentId && l.scope === r.scope && l.spaceId === r.spaceId && l.version === r.pending!.version && l.state === "reviewing")
    if (hit) set((s) => ({ logs: s.logs.map((l) => (l === hit ? { ...l, state } : l)) }))
  }
  const patch = (id: string, fn: (r: PublishRecord) => PublishRecord) =>
    set((s) => ({ records: s.records.map((r) => (r.id === id ? { ...fn(r), updatedAt: now() } : r)) }))
  return {
    ...initial(),
    setRole: (role) => set((s) => ({ role, space: s.space !== "personal" && !isMember(role, s.space) ? "personal" : s.space, picked: undefined })),
    setSpace: (space) => set({ space, picked: undefined }),
    pick: (picked) => set({ picked }),
    bumpDraft: (agentId) => set((s) => ({ draftRev: { ...s.draftRev, [agentId]: (s.draftRev[agentId] ?? 0) + 1 } })),
    nextVersion(agentId) {
      const list = get().versions[agentId] ?? []
      const last = list[list.length - 1]
      const rev = get().draftRev[agentId] ?? 0
      if (!last) return "1.0.0"
      return last.rev === rev ? last.version : bump(last.version)
    },
    publish(input) {
      const s = get()
      const version = s.nextVersion(input.agentId)
      const list = s.versions[input.agentId] ?? []
      const versions = list.some((x) => x.version === version) ? s.versions : { ...s.versions, [input.agentId]: [...list, { version, rev: s.draftRev[input.agentId] ?? 0 }] }
      const direct = input.scope !== "tenant"
      const existing = s.records.find((r) => r.agentId === input.agentId && r.scope === input.scope && r.spaceId === input.spaceId)
      const pending: PendingVersion | undefined = direct ? undefined : { version, state: "reviewing", note: input.note, submitter: input.submitter, submittedAt: now(), snapshot: input.snapshot }
      const next: PublishRecord = {
        ...(existing ?? { id: uid(), agentId: input.agentId, scope: input.scope, spaceId: input.spaceId }),
        ...(direct ? { activeVersion: version, revoked: false } : {}),
        // 未生效过（或已取消）的记录在待审期间不可用
        ...(!direct && existing?.revoked ? { activeVersion: undefined, revoked: false } : {}),
        pending,
        updatedAt: now(),
      }
      const log: PublishLog = { id: uid(), agentId: input.agentId, version, scope: input.scope, spaceId: input.spaceId, at: now(), by: input.submitter, state: direct ? "published" : "reviewing" }
      set({ versions, logs: [log, ...s.logs], records: existing ? s.records.map((r) => (r.id === existing.id ? next : r)) : [...s.records, next] })
      return direct ? "active" : "pending"
    },
    withdraw: (id) => {
      markLog(id, "withdrawn")
      set((s) => ({ records: s.records.flatMap((r) => (r.id !== id ? [r] : r.activeVersion && !r.revoked ? [{ ...r, pending: undefined, updatedAt: now() }] : [])) }))
    },
    approve: (id, visibility) => { markLog(id, "published"); patch(id, (r) => ({ ...r, activeVersion: r.pending?.version, pending: undefined, revoked: false, visibility: r.scope === "tenant" ? visibility ?? "all" : r.visibility })) },
    reject: (id, reason) => { markLog(id, "rejected"); patch(id, (r) => (r.pending ? { ...r, pending: { ...r.pending, state: "rejected", reason } } : r)) },
    revoke: (id) => patch(id, (r) => ({ ...r, revoked: true, pending: undefined })),
    shareDirect: (agentId, spaceId, version) =>
      set((s) => {
        const ex = s.records.find((r) => r.agentId === agentId && r.scope === "team" && r.spaceId === spaceId)
        const rec: PublishRecord = { ...(ex ?? { id: uid(), agentId, scope: "team", spaceId }), activeVersion: version, revoked: false, pending: undefined, updatedAt: now() }
        const log: PublishLog = { id: uid(), agentId, version, scope: "team", spaceId, at: now(), by: "张乐", state: "published" }
        return { logs: [log, ...s.logs], records: ex ? s.records.map((r) => (r === ex ? rec : r)) : [...s.records, rec] }
      }),
    install(agentId) {
      const version = liveVersion(get().records, agentId)
      if (!version) return
      set((s) => ({ installs: [...s.installs.filter((x) => x.agentId !== agentId), { agentId, version, installedAt: now() }] }))
    },
    publishToSpaces(input) {
      const s = get()
      const version = s.nextVersion(input.agentId)
      const list = s.versions[input.agentId] ?? []
      const versions = list.some((x) => x.version === version) ? s.versions : { ...s.versions, [input.agentId]: [...list, { version, rev: s.draftRev[input.agentId] ?? 0 }] }
      // 一条版本线：空间共享记录只有一个最新生效版本，已加入的空间直接使用
      const ex = s.records.find((r) => r.agentId === input.agentId && r.scope === "team")
      const rec: PublishRecord = { ...(ex ?? { id: uid(), agentId: input.agentId, scope: "team" }), activeVersion: version, revoked: false, pending: undefined, updatedAt: now() }
      const records = ex ? s.records.map((r) => (r === ex ? rec : r)) : [...s.records, rec]
      const joined: string[] = [], reviewing: string[] = []
      let reqs = s.spaceRequests.map((q) => (q.agentId === input.agentId && q.state === "reviewing" ? { ...q, version, at: now() } : q)) // 审核中的替换为最新版本
      let links = s.spaceLinks
      const logs: PublishLog[] = []
      for (const spaceId of input.spaceIds) {
        const direct = isAdmin(s.role, spaceId)
        reqs = [{ id: uid(), agentId: input.agentId, spaceId, version, state: direct ? "joined" : "reviewing", note: input.note, submitter: input.submitter, at: now() }, ...reqs.filter((q) => !(q.agentId === input.agentId && q.spaceId === spaceId))]
        if (direct) { links = { ...links, [spaceId]: [...new Set([...(links[spaceId] ?? []), input.agentId])] }; joined.push(spaceId) } else reviewing.push(spaceId)
        logs.push({ id: uid(), agentId: input.agentId, version, scope: "team", spaceId, at: now(), by: input.submitter, state: direct ? "published" : "reviewing" })
      }
      set({ versions, records, spaceRequests: reqs, spaceLinks: links, logs: [...logs, ...s.logs] })
      return { joined, reviewing }
    },
    approveSpace: (id) => set((s) => {
      const q = s.spaceRequests.find((x) => x.id === id)
      if (!q) return {}
      return {
        spaceRequests: s.spaceRequests.map((x) => (x.id === id ? { ...x, state: "joined" as const, at: now() } : x)),
        spaceLinks: { ...s.spaceLinks, [q.spaceId]: [...new Set([...(s.spaceLinks[q.spaceId] ?? []), q.agentId])] },
        logs: s.logs.map((l) => (l.agentId === q.agentId && l.spaceId === q.spaceId && l.state === "reviewing" ? { ...l, state: "published" as const } : l)),
      }
    }),
    rejectSpace: (id, reason) => set((s) => {
      const q = s.spaceRequests.find((x) => x.id === id)
      if (!q) return {}
      return {
        spaceRequests: s.spaceRequests.map((x) => (x.id === id ? { ...x, state: "rejected" as const, reason, at: now() } : x)),
        logs: s.logs.map((l) => (l.agentId === q.agentId && l.spaceId === q.spaceId && l.state === "reviewing" ? { ...l, state: "rejected" as const, reason } : l)),
      }
    }),
    removeFromSpace: (spaceId, agentId) => set((s) => ({
      spaceLinks: { ...s.spaceLinks, [spaceId]: (s.spaceLinks[spaceId] ?? []).filter((x) => x !== agentId) },
      spaceRequests: s.spaceRequests.map((q) => (q.agentId === agentId && q.spaceId === spaceId && q.state === "joined" ? { ...q, state: "removed" as const, at: now() } : q)),
      logs: s.logs.map((l) => (l.agentId === agentId && l.spaceId === spaceId && l.state === "published" ? { ...l, state: "removed" as const } : l)),
    })),
    linkSpace: (spaceId, agentId) => set((s) => ({ spaceLinks: { ...s.spaceLinks, [spaceId]: [...new Set([...(s.spaceLinks[spaceId] ?? []), agentId])] } })),
    unlinkSpace: (spaceId, agentId) => set((s) => ({ spaceLinks: { ...s.spaceLinks, [spaceId]: (s.spaceLinks[spaceId] ?? []).filter((x) => x !== agentId) } })),
    uninstall: (agentId) => set((s) => ({ installs: s.installs.filter((x) => x.agentId !== agentId), picked: s.picked?.agentId === agentId ? undefined : s.picked })),
    clearLastUsed: () => { saveLastUsed({}); set({ lastUsed: {} }) },
    bindSession: (sessionId, info) => set((s) => {
      // 用某个开发智能体 / 团队发起会话 = 用过一次，记录时间供「+ → 开发智能体」排序
      const lastUsed = { ...s.lastUsed, [info.agentId]: Date.now() }
      saveLastUsed(lastUsed)
      return { sessionAgents: { ...s.sessionAgents, [sessionId]: info }, lastUsed }
    }),
    addTeam: (id) => get().install(id),
    removeTeam: (id) => get().uninstall(id),
    hideAdded: (id) => set((s) => ({ hiddenAdded: [...new Set([...s.hiddenAdded, id])], picked: s.picked?.agentId === id ? undefined : s.picked })),
    unhideAdded: (id) => set((s) => ({ hiddenAdded: s.hiddenAdded.filter((x) => x !== id) })),
    reset: () => set(initial()),
  }
})

/** 租户发布记录对当前角色是否可见（Console 设置的可见范围） */
export const tenantVisible = (r: PublishRecord, role: DemoRole) => !r.visibility || r.visibility === "all" || isMember(role, r.visibility)

export interface AvailableAgent {
  agentId: string
  source: Exclude<AgentSource, "system" | "agentTeam">
  version: string
}
/**
 * 当前角色、当前开发空间下可开启新会话的开发智能体。
 * 同一智能体多来源可用时只出现一次：当前团队空间的共享版本 > 个人版本 > 安装版本。
 */
/** 云端当前生效版本（空间共享或租户级，取较新的） */
export function liveVersion(records: PublishRecord[], agentId: string) {
  const vs = records.filter((r) => r.agentId === agentId && r.scope !== "personal" && r.activeVersion && !r.revoked).map((r) => r.activeVersion!)
  return vs.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0]
}
/**
 * 可在新任务中选用的开发智能体（不含团队）：我创建的（开发完成即可用）+ 我安装的（按本地版本运行）。
 * 不再按空间计算可用范围。
 */
export function availableAgents(s: Pick<DevAgentState, "records" | "installs">, mine: Set<string>): AvailableAgent[] {
  const out = new Map<string, AvailableAgent>()
  for (const id of mine) out.set(id, { agentId: id, source: "personal", version: liveVersion(s.records, id) ?? tSync("proto.devAgentUi.version.draft") })
  for (const i of s.installs) if (!i.agentId.startsWith("team:") && !out.has(i.agentId) && liveVersion(s.records, i.agentId)) out.set(i.agentId, { agentId: i.agentId, source: "installed", version: i.version })
  return [...out.values()]
}
/** 「更多」：云端已生效、我可安装但还没安装的——租户级全员可装；空间共享需所在空间的管理员已添加 */
export function installable(s: Pick<DevAgentState, "records" | "installs" | "spaceLinks" | "role">, exclude: Set<string>) {
  const linked = new Set(memberSpaces(s.role).flatMap((x) => s.spaceLinks[x.id] ?? []))
  return [...new Set(s.records.filter((r) => r.activeVersion && !r.revoked && (r.scope === "tenant" || (r.scope === "team" && linked.has(r.agentId)))).map((r) => r.agentId))]
    .filter((id) => !exclude.has(id) && !s.installs.some((i) => i.agentId === id))
}
export const SOURCE_LABEL: Record<AgentSource, string> = {
  system: "proto.agentSource.system",
  personal: "proto.agentSource.personal",
  team: "proto.agentSource.team",
  installed: "proto.agentSource.installed",
  agentTeam: "proto.agentSource.agentTeam",
}

/** 发布范围只升不并存：租户级包含空间共享，同一资产只有一条版本线 */
export function currentScope(records: PublishRecord[], agentId: string): "team" | "tenant" | undefined {
  const live = (r: PublishRecord) => r.agentId === agentId && !!r.activeVersion && !r.revoked
  if (records.some((r) => live(r) && r.scope === "tenant")) return "tenant"
  if (records.some((r) => live(r) && r.scope === "team")) return "team"
}
