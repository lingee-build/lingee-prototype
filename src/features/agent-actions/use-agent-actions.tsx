import { currentDisplayName } from "@/stores/auth"
import { exportArtifactPackage } from "@/features/artifact-config/package-export"
import { guardArtifactConfig } from "@/features/artifact-config/config-state"
import { evaluationDeletionNotice } from "@/services/evaluation-deletion"
import { guardUpgrade } from "@/features/artifact-upgrade/UpgradeGate"
import { useState } from "react"
import { useNavigate } from "react-router"
import { ConfirmDialog, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { AgentBundleSubmitDialog } from "@/features/agent-bundle-submit/AgentBundleSubmitDialog"
import type { Agent } from "@/mock/fixtures/dev"
import { sleep } from "@/mock/latency"
import { agentService, mcpAppService, sessionService, skillService } from "@/services"
import { resolveBundle, useBundles } from "@/features/agent-bundle-submit/bundle"
import { useSync } from "@/stores/sync"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { AgentSubmitPathDialog } from "@/features/agent-install/AgentSubmitPathDialog"
import { InstallAgentToWorkDialog } from "@/features/agent-install/InstallAgentToWorkDialog"

export type AgentBusy = "localTest" | "test" | "submit" | "withdraw"

/**
 * 智能体的各种操作：编辑、本地测试、云端测试、提交审核、撤回、删除。
 * 开发页的卡片菜单和会话里的配置抽屉共用，onChanged 在数据变化后触发（用来刷新列表 / 抽屉）。
 */
export function useAgentActions(onChanged: () => void) {
  const t = useT()
  const dialog = useDialog()
  const navigate = useNavigate()
  const editSession = useEditSession()
  const [busy, setBusy] = useState<AgentBusy>()

  const run = async (kind: AgentBusy, task: () => Promise<unknown>) => {
    if (busy) return
    setBusy(kind)
    await task()
    setBusy(undefined)
  }

  /** 进入编辑：建一个会话直接进去，输入框带上「编辑【名称】：」，右侧打开配置抽屉 */
  const startEdit = (agent: Agent) => {
    const draft = t("kcode.agentDev.edit.draft", { name: agent.name })
    return void editSession({ title: draft.replace(/[:：]\s*$/, ""), draft: `/ai-partner-creator ${draft}`, projectId: agent.projectId, target: { agent: agent.id } })
  }

  const actions = {
    busy,
    export: (agent: Agent) => exportArtifactPackage("agent", agent.id),

    /** 已发布 / 已提交的智能体，编辑前先确认（编辑后需要重新提交审核） */
    edit(agent: Agent) {
      if (agent.status !== "published" && agent.status !== "submitted") return startEdit(agent)
      dialog.show(() => (
        <ConfirmDialog
          tone="info"
          title={t("kcode.agentDev.edit.confirmTitle")}
          description={t(agent.status === "submitted" ? "kcode.agentDev.edit.confirmContent.submitted" : "kcode.agentDev.edit.confirmContent")}
          cancelText={t("kcode.agentDev.delete.cancel")}
          confirmText={t("kcode.agentDev.edit.confirmBtn")}
          onConfirm={() => startEdit(agent)}
        />
      ))
    },

    /** 本地测试：新建一个「测试 · 名称」会话并跳过去 */
    localTest: (agent: Agent) =>
      run("localTest", async () => {
        const projects = useSync.getState().projects
        const projectId = projects.find((x) => x.id === agent.projectId)?.id ?? projects[0]?.id
        if (!projectId) return
        const session = await sessionService.create(projectId, `${t("kcode.localTest.sessionTitlePrefix")}${agent.name}`, { objectId: `agent:${agent.id}` })
        useSync.getState().apply({ type: "session.updated", session })
        useSync.setState((s) => ({ messages: { ...s.messages, [session.id]: [] } }))
        navigate(`/p/${projectId}/session/${session.id}`)
      }),

    /** 云端测试：推到沙箱。挂了待审核的个人知识时先提示一次 */
    cloudTest(agent: Agent) {
      const push = () =>
        run("test", async () => {
          await sleep(1500)
          showToast({ variant: "success", title: `${agent.name}：${t("kcode.agentConfig.test")}`, description: t("kcode.localTest.consoleSandboxBadge") })
        })
      if (!agent.knowledge.some((x) => x.scope === "personal" && x.status !== 2)) return void push()
      dialog.show(() => (
        <ConfirmDialog
          tone="info"
          title={t("kcode.agentConfig.test.knowledgeConfirmTitle")}
          description={t("kcode.agentConfig.test.knowledgeConfirmContent")}
          confirmText={t("kcode.agentConfig.test.knowledgeConfirmBtn")}
          onConfirm={() => void push()}
        />
      ))
    },

    /** 提交：先选路径（参考技能提交）。企业分发走原 Console 审核流程；个人自用检测通过后直接进个人 Work */
    submit(agent: Agent) {
      if (useBundles.getState().submitting.includes(agent.id)) return void showToast({ variant: "default", title: `「${agent.name}」正在后台提交`, description: "完成后可刷新列表查看状态" })
      // 智能体自身没改，但下级（技能 / 业务组件）有更新时，也允许提交企业分发
      void Promise.all([skillService.list(), mcpAppService.list()]).then(([skills, apps]) => {
        const depsChanged = resolveBundle(agent, skills, apps).some((x) => x.kind !== "agent" && x.role === "submit" && x.changed)
        // 整单审核中：原提交人可以再次整单提交，覆盖原审核单；其他人不能
        const pending = useBundles.getState().records.find((r) => r.status === "pending" && r.agentId === agent.id)
        const reason = agent.backendStatus === "submitted"
          ? pending?.submitter === currentDisplayName() ? undefined : t("proto.agentActions.blockReviewing")
          : canSubmit(agent) || depsChanged ? undefined : t("proto.agentActions.blockNoChanges")
        dialog.show(() => (
          <AgentSubmitPathDialog
            agent={agent}
            enterpriseDisabledReason={reason}
            personalDisabledReason={agent.origin ? t("proto.agentExtension.submit.personalDisabled") : undefined}
          precheck={async (route) => {
            if (route !== "enterprise") return true
            // 下级已随其他智能体提交、仍在审核中：直接报错，不打开向导
            const [skills, apps] = await Promise.all([skillService.list(), mcpAppService.list()])
            const taken = resolveBundle(agent, skills, apps).find((x) => x.owner)
            if (taken) showToast({ variant: "error", title: taken.note })
            return !taken
          }}
            onConfirm={(route) => (route === "personal" ? dialog.show(() => <InstallAgentToWorkDialog agent={agent} />, undefined, { closeOnOverlayClick: false }) : actions.submitEnterprise(agent))}
          />
        ))
      })
    },
    submitEnterprise(agent: Agent) {
      // 一并提交：收集引用的技能与业务组件 → 检测 → 按 组件 → 技能 → 智能体 顺序逐条提交，Console 聚合审核
      dialog.show(() => <AgentBundleSubmitDialog agent={agent} onSubmitted={onChanged} />, undefined, { closeOnOverlayClick: false })
    },
    withdraw(agent: Agent) {
      // 一起提交的下级不能单独撤回：撤回智能体时一并撤回
      const record = useBundles.getState().records.find((r) => r.status === "pending" && r.agentId === agent.id)
      const members = record?.members ?? []
      dialog.show(() => (
        <ConfirmDialog
          variant="primary"
          title={t("kcode.agentConfig.withdraw.confirmTitle")}
          description={members.length ? t("proto.agentActions.withdrawWithMembers", { name: agent.name, count: members.length }) : t("kcode.agentConfig.withdraw.confirmContent", { name: agent.name })}
          cancelText={t("kcode.agentDev.delete.cancel")}
          confirmText={t("kcode.agentConfig.withdraw.confirmBtn")}
          onConfirm={() =>
            void run("withdraw", async () => {
              for (const m of members) {
                if (m.kind === "skill") await skillService.patch(m.id, { enterpriseStatus: "withdrawn", entChanged: true })
                else if (m.kind === "component") await mcpAppService.patch(m.id, { mcpStatus: "" })
              }
              if (record) useBundles.getState().update(record.id, { status: "withdrawn" })
              await agentService.withdraw(agent.id)
              showToast({ variant: "success", description: t("kcode.agentDev.withdraw.success") })
              onChanged()
            })
          }
        />
      ))
    },
    remove(agent: Agent) {
      // 本地改过但云端还有记录时，删除提示前先说明云端状态
      const tip = agent.isChanged && agent.backendStatus ? t(`kcode.agentDev.changedTip.${agent.backendStatus}`) : ""
      const reason = tip && agent.backendStatus === "rejected" && agent.rejectionRemark ? t("ui.tile.rejectionReason", { reason: agent.rejectionRemark }) : ""
      const pkg = agentService.packageOf(agent.id)
      const packageNote = agent.origin && (pkg.skills.length || pkg.apps.length) ? `${t("proto.agentExtension.delete.package", { skills: pkg.skills.length, components: pkg.apps.length })}\n` : ""
      dialog.show(() => (
        <ConfirmDialog
          variant="danger"
          title={t("kcode.agentDev.delete.title")}
          description={`${tip}${reason}${packageNote}${t("kcode.agentDev.delete.content")}\n${evaluationDeletionNotice}`}
          cancelText={t("kcode.agentDev.delete.cancel")}
          confirmText={t("kcode.agentDev.delete.confirm")}
          onConfirm={() => {
            void agentService.remove(agent.id).then(() => {
              onChanged()
              showToast({ variant: "success", title: t("kcode.agentDev.delete.success") })
            }).catch(error => showToast({ variant: "error", title: t("proto.common.deleteFailed"), description: error instanceof Error ? error.message : t("proto.common.restoreStorageRetry") }))
          }}
        />
      ))
    },
  }
  return { ...actions, ...Object.fromEntries(
    Object.entries(actions).filter(([key]) => key !== "busy").map(([key, action]) => [key, (agent: Agent) => {
      if (["localTest", "cloudTest", "submit"].includes(key) && guardArtifactConfig("agent", agent.id)) return
      const run = () => (action as (agent: Agent) => unknown)(agent)
      if (!guardUpgrade([agent.id], run)) return run()
    }]),
  ) } as typeof actions
}

/** 能否提交：状态是已保存或已驳回 */
export const canSubmit = (agent: Agent) => (agent.status === "saved" || agent.status === "rejected")
/** 能否撤回：云端正在审核中 */
export const canWithdraw = (agent: Agent) => agent.backendStatus === "submitted"
/** 能否删除：云端审核中或已发布时不允许删 */
export const canRemove = (agent: Agent) => canSubmit(agent) && agent.backendStatus !== "submitted" && agent.backendStatus !== "published"
