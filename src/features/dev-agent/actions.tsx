import { useQueryClient } from "@tanstack/react-query"
import { ConfirmDialog, showToast, useDialog } from "@/ui"
import { agentService } from "@/services"
import type { Agent } from "@/mock/fixtures/dev"
import { AgentDetailDialog } from "@/features/agent-config/AgentDetailDialog"
import { availableAgents, useDevAgents, type PublishScope } from "@/stores/dev-agents"
import { DevPublishDialog } from "./DevPublishDialog"
import { PublishRecordsDialog } from "./DevAgentTabs"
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
    async records(id: string) {
      const agent = await fresh(id)
      if (agent) dialog.show(() => <PublishRecordsDialog agent={agent} />)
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
