import { useState, type ReactNode } from "react"
import { Icon, SegmentedControl } from "@/ui"
import { tSync, useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import type { Agent, DevTeamFlow } from "@/mock/fixtures/dev"
import { DEV_TEAMS } from "./catalog"
import { TeamAvatar } from "./AgentPicker"
import { useAgentLookup } from "./use-dev-agent"
import { CodeTags } from "./parts"
import { DescQuestions } from "@/features/agent-config/TagFields"
import { ChangelogSection } from "@/features/agent-config/ChangelogSection"

export interface TeamModel {
  id: string
  name: string
  desc: string
  badge: string
  version?: string
  tags: string[]
  captain: string
  members: string[]
  triggers: string[]
  flows: DevTeamFlow[]
  /** 更新日志（我创建的团队有；外部团队无） */
  changelog?: Agent["changelog"]
}

/** 没有配置流程的团队：按成员顺序生成一条默认流程 */
const defaultFlow = (members: string[], duties: Record<string, string>, name = tSync("proto.devAgentUi.team.flowDefaultName")): DevTeamFlow => ({
  name, desc: tSync("proto.devAgentUi.team.flowDefaultDesc"),
  stages: members.map((m) => ({ name: duties[m]?.split(/[，,]/)[0] || tSync("proto.devAgentUi.team.stageDefault"), desc: duties[m] || tSync("proto.devAgentUi.team.stageDutyDefault"), agentId: m })),
})

export function teamModelOf(agent: Agent, version?: string): TeamModel {
  const t = agent.team ?? { captain: "", steps: [] }
  const duties = Object.fromEntries(t.steps.map((s) => [s.agentId, s.duty]))
  const members = t.steps.map((s) => s.agentId)
  return {
    id: agent.id, name: agent.name, desc: agent.desc, badge: "", version, tags: agent.tags ?? [], captain: t.captain, members,
    triggers: (agent.exampleQuestions ?? []).filter(Boolean), changelog: agent.changelog, flows: t.flows?.length ? t.flows : [defaultFlow(members, duties)],
  }
}
export function externalTeamModel(id: string): TeamModel | undefined {
  const t = DEV_TEAMS.find((x) => x.id === id)
  if (!t) return
  return {
    id, name: t.name, desc: t.desc, badge: t.badge ?? tSync("proto.devAgentUi.team.badgeEnterprise"), version: "1.0.0", tags: t.tags, captain: t.members[0], members: t.members,
    triggers: [`让${t.name}完成一次${t.tags[0] ?? "开发"}任务`, "按团队流程拆解并执行这个需求"],
    flows: [defaultFlow(t.members, {}, t.tags[0] ?? tSync("proto.devAgentUi.team.flowDefaultName"))],
  }
}

/** 区块：标题与底色沿用业务智能体详情（agent-config-section-title / agent-config-surface） */
const Section = (props: { title: string; children: ReactNode }) => (
  <section className="agent-display-group">
    <h3 className="agent-config-section-title">{props.title}</h3>
    <div className="agent-config-surface flex flex-col">{props.children}</div>
  </section>
)

function Overview(props: { m: TeamModel; status?: ReactNode; onTrigger?: (q: string) => void; hideHead?: boolean }) {
  const t = useT()
  const { lookup } = useAgentLookup()
  return (
    <div className="agent-basic-info flex flex-col gap-4" data-testid="team-overview">
      {!props.hideHead && <div className="flex items-center gap-3">
        <TeamAvatar members={props.m.members} size={40} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="text-[17px] font-semibold text-text-strong">{props.m.name}</span>
            {props.m.badge && <span className="rounded-[4px] border border-[rgba(73,93,255,0.3)] px-1.5 text-[12px] leading-[20px] text-[#495DFF]">{props.m.badge}</span>}
            {props.m.version && <span className="rounded-[4px] border border-[var(--border-weak-base)] px-1.5 text-[12px] leading-[20px] text-text-weak">V{props.m.version}</span>}
            {props.status}
          </span>
          <CodeTags code={props.m.id} tags={props.m.tags} />
        </div>
      </div>}
      <DescQuestions desc={props.m.desc} questions={props.m.triggers} onChat={props.onTrigger} />
      <Section title={t("proto.devAgentUi.team.sectionMembers")}>
        {props.m.members.map((id) => {
          const a = lookup(id)
          return (
            <div key={id} className="flex items-center gap-3 py-2.5" data-testid="team-member">
              {a && <img src={publicUrl(a.avatar)} alt="" className="size-11 rounded-full" />}
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-2 text-[15px] font-semibold text-text-strong">{a?.name ?? id}{props.m.captain === id && <span className="rounded-[4px] bg-[rgba(73,93,255,0.08)] px-1.5 text-[12px] font-normal leading-[20px] text-[#495DFF]">{t("proto.devAgentUi.team.captain")}</span>}</span>
                <span className="truncate text-[13px] text-text-weak">{a?.desc}</span>
              </div>
            </div>
          )
        })}
      </Section>
      {props.m.changelog && <ChangelogSection changelog={props.m.changelog} />}
    </div>
  )
}

function Flows(props: { m: TeamModel }) {
  const t = useT()
  const { lookup } = useAgentLookup()
  const [i, setI] = useState(0)
  const flow = props.m.flows[Math.min(i, props.m.flows.length - 1)]
  return (
    <div className="agent-basic-info flex flex-col gap-4" data-testid="team-flows">
      <div className="flex flex-wrap gap-2">
        {props.m.flows.map((f, k) => (
          <button key={f.name} type="button" onClick={() => setI(k)}
            className={cx("cursor-pointer rounded-[20px] border bg-transparent px-4 py-1.5 text-[14px]", k === i ? "border-[#495DFF] font-medium text-[#495DFF]" : "border-transparent text-text-strong")}>
            {f.name}<span className="ml-2 text-[12px] font-normal text-text-weak">{t("proto.devAgentUi.team.stageCount", { count: f.stages.length })}</span>
          </button>
        ))}
      </div>
      <div className="agent-config-surface flex flex-col">
        <span className="pb-4 text-[14px] text-text-base">{flow?.desc}</span>
        {flow?.stages.map((s, k) => {
          const a = lookup(s.agentId)
          return (
            <div key={k} className="relative flex gap-4 pb-6 pl-1">
              {k < flow.stages.length - 1 && <span className="absolute left-[9px] top-4 bottom-0 w-px bg-[var(--border-weak-base)]" />}
              <span className="relative mt-1.5 size-3 shrink-0 rounded-full border-2 border-[#495DFF] bg-[var(--white-100,#fff)]" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="flex items-center gap-2 text-[16px] font-semibold text-text-strong">{s.name}
                  <span className="flex items-center gap-1 rounded-[6px] bg-[rgba(73,93,255,0.06)] px-1.5 text-[12px] font-normal leading-[20px] text-[#495DFF]"><Icon name="ai-partner" size="small" />{t("proto.devAgentUi.team.aiRuns")}</span>
                </span>
                <span className="text-[13px] leading-[20px] text-text-weak">{s.desc}</span>
                <span className="flex w-fit items-center gap-1.5 rounded-[18px] bg-[var(--neutral-50)] py-1 pl-1 pr-3 text-[13px] text-text-strong">
                  {a && <img src={publicUrl(a.avatar)} alt="" className="size-6 rounded-full" />}{a?.name ?? s.agentId}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** 开发智能体团队展示：概览 / 开发流程（/ 评测）。详情弹窗、编辑页右侧、开发能力管理共用 */
export function TeamView(props: { m: TeamModel; status?: ReactNode; hideHead?: boolean; head?: ReactNode; evaluation?: ReactNode; initialTab?: string; onTrigger?: (q: string) => void }) {
  const t = useT()
  const [tab, setTab] = useState(props.initialTab === "eval" && props.evaluation ? "eval" : "overview")
  return (
    <div className="agent-config-panel agent-detail-cards flex flex-col gap-5">
      <div className="light-segmented flex items-center justify-between gap-3">
        <SegmentedControl value={tab} onChange={setTab} items={[{ value: "overview", label: t("proto.devAgentUi.team.tabOverview") }, { value: "flow", label: t("proto.devAgentUi.team.tabFlow") }, ...(props.evaluation ? [{ value: "eval", label: t("proto.devAgentUi.team.tabEval") }] : [])]} />
        {props.head && <span className="flex shrink-0 items-center gap-2">{props.head}</span>}
      </div>
      {tab === "overview" && <Overview m={props.m} status={props.status} onTrigger={props.onTrigger} hideHead={props.hideHead} />}
      {tab === "flow" && <Flows m={props.m} />}
      {tab === "eval" && props.evaluation}
    </div>
  )
}