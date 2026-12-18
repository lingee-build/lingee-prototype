import { showToast, Tooltip } from "@/ui"
import { useT } from "@/i18n"
import type { Agent, Skill } from "@/mock/fixtures/dev"
import type { SkillDetail } from "@/mock/fixtures/skill-detail"
import { SkillScopeInfo } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { ChangelogSection } from "@/features/agent-config/ChangelogSection"
import "@/features/agent-config/agent-config.css"

/** 技能概述与智能体详情共用区块卡片和版本时间线。 */
export function OverviewTab(props: { skill: Skill; detail: SkillDetail }) {
  const t = useT()
  const { skill, detail } = props
  const changelog: Agent["changelog"] = {
    pending: detail.changelog.pending,
    versions: detail.changelog.versions.map(entry => ({
      version: entry.version.replace(/^v/i, ""),
      releasedAt: entry.releasedAt,
      operator: entry.operator,
      lines: entry.summary,
      sections: entry.sections,
      channels: entry.channels,
      status: entry.status,
      withdrawnAt: entry.withdrawnAt,
    })),
  }

  return (
    <div className="agent-config-panel agent-detail-cards flex flex-col gap-5 px-6 pb-5">
      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("kcode.skillPreview.section.description")}</h3>
        <div className="agent-config-surface text-[14px] leading-[22px] text-text-base whitespace-pre-wrap break-words">{skill.desc}</div>
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="agent-config-section-title">{t("proto.skillDetail.releaseInfo")}</h3>
        <div className="agent-config-surface text-[14px] leading-[22px] text-text-base">
          <SkillScopeInfo skill={skill} />
        </div>
      </section>
      {detail.location && (
        <section className="flex flex-col gap-3">
          <h3 className="agent-config-section-title">{t("kcode.skillPreview.section.directory")}</h3>
          <div className="agent-config-surface flex items-center justify-between gap-3 text-[14px] leading-[22px] text-text-base">
            <button
              type="button"
              className="min-w-0 font-mono text-[13px] text-[var(--primary-600)] break-all text-left hover:underline cursor-pointer inline-flex items-center gap-1 border-none bg-transparent p-0"
              title={t("kcode.project.openFolder")}
              onClick={() => window.alert(t("proto.skillDetail.openFolderAlert", { path: detail.location ?? "" }))}
            >
              {detail.location}
            </button>
            {/* 与业务组件详情一致：右侧复制图标 */}
            <Tooltip value={t("proto.skillDetail.copyPath")} placement="top" gutter={4}>
              <button
                type="button"
                aria-label={t("proto.skillDetail.copyPath")}
                onClick={() => {
                  void navigator.clipboard?.writeText(detail.location ?? "")
                  showToast({ description: t("proto.skillDetail.copied") })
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
      )}
      <ChangelogSection changelog={changelog} pendingLabel={t("proto.skillDetail.localChanges")} />
    </div>
  )
}
