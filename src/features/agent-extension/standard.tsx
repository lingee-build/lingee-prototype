import { useNavigate } from "react-router"
import { CapsuleTag, ConfirmDialog, Tooltip, useDialog } from "@/ui"
import { useT, tSync } from "@/i18n"
import type { Agent, McpApp, Skill, StandardOrigin } from "@/mock/fixtures/dev"
import { agentService, mcpAppService, skillService } from "@/services"
import { useBundles } from "@/features/agent-bundle-submit/bundle"
import { useEnterpriseWork } from "@/stores/work-agents"

/** 卡片上的来源标记：「标品二开」，悬停看来源标品与版本 */
export function StandardTag(props: { origin?: StandardOrigin }) {
  const t = useT()
  if (!props.origin) return null
  return (
    <Tooltip value={t("proto.agentExtension.tagTip", { name: props.origin.standardName, version: props.origin.version })} placement="top">
      <CapsuleTag className="shrink-0 whitespace-nowrap !bg-[rgba(73,93,255,0.08)] !text-[#495DFF]">{t("proto.agentExtension.tag")}</CapsuleTag>
    </Tooltip>
  )
}

/**
 * 随标品下载的技能 / 业务组件不能单独提交或安装：提示用户回到所属智能体整包提交。
 * 返回 true 表示已拦截。
 */
export function useStandardGuard() {
  const t = useT()
  const dialog = useDialog()
  const navigate = useNavigate()
  const agentName = async (origin: StandardOrigin) => (await agentService.get(origin.agentId))?.name ?? origin.agentId
  return {
    async item(item: { origin?: StandardOrigin; name: string }, kind: "submit" | "install"): Promise<boolean> {
      if (!item.origin) return false
      const agent = await agentName(item.origin)
      const go = () => navigate("/dev/agent", { state: { purpose: "business", submitAgent: item.origin!.agentId } })
      dialog.show(() => (
        <ConfirmDialog
          tone="info"
          title={t(kind === "submit" ? "proto.agentExtension.guard.submitTitle" : "proto.agentExtension.guard.installTitle")}
          description={t(kind === "submit" ? "proto.agentExtension.guard.submitDesc" : "proto.agentExtension.guard.installDesc", { name: item.name, agent })}
          cancelText={t("proto.agentExtension.guard.ok")}
          confirmText={t("proto.agentExtension.guard.goAgent")}
          onConfirm={go}
        />
      ))
      return true
    },
    batch(items: Array<{ origin?: StandardOrigin; name: string }>): boolean {
      const hit = items.filter((x) => x.origin)
      if (!hit.length) return false
      dialog.show(() => (
        <ConfirmDialog
          tone="info"
          title={t("proto.agentExtension.guard.submitTitle")}
          description={t("proto.agentExtension.guard.batchDesc", { names: hit.map((x) => x.name).join("、") })}
          confirmText={t("proto.agentExtension.guard.ok")}
          onConfirm={() => undefined}
        />
      ))
      return true
    },
  }
}

/**
 * 原型演示：模拟 Build 从 Console 同步审核结果。
 * 标品二开的整包审核单在刷新时视为「审核员通过并勾选实例化」：整包资源一起变为已发布，Work 的企业资源里出现实例。
 * 真实环境由 Console 审核，Build 刷新只是读取结果。
 */
export async function syncStandardReviews(): Promise<Agent[]> {
  const pending = useBundles.getState().records.filter((r) => r.status === "pending")
  const published: Agent[] = []
  for (const record of pending) {
    const agent = await agentService.get(record.agentId)
    if (!agent?.origin || agent.backendStatus !== "submitted") continue
    for (const m of record.members) {
      if (m.kind === "skill") await skillService.patch(m.id, { enterpriseStatus: "published", everPublished: true, entChanged: false } satisfies Partial<Skill>)
      if (m.kind === "component") {
        const app = await mcpAppService.get(m.id)
        await mcpAppService.patch(m.id, { mcpStatus: "PUBLISHED", onlineVersion: app?.version } satisfies Partial<McpApp>)
      }
    }
    await agentService.patch(agent.id, { status: "published", backendStatus: "published", isChanged: false })
    useBundles.getState().update(record.id, { status: "approved", history: [...record.history, { at: new Date().toISOString(), text: tSync("proto.agentExtension.sync.publishedDesc") }] })
    const skills = record.members.filter((m) => m.kind === "skill").map((m) => ({ displayName: m.name, desc: "" }))
    useEnterpriseWork.getState().add({ id: `ent-${agent.id}`, name: agent.name, desc: agent.desc, avatar: agent.avatar, source: "企业资源", skills })
    published.push(agent)
  }
  return published
}
