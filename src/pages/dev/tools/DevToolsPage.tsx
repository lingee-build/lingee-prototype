import { useState } from "react"
import { useNavigate } from "react-router"
import { BrandButton, ConfirmDialog, Dialog, DropdownMenu, Empty, Icon, Search, SegmentedControl, showToast, useDialog } from "@/ui"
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
import { useT, type Translate } from "@/i18n"

/** 来源徽标：数据里是中文枚举值（筛选也按它比较），渲染时映射成当前语言；未知值原样展示 */
const SOURCE_LABEL_KEYS: Record<string, string> = {
  "我创建的": "proto.settingsUi.devTools.badge.mine",
  "企业自建": "proto.settingsUi.devTools.source.tenant",
  "金蝶官方": "proto.settingsUi.devTools.source.official",
}
const SOURCE_VALUES = Object.keys(SOURCE_LABEL_KEYS)
const badgeLabel = (badge: string, t: Translate) => (SOURCE_LABEL_KEYS[badge] ? t(SOURCE_LABEL_KEYS[badge]) : badge)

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
  /** 来源原始值（中文枚举，筛选用），展示用 badge */
  source: string
  alwaysShowActions?: boolean
  updateAction?: React.ReactNode
  onOpen?: () => void
  /** 已安装且云端有新版本 */
  update?: string
}

const Badge = (props: { children: React.ReactNode; brand?: boolean }) => (
  <span className={cx("rounded-[4px] border px-1 text-[11px] leading-[16px]", props.brand ? "border-[rgba(73,93,255,0.3)] text-[#495DFF]" : "border-[var(--border-weak-base)] text-text-weak")}>{props.children}</span>
)

function Card(props: { data: CardData }) {
  const t = useT()
  const d = props.data
  const extra = d.tags.length - 2
  return (
    <div className="group relative flex cursor-pointer flex-col gap-1.5 rounded-[16px] bg-[var(--white-100,#fff)] p-4 hover:shadow-[0_2px_10px_rgba(0,0,0,0.06)]" data-testid="dev-tool-card" onClick={d.onOpen}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center">{d.avatar}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate pr-16 text-[15px] font-medium text-text-strong">{d.name}</span>
          <span className="flex flex-wrap gap-1">
            <Badge brand>{d.badge}</Badge>
            {d.version && <Badge>V{d.version}</Badge>}
            <Badge>{d.count}</Badge>
            {d.update && <span className="rounded-[4px] bg-[rgba(73,93,255,0.08)] px-1 text-[11px] leading-[16px] text-[#495DFF]">{t("proto.settingsUi.devTools.badge.newVersion")}</span>}
          </span>
          <span className="line-clamp-2 min-h-[36px] text-[12px] leading-[18px] text-text-weak">{d.desc}</span>
        </div>
      </div>
      <span onClick={(e) => e.stopPropagation()} className={cx("absolute right-4 top-3 z-10 flex items-center gap-1 transition-opacity", d.alwaysShowActions ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")}>{d.actions}</span>
      <div className="flex min-h-[28px] items-center gap-2 pl-12">
        <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
          {d.tags.slice(0, 2).map((t) => <span key={t} className="shrink-0 whitespace-nowrap rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] leading-[18px] text-text-weak">{t}</span>)}
          {extra > 0 && <span className="shrink-0 whitespace-nowrap rounded-[4px] bg-[var(--neutral-50)] px-1.5 text-[11px] leading-[18px] text-text-weak">+{extra}</span>}
        </span>
        {d.updateAction && <span className="pointer-events-none shrink-0 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100" onClick={(e) => e.stopPropagation()}>{d.updateAction}</span>}
      </div>
    </div>
  )
}

/**
 * 开发能力管理：新任务「+ → 开发智能体团队 → 开发能力管理」进入。
 * 我添加的 = 我创建的 + 我安装的；更多 = 租户级发布 + 所在空间管理员已添加的空间共享资源中，尚未安装的。
 */
export function DevToolsPage() {
  const t = useT()
  const navigate = useNavigate()
  const dialog = useDialog()
  const store = useDevAgents()
  const { lookup, mine, agents } = useAgentLookup()
  const start = useStartDevSession()
  const devActions = useDevAgentActions()
  const [kind, setKind] = useState<"agent" | "team">("agent")
  const [scope, setScope] = useState("added")
  const [q, setQ] = useState("")
  const [sources, setSources] = useState<string[]>([])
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
  /** 将安装的配置转为独立草稿，成功后移除原安装记录。 */
  const customize = (id: string) => {
    dialog.show(() => <ConfirmDialog title={t("proto.settingsUi.devTools.customize.title")} tone="info" variant="primary" cancelText={t("common.cancel")} confirmText={t("proto.settingsUi.devTools.customize.confirm")}
      description={t("proto.settingsUi.devTools.customize.description")}
      onConfirm={() => { void (async () => {
        try {
          if (!useDevAgents.getState().installs.some((item) => item.agentId === id)) throw new Error(t("proto.settingsUi.devTools.error.notAdded"))
          const team = teamOf(id)
          const info = lookup(id)
          const model = team ? externalTeamModel(id) : undefined
          if (team && !model || !team && !info) throw new Error(t("proto.settingsUi.devTools.error.configMissing"))
          const customized = await agentService.customize(id, team && model ? {
            name: team.name, desc: team.desc, purpose: "devTeam", role: "", tags: [...team.tags],
            team: { captain: model.captain, steps: model.members.map((member) => ({ agentId: member, duty: model.flows.flatMap((flow) => flow.stages).find((stage) => stage.agentId === member)?.desc ?? "" })), flows: structuredClone(model.flows) },
            exampleQuestions: [...model.triggers],
          } : {
            name: info!.name, desc: info!.desc, avatar: info!.avatar, purpose: "dev", role: "", devTools: [...info!.devTools], tags: [...meta(id, info!.devTools).tags],
            exampleQuestions: [
              t("proto.settingsUi.devTools.example.oneTask", {
                name: info!.name,
                tag: meta(id, info!.devTools).tags[0] ?? t("proto.settingsUi.devTools.fallbackTag.dev"),
              }),
              t("proto.settingsUi.devTools.example.review", {
                tag: meta(id, info!.devTools).tags[1] ?? t("proto.settingsUi.devTools.fallbackTag.team"),
              }),
            ],
          })
          useDevAgents.getState().uninstall(id)
          devActions.changed()
          showToast({ variant: "success", title: t("proto.settingsUi.devTools.customize.success"), description: t("proto.settingsUi.devTools.customize.successDesc") })
          devActions.edit(customized)
        } catch (error) {
          showToast({ variant: "error", title: t("proto.settingsUi.devTools.customize.failed"), description: error instanceof Error ? error.message : t("proto.settingsUi.devTools.retry") })
        }
      })() }} />)
  }
  const updateBtn = (id: string, size: "small" | "normal" = "small") => {
    const v = newer(id)
    return v ? <BrandButton variant="secondary" size={size} onClick={() => { store.install(id); showToast({ variant: "success", title: t("proto.settingsUi.devTools.updatedTo", { version: v }) }) }}>{t("proto.settingsUi.devTools.updateTo", { version: v })}</BrandButton> : null
  }
  /** 我添加的 = 我创建的（开发完成即可用）+ 我安装的；更多 = 我可安装但未安装的 */
  const ownIds = agents.filter((a) => a.purpose === (kind === "agent" ? "dev" : "devTeam") && !store.hiddenAdded.includes(a.id)).map((a) => a.id)
  const instIds = store.installs.map((x) => x.agentId).filter((id) => isTeam(id) === (kind === "team") && !ownIds.includes(id))
  const hiddenIds = agents.filter((a) => a.purpose === (kind === "agent" ? "dev" : "devTeam") && store.hiddenAdded.includes(a.id)).map((a) => a.id)
  const moreIds = [...new Set([...hiddenIds, ...ownIds, ...installable({ ...store, installs: [] }, new Set()).filter((id) => isTeam(id) === (kind === "team"))])]
  const card = (id: string, state: "own" | "installed" | "more"): CardData[] => {
    const team = teamOf(id)
    const info = team ? undefined : lookup(id)
    if (!team && !info) return []
    const m = team ? { badge: team.badge, skills: 0, tags: team.tags } : meta(id, info!.devTools)
    const version = state === "installed" ? installedOf(id)?.version : liveVersion(store.records, id)
    const own = agents.some((a) => a.id === id)
    const added = own ? !store.hiddenAdded.includes(id) : !!installedOf(id)
    const detailState = state === "more" && added ? (own ? "own" : "installed") : state
    const open = () => team ? openTeam(team, detailState, version) : openAgent(id, detailState, version)
    const sourceValue = own ? "我创建的" : m.badge ?? "企业自建"
    return [{
      id, alwaysShowActions: state === "more" && !added, updateAction: state === "installed" ? updateBtn(id) : undefined, name: team?.name ?? info!.name, desc: team?.desc ?? info!.desc,
      avatar: team ? <TeamAvatar members={team.members} size={34} /> : <img src={publicUrl(info!.avatar)} alt="" className="size-9 rounded-full" />,
      badge: badgeLabel(sourceValue, t), source: sourceValue, version,
      count: team
        ? t("proto.settingsUi.devTools.count.members", { count: team.members.length })
        : t("proto.settingsUi.devTools.count.skills", { count: m.skills }),
      tags: m.tags, onOpen: open,
      update: state === "installed" ? newer(id) : undefined,
      actions: state === "more" ? (
        <button type="button" aria-label={added ? t("settings.skills.label.added") : t("dialog.toolManage.add")} title={added ? t("settings.skills.label.added") : t("dialog.toolManage.add")} disabled={added} className="flex size-7 items-center justify-center rounded-lg border-0 bg-transparent text-[22px] text-[#495DFF] hover:bg-[rgba(73,93,255,0.08)] disabled:cursor-default disabled:text-text-weak" onClick={() => { own ? store.unhideAdded(id) : store.install(id); showToast({ variant: "success", title: t("settings.skills.label.added"), description: t("proto.settingsUi.devTools.toast.addedDesc") }) }}>{added ? "✓" : "+"}</button>
      ) : <>
        <button type="button" aria-label={t("expert.team.action.invoke")} title={t("expert.team.action.invoke")} className="flex size-7 items-center justify-center rounded-lg border-0 bg-transparent text-[#495DFF] hover:bg-[rgba(73,93,255,0.08)]" onClick={() => chatWith(id, !!team)}><Icon name="chat" size="small" /></button>
        <DropdownMenu placement="bottom-end">
          <DropdownMenu.Trigger aria-label={t("settings.environments.row.actions")} className="flex size-7 items-center justify-center rounded-lg border-0 bg-transparent text-text-weak hover:bg-[rgba(73,93,255,0.08)]"><Icon name="dot-grid" size="small" /></DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content onClick={(e) => e.stopPropagation()}>
            {state === "installed" && <DropdownMenu.Item onSelect={() => customize(id)}>{t("proto.settingsUi.devTools.customize.title")}</DropdownMenu.Item>}
            <DropdownMenu.Item variant="destructive" onSelect={() => dialog.show(() => (
              <ConfirmDialog title={t("proto.settingsUi.devTools.uninstall.title", { name: team?.name ?? info!.name })} description={own ? t("proto.settingsUi.devTools.uninstall.descOwn") : t("proto.settingsUi.devTools.uninstall.descOther")} confirmText={t("expert.digitalEmployee.uninstall")} cancelText={t("common.cancel")} variant="danger"
                onConfirm={() => { own ? store.hideAdded(id) : store.uninstall(id); showToast({ variant: "success", title: t("expert.digitalEmployee.uninstallSuccess") }) }} />
            ))}>{t("expert.digitalEmployee.uninstall")}</DropdownMenu.Item>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu>
      </>,
    }]
  }
  const mineCards = [...ownIds.flatMap((id) => card(id, "own")), ...instIds.flatMap((id) => card(id, "installed"))]
  const moreCards = moreIds.flatMap((id) => card(id, "more"))

  /** 详情头部按钮：已添加的可发起对话（已安装的还可更新、复制二次开发）；更多里的可安装 */
  const headActions = (id: string, state: "own" | "installed" | "more", team: boolean) => state === "more"
    ? <BrandButton variant="primary" size="normal" onClick={() => { dialog.close(); hiddenIds.includes(id) ? store.unhideAdded(id) : store.install(id); showToast({ variant: "success", title: hiddenIds.includes(id) ? t("settings.skills.label.added") : t("settings.skills.install.confirm") }) }}>{hiddenIds.includes(id) ? t("dialog.toolManage.add") : t("settings.skills.install.confirm")}</BrandButton>
    : <span className="flex items-center gap-2">
        {state === "installed" && updateBtn(id, "normal")}
        {state === "installed" && <BrandButton variant="secondary" size="normal" onClick={() => customize(id)}>{t("proto.settingsUi.devTools.customize.title")}</BrandButton>}
        <BrandButton variant="primary" size="normal" onClick={() => chatWith(id, team)}>{t("expert.team.action.invoke")}</BrandButton>
      </span>
  const openAgent = (id: string, state: "own" | "installed" | "more", version?: string) => {
    const info = lookup(id)
    if (!info) return
    const m = meta(id, info.devTools)
    const own = agents.find((a) => a.id === id)
    const questions = own?.exampleQuestions?.length
      ? own.exampleQuestions
      : [
          t("proto.settingsUi.devTools.example.oneTask", { name: info.name, tag: m.tags[0] ?? t("proto.settingsUi.devTools.fallbackTag.dev") }),
          t("proto.settingsUi.devTools.example.review", { tag: m.tags[1] ?? t("proto.settingsUi.devTools.fallbackTag.team") }),
        ]
    dialog.show(() => (
      <Dialog title={t("proto.discover.agentDetail")} fit className="w-[680px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
        <div className="agent-config-panel agent-detail-cards flex flex-col gap-5 px-5 pb-5" data-testid="external-agent-detail">
          <div className="flex items-center gap-3">
            <img src={publicUrl(info.avatar)} alt="" className="size-12 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2">
                <span className="text-[17px] font-semibold text-text-strong">{info.name}</span>
                {!info.mine && <Badge brand>{badgeLabel(m.badge ?? "企业自建", t)}</Badge>}
                {version && <Badge>V{version}</Badge>}
                {state === "installed" && newer(id) && <span className="text-[12px] text-[#495DFF]">{t("proto.settingsUi.devTools.newVersionWith", { version: newer(id)! })}</span>}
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
  const openTeam = (team: TeamInfo, state: "own" | "installed" | "more", version?: string) => {
    const own = agents.find((a) => a.id === team.id)
    const model = own ? { ...teamModelOf(own, version), badge: "" } : { ...externalTeamModel(team.id)!, version }
    if (!model) return
    dialog.show(() => (
      <Dialog title={t("proto.settingsUi.devTools.detail.teamTitle")} fit className="!w-[760px] !max-w-[92vw] overflow-hidden">
        <div className="flex flex-col overflow-y-auto px-5 pb-5" style={{ height: "min(720px, 80vh)" }}>
          <TeamView m={model} onTrigger={state === "more" ? undefined : (q) => chatWith(team.id, true, q)} head={headActions(team.id, state, true)} />
        </div>
      </Dialog>
    ))
  }
  const label = kind === "agent" ? t("proto.settingsUi.devTools.kind.agent") : t("proto.settingsUi.devTools.kind.team")
  const [mineList, moreList] = [mineCards, moreCards]
  const list = (scope === "added" ? mineList : moreList).filter((item) => match(item) && (scope !== "added" || sources.length === 0 || sources.includes(item.source)))
  return (
    <div className="dev-page-layout flex size-full flex-col overflow-hidden" data-testid="dev-tools-page">
      <div className="mx-auto w-full shrink-0" style={{ maxWidth: 1200, padding: "0 40px 0 24px" }}>
        <div className="flex items-center gap-6" style={{ height: 52, marginBottom: 8 }} role="tablist">
          {(["agent", "team"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setScope("added") }}
              className={cx("cursor-pointer border-none bg-transparent p-0 text-[18px] leading-9", kind === k ? "font-[600] text-text-strong" : "font-[500] text-text-weak hover:text-text-strong")}>
              {k === "agent" ? t("proto.settingsUi.devTools.kind.agent") : t("proto.settingsUi.devTools.kind.team")}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between pb-4">
          <SegmentedControl className="dev-page-tabs" value={scope} onChange={setScope} items={[{ value: "added", label: t("proto.settingsUi.devTools.tab.mine", { count: mineList.length }) }, { value: "more", label: t("proto.settingsUi.devTools.tab.more", { count: moreList.length }) }]} />
          <div className="flex items-center gap-3">
            {scope === "added" && <DropdownMenu placement="bottom-end">
              <DropdownMenu.Trigger aria-label={t("proto.settingsUi.devTools.source.filterAria")} className={cx("group flex h-8 min-w-[112px] cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-3 text-[13px]", sources.length ? "border-[rgba(73,93,255,0.4)] bg-[rgba(73,93,255,0.04)] text-[#495DFF]" : "border-[var(--border-weak-base)] bg-transparent text-text-base")}>
                <span>{sources.length ? t("proto.settingsUi.devTools.source.filterWithCount", { count: sources.length }) : t("proto.settingsUi.devTools.source.all")}</span><Icon name="chevron-down" size="small" className="opacity-60 group-data-[state=open]:rotate-180" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content style={{ minWidth: 140 }}>
                <DropdownMenu.Item className="cursor-pointer" onSelect={(e) => { e.preventDefault(); setSources([]) }}>{t("proto.settingsUi.devTools.source.all")}</DropdownMenu.Item>
                <DropdownMenu.Separator />
                {SOURCE_VALUES.map((source) => <DropdownMenu.Item key={source} role="menuitemcheckbox" aria-checked={sources.includes(source)} className="flex cursor-pointer items-center gap-2" onSelect={(e) => { e.preventDefault(); setSources((selected) => selected.includes(source) ? selected.filter((item) => item !== source) : [...selected, source]) }}>
                  <span className="flex-1">{t(SOURCE_LABEL_KEYS[source])}</span>{sources.includes(source) && <Icon name="check-small" size="small" />}
                </DropdownMenu.Item>)}
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu>}
            <Search value={q} onChange={setQ} placeholder={t("proto.settingsUi.devTools.search", { label })} />
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 1200, padding: "2px 40px 24px 24px" }}>
          {!list.length ? (
            <div className="flex flex-col items-center gap-3 py-20">
              <Empty description={q.trim() || (scope === "added" && sources.length) ? t("kcode.agentDev.empty.noMatch") : scope === "added" ? t("proto.settingsUi.devTools.empty.added", { label }) : t("proto.settingsUi.devTools.empty.more", { label })} />
              {scope === "added" && !q.trim() && !sources.length && moreList.length > 0 && <BrandButton variant="secondary" size="small" onClick={() => setScope("more")}>{t("proto.settingsUi.devTools.goAdd")}<Icon name="chevron-right" size="small" /></BrandButton>}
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
