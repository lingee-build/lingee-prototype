import { useState } from "react"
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
 * 「+」菜单里的「开发智能体团队」子菜单：搜索，我添加的团队、分隔线、我添加的智能体，底部进入开发能力管理。
 * 仅新建会话时出现；会话创建后不支持中途切换。
 */
export function AgentSubMenu() {
  const t = useT()
  const navigate = useNavigate()
  const store = useDevAgents()
  const { lookup, mine, agents: all } = useAgentLookup()
  const [q, setQ] = useState("")
  const match = (name: string) => !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase())
  const teamIds = addedTeamIds(store, all)
  const teams = teamsOf(all).filter((t) => teamIds.includes(t.id) && match(t.name))
  const agents = addedAgents(store, mine).filter((a) => match(lookup(a.agentId)?.name ?? ""))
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
        <DropdownMenu.SubContent className="w-[290px] p-1 rounded-[16px] flex flex-col gap-[2px]" data-testid="agent-submenu">
          <div className="px-1 pb-1 pt-0.5">
            <div className="flex h-8 items-center gap-1 rounded-[10px] border border-[var(--border-weak-base)] px-2.5">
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
          {teams.map((t) => (
            <DropdownMenu.Item key={t.id} className={row} onSelect={() => store.pick({ agentId: t.id, source: "agentTeam" })}>
              <TeamAvatar members={t.members} />
              <span className="flex-1 truncate">{t.name}</span>
              {store.picked?.agentId === t.id && <Icon name="check-small" size="small" />}
            </DropdownMenu.Item>
          ))}
          {teams.length > 0 && agents.length > 0 && <DropdownMenu.Separator className="mx-2" />}
          {agents.map((a) => {
            const info = lookup(a.agentId)
            if (!info) return null
            return (
              <DropdownMenu.Item key={a.agentId} className={row} onSelect={() => { store.setSpace(a.spaceId); store.pick({ agentId: a.agentId, source: a.source }) }}>
                <img src={publicUrl(info.avatar)} alt="" className="size-5 rounded-full" />
                <span className="flex-1 truncate">{info.name}</span>
                {store.picked?.agentId === a.agentId && <Icon name="check-small" size="small" />}
              </DropdownMenu.Item>
            )
          })}
          {!teams.length && !agents.length && <div className="px-2 py-3 text-center text-[12px] text-text-weak">{t("proto.devAgentUi.picker.empty")}</div>}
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
