import { BrandButton, Empty, Icon, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { useQuery } from "@tanstack/react-query"
import { McpAppDetailDialog } from "@/features/mcp-app-detail/McpAppDetailDialog"
import { mcpAppService, skillService } from "@/services"
import { marketLocalState, type MarketLocalState } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import type { AgentSkill, Skill } from "@/mock/fixtures/dev"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { AddSkillDialog } from "./AddSkillDialog"
import { SkillDetailDialog } from "@/features/skill-detail/SkillDetailDialog"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import type { TabProps } from "./form"

/**
 * 技能来源 + 状态小标签。
 * - 商城技能：「商城技能」，本地发布后又修改显示「已保存」，更新审核中显示「审核中」
 * - 其余：「本地技能 | 已发布 / 审核中 / 未发布」
 */
export function SkillTags(props: { source?: AgentSkill["source"]; status?: AgentSkill["publishStatus"]; localState?: MarketLocalState }) {
  const t = useT()
  const cloud = props.source === "marketplace"
  const divider = <span className="shrink-0 w-px h-[10px]" style={{ background: "var(--border-weak-base)" }} />
  if (cloud)
    return (
      <>
        <span className="shrink-0 text-[12px] leading-[18px]" style={{ color: "var(--text-base)" }}>{t("kcode.agentConfig.skills.sourceCloud")}</span>
        {props.localState && divider}
        {props.localState === "changed" && <span className="shrink-0 text-[12px] leading-[18px] text-[var(--text-base)]" title={t("proto.agentConfig.savedChangedHint")}>{t("proto.agentConfig.saved")}</span>}
        {props.localState === "reviewing" && <span className="shrink-0 text-[12px] leading-[18px]" style={{ color: "rgba(41,112,255,1)" }}>{t("proto.agentConfig.reviewing")}</span>}
      </>
    )
  const status =
    props.localState === "changed"
      ? { label: t("proto.agentConfig.saved"), color: "var(--text-base)" }
      : props.localState !== "reviewing" && props.status === "published"
      ? { label: t("kcode.agentConfig.skills.statusPublished"), color: "rgba(4,181,69,1)" }
      : props.localState === "reviewing" || props.status === "reviewing"
        ? { label: t("kcode.agentConfig.skills.statusReviewing"), color: "rgba(41,112,255,1)" }
        : { label: t("kcode.agentConfig.skills.statusUnpublished"), color: "var(--text-base)" }
  return (
    <>
      <span className="shrink-0 text-[12px] leading-[18px]" style={{ color: "var(--text-base)" }}>{t("kcode.agentConfig.skills.sourceLocal")}</span>
      {props.status && divider}
      {props.status && <span className="shrink-0 text-[12px] leading-[18px]" style={{ color: status.color }}>{status.label}</span>}
    </>
  )
}
/** 技能数量超过该值时提示合并同类技能 */
const SKILL_WARN_LIMIT = 15
/** 「技能」页签：已挂的技能列表，悬停出现移除按钮；「添加」打开技能选择弹窗 */
export function SkillConfigTab(props: TabProps & { projectId: string; agentId?: string }) {
  const t = useT()
  const dialog = useDialog()
  const { form, set, readonly } = props
  const overLimit = form.skills.length > SKILL_WARN_LIMIT
  const warnText = t("proto.agentConfig.skillsOverLimit", { count: SKILL_WARN_LIMIT })
  // 商城技能需校验是否有改动，用实时技能数据计算状态
  const all = useQuery({ queryKey: ["skills"], queryFn: skillService.list, staleTime: 0 })
  const localOf = (name: string) => all.data?.find((x) => x.name === name)
  const codes = new Set(form.skills.map(s => localOf(s.skillName)?.componentRef).filter(Boolean))
  const apps = useQuery({ queryKey: ["mcp-apps"], queryFn: mcpAppService.list, enabled: codes.size > 0 })
  const editSession = useEditSession()
  const openDetail = (name: string) => {
    const skill = localOf(name)
    if (!skill) return
    const editDraft = (extra = "") => {
      const draft = t("kcode.skillDev.edit.draft", { name: skill.displayName })
      void editSession({ title: draft.replace(/[:：]\s*$/, ""), draft: `/kingdee-skill-creator ${draft}${extra}`, projectId: skill.projectId, target: { kdskill: skill.id } })
    }
    dialog.show(() => <SkillDetailDialog skill={skill} onEdit={() => editDraft()} onFix={(brief) => editDraft(` 检测未通过：${brief.name}（${brief.origin}）${brief.suggestion ? `。建议：${brief.suggestion}` : ""}`)} />)
  }

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {(!readonly || overLimit) && (
        <div className="shrink-0 flex items-center gap-3 min-w-0">
          {!readonly && (
          <BrandButton
            variant="auxiliary"
            size="normal"
            icon="plus-16"
            iconSize="small"
            onClick={() => dialog.show(() => <AddSkillDialog projectId={props.projectId} agentId={props.agentId} selected={form.skills} onConfirm={(skills) => set({ skills })} />)}
          >
            {t("kcode.agentConfig.skills.addBtn")}
          </BrandButton>
          )}
          {overLimit && (
            <div role="status" className="flex flex-1 min-w-0 items-center gap-1.5 h-8 px-3 rounded-[8px] bg-[var(--orange-50)] text-[12px] leading-[18px] text-[var(--orange-600)]" title={warnText}>
              <Icon name="warning-circle" size="small" className="size-4 shrink-0 text-[var(--orange-600)]" />
              <span className="truncate">{warnText}</span>
            </div>
          )}
        </div>
      )}
      {codes.size > 0 && (
        <div className="text-[12px] leading-5 text-text-weak">
          已关联 {form.skills.length} 个技能 · {codes.size} 个业务组件
        </div>
      )}
      {form.skills.length === 0 ? (
        <Empty className="py-12" />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-3">
          {form.skills.map((skill) => {
            const code = localOf(skill.skillName)?.componentRef
            const app = code && apps.data?.find(a => a.appCode === code)
            return (
              <div key={skill.id} onClick={() => openDetail(skill.skillName)} className={`group flex flex-col ${skill.builtin ? "" : "cursor-pointer"} agent-config-list-card hover:border-[#C7CAFF] border border-[var(--border-weak-base)] bg-[var(--input-base)] px-4 py-3`}>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                    <DynamicSkillIcon name={skill.name} size={40} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[14px] leading-5 font-medium text-text-strong select-text mr-1" title={skill.name}>
                        {skill.name}
                      </span>
                      {skill.builtin
                        ? <span className="shrink-0 text-[12px] leading-[18px] text-text-weak" data-testid="builtin-skill-tag">{t("proto.agentExtension.builtin.tag")}</span>
                        : <SkillTags source={skill.source} status={skill.publishStatus} localState={marketLocalState(localOf(skill.skillName))} />}
                    </div>
                    <span className="text-12-regular text-text-weak truncate" title={skill.desc}>
                      {skill.desc}
                    </span>
                    {code && (
                      <button
                        type="button"
                        disabled={!app}
                        title={app ? `业务组件：${app.appName}` : code}
                        onClick={event => {
                          event.stopPropagation()
                          if (app) dialog.show(() => <McpAppDetailDialog app={app} onChanged={() => void apps.refetch()} />)
                        }}
                        className="mt-1.5 inline-flex max-w-full items-center gap-1 self-start rounded-md bg-transparent p-0 text-[12px] leading-[18px] text-[var(--neutral-600)] [--icon-fill:var(--neutral-500)] cursor-pointer hover:text-[var(--primary-600)] hover:[--icon-fill:var(--primary-600)] disabled:cursor-default disabled:text-text-weak disabled:hover:text-text-weak"
                      >
                        <Icon name="cube" size="small" />
                        <span className="truncate">{app ? app.appName : apps.isPending ? "加载中…" : "组件不可用"}</span>
                      </button>
                    )}
                  </div>
                  {!skill.builtin && !readonly && (
                    <button
                      type="button"
                      className="hidden group-hover:flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg [--icon-fill:var(--text-secondary)] hover:bg-[rgba(255,158,166,0.12)] hover:[--icon-fill:var(--text-on-error-base)]"
                      onClick={(e) => { e.stopPropagation(); set({ skills: form.skills.filter((x) => x.id !== skill.id) }) }}
                    >
                      <Icon name="trash-fill" size="small" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
