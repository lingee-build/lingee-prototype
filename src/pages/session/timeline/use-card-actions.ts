import { createElement } from "react"
import { guardArtifactConfig } from "@/features/artifact-config/config-state"
import { useNavigate } from "react-router"
import { showToast, useDialog, type CardClick } from "@/ui"
import { UploadToCloudDialog, mergedRefKeys, draftWillBeOverwritten, writeDraftOnSubmit, useCloudBackupMode } from "@/features/cloud-backup/CloudBackupSection"
import { artifactKey, localOlderThanDraft, useCloudBackup, type ArtifactKind } from "@/stores/cloud-backup"
import { useT } from "@/i18n"
import { devStore } from "@/mock/dev-store"
import { sessionService } from "@/services"
import { usePanel } from "@/stores/panel"
import { usePrompt } from "@/stores/prompt"
import { useSync } from "@/stores/sync"
import { workflowService } from "@/services/workflow"
import { collapseSidebarForCanvas } from "@/features/workflow/open-canvas"

/**
 * 会话里产物卡片的点击行为（对应原工程 session.tsx 的 onCardClick）：
 * - 点卡片主体：在右侧面板打开对应的抽屉（技能预览 / 智能体配置 / 业务组件详情），再点一次收起
 * - 「本地测试」：技能跳到新任务页并带上 /技能名；智能体新建一个测试会话
 * - 工作流卡片：在右侧打开工作流画布，并收起最左侧边栏
 * - 业务组件的「预览」：原型里没有真的开发服务器，给一条提示
 */
export function useCardActions(projectId: string): CardClick {
  const t = useT()
  const navigate = useNavigate()
  const dialog = useDialog()
  const toggleDrawer = usePanel((s) => s.toggleDrawer)

  return (kind, config) => {
    if (kind === "cloud-backup") {
      const k = config.artifactKind as ArtifactKind
      const id = config.artifactId
      const artifact = k === "skill" ? devStore.skills.find((x) => x.id === id) : k === "agent" ? devStore.agents.find((x) => x.id === id) : devStore.mcpApps.find((x) => x.appCode === id)
      if (!artifact) return showToast({ variant: "error", title: "产物已不存在" })
      const key = artifactKey(k, id)
      const store = useCloudBackup.getState()
      // 按钮恒定为「备份到云端」：一致态点击同样发起一次备份，沿用完整流程
      // 需要用户确认的两类风险：① 本次备份会覆盖来自其他端 / 本端未处理的云端草稿；② 有关联产物一起备份
      const hasRefs = mergedRefKeys(k, artifact).length > 0
      const willOverwrite = draftWillBeOverwritten(store.get(key))
      const localOlder = localOlderThanDraft(store.get(key))
      const hadUpdate = store.hasUpdate(key)
      if (!hasRefs && !willOverwrite && !localOlder) {
        writeDraftOnSubmit(k, artifact, "手动上传", false)
        // 存在云端更新时，把「备份成功」与「本次更新已处理」合并为一条 toast
        return showToast({ variant: "success", title: t(hadUpdate ? "proto.cloud.uploadSuccessHandled" : "proto.cloud.uploadSuccess") })
      }
      return dialog.show(() => createElement(UploadToCloudDialog, { kind: k as "skill" | "agent" | "mcp", artifact }))
    }
    if (kind === "evaluation-cases") {
      const [type, id] = (config.id || "").split(":")
      const target = type === "skill" ? devStore.skills.find(s => s.id === id && s.projectId === projectId) : type === "agent" ? devStore.agents.find(a => a.id === id && a.projectId === projectId) : undefined
      if (!target) return showToast({ variant: "error", title: "评测对象不可用" })
      return navigate(`/dev/${type}/${id}/evaluation`)
    }
    if (kind === "kdskill" || kind === "kdskill-local-test") {
      const id = config.id || (config.directory ?? "").split("/").pop() || ""
      const skill = devStore.skills.find((x) => x.name === id || x.id === id)
      if (!skill) return showToast({ variant: "error", title: t("kcode.skillDev.notFound") })
      if (kind === "kdskill") return toggleDrawer({ kind: "kdskill", id: skill.id, title: skill.displayName })
      if (guardArtifactConfig("skill", skill.id)) return
      usePrompt.getState().setDraft(`/${skill.name} `)
      return navigate(`/p/${projectId}/session`)
    }
    if (kind === "ai-partner" || kind === "ai-partner-local-test") {
      const agent = devStore.agents.find((x) => x.id === config.id)
      if (!agent) return showToast({ variant: "error", title: t("kcode.agentDev.notFound") })
      if (kind === "ai-partner") return toggleDrawer({ kind: "agentConfig", id: agent.id, title: agent.name })
      if (guardArtifactConfig("agent", agent.id)) return
      return void sessionService.create(projectId, `${t("kcode.localTest.sessionTitlePrefix")}${agent.name}`).then((session) => {
        useSync.getState().apply({ type: "session.updated", session })
        useSync.setState((s) => ({ messages: { ...s.messages, [session.id]: [] } }))
        navigate(`/p/${projectId}/session/${session.id}`)
      })
    }
    if (kind === "kdapp-artifact") {
      const app = devStore.mcpApps.find((x) => x.appCode === config.appCode)
      if (!app) return showToast({ variant: "error", title: t("kcode.mcpApp.empty.noMatch") })
      return toggleDrawer({ kind: "kdapp-artifact", id: app.appCode, title: app.appName })
    }
    if (kind === "kd-workflow") {
      const id = config.id ?? ""
      if (!workflowService.exists(id)) return showToast({ variant: "error", title: t("proto.workflow.notFound") })
      // 打开画布时收起最左侧边栏，给画布留出宽度
      const opening = !(usePanel.getState().view === "drawer" && usePanel.getState().drawer?.id === id)
      if (opening) collapseSidebarForCanvas()
      return toggleDrawer({ kind: "workflow", id, title: config.title ?? "" })
    }
    if (kind === "kdapp-preview-start") return showToast({ description: `${t("kcode.mcpApp.action.preview")}：${config.url ?? ""}` })
  }
}
