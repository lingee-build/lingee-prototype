import { useT } from "@/i18n"
import { MemberTree } from "@/features/agent-bundle-submit/MemberTree"
import type { DevActionCardData } from "@/mock/types"

/** 一并提交 / 一并撤回的下级成员清单，会话确认卡与开发页单个提交共用。
 *  渲染直接复用机制侧提交向导的 MemberTree（同一棵树、同一套行样式与展开收起交互）：
 *  这里只负责会话卡的小节标题，清单本身的视觉与交互与 AgentBundleSubmitDialog 完全一致。 */
export function MembersList(props: { members: NonNullable<DevActionCardData["members"]>; titleKey?: string }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] font-medium leading-[18px] text-text-strong">{t(props.titleKey ?? "proto.devCard.agent.submit.membersDesc")}</span>
      <MemberTree items={props.members} />
    </div>
  )
}
