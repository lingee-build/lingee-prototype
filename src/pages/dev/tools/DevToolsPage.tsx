import { useState } from "react"
import { useNavigate } from "react-router"
import { BrandButton, ConfirmDialog, Dialog, Empty, Icon, Search, SegmentedControl, showToast, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import { installable, liveVersion, useDevAgents } from "@/stores/dev-agents"
import { agentService } from "@/services"
import { AGENT_META, devToolName } from "@/features/dev-agent/catalog"
import { TeamAvatar } from "@/features/dev-agent/AgentPicker"
import { TeamView, externalTeamModel, teamModelOf } from "@/features/dev-agent/TeamView"
import { DescQuestions } from "@/features/agent-config/TagFields"
import { CodeTags } from "@/features/dev-agent/parts"
import { usePrompt } from "@/stores/prompt"
import { useDevAgentActions } from "@/features/dev-agent/actions"
import { addedAgents, addedTeamIds, teamsOf, useAgentLookup, useStartDevSession, type TeamInfo } from "@/features/dev-agent/use-dev-agent"

interface CardData {
  id: string
  name: string
  desc: string
  avatar: React.ReactNode
  badge: string
  version?: string
  count: string
  tags: string[]
  actions: React.ReactNode
  onOpen?: () => void
  /** 已安装且云端有新版本 */
  update?: string
}

const Badge = (props: { children: React.ReactNode; brand?: boolean }) => (
  <span className={cx("rounded-[4px] border px-1 text-[11px] leading-[16px]", props.brand ? "border-[rgba(73,93,255,0.3)] text-[#495DFF]" : "border-[var(--border-weak-base)] text-text-weak")}>{props.children}</span>
)

function Card(props: { data: CardData }) {
  const d = props.data
  const extra = d.tags.length - 2
  return (
    <div className="group flex cursor-pointer flex-col gap-1.5 rounded-[16px] bg-[var(--white-100,#fff)] p-4 hover:shadow-[0_2px_10px_rgba(0,0,0,0.06)]" data-testid="dev-tool-card" onClick={d.onOpen}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center">{d.avatar}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-[15px] font-medium text-text-strong">{d.name}</span>
          <span className="flex flex-wrap gap-1">
            <Badge brand>{d.badge}</Badge>
            {d.version && <Badge>V{d.version}</Badge>}
            <Badge>{d.count}</Badge>
            {d.update && <span className="rounded-[4px] bg-[rgba(73,93,255,0.08)] px-1 text-[11px] leading-[16px] text-[#495DFF]">有新版本</span>}
          </span>
          <span className="line-clamp-2 min-h-[36px] text-[12px] leading-[18px] text-text-weak">{d.desc}</span>
        </div>
      </div>
      <div className="relative flex min-h-[28px] items-center gap-1 pl-12">
        {/* 标签不换行；操作按钮悬停时浮在右侧，不占标签的宽度 */}
        {d.tags.slice(0, 2).map((t) => <span key={t} className="shrink-0 whitespace-nowrap rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] leading-[18px] text-text-weak">{t}</span>)}
        {extra > 0 && <span className="shrink-0 whitespace-nowrap rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] leading-[18px] text-text-weak">+{extra}</span>}
        <span onClick={(e) => e.stopPropagation()} className="pointer-events-none absolute right-0 top-1/2 flex -translate-y-1/2 gap-1 rounded-[8px] bg-[var(--white-100,#fff)] pl-2 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">{d.actions}</span>
      </div>
    </div>
  )
}

/**
 * 开发能力管理：新任务「+ → 开发智能体团队 → 开发能力管理」进入。
 * 我添加的 = 我创建的 + 我安装的；更多 = 租户级发布 + 所在空间管理员已添加的空间共享资源中，尚未安装的。
 */
export function DevToolsPage() {
  const navigate = useNavigate()
  const dialog = useDialog()
  const store = useDevAgents()
  const { lookup, mine, agents } = useAgentLookup()
  const start = useStartDevSession()
  const devActions = useDevAgentActions()
  const [kind, setKind] = useState<"agent" | "team">("agent")
  const [scope, setScope] = useState("added")
  const [q, setQ] = useState("")
  const match = (d: { name: string; desc: string }) => !q.trim() || `${d.name}${d.desc}`.toLowerCase().includes(q.trim().toLowerCase())

  const meta = (id: string, tools: string[]) => AGENT_META[id] ?? { skills: tools.length, tags: tools.map(devToolName) }
  const allTeams = teamsOf(agents)
  const teamOf = (id: string) => allTeams.find((t) => t.id === id)
  const isTeam = (id: string) => !!teamOf(id)
  const installedOf = (id: string) => store.installs.find((x) => x.agentId === id)
  const newer = (id: string) => { const i = installedOf(id); const v = liveVersion(store.records, id); return i && v && v !== i.version ? v : undefined }
  const chatWith = (id: string, team: boolean, q?: string) => {
    dialog.close()
    if (q) usePrompt.getState().setDraft(q)
    start(id, team ? "agentTeam" : mine.has(id) ? "personal" : "installed", "personal")
  }
  /** 复制二次开发：仅已安装的可复制，生成我创建的副本后进入编辑会话 */
  const copyEdit = async (id: string) => {
    dialog.close()
    const t = teamOf(id)
    const info = lookup(id)
    const copy = t
      ? await agentService.create({ name: `${t.name}（副本）`, desc: t.desc, purpose: "devTeam", role: "", tags: t.tags, team: { captain: t.members[0], steps: t.members.map((m) => ({ agentId: m, duty: "" })) }, exampleQuestions: [] })
      : await agentService.create({ name: `${info!.name}（副本）`, desc: info!.desc, purpose: "dev", role: `# 角色\n你是「${info!.name}」`, devTools: info!.devTools, tags: meta(id, info!.devTools).tags, exampleQuestions: [] })
    devActions.changed()
    showToast({ variant: "success", title: "已复制为我创建的开发成果", description: "在开发会话中继续二次开发" })
    devActions.edit(copy)
  }
  const updateBtn = (id: string, size: "small" | "normal" = "small") => {
    const v = newer(id)
    return v ? <BrandButton variant="secondary" size={size} onClick={() => { store.install(id); showToast({ variant: "success", title: `已更新至 v${v}` }) }}>更新至 v{v}</BrandButton> : null
  }
  /** 我添加的 = 我创建的（开发完成即可用）+ 我安装的；更多 = 我可安装但未安装的 */
  const ownIds = agents.filter((a) => a.purpose === (kind === "agent" ? "dev" : "devTeam") && !store.hiddenAdded.includes(a.id)).map((a) => a.id)
  const instIds = store.installs.map((x) => x.agentId).filter((id) => isTeam(id) === (kind === "team") && !ownIds.includes(id))
  const hiddenIds = agents.filter((a) => a.purpose === (kind === "agent" ? "dev" : "devTeam") && store.hiddenAdded.includes(a.id)).map((a) => a.id)
  const moreIds = [...hiddenIds, ...installable(store, new Set(agents.map((a) => a.id))).filter((id) => isTeam(id) === (kind === "team"))]
  const card = (id: string, state: "own" | "installed" | "more"): CardData[] => {
    const t = teamOf(id)
    const info = t ? undefined : lookup(id)
    if (!t && !info) return []
    const m = t ? { badge: t.badge, skills: 0, tags: t.tags } : meta(id, info!.devTools)
    const version = state === "installed" ? installedOf(id)?.version : liveVersion(store.records, id)
    const own = state === "own" || (state === "more" && hiddenIds.includes(id))
    const open = () => t ? openTeam(t, state, version) : openAgent(id, state, version)
    return [{
      id, name: t?.name ?? info!.name, desc: t?.desc ?? info!.desc,
      avatar: t ? <TeamAvatar members={t.members} size={34} /> : <img src={publicUrl(info!.avatar)} alt="" className="size-9 rounded-full" />,
      badge: own ? "我创建的" : m.badge ?? "企业自建", version, count: t ? `${t.members.length} 个成员` : `${m.skills} 个技能`, tags: m.tags, onOpen: open,
      update: state === "installed" ? newer(id) : undefined,
      actions: state === "more" ? (
        <BrandButton variant="primary" size="small" onClick={() => { own ? store.unhideAdded(id) : store.install(id); showToast({ variant: "success", title: own ? "已添加" : "已安装", description: "可在新任务的「+ → 开发智能体团队」中选择" }) }}>{own ? "添加" : "安装"}</BrandButton>
      ) : <>
        {updateBtn(id)}
        <BrandButton variant="text" size="small" onClick={() => dialog.show(() => (
          <ConfirmDialog title={`${state === "own" ? "移除" : "卸载"}「${t?.name ?? info!.name}」？`} description={state === "own" ? "仅从「我的」移除，开发成果不受影响，可在「更多」中重新添加。" : "卸载后不能再在新任务中选择，不影响云端资产，可在「更多」中重新安装。"} confirmText={state === "own" ? "移除" : "卸载"} cancelText="取消" variant="danger"
            onConfirm={() => { state === "own" ? store.hideAdded(id) : store.uninstall(id); showToast({ variant: "success", title: state === "own" ? "已移除" : "已卸载" }) }} />
        ))}>{state === "own" ? "移除" : "卸载"}</BrandButton>
        <BrandButton variant="secondary" size="small" onClick={() => chatWith(id, !!t)}>使用</BrandButton>
      </>,
    }]
  }
  const mineCards = [...ownIds.flatMap((id) => card(id, "own")), ...instIds.flatMap((id) => card(id, "installed"))]
  const moreCards = moreIds.flatMap((id) => card(id, "more"))

  /** 详情头部按钮：已添加的可发起对话（已安装的还可更新、复制二次开发）；更多里的可安装 */
  const headActions = (id: string, state: "own" | "installed" | "more", team: boolean) => state === "more"
    ? <BrandButton variant="primary" size="normal" onClick={() => { dialog.close(); hiddenIds.includes(id) ? store.unhideAdded(id) : store.install(id); showToast({ variant: "success", title: hiddenIds.includes(id) ? "已添加" : "已安装" }) }}>{hiddenIds.includes(id) ? "添加" : "安装"}</BrandButton>
    : <span className="flex items-center gap-2">
        {state === "installed" && updateBtn(id, "normal")}
        {state === "installed" && <BrandButton variant="secondary" size="normal" onClick={() => void copyEdit(id)}>复制并编辑</BrandButton>}
        <BrandButton variant="primary" size="normal" onClick={() => chatWith(id, team)}>发起对话</BrandButton>
      </span>
  const openAgent = (id: string, state: "own" | "installed" | "more", version?: string) => {
    const info = lookup(id)
    if (!info) return
    const m = meta(id, info.devTools)
    const own = agents.find((a) => a.id === id)
    const questions = own?.exampleQuestions?.length ? own.exampleQuestions : [`用${info.name}完成一次${m.tags[0] ?? "开发"}任务`, `${m.tags[1] ?? "按团队规范"}：帮我检查并给出修改建议`]
    dialog.show(() => (
      <Dialog title="开发智能体详情" fit className="w-[680px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
        <div className="agent-config-panel agent-detail-cards flex flex-col gap-5 px-5 pb-5" data-testid="external-agent-detail">
          <div className="flex items-center gap-3">
            <img src={publicUrl(info.avatar)} alt="" className="size-12 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2">
                <span className="text-[17px] font-semibold text-text-strong">{info.name}</span>
                {!info.mine && <Badge brand>{m.badge ?? "企业自建"}</Badge>}
                {version && <Badge>V{version}</Badge>}
                {state === "installed" && newer(id) && <span className="text-[12px] text-[#495DFF]">有新版本 v{newer(id)}</span>}
              </span>
              <CodeTags code={id} tags={own?.tags ?? m.tags} />
            </div>
            {headActions(id, state, false)}
          </div>
          <DescQuestions desc={info.desc} questions={questions} onChat={state === "more" ? undefined : (q) => chatWith(id, false, q)} />
        </div>
      </Dialog>
    ))
  }
  const openTeam = (t: TeamInfo, state: "own" | "installed" | "more", version?: string) => {
    const own = agents.find((a) => a.id === t.id)
    const model = own ? { ...teamModelOf(own, version), badge: "" } : { ...externalTeamModel(t.id)!, version }
    if (!model) return
    dialog.show(() => (
      <Dialog title="开发智能体团队详情" fit className="!w-[760px] !max-w-[92vw] overflow-hidden">
        <div className="flex flex-col overflow-y-auto px-5 pb-5" style={{ height: "min(720px, 80vh)" }}>
          <TeamView m={model} onTrigger={state === "more" ? undefined : (q) => chatWith(t.id, true, q)} head={headActions(t.id, state, true)} />
        </div>
      </Dialog>
    ))
  }
  const label = kind === "agent" ? "开发智能体" : "开发智能体团队"
  const [mineList, moreList] = [mineCards, moreCards]
  const list = (scope === "added" ? mineList : moreList).filter(match)
  return (
    <div className="dev-page-layout flex size-full flex-col overflow-hidden" data-testid="dev-tools-page">
      <div className="mx-auto w-full shrink-0" style={{ maxWidth: 1200, padding: "0 40px 0 24px" }}>
        <div className="flex items-center gap-6" style={{ height: 52, marginBottom: 8 }} role="tablist">
          {(["agent", "team"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setScope("added") }}
              className={cx("cursor-pointer border-none bg-transparent p-0 text-[18px] leading-9", kind === k ? "font-[600] text-text-strong" : "font-[500] text-text-weak hover:text-text-strong")}>
              {k === "agent" ? "开发智能体" : "开发智能体团队"}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between pb-4">
          <SegmentedControl className="dev-page-tabs" value={scope} onChange={setScope} items={[{ value: "added", label: `我的 (${mineList.length})` }, { value: "more", label: `更多 (${moreList.length})` }]} />
          <div className="flex items-center gap-3">
            <Search value={q} onChange={setQ} placeholder={`搜索${label}`} />
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 1200, padding: "2px 40px 24px 24px" }}>
          {!list.length ? (
            <div className="flex flex-col items-center gap-3 py-20">
              <Empty description={scope === "added" ? `还没有添加${label}` : `没有更多可添加的${label}`} />
              {scope === "added" && moreList.length > 0 && <BrandButton variant="secondary" size="small" onClick={() => setScope("more")}>去添加<Icon name="chevron-right" size="small" /></BrandButton>}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 pb-6 md:grid-cols-2 [@media(min-width:1100px)]:grid-cols-3">
              {list.map((d) => <Card key={d.id} data={d} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
