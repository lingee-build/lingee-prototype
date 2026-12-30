import { showToast, Tag, Tooltip } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import type { ReactNode } from "react"
import type { McpApp } from "@/mock/fixtures/dev"
import { useSync } from "@/stores/sync"
import { getField } from "@/vendor/kcode-web/src/utils/mcp-app-check"
import "@/features/agent-config/agent-config.css"
import { componentDirOf, copyText, str } from "./info"
import { McpAppRelatedTools } from "./McpAppRelatedTools"
import { localTag, onlineTag } from "./status"

/**
 * 业务组件的「概述」页签，结构与技能详情一致：分区标题 + 卡片。
 * - 组件说明 / 关联工具 / 组件属性（标识、归属、运行约束、线上状态、版本）/ 产物路径 / 更新日志
 * 开发页的详情弹窗和会话里的详情抽屉共用。
 */
export function McpAppOverview(props: { app: McpApp }) {
  const t = useT()
  const { app } = props
  /** 把 info.json 里的枚举码翻成文案：字典里有 proto.mcpApp.<group>.<code> 就用，没有就原样显示 */
  const labeled = (group: string, code: string) => {
    if (!code) return "-"
    const key = `proto.mcpApp.${group}.${code}`
    return t(key) === key ? code : t(key)
  }
  const project = useSync((s) => s.projects.find((x) => x.id === app.projectId))
  const componentDir = componentDirOf(app, project?.worktree)
  const info = app.info ?? {}
  // dependsOnApp 是对象 { appCode, writeArtifactTool }，不是数组；没填 appCode 就是无依赖
  const dependsOnApp = (getField(info, "dependsOnApp") ?? {}) as Record<string, unknown>
  const dependsOnCode = str(dependsOnApp.appCode)
  const dependsOnTool = str(dependsOnApp.writeArtifactTool)
  // capabilityDescription 是给模型看的调用边界（能做什么 / 不能做什么），作为简介的附属信息展示；没写就整行不出现
  const capability = (getField(info, "capabilityDescription") ?? {}) as Record<string, unknown>
  const support = str(capability.support)
  const notSupport = str(capability.notSupport)
  /**
   * 最近一次提交到线上的版本：更新日志里给它打“提交状态”标签（审核中 / 已发布 / 已驳回 / 已下架），文案和颜色跟随线上状态。
   * 已发布 / 已下架取 tmanage 返回的线上版本；审核中 / 已驳回时 tmanage 不返回本次提交的版本，按最近一次本地打包版本标（简化口径）。
   */
  const hasOnlineStatus = app.mcpStatus !== ""
  const statusTag = onlineTag(app.mcpStatus)
  const submittedVersion = app.mcpStatus === "PUBLISHED" || app.mcpStatus === "OFFLINE" ? (app.onlineVersion ?? "") : app.version
  const artifacts = [...app.artifacts].reverse()

  // cloud（租户 ID）和 domain（工程名转拼音）都是 appCode 的前两段、系统派生、无业务含义，不在属性里拆开展示
  const fields: Array<[string, ReactNode]> = [
    [t("proto.mcpApp.field.runMode"), labeled("runMode", str(getField(info, "runMode")))],
    [
      t("proto.mcpApp.field.dependsOnApp"),
      dependsOnCode ? (
        <span className="flex min-w-0 flex-col">
          <span className="text-text-base break-all">{dependsOnCode}</span>
          {dependsOnTool && <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.mcpApp.depends.toolHint", { tool: dependsOnTool })}</span>}
        </span>
      ) : (
        t("proto.mcpApp.none")
      ),
    ],
  ]

  return (
    <div className="agent-config-panel agent-detail-cards flex flex-col gap-5 px-6 pb-5">
      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("proto.mcpApp.section.description")}</h3>
        <div className="agent-config-surface flex flex-col gap-2 text-[14px] leading-[22px] text-text-base">
          <div className="whitespace-pre-wrap break-words">{app.appDescription || t("kcode.mcpApp.preview.noDescription")}</div>
          {(support || notSupport) && (
            <div className="flex flex-col gap-[2px] pt-1 text-[13px] leading-[20px]">
              {support && (
                <div className="flex items-start gap-3">
                  <span className="shrink-0 text-[var(--neutral-500)]">{t("proto.mcpApp.capability.support")}</span>
                  <span className="text-text-weak break-words">{support}</span>
                </div>
              )}
              {notSupport && (
                <div className="flex items-start gap-3">
                  <span className="shrink-0 text-[var(--neutral-500)]">{t("proto.mcpApp.capability.notSupport")}</span>
                  <span className="text-text-weak break-words">{notSupport}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("kcode.mcpApp.preview.relatedTools")}</h3>
        <McpAppRelatedTools app={app} />
      </section>
      {app.origin && (
        <section className="flex flex-col gap-3" data-testid="component-locked">
          <h3 className="agent-config-section-title">{t("proto.agentExtension.origin.title")}</h3>
          <div className="agent-config-surface flex flex-col gap-2 text-[14px] leading-[22px]">
            <div className="flex items-start gap-2"><span className="text-[var(--neutral-500)] shrink-0 w-[88px]">{t("proto.agentExtension.origin.standardCode")}</span><span className="text-text-base break-all">{app.origin.sourceCode}</span></div>
            <div className="flex items-start gap-2"><span className="text-[var(--neutral-500)] shrink-0 w-[88px]">{t("proto.agentExtension.app.cloudDomain")}</span><span className="text-text-base">🔒 {String(app.info?.cloud ?? "-")} / {String(app.info?.domain ?? "-")}<span className="ml-2 text-[12px] text-text-weak">{t("proto.agentExtension.app.locked")}</span></span></div>
            <div className="flex items-start gap-2"><span className="text-[var(--neutral-500)] shrink-0 w-[88px]">{t("proto.agentExtension.app.permission")}</span><span className="text-text-base">🔒 <span className="text-[12px] text-text-weak">{t("proto.agentExtension.app.locked")}</span></span></div>
            <div className="flex items-start gap-2"><span className="text-[var(--neutral-500)] shrink-0 w-[88px]">{t("proto.agentExtension.app.ui")}</span><span className="text-text-base">{t("proto.agentExtension.app.uiOpen")}</span></div>
          </div>
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("proto.mcpApp.section.attributes")}</h3>
        <div className="agent-config-surface flex flex-col gap-2 text-[14px] leading-[22px]">
          {/* appCode 在头部副标题里（带复制），这里不重复 */}
          {fields.map(([label, value]) => (
            <div key={label} className="flex items-start gap-2">
              <span className="text-[var(--neutral-500)] shrink-0 w-[88px]">{label}</span>
              <span className="text-text-base break-all">{value}</span>
            </div>
          ))}
          {/* 构建状态从头部挪到这里：它是本地属性，和线上状态分开两行 */}
          <div className="flex items-start gap-2">
            <span className="text-[var(--neutral-500)] shrink-0 w-[88px]">{t("kcode.mcpApp.preview.field.buildStatus")}</span>
            <span className={cx("text-text-base", app.buildStatus === "success" && "text-[var(--success-600)]", app.buildStatus === "failed" && "text-[var(--danger-600)]", app.buildStatus === "stale" && "text-[var(--orange-600)]")}>
              {t(localTag(app.buildStatus).labelKey)}
            </span>
          </div>
          {/* 线上状态在头部胶囊里；版本只在头部元数据格里显示本地打包版本，这里都不重复 */}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("kcode.mcpApp.preview.field.artifactPath")}</h3>
        <div className="agent-config-surface flex items-center justify-between gap-3 text-[14px] leading-[22px]">
          {/* 与技能详情一致：路径本身是链接，点击打开文件夹；右侧复制图标 */}
          <button
            type="button"
            className="min-w-0 cursor-pointer border-none bg-transparent p-0 text-left font-mono text-[13px] text-[var(--primary-600)] break-all hover:underline"
            title={t("kcode.project.openFolder")}
            onClick={() => window.alert(`${t("kcode.project.openFolder")}：${componentDir}`)}
          >
            {componentDir}
          </button>
          <Tooltip value={t("proto.mcpApp.copyPath")} placement="top" gutter={4}>
            <button
              type="button"
              aria-label={t("proto.mcpApp.copyPath")}
              onClick={() => {
                copyText(componentDir)
                showToast({ description: t("proto.mcpApp.copied") })
              }}
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] border-none bg-transparent text-[var(--neutral-500)] transition-colors hover:bg-surface-base-hover hover:text-text-base"
            >
              <svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                <path d="M10.5 5.5v-2a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3.5V9A1.5 1.5 0 0 0 4 10.5h1.5" />
              </svg>
            </button>
          </Tooltip>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("kcode.mcpApp.preview.changelog")}</h3>
        {artifacts.length === 0 ? (
          // 从未构建过：archive.json 里没有版本记录，给一行说明而不是整块消失
          <div className="agent-config-surface text-[14px] leading-[22px] text-text-base">{t("proto.mcpApp.changelog.empty")}</div>
        ) : (
        <div className="agent-config-surface flex flex-col">
            {artifacts.map((entry, index) => (
              <div key={`${entry.version}-${entry.createdAt}`} className="flex gap-[8px]">
                <div className="relative w-[7px] shrink-0">
                  <div className={cx("size-[7px] rounded-full mt-[8px] relative z-[1]", index === 0 ? "bg-[var(--blue-500)]" : "bg-[var(--neutral-300)]")} />
                  <div
                    className={cx(
                      "absolute left-1/2 -translate-x-1/2 w-px",
                      artifacts.length > 1 && "bg-[var(--neutral-200)]",
                      artifacts.length > 1 && (index === 0 ? "top-[11px]" : "top-0"),
                      artifacts.length > 1 && (index === artifacts.length - 1 ? "h-[11px]" : "-bottom-3"),
                    )}
                  />
                </div>
                <div className="flex-1 min-w-0 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="text-14-medium text-text-strong">{entry.version}</span>
                    {entry.createdAt && <span className="text-12-regular text-text-base truncate">{entry.createdAt.slice(0, 10)}</span>}
                    {index === 0 && (
                      <span className="text-[12px] font-medium leading-5 text-[var(--blue-500)] px-2 rounded-[8px] bg-surface-skill-latest truncate">{t("kcode.mcpApp.preview.latest")}</span>
                    )}
                    {hasOnlineStatus && entry.version === submittedVersion && (
                      <Tag type={statusTag.type === "error" ? "error" : "normal"} className="shrink-0">{t(statusTag.labelKey)}</Tag>
                    )}
                  </div>
                  {entry.changeDesc && <div className="mt-2 text-[14px] text-text-base leading-[22px]">{entry.changeDesc}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
