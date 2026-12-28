import { currentDisplayName } from "@/stores/auth"
import { pendingBundleOf } from "@/features/agent-bundle-submit/bundle"
import { guardArtifactConfig } from "@/features/artifact-config/config-state"
import { useState } from "react"
import { showToast } from "@/ui"
import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { mcpAppService } from "@/services"
import { useStandardGuard } from "@/features/agent-extension/standard"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { useStartSession } from "@/features/dev-page/use-start-session"
import { devStore } from "@/mock/dev-store"
import { openMcpAppConfirm, runMcpAppCloudTest, type FixEntry } from "@/services/dev-action-trigger"

export type McpAppBusy = "preview" | "edit" | "package" | "test" | "localTest" | "submit" | "export"

/**
 * 业务组件的各种操作：预览、编辑、构建打包、本地测试、测试（沙箱上传）、提交、删除。
 * 卡片菜单与会话里的详情抽屉共用。测试 / 提交前会校验「已构建」和 info.json 必填项。
 */
export function useMcpAppActions(onChanged: () => void) {
  const t = useT()
  const startSession = useStartSession()
  const editSession = useEditSession()
  const [busy, setBusy] = useState<McpAppBusy>()
  const standardGuard = useStandardGuard()

  const run = async (kind: McpAppBusy, task: () => Promise<unknown>) => {
    if (busy) return
    setBusy(kind)
    await task()
    setBusy(undefined)
  }

  /**
   * 「去修复」：从卡片菜单发起时不在会话页，没有可预填的输入框——
   * 打开该组件的详情抽屉所在的编辑会话（与「产物待修复」同一种会话），把问题清单预填进去。
   */
  const goFix = (entries: FixEntry[]) => {
    const entry = entries[0]
    const app = entry ? devStore.mcpApps.find((x) => x.appCode === entry.id) : undefined
    if (!entry || !app) return
    const fields = entry.items.map((x) => x.checkId).join(", ")
    void editSession({
      title: t("proto.mcpAppUi.fixReviewTitle", { name: app.appName }),
      projectId: app.projectId,
      target: { mcpapp: app.appCode },
      requireProject: true,
      draft: `/mcp-apps-builder ${t("kcode.mcpApp.action.fixMessage.missingRequired", { appCode: app.appCode, count: entry.items.length, fields })} 请补全后重新构建打包。`,
    })
  }

  const actions = {
    busy,

    /** 预览：到新任务页让模型启动开发服务器。编辑：建一个会话直接进去，右侧打开组件详情 */
    preview: (app: McpApp) => startSession(`/mcp-apps-builder ${t("kcode.mcpApp.preview.draft", { name: app.appName })}`, app.projectId),
    edit(app: McpApp) {
      const draft = t("kcode.mcpApp.edit.draft", { name: app.appName })
      return void editSession({ title: draft.replace(/[:：]\s*$/, ""), draft: `/mcp-apps-builder ${draft}`, projectId: app.projectId, target: { mcpapp: app.appCode } })
    },

    package: (app: McpApp) =>
      run("package", async () => {
        const next = await mcpAppService.package(app.appCode, t("kcode.mcpApp.preview.package.changeDesc"))
        if (!next) return showToast({ variant: "error", description: t("kcode.mcpApp.preview.toast.packageFailed") })
        showToast({ variant: "success", description: t("kcode.mcpApp.preview.toast.packageSuccess", { version: next.version }) })
        onChanged()
      }),

    /** 云端测试：不弹确认（与线上一致）。与会话发起走同一条链：未构建沿用现有提示，必填缺失弹「上传前校验未通过」（可「去修复」） */
    test: (app: McpApp) =>
      run("test", async () => {
        await runMcpAppCloudTest(app, { onGoFix: goFix, onChanged })
      }),

    /** 本地测试：创建一个「测试 · 组件名」会话并跳转。未构建时拦下并提示（PRD v0.4：与云端测试同一道前置，两个入口都拦） */
    localTest: (app: McpApp) =>
      run("localTest", async () => {
        if (app.buildStatus !== "success") return showToast({ variant: "warning", description: t("kcode.mcpApp.preview.toast.buildFirstTest") })
        await startSession("", app.projectId, { objectId: `mcpapp:${app.appCode}`, name: app.appName })
      }),

    /** 提交：现有「提交业务组件」确认框。与会话发起走同一条链（产物未修改 → 上传前校验 → 上传），卡片菜单原有的置忙与前置顺序不变 */
    submit(app: McpApp) {
      // 随智能体审核中：原提交人可以单独再次提交，覆盖审核中的这一项；其他人不能
      const bundle = pendingBundleOf(`component:${app.appCode}`)
      if (bundle && bundle.submitter !== currentDisplayName()) return void showToast({ variant: "error", title: t("proto.mcpAppUi.bundleSubmitted", { app: app.appName, agent: bundle.agentName }) })
      void run("submit", () => new Promise<void>((resolve) => openMcpAppConfirm(app, "submit", { onResult: () => resolve(), onGoFix: goFix, onChanged })))
    },

    /** 导出：选目录 →（打包后代码有改动）旧产物提醒 →（同名）覆盖确认 → 写文件 */
    export(app: McpApp) {
      void run("export", () => new Promise<void>((resolve) => openMcpAppConfirm(app, "export", { onResult: () => resolve(), onChanged })))
    },

    /** 删除：现有「删除确认」（红色删除按钮）。不置忙，与改前一致；确认并删除成功后才刷新列表 */
    remove(app: McpApp) {
      openMcpAppConfirm(app, "delete", { onChanged })
    },
  }

  return { ...actions,
    preview: (app: McpApp) => { if (!guardArtifactConfig("mcpapp", app.appCode)) return actions.preview(app) },
    test: (app: McpApp) => { if (!guardArtifactConfig("mcpapp", app.appCode)) return actions.test(app) },
    localTest: actions.localTest,
    sandboxTest: (app: McpApp) => { if (!guardArtifactConfig("mcpapp", app.appCode)) return actions.test(app) },
    // 随标品下载的业务组件只能随所属智能体整包提交
    submit: (app: McpApp) => { if (app.origin) return void standardGuard.item({ origin: app.origin, name: app.appName }, "submit"); if (!guardArtifactConfig("mcpapp", app.appCode)) return actions.submit(app) },
  }
}
