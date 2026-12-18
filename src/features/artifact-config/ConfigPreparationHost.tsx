import { useRef, useState } from "react"
import { ControlledConfirmDialog } from "@/ui/dialog/ConfirmDialog"
import { useT } from "@/i18n"
import { showToast, useDialog } from "@/ui"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { notifyArtifactConfigDone, useArtifactConfig } from "./config-state"

export function ConfigPreparationHost() {
  const t = useT()
  const pending = useArtifactConfig(s => s.pending)
  const edit = useEditSession()
  const dialog = useDialog()
  const [busy, setBusy] = useState(false)
  // 确认按钮是「先 onConfirm 再关窗」，而转去修复是异步的：关窗回调会先到。点了「去修复」就等它的结果，关窗这时不按取消通知
  const preparing = useRef(false)
  // 关窗（取消、右上角 ×、Esc）= 没有修复；登记了发起方（会话发起的动作）时通知它，只通知一次
  const close = () => {
    if (!preparing.current) notifyArtifactConfigDone("cancelled")
    useArtifactConfig.setState({ pending: undefined })
  }
  const goPrepare = async () => {
    if (!pending || busy) return
    setBusy(true)
    preparing.current = true
    try {
      dialog.close()
      const creator = pending.kind === "agent" ? "ai-partner-creator" : pending.kind === "skill" ? "kingdee-skill-creator" : "mcp-apps-builder"
      const target = pending.kind === "agent" ? { agent: pending.id } : pending.kind === "skill" ? { kdskill: pending.id } : { mcpapp: pending.id }
      const session = await edit({
        title: t("proto.configPrep.fixTitle", { name: pending.name }), projectId: pending.projectId, target, requireProject: true,
        draft: `/${creator} 修复【${pending.name}】的产物配置：检查现有包结构，按现有内容双向同步配置并生成缺失文件，保留已有能力和业务逻辑。`,
      })
      if (!session) throw new Error(t("proto.configPrep.projectMissing"))
      useArtifactConfig.setState(s => ({ sessions: { ...s.sessions, [session.id]: pending } }))
      // 已转到修复会话：通知发起方（会话里说明已转到修复会话）
      notifyArtifactConfigDone("transfer")
    } catch (error) {
      // 没转成：窗口已经关了，不能让发起方一直等——按没有修复通知
      notifyArtifactConfigDone("cancelled")
      showToast({ variant: "error", title: t("proto.configPrep.cannotOpenFix"), description: error instanceof Error ? error.message : t("proto.configPrep.retry") })
    } finally {
      preparing.current = false
      setBusy(false)
    }
  }
  return <ControlledConfirmDialog open={!!pending} onClose={close} tone="info"
    title={t("proto.configPrep.title")}
    description={t("proto.configPrep.desc", { kind: t(pending?.kind === "agent" ? "proto.configPrep.kind.agent" : pending?.kind === "skill" ? "proto.configPrep.kind.skill" : "proto.configPrep.kind.mcpapp") })}
    cancelText={t("proto.configPrep.cancel")} confirmText={t("proto.configPrep.fix")} onConfirm={() => void goPrepare()} />
}
