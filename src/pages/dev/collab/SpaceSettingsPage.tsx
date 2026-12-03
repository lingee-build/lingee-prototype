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
import { RejectDialog } from "@/features/dev-agent/ReviewParts"
import { teamsOf, useAgentLookup } from "@/features/dev-agent/use-dev-agent"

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

/** 空间智能体管理：成员发布到本空间的申请由管理员审核，通过即加入；管理员可移出，已安装成员不受影响 */
function AgentPanel(props: { spaceId: string }) {
  const dialog = useDialog()
  const store = useDevAgents()
  const { info, agents, teams, lookup } = useInfo()
  const [kind, setKind] = useState<Kind>("agent")
  const [open, setOpen] = useState<string>()
  const ofKind = (id: string, k: Kind) => isTeamId(id, agents) === (k === "team")
  const pendingAll = store.spaceRequests.filter((q) => q.spaceId === props.spaceId && q.state === "reviewing")
  const pending = pendingAll.filter((q) => ofKind(q.agentId, kind))
  const joined = (store.spaceLinks[props.spaceId] ?? []).filter((id) => ofKind(id, kind))
  const label = kind === "agent" ? "开发智能体" : "开发智能体团队"
  const remove = (id: string, name: string) =>
    dialog.show(() => (
      <ConfirmDialog variant="danger" title={`移出「${name}」？`} description="移出后本空间成员不能再新安装，已安装的不受影响；创建者之后可再次发布到本空间。" confirmText="移出" cancelText="取消"
        onConfirm={() => { store.removeFromSpace(props.spaceId, id); showToast({ variant: "success", title: "已移出" }) }} />
    ))
  return (
    <div className="flex flex-col gap-4" data-testid="space-agent-panel">
      <span className="text-[16px] font-medium text-text-strong">开发智能体管理</span>
      <SegmentedControl size="small" value={kind} onChange={(v) => setKind(v as Kind)} items={(["agent", "team"] as Kind[]).map((k) => ({
        value: k, label: <span className="inline-flex items-center">{k === "agent" ? "开发智能体" : "开发智能体团队"}<RedBadge n={pendingAll.filter((q) => ofKind(q.agentId, k)).length} /></span>,
      }))} />
      {pending.length > 0 && <section className="flex flex-col rounded-[12px] border border-[rgba(245,63,63,0.25)] bg-[rgba(245,63,63,0.03)]" data-testid="pending-area">
        <div className="flex items-center gap-1 px-4 py-2.5 text-[14px] font-medium text-text-strong">待审核<RedBadge n={pending.length} /></div>
        {pending.map((q) => {
          const d = info(q.agentId)
          const t = teams.find((x) => x.id === q.agentId)
          return (
            <div key={q.id} className="border-t border-[rgba(245,63,63,0.15)]" data-testid="pending-row">
              <div className="flex cursor-pointer items-center gap-3 px-4 py-3" onClick={() => setOpen(open === q.id ? undefined : q.id)}>
                <Icon name={open === q.id ? "chevron-down" : "chevron-right"} size="small" />
                <span className="flex size-9 shrink-0 items-center justify-center">{d?.avatar}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[14px] text-text-strong">{d?.name ?? q.agentId} <span className="text-[12px] text-text-weak">v{q.version}</span></span>
                  <span className="truncate text-[12px] text-text-weak">提交人：{q.submitter} · {fmtTime(q.at)}</span>
                </div>
                <span className="text-[12px] text-text-brand">{open === q.id ? "收起详情" : "展开详情"}</span>
                <span className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                  <BrandButton variant="auxiliary" size="small" onClick={() => dialog.show(() => <RejectDialog name={d?.name ?? q.agentId} onConfirm={(reason) => { store.rejectSpace(q.id, reason); showToast({ variant: "success", title: "已驳回" }) }} />)}>驳回</BrandButton>
                  <BrandButton variant="primary" size="small" onClick={() => { store.approveSpace(q.id); showToast({ variant: "success", title: "已通过，已加入本空间" }) }}>通过</BrandButton>
                </span>
              </div>
              {open === q.id && (
                <div className="mx-4 mb-3 ml-[52px] grid grid-cols-[72px_1fr] gap-y-2 rounded-[10px] bg-[var(--white-100,#fff)] px-4 py-3 text-[12px] leading-[18px]" data-testid="pending-detail">
                  <span className="text-text-weak">描述</span><span className="text-text-base">{d?.desc}</span>
                  <span className="text-text-weak">发布说明</span><span className="text-text-base">{q.note || "—"}</span>
                  {t ? <>
                    <span className="text-text-weak">成员</span>
                    <span className="flex flex-col gap-1">{t.members.map((m, k) => { const a = lookup(m); return <span key={m} className="flex items-center gap-1.5"><span className="text-text-weak">{k + 1}.</span>{a && <img src={publicUrl(a.avatar)} alt="" className="size-4 rounded-full" />}<span>{a?.name ?? m}</span>{(t.captain ?? t.members[0]) === m && <span className="rounded-[4px] bg-[rgba(73,93,255,0.08)] px-1 text-[11px] text-[#495DFF]">组长</span>}</span> })}</span>
                  </> : <>
                    <span className="text-text-weak">开发能力</span>
                    <span className="flex flex-wrap gap-1">{(lookup(q.agentId)?.devTools ?? []).map((x) => <span key={x} className="rounded-[4px] bg-[var(--neutral-50)] px-1.5">{devToolName(x)}</span>)}</span>
                  </>}
                  <span className="text-text-weak">检测结果</span><span className="text-[var(--green-600,#1a9b4b)]">规范检测、安全检测通过</span>
                </div>
              )}
            </div>
          )
        })}
      </section>}
      <div className="flex flex-col gap-2">
        <span className="text-[14px] font-medium text-text-strong">已加入 {joined.length}</span>
        {!joined.length ? (
          <div className="rounded-[12px] border border-[var(--border-weak-base)] py-10 text-center text-[13px] text-text-weak">暂无{label}</div>
        ) : (
          <div className="flex flex-col rounded-[12px] border border-[var(--border-weak-base)]">
            {joined.map((id, i) => {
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
                  <span className="w-[60px] shrink-0 text-[12px] text-text-weak">{v ? `v${v}` : "—"}</span>
                  {currentScope(store.records, id) === "tenant" && <span className="rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] text-text-weak">租户内共享</span>}
                  <BrandButton variant="text" size="small" onClick={() => remove(id, d.name)}>移出</BrandButton>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** 协作开发 → 设置 → 空间设置。原型只实现「智能体」，其余菜单保留占位 */
export function Component() {
  const navigate = useNavigate()
  const params = useParams()
  const space = SPACES.find((s) => s.id === params.spaceId) ?? SPACES[0]
  const [menu, setMenu] = useState("agent")
  const pendingCount = useDevAgents((st) => st.spaceRequests.filter((q) => q.spaceId === space.id && q.state === "reviewing").length)
  const item = (m: (typeof MENU)[number]): ReactNode => (
    <button key={m.id} type="button" onClick={() => setMenu(m.id)}
      className={cx("flex h-9 w-full cursor-pointer items-center gap-2 rounded-[10px] border-none px-3 text-[14px]", menu === m.id ? "bg-[var(--neutral-100)] font-medium text-text-strong" : "bg-transparent text-text-base hover:bg-[var(--neutral-50)]")}>
      <Icon name={m.icon} size="small" />{m.label}{m.id === "agent" && <RedBadge n={pendingCount} />}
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
                {SPACES.filter((x) => x.admins.length).map((s) => (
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
