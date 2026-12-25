import { useState, type ReactNode } from "react"
import { useNavigate } from "react-router"
import { DropdownMenu, Icon } from "@/ui"
import { useT } from "@/i18n"
import { publicUrl } from "@/lib/public-url"
import { useDevAgents } from "@/stores/dev-agents"
import { devStore } from "@/mock/dev-store"
import { addedAgents, addedTeamIds, lookupAgentSync, teamsOf, useAgentLookup } from "./use-dev-agent"

/** 团队头像：叠放前两位成员头像，超出显示 +N */
export function TeamAvatar(props: { members: string[]; size?: number }) {
  const { lookup } = useAgentLookup()
  const size = props.size ?? 20
  const list = props.members.map(lookup).filter(Boolean).slice(0, 2)
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {list.map((a, i) => (
        <img key={a!.id} src={publicUrl(a!.avatar)} alt="" className="absolute rounded-full border border-white" style={{ width: size * 0.7, height: size * 0.7, left: i * size * 0.3, top: i * size * 0.3 }} />
      ))}
      {props.members.length > 2 && size >= 28 && <span className="absolute right-[-4px] bottom-[-2px] rounded-full bg-[var(--neutral-700)] px-[3px] text-[8px] leading-[11px] text-white">+{props.members.length - 2}</span>}
    </span>
  )
}

/**
 * 「+」菜单里的「开发智能体」子菜单：搜索；「最近选择」（按最后使用时间倒序，可清空）、分隔线、其余（默认顺序）；团队靠叠放头像区分，不加文字标记；底部进入开发能力管理。
 * 仅新建会话时出现；会话创建后不支持中途切换。
 */
const RECENT_LIMIT = 3
export function AgentSubMenu() {
  const t = useT()
  const navigate = useNavigate()
  const store = useDevAgents()
  const { lookup, mine, agents: all } = useAgentLookup()
  const [q, setQ] = useState("")
  const match = (name: string) => !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase())
  const teamIds = addedTeamIds(store, all)
  // 团队与智能体合成一个列表：最近选择（按最后使用时间倒序，最多 3 个）在前；其余按加入列表的时间倒序，不区分官方预置与自己添加
  type Entry = { id: string; name: string; avatar: ReactNode; onSelect: () => void }
  const entries: Entry[] = [
    ...teamsOf(all).filter((x) => teamIds.includes(x.id)).map((x) => ({
      id: x.id, name: x.name, avatar: <TeamAvatar members={x.members} />,
      onSelect: () => store.pick({ agentId: x.id, source: "agentTeam" }),
    })),
    ...addedAgents(store, mine).flatMap((a) => {
      const info = lookup(a.agentId)
      return info ? [{
        id: a.agentId, name: info.name, avatar: <img src={publicUrl(info.avatar)} alt="" className="size-5 rounded-full" />,
        onSelect: () => { store.setSpace(a.spaceId); store.pick({ agentId: a.agentId, source: a.source }) },
      }] : []
    }),
  ].filter((x) => match(x.name))
  // 加入列表的时间：安装时间 > 自建资产的创建时间；官方预置没有时间，视为开通时就在，排最后并保持官方顺序（稳定排序）
  const joinedAt = (id: string) => store.installs.find((i) => i.agentId === id)?.installedAt ?? all.find((a) => a.id === id)?.createdAt ?? ""
  entries.sort((x, y) => joinedAt(y.id).localeCompare(joinedAt(x.id)))
  // 「最近选择」最多 3 个，超出的回到下方按默认顺序排列，避免挤占子菜单可视区
  const used = entries.filter((x) => store.lastUsed[x.id]).sort((x, y) => store.lastUsed[y.id] - store.lastUsed[x.id]).slice(0, RECENT_LIMIT)
  const unused = entries.filter((x) => !used.includes(x))
  // 6 行 × 32px + 5 个 2px 间距；有「最近选择」时再加标题行（20px）与分隔线（9px）的高度，保证仍露出 6 个选项
  const listMaxHeight = 6 * 32 + 5 * 2 + (used.length ? 20 + 2 + (unused.length ? 9 + 2 : 0) : 0)
  const item = (x: Entry) => (
    <DropdownMenu.Item key={x.id} className={row} onSelect={x.onSelect}>
      {x.avatar}
      <span className="flex-1 truncate">{x.name}</span>
      {store.picked?.agentId === x.id && <Icon name="check-small" size="small" />}
    </DropdownMenu.Item>
  )
  const row = "flex items-center gap-2 px-2 cursor-pointer text-[14px] leading-[20px] text-[var(--neutral-700)]"
  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className={`${row} justify-between`} data-testid="agent-submenu-trigger">
        <span className="flex items-center gap-1">
          <Icon name="multi-user" size="small" className="text-[var(--neutral-600)]" />
          {t("proto.devAgentUi.purpose.devTeam")}
        </span>
        <Icon name="chevron-right" size="small" />
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent className="w-[240px] p-1 rounded-[16px] flex flex-col gap-[2px]" data-testid="agent-submenu">
          <div className="pb-1">
            <div className="flex h-8 items-center gap-1 rounded-[10px] border border-[var(--border-weak-base)] px-2">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder={t("proto.devAgentUi.picker.searchPlaceholder")}
                className="min-w-0 flex-1 border-none bg-transparent text-[13px] outline-none"
              />
              <Icon name="search-16" size="small" className="text-[var(--neutral-400)]" />
            </div>
          </div>
          {/* 列表区：最多露出 6 个选项，超出在区域内滚动；搜索框与「开发能力管理」固定 */}
          <div className="menu-scroll flex shrink-0 flex-col gap-[2px] overflow-y-auto" style={{ maxHeight: listMaxHeight, width: "calc(100% + 4px)" /* 多出的 4px 正好放滚动条，落在容器右内边距里，内容宽度与搜索框一致 */ }} data-testid="agent-submenu-list">
            {/* 最近选择：样式与「引用知识」一致，无记录时不显示 */}
            {used.length > 0 && (
              <div className="flex items-center justify-between px-2 pt-1">
                <span className="text-[11px] leading-4 text-[var(--neutral-400)]">{t("proto.devAgentUi.picker.recent")}</span>
                <span
                  role="button"
                  tabIndex={0}
                  className="flex cursor-pointer items-center gap-1 text-[11px] leading-4 text-[var(--neutral-400)] hover:text-[var(--neutral-600)] [--icon-fill:currentColor]"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); store.clearLastUsed() }}
                >
                  <Icon name="trash-16" size="xs" className="shrink-0" />
                  {t("proto.devAgentUi.picker.clearRecent")}
                </span>
              </div>
            )}
            {used.map(item)}
            {used.length > 0 && unused.length > 0 && <DropdownMenu.Separator className="mx-2" />}
            {unused.map(item)}
          </div>
          {!entries.length && <div className="px-2 py-3 text-center text-[12px] text-text-weak">{t("proto.devAgentUi.picker.empty")}</div>}
          <DropdownMenu.Separator className="mx-2" />
          <DropdownMenu.Item className={row} onSelect={() => navigate("/dev/tools")}>
            <Icon name="settings-gear" size="small" className="text-[var(--neutral-600)]" />
            <span className="flex-1">{t("proto.devAgentUi.picker.manage")}</span>
            <Icon name="chevron-right" size="small" />
          </DropdownMenu.Item>
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  )
}

/** 已选的开发智能体 / 团队胶囊：悬停可清除，恢复 Build 默认智能体 */
export function PickedAgentChip() {
  const t = useT()
  const { picked, pick } = useDevAgents()
  useAgentLookup()
  if (!picked) return null
  const info = lookupAgentSync(picked.agentId)
  if (!info) return null
  const team = picked.source === "agentTeam" ? teamsOf(devStore.agents).find((t) => t.id === picked.agentId) : undefined
  return (
    <span className="group inline-flex items-center gap-1.5 rounded-[12px] px-2 hover:bg-[var(--neutral-50)]" style={{ height: 32 }} data-testid="picked-agent">
      {team ? <TeamAvatar members={team.members} size={18} /> : "avatar" in info && <img src={publicUrl(info.avatar)} alt="" className="size-[18px] rounded-full" />}
      <span className="max-w-[180px] truncate text-[14px] font-[500] text-[var(--text-color-secondary-82)]">{info.name}</span>
      <button type="button" aria-label={t("proto.devAgentUi.picker.clear")} onClick={() => pick(undefined)} className="hidden size-[14px] cursor-pointer items-center justify-center border-none bg-transparent p-0 group-hover:flex">
        <Icon name="close-small-fill" containerClass="!size-[14px]" />
      </button>
    </span>
  )
}
