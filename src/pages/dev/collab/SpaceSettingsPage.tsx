import { useState, type ReactNode } from "react"
import { useNavigate, useParams } from "react-router"
import { BrandButton, ConfirmDialog, Dialog, DropdownMenu, Empty, Icon, SegmentedControl, showToast, useDialog, type IconName } from "@/ui"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import { currentScope, liveVersion, useDevAgents } from "@/stores/dev-agents"
import type { Agent } from "@/mock/fixtures/dev"
import { TeamAvatar } from "@/features/dev-agent/AgentPicker"
import { fmtTime } from "@/features/dev-agent/parts"
import { devToolName, SPACES } from "@/features/dev-agent/catalog"
import { RecordStatusTag } from "@/features/dev-agent/parts"
import { RejectDialog, ReviewCard } from "@/features/dev-agent/ReviewParts"
import { addedAgents, addedTeamIds, teamsOf, useAgentLookup } from "@/features/dev-agent/use-dev-agent"
import { useDevAgentActions } from "@/features/dev-agent/actions"

const MENU: Array<{ id: string; label: string; icon: IconName }> = [
  { id: "git", label: "Git 账号", icon: "git-branch-network" },
  { id: "general", label: "通用", icon: "settings-gear" },
  { id: "repo", label: "仓库", icon: "book-open" },
  { id: "member", label: "成员", icon: "multi-user" },
  { id: "agent", label: "智能体", icon: "ai-partner" },
]

type Kind = "agent" | "team"
const isTeamId = (id: string, agents: Agent[]) => id.startsWith("team:") || agents.find((a) => a.id === id)?.purpose === "devTeam"

/** 统一取开发智能体 / 团队的展示信息 */
function useInfo() {
  const { lookup, agents, mine } = useAgentLookup()
  const teams = teamsOf(agents)
  const info = (id: string) => {
    const t = teams.find((x) => x.id === id)
    if (t) return { name: t.name, desc: t.desc, owner: t.mine ? "我创建的" : t.badge, avatar: <TeamAvatar members={t.members} size={36} />, mine: t.mine, deps: undefined }
    const a = lookup(id)
    return a && { name: a.name, desc: a.desc, owner: a.mine ? "我创建的" : `来自 ${a.owner}`, avatar: <img src={publicUrl(a.avatar)} alt="" className="size-9 rounded-[10px]" />, mine: a.mine, deps: agents.find((x) => x.id === id)?.devDeps }
  }
  return { info, agents, mine, teams, lookup }
}

const RedBadge = (props: { n: number }) => props.n > 0 ? <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[11px] font-medium leading-none" style={{ background: "#f53f3f", color: "#fff" }} data-testid="red-badge">{props.n}</span> : null

/** 添加：从「空间共享」发布的资源中选择，添加后只代表向本空间成员开放安装 */
function AddDialog(props: { spaceId: string; kind: Kind }) {
  const dialog = useDialog()
  const store = useDevAgents()
  const { info, agents } = useInfo()
  const linked = store.spaceLinks[props.spaceId] ?? []
  const pool = [...new Set(store.records.filter((r) => r.scope === "team" && r.activeVersion && !r.revoked && isTeamId(r.agentId, agents) === (props.kind === "team")).map((r) => r.agentId))]
  const label = props.kind === "agent" ? "开发智能体" : "开发智能体团队"
  return (
    <Dialog title={`添加${label}`} fit className="w-[560px] !rounded-[24px] overflow-hidden">
      <div className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto px-5 pb-5" data-testid="space-add-dialog">
        {!pool.length && <Empty description={`暂无可添加的${label}`} />}
        {pool.map((id) => {
          const d = info(id)
          if (!d) return null
          return (
            <div key={id} className="flex items-center gap-3 rounded-[12px] border border-[var(--border-weak-base)] px-3 py-2">
              <span className="flex size-9 shrink-0 items-center justify-center">{d.avatar}</span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] font-medium text-text-strong">{d.name} <span className="text-[12px] font-normal text-text-weak">· {d.owner}</span></span>
                <span className="truncate text-[12px] text-text-weak">{d.desc}</span>
              </div>
              {linked.includes(id) ? <span className="text-[12px] text-text-weak">已添加</span> : (
                <BrandButton variant="secondary" size="small" onClick={() => { store.linkSpace(props.spaceId, id); showToast({ variant: "success", title: `已添加「${d.name}」`, description: "本空间成员可自行安装" }) }}>添加</BrandButton>
              )}
            </div>
          )
        })}
        <div className="flex justify-end pt-2"><BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>完成</BrandButton></div>
      </div>
    </Dialog>
  )
}

function AgentPanel(props: { spaceId: string }) {
  const dialog = useDialog()
  const store = useDevAgents()
  const { info, agents } = useInfo()
  const [kind, setKind] = useState<Kind>("agent")
  const linked = (store.spaceLinks[props.spaceId] ?? []).filter((id) => isTeamId(id, agents) === (kind === "team"))
  const label = kind === "agent" ? "开发智能体" : "开发智能体团队"
  const remove = (id: string, name: string) =>
    dialog.show(() => (
      <ConfirmDialog variant="danger" title={`移除「${name}」？`} description="移除后本空间成员不能再安装；已安装的成员不受影响，云端资产也不受影响。" confirmText="移除" cancelText="取消"
        onConfirm={() => { store.unlinkSpace(props.spaceId, id); showToast({ variant: "success", title: "已移除" }) }} />
    ))
  return (
    <div className="flex flex-col gap-4" data-testid="space-agent-panel">
      <div className="flex items-center justify-between">
        <span className="text-[16px] font-medium text-text-strong">开发智能体管理</span>
        <BrandButton variant="primary" size="small" onClick={() => dialog.show(() => <AddDialog spaceId={props.spaceId} kind={kind} />)}>添加{label}</BrandButton>
      </div>
      <SegmentedControl size="small" value={kind} onChange={(v) => setKind(v as Kind)} items={[{ value: "agent", label: "开发智能体" }, { value: "team", label: "开发智能体团队" }]} />
      {!linked.length ? (
        <div className="rounded-[12px] border border-[var(--border-weak-base)] py-10 text-center text-[13px] text-text-weak">暂无{label}</div>
      ) : (
        <div className="flex flex-col rounded-[12px] border border-[var(--border-weak-base)]">
          {linked.map((id, i) => {
            const d = info(id)
            if (!d) return null
            const v = liveVersion(store.records, id)
            return (
              <div key={id} className={cx("flex items-center gap-3 px-4 py-3", i > 0 && "border-t border-[var(--border-weak-base)]")} data-testid="space-agent-row">
                <span className="flex size-9 shrink-0 items-center justify-center">{d.avatar}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[14px] text-text-strong">{d.name}</span>
                  <span className="truncate text-[12px] text-text-weak">{d.desc}</span>
                </div>
                <span className="w-[90px] shrink-0 text-[12px] text-text-weak">{d.owner}</span>
                <span className="w-[60px] shrink-0 text-[12px] text-text-weak">{v ? `v${v}` : "已下线"}</span>
                {currentScope(store.records, id) === "tenant" && <span className="rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] text-text-weak">租户内共享</span>}
                <BrandButton variant="text" size="small" onClick={() => remove(id, d.name)}>移除</BrandButton>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** 协作开发 → 设置 → 空间设置。原型只实现「智能体」，其余菜单保留占位 */
export function Component() {
  const navigate = useNavigate()
  const params = useParams()
  const space = SPACES.find((s) => s.id === params.spaceId) ?? SPACES[0]
  const [menu, setMenu] = useState("agent")
  const item = (m: (typeof MENU)[number]): ReactNode => (
    <button key={m.id} type="button" onClick={() => setMenu(m.id)}
      className={cx("flex h-9 w-full cursor-pointer items-center gap-2 rounded-[10px] border-none px-3 text-[14px]", menu === m.id ? "bg-[var(--neutral-100)] font-medium text-text-strong" : "bg-transparent text-text-base hover:bg-[var(--neutral-50)]")}>
      <Icon name={m.icon} size="small" />{m.label}
    </button>
  )
  return (
    <div className="flex size-full flex-col bg-background-page" data-testid="space-settings">
      <div className="flex h-[52px] shrink-0 items-center gap-1 px-6">
        <button type="button" aria-label="返回" onClick={() => navigate("/dev/collab")} className="flex size-7 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent hover:bg-surface-base-hover">
          <Icon name="chevron-left" size="small" />
        </button>
        <span className="text-[16px] font-medium text-text-strong">设置</span>
      </div>
      <div className="mx-6 mb-6 flex min-h-0 flex-1 rounded-[16px] bg-[var(--white-100,#fff)]">
        <div className="flex w-[200px] shrink-0 flex-col gap-1 border-r border-[var(--border-weak-base)] p-3">
          <DropdownMenu placement="bottom-start">
            <DropdownMenu.Trigger className="mb-2 flex w-full cursor-pointer items-center gap-2 rounded-[10px] border-none bg-transparent p-2 text-left hover:bg-[var(--neutral-50)]">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[rgba(73,93,255,0.1)] text-[13px] text-[#495DFF]">{space.name.slice(0, 1)}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[14px] font-medium text-text-strong">{space.name}</span>
                <span className="text-[11px] text-text-weak">我管理的</span>
              </span>
              <Icon name="chevron-down" size="small" />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content style={{ minWidth: 180 }}>
                {SPACES.map((s) => (
                  <DropdownMenu.Item key={s.id} className="flex items-center gap-2 cursor-pointer" onSelect={() => navigate(`/dev/collab/space/${s.id}`)}>
                    <span className="flex-1">{s.name}</span>
                    {s.id === space.id && <Icon name="check-small" size="small" />}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu>
          {MENU.map(item)}
        </div>
        <div className="min-w-0 flex-1 overflow-y-auto p-6">
          {menu === "agent" ? <AgentPanel key={space.id} spaceId={space.id} /> : (
            <div className="flex h-full items-center justify-center"><Empty description={`${MENU.find((m) => m.id === menu)!.label} · 原型未演示`} /></div>
          )}
        </div>
      </div>
    </div>
  )
}
