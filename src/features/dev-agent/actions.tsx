import { useQueryClient } from "@tanstack/react-query"
import { ConfirmDialog, showToast, useDialog } from "@/ui"
import { agentService } from "@/services"
import type { Agent } from "@/mock/fixtures/dev"
import { AgentDetailDialog } from "@/features/agent-config/AgentDetailDialog"
import { availableAgents, useDevAgents, type PublishScope } from "@/stores/dev-agents"
import { PublishRecordsDialog } from "./DevAgentTabs"
import { DevPublishDialog } from "./DevPublishDialog"
import { useNavigate } from "react-router"
import { exportArtifactPackage } from "@/features/artifact-config/package-export"
import { DevDebugDialog } from "./DevDebugDialog"
import { TeamDebugDialog, TeamDetailDialog } from "./TeamDialogs"
import { mineSync, useStartDevSession } from "./use-dev-agent"
import { devStore } from "@/mock/dev-store"
import { useEditSession } from "@/features/dev-page/use-edit-session"

/** 开发智能体操作：详情 / 发布 / 调试 / 使用 / 切换用途。均读取最新草稿，避免使用卡片上的旧数据 */
export function useDevAgentActions(onChanged?: () => void) {
  const dialog = useDialog()
  const client = useQueryClient()
  const startDevSession = useStartDevSession()
  const editSession = useEditSession()
  const navigate = useNavigate()
  const changed = () => {
    void client.invalidateQueries({ queryKey: ["agents"] })
    onChanged?.()
  }
  const fresh = (id: string) => agentService.get(id)
  const actions = {
    changed,
    /** 编辑开发智能体 / 团队：进入编辑会话，右侧配置只读，只能通过对话修改 */
    edit(agent: Agent) {
      dialog.close()
      void editSession({ title: `编辑 · ${agent.name}`, draft: `/ai-partner-creator 编辑【${agent.name}】：`, projectId: agent.projectId, target: { agent: agent.id } })
    },
    async openDetail(id: string, tab?: string) {
      const agent = await fresh(id)
      if (!agent) return
      if (agent.purpose === "devTeam") return dialog.show(() => <TeamDetailDialog agent={agent} initialTab={tab} onChanged={changed} />)
      dialog.show(() => <AgentDetailDialog agent={agent} initialTab={tab} onChanged={changed} />)
    },
    async publish(id: string, scope?: PublishScope, space?: string) {
      const agent = await fresh(id)
      if (!agent) return
      dialog.show(
        () => <DevPublishDialog agent={agent} initialScope={scope} initialSpace={space} onDone={changed} onFix={() => actions.edit(agent)} />,
        undefined,
        { closeOnOverlayClick: false },
      )
    },
    /** 评测：开发智能体进评测页，团队打开详情的评测页签 */
    evaluate(agent: Agent) {
      if (agent.purpose === "devTeam") return void actions.openDetail(agent.id, "eval")
      dialog.close()
      navigate(`/dev/agent/${encodeURIComponent(agent.id)}/evaluation`, { state: { evaluationOnboarding: true } })
    },
    /** 打开文件：直接在访达中打开智能体 / 团队的本地目录。本地开发服务器会真实打开演示目录，静态部署时退回提示 */
    openFiles(agent: Agent) {
      fetch(`/__open-local?id=${encodeURIComponent(agent.id)}`)
        .then((r) => { if (!r.ok) throw new Error() })
        .catch(() => window.alert(`在访达中打开：~/Lingee/workspace/agents/${agent.id}`))
    },
    records(agent: Agent) {
      dialog.show(() => <PublishRecordsDialog agent={agent} />)
    },
    exportPkg(agent: Agent) {
      void exportArtifactPackage("agent", agent.id)
    },
    /** 卸载：移除源资产；审核中不可卸载，已发布的范围一并下架 */
    uninstall(agent: Agent) {
      const s = useDevAgents.getState()
      const label = agent.purpose === "devTeam" ? "开发智能体团队" : "开发智能体"
      if (s.records.some((r) => r.agentId === agent.id && r.pending?.state === "reviewing")) return void showToast({ variant: "warning", title: "审核中，暂不可卸载" })
      const live = s.records.some((r) => r.agentId === agent.id && r.scope !== "personal" && r.activeVersion && !r.revoked)
      dialog.show(() => (
        <ConfirmDialog
          variant="danger"
          title={`卸载${label}「${agent.name}」？`}
          description={live ? "该资产已发布，卸载后将从空间 / 租户下架，已安装的用户不能再开启新会话。此操作不可恢复。" : "卸载后将删除该资产及其配置，此操作不可恢复。"}
          confirmText="卸载"
          cancelText="取消"
          onConfirm={() => {
            s.records.filter((r) => r.agentId === agent.id).forEach((r) => s.revoke(r.id))
            s.uninstall(agent.id)
            void agentService.remove(agent.id).then(() => {
              dialog.close()
              changed()
              showToast({ variant: "success", title: "已卸载" })
            })
          }}
        />
      ))
    },
    async debug(id: string) {
      const agent = await fresh(id)
      if (agent) dialog.show(() => (agent.purpose === "devTeam" ? <TeamDebugDialog agent={agent} /> : <DevDebugDialog agent={agent} />), undefined, { closeOnOverlayClick: false })
    },
    /** 以个人发布版本开启 Build 新会话 */
    use(id: string) {
      const s = useDevAgents.getState()
      const isTeam = devStore.agents.find((a) => a.id === id)?.purpose === "devTeam"
      const hit = isTeam ? { source: "agentTeam" as const } : availableAgents(s, mineSync()).find((x) => x.agentId === id)
      if (!hit) return void showToast({ variant: "warning", title: "当前不可用" })
      dialog.close()
      startDevSession(id, hit.source, "personal")
    },
    canSwitchPurpose(agent: Agent) {
      const s = useDevAgents.getState()
      return !agent.backendStatus && !agent.changelog.versions.length && !s.records.some((r) => r.agentId === agent.id) && !(s.versions[agent.id] ?? []).length
    },
    switchPurpose(agent: Agent) {
      const next = agent.purpose === "dev" ? "business" : "dev"
      dialog.show(() => (
        <ConfirmDialog
          tone="info"
          title={`切换为${next === "dev" ? "开发智能体" : "业务智能体"}？`}
          description={next === "dev" ? "切换后将在 Build 中使用并按个人 / 空间 / 租户范围发布。请重新检查开发工具与依赖配置。" : "切换后将发布到 Work 使用。开发工具与开发上下文配置将不再生效，请重新检查技能与知识配置。"}
          confirmText="确认切换"
          cancelText="取消"
          onConfirm={() =>
            void agentService.patch(agent.id, { purpose: next, devTools: next === "dev" ? agent.devTools ?? [] : agent.devTools }).then(() => {
              showToast({ variant: "success", title: "已切换用途，请重新检查不兼容配置" })
              changed()
            })
          }
        />
      ))
    },
  }
  return actions
}
