import { guardUpgrade, UpgradeCard } from "@/features/artifact-upgrade/UpgradeGate"
import { useEffect, useState } from "react"
import { TeamAvatar } from "@/features/dev-agent/AgentPicker"
type Purpose = "business" | "dev" | "devTeam"
const isDevLike = (a: Agent) => a.purpose === "dev" || a.purpose === "devTeam"
import { useLocation } from "react-router"
import { CapsuleTag, Empty, Tile, showToast, useDialog } from "@/ui"
import { useDevAgents } from "@/stores/dev-agents"
import { FilterSelect } from "@/features/dev-agent/FilterSelect"
import { DEV_LIFECYCLE_LABEL, devLifecycle, useStartDevSession } from "@/features/dev-agent/use-dev-agent"
import type { TileStatus } from "@/ui/tile/Tile"
/** 开发智能体状态映射到卡片状态样式（与业务智能体一致） */
const LIFE_TILE: Record<string, TileStatus> = { unsubmitted: "saved", reviewing: "submitted", space: "published", tenant: "published", rejected: "rejected" }
import { AgentGuideBubble, agentTabs } from "@/features/dev-agent/AgentTypeGuide"
import { DevImportDialog } from "@/features/dev-agent/DevImportDialog"
import { BrandButton, DropdownMenu, Icon, Tooltip } from "@/ui"
import { cx } from "@/lib/cx"
import { useDevAgentActions } from "@/features/dev-agent/actions"
import { publicUrl } from "@/lib/public-url"
import { useT, type Translate } from "@/i18n"
import type { Agent } from "@/mock/fixtures/dev"
import { agentService } from "@/services"
import { AgentDetailDialog } from "@/features/agent-config/AgentDetailDialog"
import { pickAvatar } from "@/features/agent-config/form"
import { DEV_GRID, DevPageLayout } from "@/features/dev-page/DevPageLayout"
import { useDevList } from "@/features/dev-page/use-dev-list"
import { useStartSession } from "@/features/dev-page/use-start-session"
import { AgentCardActions } from "./AgentCardActions"
import { AgentMigrationImportDialog } from "@/features/agent-migration/MigrationDialog"
import { ReleaseBackupEntry } from "@/features/release-backup/ReleaseBackupDialog"
import { StandardAgentSourcesDialog } from "@/features/agent-extension/StandardAgentSourcesDialog"
import { StandardTag, syncStandardReviews } from "@/features/agent-extension/standard"
import { useAgentActions } from "@/features/agent-actions/use-agent-actions"

/** 导入按钮图标尺寸与技能页一致（14px） */
const IMPORT_ICON = "[&_[data-component=icon]]:!w-[14px] [&_[data-component=icon]]:!h-[14px]"
const CREATE_OPTIONS: Array<{ value: Purpose; label: string; desc: string; icon: "ai-partner" | "code-slash" | "artifact-stack"; tone: string; color: string }> = [
  { value: "business", label: "业务智能体", desc: "处理业务任务，发布到 Work 使用", icon: "ai-partner", tone: "bg-[rgba(73,93,255,0.08)] text-[var(--primary-600)]", color: "var(--primary-600)" },
  { value: "dev", label: "开发智能体", desc: "承担某类开发工作，在 Build 中使用", icon: "code-slash", tone: "bg-[rgba(4,181,69,0.08)] text-[#0f9d58]", color: "#0f9d58" },
  { value: "devTeam", label: "开发智能体团队", desc: "编排多个开发智能体，协作完成任务", icon: "artifact-stack", tone: "bg-[rgba(255,153,0,0.10)] text-[#d97706]", color: "#d97706" },
]
/** 「新建」下拉：三类智能体，图标 + 名称 + 一行说明；当前页签对应的类型以浅蓝底 + 蓝色名称标示默认项 */
function AgentCreateMenu(props: { current: Purpose; label: string; onSelect: (kind: Purpose) => void }) {
  return (
    <DropdownMenu placement="bottom-end" gutter={6}>
      <DropdownMenu.Trigger asChild>
        <BrandButton variant="primary" size="normal" icon="plus-fill" iconSize="xs">
          {props.label}
          <Icon name="chevron-down-16" size="small" className="ml-0.5 size-3.5" />
        </BrandButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="w-max min-w-[240px] !p-2" style={{ zIndex: 1000 }}>
          <div className="flex flex-col gap-0.5">
            {CREATE_OPTIONS.map((option) => {
              const active = option.value === props.current
              return (
                <DropdownMenu.Item
                  key={option.value}
                  aria-current={active || undefined}
                  className={cx(
                    "!h-auto !gap-3 !rounded-[12px] !py-2.5 !pl-3 !pr-5",
                    active && "!bg-[rgba(73,93,255,0.06)]",
                  )}
                  onSelect={() => props.onSelect(option.value)}
                >
                  <span className={cx("flex size-8 shrink-0 items-center justify-center rounded-[8px] [--icon-base:currentColor]", option.tone)}>
                    <Icon name={option.icon} size="small" className="size-4" style={{ color: option.color }} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <DropdownMenu.ItemLabel className={cx("text-[14px] font-medium leading-5", active ? "text-[var(--primary-600)]" : "text-text-strong")}>
                      {option.label}
                    </DropdownMenu.ItemLabel>
                    <span className="truncate text-[12px] leading-[18px] text-text-weak">{option.desc}</span>
                  </span>
                </DropdownMenu.Item>
              )
            })}
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  )
}
const TABS = ["all", "saved", "submitted", "published", "rejected"]
/** 开发智能体 / 团队的状态筛选：未提交 / 审核中 / 空间发布 / 租户发布 / 已驳回 */
const devFilters = (t: Translate) => [{ value: "all", label: t("proto.devAgentUi.filter.all") }, ...Object.entries(DEV_LIFECYCLE_LABEL).map(([value, labelKey]) => ({ value, label: t(labelKey) }))]

/**
 * 页签筛选口径（与线上一致）：
 * - 「已保存」= 从未提交的 + 本地改过还没提交的
 * - 其余页签只看云端状态，且排除本地改过的
 */
const matchTab = (agent: Agent, tab: string) => {
  // 开发智能体：状态由个人 / 团队 / 租户发布记录汇总
  // （在页面内按最新发布记录再筛一次，这里先放行）
  if (agent.purpose === "dev" || agent.purpose === "devTeam") return true
  if (tab === "saved") return agent.isChanged === true || !agent.backendStatus || agent.backendStatus === "saved"
  return agent.isChanged !== true && agent.backendStatus === tab
}

/** 智能体开发页：卡片列表 + 状态页签 + 搜索；点卡片看详情，卡片菜单里编辑 / 测试 / 提交 / 撤回 / 删除 */
export function AgentDevPage() {
  const t = useT()
  const dialog = useDialog()
  const startSession = useStartSession()
  const devActions = useDevAgentActions()
  const startDev = useStartDevSession()
  const devState = useDevAgents()
  const devMatch = (id: string, tab: string) => devLifecycle(devState.records, id) === tab
  const records = useDevAgents((s) => s.records)
  // 页签按用途分：业务智能体 / 开发智能体；状态用下拉筛选（已安装的开发智能体在「发现 → 已安装」）
  const location = useLocation()
  const [purpose, setPurpose] = useState<Purpose>(() => ((location.state as { purpose?: Purpose } | null)?.purpose ?? "business"))
  const data = useDevList<Agent>({ queryKey: "agents", fetch: agentService.list, matchTab, searchText: (agent) => `${agent.name} ${agent.desc}` })

  // Build 中的智能体统一按创建时间倒序排列
  const actions = useAgentActions(() => void data.refresh())
  // 从技能 / 业务组件「去提交智能体」跳过来：直接打开该智能体的提交
  const submitTarget = (location.state as { submitAgent?: string } | null)?.submitAgent
  useEffect(() => {
    if (!submitTarget) return
    window.history.replaceState({}, "")
    void agentService.get(submitTarget).then((agent) => agent && actions.submit(agent))
  }, [submitTarget])
  // 刷新：拉取 Console 审核结果（原型里标品二开的整包审核单在这里模拟通过）
  const refresh = async () => {
    for (const agent of await syncStandardReviews()) showToast({ variant: "success", title: t("proto.agentExtension.sync.published", { name: agent.name }), description: t("proto.agentExtension.sync.publishedDesc") })
    await data.refresh()
  }
  const openDetail = (agent: Agent) => dialog.show(() => <AgentDetailDialog agent={agent} onChanged={() => void data.refresh()} />)
  const list = [...data.list].filter((a) => (a.purpose ?? "business") === purpose && (data.tab === "all" || a.purpose === "business" || !a.purpose || devMatch(a.id, data.tab))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <DevPageLayout
      title={t("kcode.agentDev.pageTitle")}
      searchWrapperStyle={{ background: "color-mix(in srgb, var(--surface-raised-stronger-non-alpha) 64%, transparent)" }}
      tabs={agentTabs(t)}
      filter={<FilterSelect ariaLabel={t("proto.devAgentUi.filter.status")} value={data.tab} onChange={data.setTab}
        options={purpose === "business" ? TABS.map((value) => ({ value, label: value === "all" ? t("proto.devAgentUi.filter.all") : t(`kcode.agentDev.tab.${value}`) })) : devFilters(t)} />}
      tab={purpose}
      onTabChange={(v) => { setPurpose(v as Purpose); data.setTab("all") }}
      searchValue={data.query}
      onSearchChange={data.setQuery}
      onRefresh={refresh}
      searchPlaceholder={t("kcode.agentDev.search")}
      toolIcons={<ReleaseBackupEntry type="agent" agentPurpose={purpose} />}
      addBeforeAction={<>
        {purpose === "business" && <BrandButton variant="secondary" size="normal" icon="artifact-stack" iconSize="xs" className={IMPORT_ICON} data-testid="standard-agent-entry"
          onClick={() => dialog.show(() => <StandardAgentSourcesDialog onDownloaded={() => { data.setTab("all"); data.setQuery(""); void data.refresh() }} onOpenAgent={openDetail} />, undefined, { closeOnOverlayClick: false })}>{t("proto.agentExtension.entry")}</BrandButton>}
        {purpose === "business" ? <BrandButton variant="secondary" size="normal" icon="import-24" iconSize="xs" className={IMPORT_ICON} onClick={() => dialog.show(() => <AgentMigrationImportDialog onDone={() => void data.refresh()} />, undefined, { closeOnOverlayClick: false })}>导入</BrandButton> : <BrandButton variant="secondary" size="normal" icon="import-24" iconSize="xs" className={IMPORT_ICON} onClick={() => dialog.show(() => <DevImportDialog kind={purpose} onDone={() => void data.refresh()} />, undefined, { closeOnOverlayClick: false })}>导入</BrandButton>}
        {/* 新建：下拉选择要创建的智能体类型，默认选中当前页签 */}
        <AgentCreateMenu
          current={purpose}
          label={t("kcode.agentDev.add")}
          onSelect={(kind) => {
            if (kind !== purpose) { setPurpose(kind); data.setTab("all") }
            useDevAgents.getState().pick({ agentId: kind === "business" ? "sys:biz-creator" : "sys:dev-creator", source: "system" })
            void startSession("/ai-partner-creator ")
          }}
        />
      </>}
    >
      <AgentGuideBubble />
      {list.length === 0 ? (
        !data.loading && (
          <div className="flex-1 flex items-center justify-center p-2">
            <Empty description={data.filtered ? t("kcode.agentDev.empty.noMatch") : undefined} />
          </div>
        )
      ) : (
        <div className={DEV_GRID}>
          {list.map((agent) => (
            <UpgradeCard key={agent.id} id={agent.id}>
            <Tile
              className="dev-page-tile tile-filled tile-icon-40 group cursor-pointer"
              onClick={() => {
                const open = () => agent.purpose === "devTeam" ? void devActions.openDetail(agent.id) : dialog.show(() => <AgentDetailDialog agent={agent} onChanged={() => void data.refresh()} />)
                if (!guardUpgrade([agent.id], open)) open()
              }}
              icon={agent.purpose === "devTeam" ? <TeamAvatar members={agent.team?.steps.map((x) => x.agentId) ?? []} size={40} /> : <img src={publicUrl(agent.avatar || pickAvatar(agent.id))} alt="" className="shrink-0 h-[40px] w-[40px]" />}
              name={agent.name}
              desc={agent.desc}
              status={isDevLike(agent) ? LIFE_TILE[devLifecycle(records, agent.id)] : agent.status}
              statusLabel={isDevLike(agent) ? t(DEV_LIFECYCLE_LABEL[devLifecycle(records, agent.id)]) : undefined}
              isChanged={isDevLike(agent) ? false : agent.isChanged}
              footer={agent.tags?.length || agent.origin ? <span className="flex w-full items-center gap-1">
                <StandardTag origin={agent.origin} />
                <span className={isDevLike(agent) ? "flex min-w-0 flex-nowrap gap-1 overflow-hidden" : "flex min-w-0 flex-wrap gap-1"}>{(agent.tags ?? []).slice(0, isDevLike(agent) ? 2 : 3).map((t) => <CapsuleTag key={t} className={isDevLike(agent) ? "shrink truncate whitespace-nowrap min-w-0" : undefined}>{t}</CapsuleTag>)}{!isDevLike(agent) && (agent.tags?.length ?? 0) > 3 && <CapsuleTag>+{agent.tags!.length - 3}</CapsuleTag>}</span>
              </span> : undefined}
              nameExtra={isDevLike(agent) ? <Tooltip value={t("proto.devAgentUi.startChat")} placement="top"><button type="button" aria-label={t("proto.devAgentUi.startChat")} data-testid="tile-chat"
                onClick={(e) => { e.stopPropagation(); startDev(agent.id, agent.purpose === "devTeam" ? "agentTeam" : "personal", "personal") }}
                className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent text-[#495DFF] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-[rgba(73,93,255,0.08)]"><Icon name="chat" size="small" /></button></Tooltip> : undefined}
              backendStatus={agent.backendStatus}
              changedTipText={(status) => t(`kcode.agentDev.changedTip.${status}`)}
              reason={isDevLike(agent) ? records.find((r) => r.agentId === agent.id && r.pending?.state === "rejected")?.pending?.reason : agent.rejectionRemark}
              action={<AgentCardActions agent={agent} onChanged={() => void data.refresh()} />}
            />
            </UpgradeCard>
          ))}
        </div>
      )}
    </DevPageLayout>
  )
}
