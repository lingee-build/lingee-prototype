import { publicUrl } from "@/lib/public-url"
import { useNavigate } from "react-router"
import { useDevAgents } from "@/stores/dev-agents"
import { BrandButton, Dialog, useDialog } from "@/ui"
import { useT } from "@/i18n"
import type { Agent } from "@/mock/fixtures/dev"
import { useAgentActions } from "@/features/agent-actions/use-agent-actions"
import { AgentConfigPanel } from "./AgentConfigPanel"
import { AgentChangedAlert, AgentStatusTag } from "./AgentStatusTag"
import { pickAvatar } from "./form"
import { CodeTags, DevStatusTag } from "@/features/dev-agent/parts"
import { useDevAgentActions } from "@/features/dev-agent/actions"
import { StandardTag } from "@/features/agent-extension/standard"

/**
 * 智能体详情弹窗（只读）。
 * 布局：页签栏右侧是「编辑」，「基础信息」页签下方依次是
 * 身份信息、使用概览、按需展开的业务内容和管理信息。
 */
export function AgentDetailDialog(props: { agent: Agent; onChanged?: () => void; initialTab?: string }) {
  const t = useT()
  const dialog = useDialog()
  const { agent } = props
  const actions = useAgentActions(() => props.onChanged?.())
  const devActions = useDevAgentActions(props.onChanged)
  const isDev = agent.purpose === "dev"
  const navigate = useNavigate()
  const personalLive = useDevAgents((st) => st.records.some((r) => r.agentId === agent.id && r.scope === "personal" && !!r.activeVersion && !r.revoked))
  const canChat = isDev ? personalLive : agent.backendStatus === "published"

  return (
    <Dialog fit title={t("kcode.agentDev.detail.title")} className="!w-[720px] !max-w-[90vw] overflow-hidden">
      <div className="flex flex-col" style={{ height: "min(650px, 76vh)" }}>
        <div className="agent-detail-cards relative flex-1 min-h-0 overflow-y-auto no-scrollbar px-5 pt-0 pb-5">
          <AgentConfigPanel
            agent={agent}
            readonly
            initialTab={props.initialTab}
            banner={<AgentChangedAlert agent={agent} />}
            action={
              <div className="flex items-center gap-2">
                <BrandButton variant="primary" size="normal" onClick={() => { dialog.close(); if (isDev) devActions.edit(agent); else actions.edit(agent) }}>
                  {t("kcode.agentDev.menu.edit")}
                </BrandButton>
              </div>
            }
            subHeader={
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-2xl overflow-hidden">
                    <img src={publicUrl(agent.avatar || pickAvatar(agent.id))} alt="" className="h-full w-full object-cover" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[17px] font-[600] leading-[22px] text-text-strong truncate" title={agent.name}>
                        {agent.name}
                      </span>
                      {isDev ? <DevStatusTag id={agent.id} withVersion /> : <AgentStatusTag agent={agent} />}
                      <StandardTag origin={agent.origin} />
                    </div>
                    <CodeTags code={agent.id} tags={agent.tags} />
                  </div>
                </div>
              </div>
            }
          />
        </div>
      </div>
    </Dialog>
  )
}
