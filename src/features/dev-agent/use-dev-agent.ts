import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { tSync } from "@/i18n"
import { agentService } from "@/services"
import { devStore } from "@/mock/dev-store"
import type { Agent } from "@/mock/fixtures/dev"
import { useSync } from "@/stores/sync"
import { availableAgents, memberSpaces, recordStatus, useDevAgents, type AgentSource, type AvailableAgent, type PublishRecord } from "@/stores/dev-agents"
import { DEV_TEAMS, EXTERNAL_AGENTS, SYSTEM_AGENTS } from "./catalog"

export interface AgentInfo {
  id: string
  name: string
  desc: string
  avatar: string
  owner: string
  devTools: string[]
  mine: boolean
}

const infoOf = (agents: Agent[], id: string): AgentInfo | undefined => {
  const own = agents.find((x) => x.id === id)
  if (own) return { id, name: own.name, desc: own.desc, avatar: own.avatar, owner: tSync("proto.devAgentUi.owner.me"), devTools: own.devTools ?? [], mine: true }
  const ext = EXTERNAL_AGENTS.find((x) => x.id === id)
  return ext && { id, name: ext.name, desc: ext.desc, avatar: ext.avatar, owner: ext.owner, devTools: ext.devTools, mine: false }
}

/** 统一查询智能体基础信息：本人资产来自 mock 资产库，其余来自演示目录 */
export function useAgentLookup() {
  const { data = [] } = useQuery({ queryKey: ["agents"], queryFn: agentService.list, staleTime: 0 })
  const mine = new Set(data.filter((x) => x.purpose === "dev").map((x) => x.id))
  return { lookup: (id: string) => infoOf(data, id), mine, agents: data }
}

/** 同步读取（供会话控制器等非组件代码使用） */
export const lookupAgentSync = (id: string) => SYSTEM_AGENTS.find((x) => x.id === id) ?? infoOf(devStore.agents, id) ?? DEV_TEAMS.find((t) => t.id === id)
export const mineSync = () => new Set(devStore.agents.filter((x) => x.purpose === "dev").map((x) => x.id))

/** 开发智能体卡片上的汇总状态：有待审显示待审核，其次驳回，其次已生效，都没有为已保存 */
export function devTileStatus(records: PublishRecord[], agentId: string): "saved" | "submitted" | "published" | "rejected" {
  const list = records.filter((r) => r.agentId === agentId).map(recordStatus)
  if (list.includes("pending")) return "submitted"
  if (list.includes("rejected")) return "rejected"
  if (list.includes("active")) return "published"
  return "saved"
}

/** 进入 Build 新会话，并预选开发智能体（可同时切换开发空间） */
export function useStartDevSession() {
  const navigate = useNavigate()
  return (agentId?: string, source?: AgentSource, space?: string) => {
    const store = useDevAgents.getState()
    if (space !== undefined) store.setSpace(space)
    store.pick(agentId && source ? { agentId, source } : undefined)
    const projectId = useSync.getState().projects[0]?.id
    navigate(projectId ? `/p/${projectId}/session` : "/")
  }
}

/** 开启新会话前再次校验：撤销 / 失去授权 / 切换空间后不能再用 */
export function resolvePicked() {
  const s = useDevAgents.getState()
  if (!s.picked) return { ok: true as const }
  if (s.picked.source === "system") return { ok: true as const, hit: { agentId: s.picked.agentId, source: "system" as AgentSource, version: tSync("proto.devAgentUi.version.builtin") } }
  if (s.picked.source === "agentTeam")
    return addedTeamIds(s, devStore.agents).includes(s.picked.agentId) ? { ok: true as const, hit: { agentId: s.picked.agentId, source: "agentTeam" as AgentSource, version: s.installs.find((i) => i.agentId === s.picked!.agentId)?.version ?? tSync("proto.devAgentUi.version.draft") } } : { ok: false as const }
  const hit = availableAgents(s, mineSync()).find((x) => x.agentId === s.picked!.agentId)
  return hit ? { ok: true as const, hit } : { ok: false as const }
}

export type AddedAgent = AvailableAgent & { spaceId: string }
/** 「我添加的」开发智能体：我创建的 + 我安装的 */
export function addedAgents(s: Parameters<typeof availableAgents>[0] & { hiddenAdded?: string[] }, mine: Set<string>): AddedAgent[] {
  return availableAgents(s, mine).map((a) => ({ ...a, spaceId: "personal" })).filter((a) => a.source === "installed" || !s.hiddenAdded?.includes(a.agentId))
}
export interface TeamInfo {
  id: string
  name: string
  desc: string
  badge: string
  members: string[]
  tags: string[]
  captain?: string
  mine: boolean
}
/** 全部开发智能体团队：我创建的（开发资产中的团队）+ 他人发布的（演示目录） */
export function teamsOf(agents: Agent[]): TeamInfo[] {
  const own = agents.filter((a) => a.purpose === "devTeam" && a.team).map((a) => ({
    id: a.id, name: a.name, desc: a.desc, badge: tSync("proto.devAgentUi.owner.mine"), members: a.team!.steps.map((x) => x.agentId), tags: [tSync("proto.devAgentUi.team.pipeline"), tSync("proto.devAgentUi.team.stageCount", { count: a.team!.steps.length })], captain: a.team!.captain, mine: true,
  }))
  return [...own, ...DEV_TEAMS.map((t) => ({ ...t, badge: t.badge ?? tSync("proto.devAgentUi.team.badgeEnterprise"), mine: false }))]
}
/** 我添加的团队：我创建的（开发完成即可用）+ 我安装的 */
export function addedTeamIds(s: { records: PublishRecord[]; installs: Array<{ agentId: string }>; hiddenAdded: string[] }, agents: Agent[]) {
  const own = agents.filter((a) => a.purpose === "devTeam" && !s.hiddenAdded.includes(a.id)).map((a) => a.id)
  return [...own, ...s.installs.filter((i) => i.agentId.startsWith("team:") || agents.some((a) => a.id === i.agentId && a.purpose === "devTeam")).map((i) => i.agentId).filter((id) => !own.includes(id))]
}

/** 资产状态：草稿（从未发布）/ 已发布 / 有更新（发布后草稿又改过） */
export type AssetStatus = "draft" | "published" | "updated"
export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = { draft: "proto.devAgentUi.assetStatus.draft", published: "proto.devAgentUi.assetStatus.published", updated: "proto.devAgentUi.assetStatus.updated" }
export function assetStatus(s: { records: PublishRecord[]; versions: Record<string, Array<{ version: string; rev: number }>>; draftRev: Record<string, number> }, id: string): AssetStatus {
  const live = s.records.some((r) => r.agentId === id && r.scope !== "personal" && r.activeVersion && !r.revoked)
  if (!live) return "draft"
  const vs = s.versions[id] ?? []
  const last = vs[vs.length - 1]
  return last && last.rev !== (s.draftRev[id] ?? 0) ? "updated" : "published"
}
/** 开发智能体 / 团队状态：未提交 / 审核中 / 空间发布 / 租户发布 / 已驳回 */
export type DevLifecycle = "unsubmitted" | "reviewing" | "space" | "tenant" | "rejected"
export const DEV_LIFECYCLE_LABEL: Record<DevLifecycle, string> = { unsubmitted: "proto.devAgentUi.lifecycle.unsubmitted", reviewing: "proto.devAgentUi.lifecycle.reviewing", space: "proto.devAgentUi.lifecycle.space", tenant: "proto.devAgentUi.lifecycle.tenant", rejected: "proto.devAgentUi.lifecycle.rejected" }
export const DEV_LIFECYCLE_TAG = { unsubmitted: "normal", reviewing: "warning", space: "primary", tenant: "success", rejected: "error" } as const
/** 优先级：审核中 > 已驳回 > 租户发布 > 空间发布 > 未提交 */
export function devLifecycle(records: PublishRecord[], id: string): DevLifecycle {
  const list = records.filter((r) => r.agentId === id && r.scope !== "personal")
  const live = (r: PublishRecord) => !!r.activeVersion && !r.revoked
  if (list.some((r) => r.pending?.state === "reviewing")) return "reviewing"
  if (list.some((r) => r.pending?.state === "rejected")) return "rejected"
  if (list.some((r) => r.scope === "tenant" && live(r))) return "tenant"
  if (list.some((r) => r.scope === "team" && live(r))) return "space"
  return "unsubmitted"
}
/** 展示用版本号：云端生效版本 > 待审版本 > 首个版本 1.0.0 */
export function devVersion(records: PublishRecord[], id: string) {
  const list = records.filter((r) => r.agentId === id && r.scope !== "personal")
  const live = list.filter((r) => r.activeVersion && !r.revoked).map((r) => r.activeVersion!).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0]
  return live ?? list.find((r) => r.pending)?.pending?.version ?? "1.0.0"
}
/** 租户级发布范围的状态：待审核 / 已驳回（已生效不单独提示） */
export function tenantFlag(records: PublishRecord[], id: string): "pending" | "rejected" | undefined {
  const r = records.find((x) => x.agentId === id && x.scope === "tenant")
  return r?.pending?.state === "reviewing" ? "pending" : r?.pending?.state === "rejected" ? "rejected" : undefined
}
