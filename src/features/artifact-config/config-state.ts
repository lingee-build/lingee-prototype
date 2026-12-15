import { create } from "zustand"
import { devStore } from "@/mock/dev-store"

export type ArtifactKind = "agent" | "skill" | "mcpapp"
export type ConfigTarget = { kind: ArtifactKind; id: string; name: string; projectId: string }
/** 窗口有了结果（取消 / 关闭，或已转去修复会话）时通知发起方。只有会话发起的动作会登记，卡片菜单等入口不传、行为不变 */
export type ArtifactConfigDone = (result: "cancelled" | "transfer") => void
export const useArtifactConfig = create<{
  completed: string[]
  pending?: ConfigTarget
  sessions: Record<string, ConfigTarget>
  onDone?: ArtifactConfigDone
}>(() => ({ completed: [], sessions: {} }))
const demoMissing: Record<ArtifactKind, string[]> = {
  skill: ["sk_purchase"], agent: ["supplier-access-review"], mcpapp: ["kdcloud_fin_expense_claim_card"],
}
export function configTarget(kind: ArtifactKind, id: string): ConfigTarget | undefined {
  if (kind === "skill") {
    const item = devStore.skills.find(x => x.id === id || x.name === id)
    return item && { kind, id: item.id, name: item.displayName, projectId: item.projectId }
  }
  if (kind === "agent") {
    const item = devStore.agents.find(x => x.id === id)
    return item && { kind, id: item.id, name: item.name, projectId: item.projectId }
  }
  const item = devStore.mcpApps.find(x => x.appCode === id)
  return item && { kind, id: item.appCode, name: item.appName, projectId: item.projectId }
}
export function configMissing(target: ConfigTarget) {
  if (useArtifactConfig.getState().completed.includes(`${target.kind}:${target.id}`)) return false
  // 业务组件目录没有 info.json（AC-15）：与「产物配置缺失」走同一个「产物待修复」界面
  if (target.kind === "mcpapp") return demoMissing[target.kind].includes(target.id) || !devStore.mcpApps.find(x => x.appCode === target.id)?.info
  return demoMissing[target.kind].includes(target.id)
}
/** 仅在测试/提交/导出操作前检查。浏览、编辑、删除和历史对话不受限制。 */
export function guardArtifactConfig(kind: ArtifactKind, id: string): boolean {
  const target = configTarget(kind, id)
  if (!target || !configMissing(target)) return false
  useArtifactConfig.setState({ pending: target })
  return true
}
/**
 * 会话发起的动作打开同一个「产物待修复」窗口，但要等用户在窗口里处理完（取消 / 关闭，或转去修复）再通知发起方。
 * 没有可通知的发起方（卡片菜单等入口走 guardArtifactConfig）时不登记，窗口行为与原来完全一致。
 */
export function openArtifactConfigAwaited(target: ConfigTarget, onDone: ArtifactConfigDone) {
  useArtifactConfig.setState({ pending: target, onDone })
}
/** 窗口有了结果时调用一次；只清掉登记的那个，避免关掉后误触发别的发起方 */
export function notifyArtifactConfigDone(result: "cancelled" | "transfer") {
  const done = useArtifactConfig.getState().onDone
  if (!done) return
  useArtifactConfig.setState({ onDone: undefined })
  done(result)
}
export function completeArtifactConfig(target: ConfigTarget) {
  const current = configTarget(target.kind, target.id)
  if (!current || current.projectId !== target.projectId) return false
  useArtifactConfig.setState(s => ({ completed: [...new Set([...s.completed, `${target.kind}:${target.id}`])] }))
  return true
}
export function completeFromCard(kind: string, config: Record<string, string>) {
  const type = kind === "kdskill" ? "skill" : kind === "ai-partner" ? "agent" : kind === "kdapp-artifact" ? "mcpapp" : undefined
  if (!type) return
  const target = configTarget(type, config.id || config.appCode || "")
  if (target) completeArtifactConfig(target)
}
