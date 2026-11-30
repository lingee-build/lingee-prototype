import { guardUpgrade, UpgradeCard } from "@/features/artifact-upgrade/UpgradeGate"
import { useState } from "react"
import { TeamAvatar } from "@/features/dev-agent/AgentPicker"
type Purpose = "business" | "dev" | "devTeam"
const isDevLike = (a: Agent) => a.purpose === "dev" || a.purpose === "devTeam"
import { useLocation } from "react-router"
import { CapsuleTag, Empty, Tile, useDialog } from "@/ui"
import { useDevAgents } from "@/stores/dev-agents"
import { FilterSelect } from "@/features/dev-agent/FilterSelect"
import { ASSET_STATUS_LABEL, assetStatus, tenantFlag, useStartDevSession } from "@/features/dev-agent/use-dev-agent"
import { Icon, Tooltip } from "@/ui"
import { useDevAgentActions } from "@/features/dev-agent/actions"
import { publicUrl } from "@/lib/public-url"
import { useT } from "@/i18n"
import type { Agent } from "@/mock/fixtures/dev"
import { agentService } from "@/services"
import { AgentDetailDialog } from "@/features/agent-config/AgentDetailDialog"
import { pickAvatar } from "@/features/agent-config/form"
import { DEV_GRID, DevPageLayout } from "@/features/dev-page/DevPageLayout"
import { useDevList } from "@/features/dev-page/use-dev-list"
import { useStartSession } from "@/features/dev-page/use-start-session"
import { AgentCardActions } from "./AgentCardActions"

const TABS = ["all", "saved", "submitted", "published", "rejected"]
/** 开发智能体 / 团队的状态筛选：资产状态 + 租户级审核状态 */
const DEV_FILTERS = [{ value: "all", label: "全部状态" }, { value: "draft", label: "草稿" }, { value: "published", label: "已发布" }, { value: "updated", label: "有更新" }, { value: "pending", label: "待审核" }, { value: "rejected", label: "已驳回" }]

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
  const devMatch = (id: string, tab: string) => tab === "pending" || tab === "rejected" ? tenantFlag(devState.records, id) === tab : assetStatus(devState, id) === tab
  const records = useDevAgents((s) => s.records)
  // 页签按用途分：业务智能体 / 开发智能体；状态用下拉筛选（已安装的开发智能体在「发现 → 已安装」）
  const location = useLocation()
  const [purpose, setPurpose] = useState<Purpose>(() => ((location.state as { purpose?: Purpose } | null)?.purpose ?? "business"))
  const data = useDevList<Agent>({ queryKey: "agents", fetch: agentService.list, matchTab, searchText: (agent) => `${agent.name} ${agent.desc}` })

  // Build 中的智能体统一按创建时间倒序排列
  const list = [...data.list].filter((a) => (a.purpose ?? "business") === purpose && (data.tab === "all" || a.purpose === "business" || !a.purpose || devMatch(a.id, data.tab))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <DevPageLayout
      title={t("kcode.agentDev.pageTitle")}
      searchWrapperStyle={{ background: "color-mix(in srgb, var(--surface-raised-stronger-non-alpha) 64%, transparent)" }}
      addLabel={t("kcode.agentDev.add")}
      // 新建统一进入新会话，并默认选中对应的创建助手
      onAdd={() => {
        // 统一构建入口：三类都进同一个创建助手，由对话识别要创建哪一类
        useDevAgents.getState().pick({ agentId: "sys:creator", source: "system" })
        void startSession("/ai-partner-creator ")
      }}
      tabs={[{ value: "business", label: "业务智能体" }, { value: "dev", label: "开发智能体" }, { value: "devTeam", label: "开发智能体团队" }]}
      filter={<FilterSelect ariaLabel="状态筛选" value={data.tab} onChange={data.setTab}
        options={purpose === "business" ? TABS.map((value) => ({ value, label: value === "all" ? "全部状态" : t(`kcode.agentDev.tab.${value}`) })) : DEV_FILTERS} />}
      tab={purpose}
      onTabChange={(v) => { setPurpose(v as Purpose); data.setTab("all") }}
      searchValue={data.query}
      onSearchChange={data.setQuery}
      onRefresh={data.refresh}
      searchPlaceholder={t("kcode.agentDev.search")}
    >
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
              status={isDevLike(agent) ? undefined : agent.status}
              isChanged={isDevLike(agent) ? false : agent.isChanged}
              footer={(agent.tags?.length || isDevLike(agent)) ? <span className="flex w-full items-center gap-1">
                <span className="flex min-w-0 flex-wrap gap-1">{(agent.tags ?? []).slice(0, 3).map((t) => <CapsuleTag key={t}>{t}</CapsuleTag>)}{(agent.tags?.length ?? 0) > 3 && <CapsuleTag>+{agent.tags!.length - 3}</CapsuleTag>}</span>
                {isDevLike(agent) && <DevStatus id={agent.id} reason={records.find((r) => r.agentId === agent.id && r.pending?.state === "rejected")?.pending?.reason} />}
              </span> : undefined}
              nameExtra={isDevLike(agent) ? <Tooltip value="发起对话" placement="top"><button type="button" aria-label="发起对话" data-testid="tile-chat"
                onClick={(e) => { e.stopPropagation(); startDev(agent.id, agent.purpose === "devTeam" ? "agentTeam" : "personal", "personal") }}
                className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent text-[#495DFF] hover:bg-[rgba(73,93,255,0.08)]"><Icon name="chat" size="small" /></button></Tooltip> : undefined}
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

/** 开发智能体 / 团队卡片右下角：资产状态，租户审核中或被驳回时追加提示 */
function DevStatus(props: { id: string; reason?: string }) {
  const s = useDevAgents()
  const st = assetStatus(s, props.id)
  const flag = tenantFlag(s.records, props.id)
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[12px]" data-testid="dev-status">
      {flag === "pending" && <span className="text-[var(--orange-600,#d46b08)]">租户审核中</span>}
      {flag === "rejected" && <Tooltip value={`租户内共享被驳回：${props.reason ?? ""}`} placement="top"><span className="text-[var(--red-600,#d93026)]">租户已驳回</span></Tooltip>}
      {flag && <span className="text-text-weak">·</span>}
      <span className={st === "updated" ? "text-[#495DFF]" : "text-text-weak"}>{ASSET_STATUS_LABEL[st]}</span>
    </span>
  )
}
