import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { BrandButton, Dialog, DropdownMenu, Icon, useDialog } from "@/ui"
import { useT, type Translate } from "@/i18n"
import { cx } from "@/lib/cx"
import type { Agent, Skill, SkillScope } from "@/mock/fixtures/dev"
import { consoleScopeService } from "@/services"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { ReleaseBackupHint } from "@/features/release-backup/ReleaseBackupDialog"
import { channelStatusOf, entCloudOf } from "./channel-status"

/**
 * 技能发布范围：「上架商城」「下发 Build」两个独立开关。
 * - Build 不存范围，展示时都从 Console 实时取；只有首次发布时由 Build 带上值。
 * - 首次发布默认：智能体可见 + 市场可见，可改。
 * - 随智能体首次发布：两个都不开，不能改。
 * - 发布后只能由企业管理员在 Console 修改。
 * - 审核锁：同一个技能同一时间只能在一个审核单里（单独提交或随某个智能体提交）。
 */
export const SCOPE_HINT_FIRST = "proto.skillScope.hintFirst"
export const SCOPE_HINT_UPDATE = "proto.skillScope.hintUpdate"
export const SCOPE_HINT_AGENT = ""
export const SCOPE_HINT_CONSOLE = "proto.skillScope.hintConsole"
export const PACKAGE_SCOPE_NOTE = "proto.skillScope.packageNote"

/** 首次发布 = 从未发布过。首次提交被驳回或撤回后再提交仍算首次；发布后的修改被驳回则不算 */
export const isFirstSubmission = (skill: Pick<Skill, "everPublished">) => !skill.everPublished
/** 首次发布的默认值：智能体可见 + 市场可见 */
export const defaultScopeOf = (): SkillScope => ({ mall: true, build: false })

/** 技能的本地状态：已保存（发布后有修改未提交）/ 审核中 / 正常 */
export type MarketLocalState = "changed" | "reviewing" | undefined
export const marketLocalState = (skill?: Pick<Skill, "entChanged" | "enterpriseStatus">): MarketLocalState => !skill ? undefined : skill.entChanged ? "changed" : skill.enterpriseStatus === "submitted" ? "reviewing" : undefined


/** 发布范围的三个取值；「智能体可见」固定勾选 */
export const SCOPE_OPTIONS: Array<{ key: "agent" | keyof SkillScope; labelKey: string; descKey: string }> = [
  { key: "agent", labelKey: "proto.skillScope.option.agent", descKey: "proto.skillScope.option.agentDesc" },
  { key: "mall", labelKey: "proto.skillScope.option.mall", descKey: "proto.skillScope.option.mallDesc" },
  { key: "build", labelKey: "proto.skillScope.option.build", descKey: "proto.skillScope.option.buildDesc" },
]
export const scopeLabels = (value: SkillScope, t: Translate) => SCOPE_OPTIONS.filter((o) => o.key === "agent" || value[o.key]).map((o) => t(o.labelKey))

/** 发布范围下拉（多选）：样式对齐「默认模型等级」下拉——触发器是文字 + 箭头，每项两行，左侧多选框 */
export function ScopeChecks(props: { value: SkillScope; onChange: (value: SkillScope) => void; disabled?: boolean; readOnly?: boolean; compact?: boolean }) {
  const t = useT()
  const text = scopeLabels(props.value, t).join(t("proto.session.listSeparator"))
  const size = props.compact ? "text-[12px] leading-[18px]" : "text-[14px] leading-5"
  if (props.readOnly) return <div className={cx("flex h-8 items-center px-2 text-text-strong", size)}>{text}</div>
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu placement="bottom-end" gutter={4}>
        <DropdownMenu.Trigger
          disabled={props.disabled}
          className={cx(
            "flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-text-strong transition-colors duration-150 hover:bg-[var(--surface-base)] [&[data-expanded]]:bg-[var(--surface-base)] disabled:cursor-not-allowed disabled:opacity-50",
            size,
          )}
        >
          <span className="max-w-[260px] truncate">{text}</span>
          <Icon name="chevron-down-16" size="small" className="text-text-weak" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="model-level-menu" style={{ minWidth: 260, padding: 3, zIndex: 1000 }}>
            {SCOPE_OPTIONS.map((option) => {
              const fixed = option.key === "agent"
              const checked = fixed || props.value[option.key as keyof SkillScope]
              return (
                <DropdownMenu.Item
                  key={option.key}
                  onSelect={(e) => { e.preventDefault(); if (!fixed) props.onChange({ ...props.value, [option.key]: !checked }) }}
                  style={{ height: "auto", flexDirection: "column", alignItems: "stretch", gap: 2, padding: "8px 12px", borderRadius: 20, cursor: fixed ? "default" : undefined }}
                >
                  <div className="flex items-center gap-2.5">
                    <input type="checkbox" readOnly tabIndex={-1} checked={checked} disabled={fixed} className="pointer-events-none size-4 shrink-0 accent-[#495DFF]" />
                    <span className="min-w-0 flex-1 truncate text-[15px] leading-[22px] font-[500] text-text-strong">{t(option.labelKey)}</span>
                  </div>
                  <span className="pl-[26px] text-[12px] leading-4 text-text-weak">{t(option.descKey)}{fixed ? t("proto.skillScope.fixedLocked") : ""}</span>
                </DropdownMenu.Item>
              )
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
    </div>
  )
}

/** 提交技能第 1 步：选择路径（企业分发 / 个人自用）。卡内不带状态行；弹窗底部提示条展示当前选中通道的状态（版本状态 + 以该通道上次提交为基准的比对），点选另一通道切换内容，打开时默认显示企业通道 */
export function SkillSubmitPathDialog(props: { skill: Skill; onConfirm: (route: "enterprise" | "personal") => void }) {
  const t = useT()
  const dialog = useDialog()
  const [route, setRoute] = useState<"enterprise" | "personal">("enterprise")
  const { skill } = props
  const channel = channelStatusOf(skill, route)
  const option = (value: "enterprise" | "personal", icon: "building" | "user", iconClass: string) => {
    return (
      <button
        type="button"
        onClick={() => setRoute(value)}
        className={cx(
          "w-full cursor-pointer rounded-[16px] border-2 bg-transparent px-5 py-5 text-left",
          route === value ? "border-[#495DFF]" : "border-[var(--border-weak-base)]",
        )}
      >
        <div className="flex items-center gap-2">
          <span className={cx("flex size-7 items-center justify-center rounded-[8px]", iconClass)}>
            <Icon name={icon} size="small" className="size-4" />
          </span>
          <span className="text-[16px] font-medium text-text-strong">{t(`kcode.skillSubmit.pathSelect.${value}`)}</span>
        </div>
        <div className="mt-2 text-[13px] leading-[20px] text-text-weak">{t(`kcode.skillSubmit.pathSelect.${value}Desc`)}</div>
      </button>
    )
  }
  return (
    <Dialog title={t("kcode.skillSubmit.pathSelect.title")} fit className="w-[520px] !rounded-[24px] overflow-hidden">
      <div className="space-y-3 px-5 pb-5">
        {option("enterprise", "building", "bg-[rgba(73,93,255,0.08)] text-[#495DFF]")}
        {option("personal", "user", "bg-[var(--orange-50)] text-[var(--orange-600)]")}
        {/* 通道状态提示条（PRD 需求项 3）：承接原卡内状态行，跟随选中通道切换；统一信息条样式（淡蓝底 + info 图标），不按内容分色 */}
        {/* 驳回原因不进提示条（v1.31 决策）：走卡片云 hover 与技能详情弹窗 */}
        <div className="flex items-start gap-2 rounded-[12px] bg-[rgba(73,93,255,0.06)] px-3 py-2.5">
          <Icon name="info-fill" size="small" className="size-4 shrink-0 text-[var(--primary-600)]" />
          <span className="text-[13px] leading-[20px] text-text-base">{channel.text}</span>
        </div>
        <div className="flex justify-end gap-3 pt-6">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("kcode.skillSubmit.pathSelect.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" onClick={() => { dialog.close(); props.onConfirm(route) }}>{t("kcode.skillSubmit.pathSelect.next")}</BrandButton>
        </div>
      </div>
    </Dialog>
  )
}

/** 已发布技能的当前发布范围（从 Console 取，只读），批量列表行尾用 */
export function CurrentScope(props: { name: string }) {
  const t = useT()
  const query = useQuery({ queryKey: ["consoleScope", props.name], queryFn: () => consoleScopeService.get(props.name), staleTime: 0, gcTime: 0, retry: false })
  if (query.isError) return <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-[12px] text-[var(--orange-600)]" onClick={(e) => { e.preventDefault(); void query.refetch() }}>{t("proto.skillScope.loadFailed")}</button>
  if (query.isPending) return <span className="inline-block h-3 w-20 animate-pulse rounded bg-[var(--neutral-130)]" />
  return <span title={t(SCOPE_HINT_UPDATE)}><ScopeChecks compact readOnly value={query.data} onChange={() => undefined} /></span>
}

/** 单个技能企业分发的第 1 步「发布范围」：技能和发布范围合在一张卡片里；已发布的技能从 Console 取当前值，只读 */
export function MarketScopeStep(props: { skill: Skill; scope: SkillScope; onChange: (scope: SkillScope) => void; referencedBy?: string }) {
  const t = useT()
  const first = isFirstSubmission(props.skill)
  const current = useQuery({
    queryKey: ["consoleScope", props.skill.name],
    queryFn: () => consoleScopeService.get(props.skill.name),
    enabled: !first,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  return (
    <div className="rounded-xl border border-[var(--border-weak-base)]">
      <div className="flex items-center gap-3 px-4 py-3">
        <DynamicSkillIcon name={props.skill.displayName} size={36} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium text-text-strong">{props.skill.displayName}</div>
          <div className="text-[12px] text-text-weak">{t(first ? "proto.skillScope.firstRelease" : "proto.skillScope.updateContent")}</div>
        </div>
      </div>
      <div className="mx-4 h-px bg-[var(--border-weak-base)]" />
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[14px] leading-5 text-text-strong">{t("proto.skillScope.scopeLabel")}</span>
          {first && <span className="text-[12px] leading-4 text-text-weak">{t(SCOPE_HINT_FIRST)}</span>}
        </div>
        {first ? (
          <ScopeChecks value={props.scope} onChange={props.onChange} />
        ) : current.isError ? (
          <button type="button" className="shrink-0 cursor-pointer border-none bg-transparent p-0 text-[13px] text-[var(--orange-600)]" onClick={() => void current.refetch()}>{t("proto.skillScope.loadFailed")}</button>
        ) : current.isPending ? (
          <span className="h-4 w-24 shrink-0 animate-pulse rounded bg-[var(--neutral-130)]" />
        ) : (
          <ScopeChecks value={current.data} onChange={() => undefined} readOnly />
        )}
      </div>
    </div>
  )
}

/** 详情里的发布范围：每次打开从 Console 获取，未发布时保留明确的空状态。 */
export function SkillScopeInfo(props: { skill: Skill }) {
  const t = useT()
  const query = useQuery({
    queryKey: ["consoleScope", props.skill.name],
    queryFn: () => consoleScopeService.get(props.skill.name),
    enabled: !!props.skill.everPublished,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[14px] leading-5 text-text-strong">{t("proto.skillScope.scopeLabel")}</span>
        <span className="text-[12px] leading-4 text-text-weak">{t(SCOPE_HINT_FIRST)}</span>
      </div>
      {!props.skill.everPublished ? (
        <span className="shrink-0 px-2 text-[14px] leading-5 text-text-weak">{t(props.skill.personalInstalled ? "proto.skillScope.personalOnly" : "proto.skillScope.notPublished")}</span>
      ) : query.isError ? (
        <button type="button" className="shrink-0 cursor-pointer border-none bg-transparent p-0 text-[13px] text-[var(--orange-600)]" onClick={() => void query.refetch()}>{t("proto.skillScope.loadFailed")}</button>
      ) : query.isPending ? (
        <span className="h-4 w-24 shrink-0 animate-pulse rounded bg-[var(--neutral-130)]" />
      ) : (
        <ScopeChecks value={query.data} onChange={() => undefined} readOnly />
      )}
    </div>
  )
}

/** 智能体提交前校验：引用的技能都已发布且没有未提交的修改，智能体才能提交 */
export type SkillReadiness = "ready" | "unpublished" | "changed" | "rejected" | "reviewing"
export const skillReadiness = (skill: Skill): SkillReadiness =>
  skill.enterpriseStatus === "submitted" ? "reviewing"
    : skill.enterpriseStatus === "rejected" ? "rejected"
      : skill.enterpriseStatus === "withdrawn" ? "changed"
        : !skill.everPublished ? "unpublished"
          : entCloudOf(skill) ? "changed" : "ready"

const READINESS_TEXT: Record<Exclude<SkillReadiness, "ready">, { sub: string; action?: string }> = {
  unpublished: { sub: "proto.skillScope.readiness.unpublished", action: "proto.skillScope.readiness.goSubmit" },
  changed: { sub: "proto.skillScope.readiness.changed", action: "proto.skillScope.readiness.goSubmit" },
  rejected: { sub: "proto.skillScope.readiness.rejected", action: "proto.skillScope.readiness.goFix" },
  reviewing: { sub: "proto.skillScope.readiness.reviewing" },
}

function SkillRow(props: { skill: Skill; sub: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--border-weak-base)] px-3 py-3">
      <DynamicSkillIcon name={props.skill.displayName} size={36} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-medium text-text-strong">{props.skill.displayName}</div>
        <div className="text-[12px] leading-[18px] text-text-weak">{props.sub}</div>
      </div>
      {props.right}
    </div>
  )
}

/** 提交智能体：只提交智能体本身。引用的技能需全部已发布、无未提交修改 */
export function AgentSubmitCheckDialog(props: { agent: Agent; skills: Skill[]; onConfirm: () => void; onGoSubmit: (skill: Skill) => void }) {
  const t = useT()
  const dialog = useDialog()
  const pending = props.skills.filter((skill) => skillReadiness(skill) !== "ready")
  const ready = props.skills.filter((skill) => skillReadiness(skill) === "ready")
  return (
    <Dialog title={t("proto.skillScope.submitTitle")} fit className="w-[560px] !rounded-[24px] overflow-hidden">
      <div className="space-y-4 px-5 pb-5">
        <section>
          <div className="mb-2 text-[14px] font-medium text-text-strong">{t("proto.skillScope.agentLabel")}</div>
          <div className="rounded-xl border border-[var(--border-weak-base)] px-3 py-3 text-[14px] font-medium text-text-strong">{props.agent.name}</div>
        </section>
        <section>
          <div className="mb-2 text-[14px] font-medium text-text-strong">{t("proto.skillScope.referencedSkills")} <span className="font-normal text-text-weak">{props.skills.length}</span></div>
          <div className="max-h-[360px] space-y-2 overflow-y-auto">
            {pending.map((skill) => {
              const text = READINESS_TEXT[skillReadiness(skill) as Exclude<SkillReadiness, "ready">]
              return (
                <SkillRow
                  key={skill.id}
                  skill={skill}
                  sub={<span className="text-[var(--orange-600)]">{t(text.sub)}</span>}
                  right={text.action && <BrandButton variant="auxiliary" size="small" onClick={() => { dialog.close(); props.onGoSubmit(skill) }}>{t(text.action)}</BrandButton>}
                />
              )
            })}
            {ready.map((skill) => <SkillRow key={skill.id} skill={skill} sub={t("proto.skillScope.readiness.published")} />)}
          </div>
          {pending.length > 0 && <div className="mt-2 text-[12px] leading-[18px] text-text-weak">{t("proto.skillScope.needAllSkillsApproved")}</div>}
        </section>
        <ReleaseBackupHint type="agent" />
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("proto.skillScope.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" disabled={pending.length > 0} onClick={() => { dialog.close(); props.onConfirm() }}>{t("proto.skillScope.confirmSubmit")}</BrandButton>
        </div>
      </div>
    </Dialog>
  )
}
