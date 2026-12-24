import type { ReactNode } from "react"
import { useEffect, useRef, useState } from "react"
import { BrandButton, Dialog, Icon, Input, SegmentedControl, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import type { Agent, DevTeamConfig } from "@/mock/fixtures/dev"
import { useDevAgents } from "@/stores/dev-agents"
import { TeamView, teamModelOf } from "./TeamView"
import { useNavigate } from "react-router"
import { usePrompt } from "@/stores/prompt"
import { TeamAvatar } from "./AgentPicker"
import { DevStatusTag } from "./parts"
import { devVersion } from "./use-dev-agent"
import { addedAgents, useAgentLookup } from "./use-dev-agent"
import { useDevAgentActions } from "./actions"

/** 可组队的成员：我创建的开发智能体 + 我添加的开发智能体（不含业务智能体、不含团队） */
function useCandidates() {
  const t = useT()
  const store = useDevAgents()
  const { lookup, mine, agents } = useAgentLookup()
  const own = agents.filter((a) => a.purpose === "dev").map((a) => ({ id: a.id, from: t("proto.devAgentUi.owner.mine") }))
  const added = addedAgents(store, mine).filter((a) => !own.some((o) => o.id === a.agentId)).map((a) => ({ id: a.agentId, from: t("proto.devAgentUi.owner.added") }))
  return { lookup, list: [...own, ...added].flatMap((x) => { const info = lookup(x.id); return info ? [{ ...x, info }] : [] }) }
}

/** 流水线编辑：成员按顺序执行，可调整顺序、填写分工、指定队长 */
export function TeamEditor(props: { value: DevTeamConfig; onChange: (v: DevTeamConfig) => void; readonly?: boolean }) {
  const t = useT()
  const { lookup, list } = useCandidates()
  const { steps, captain } = props.value
  const set = (next: DevTeamConfig["steps"], cap = captain) => props.onChange({ steps: next, captain: next.some((x) => x.agentId === cap) ? cap : next[0]?.agentId ?? "" })
  const move = (i: number, d: number) => { const next = [...steps]; [next[i], next[i + d]] = [next[i + d], next[i]]; set(next) }
  const pool = list.filter((c) => !steps.some((s) => s.agentId === c.id))
  return (
    <div className="flex flex-col gap-3" data-testid="team-editor">
      <div className="flex flex-col gap-2">
        {!steps.length && <div className="rounded-[12px] border border-dashed border-[var(--border-weak-base)] py-6 text-center text-[12px] text-text-weak">{t("proto.devAgentUi.team.emptyHint")}</div>}
        {steps.map((s, i) => {
          const info = lookup(s.agentId)
          const isCaptain = captain === s.agentId
          return (
            <div key={s.agentId} className="flex items-start gap-2" data-testid="team-step">
              <div className="flex w-6 shrink-0 flex-col items-center pt-2.5">
                <span className="flex size-5 items-center justify-center rounded-full bg-[rgba(73,93,255,0.1)] text-[11px] text-[#495DFF]">{i + 1}</span>
                {i < steps.length - 1 && <span className="mt-1 h-8 w-px bg-[var(--border-weak-base)]" />}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-[12px] border border-[var(--border-weak-base)] px-3 py-2">
                <div className="flex items-center gap-2">
                  {info && <img src={publicUrl(info.avatar)} alt="" className="size-6 rounded-full" />}
                  <span className="text-[13px] font-medium text-text-strong">{info?.name ?? s.agentId}</span>
                  {isCaptain ? <span className="rounded-[4px] bg-[var(--orange-50,#fff4e5)] px-1.5 text-[11px] leading-[18px] text-[var(--orange-600,#d46b08)]">{t("proto.devAgentUi.team.captain")}</span>
                    : !props.readonly && <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-[12px] text-text-brand hover:underline" onClick={() => props.onChange({ steps, captain: s.agentId })}>{t("proto.devAgentUi.team.setCaptain")}</button>}
                  {!props.readonly && (
                    <span className="ml-auto flex items-center gap-0.5">
                      <button type="button" aria-label={t("proto.devAgentUi.team.moveUp")} disabled={i === 0} onClick={() => move(i, -1)} className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] border-none bg-transparent hover:bg-[var(--neutral-50)] disabled:opacity-30"><Icon name="chevron-up" size="small" /></button>
                      <button type="button" aria-label={t("proto.devAgentUi.team.moveDown")} disabled={i === steps.length - 1} onClick={() => move(i, 1)} className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] border-none bg-transparent hover:bg-[var(--neutral-50)] disabled:opacity-30"><Icon name="chevron-down" size="small" /></button>
                      <button type="button" aria-label={t("proto.devAgentUi.team.removeMember")} onClick={() => set(steps.filter((x) => x.agentId !== s.agentId))} className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] border-none bg-transparent hover:bg-[var(--neutral-50)]"><Icon name="close-small" size="small" /></button>
                    </span>
                  )}
                </div>
                {props.readonly ? <span className="text-[12px] text-text-weak">{s.duty || t("proto.devAgentUi.team.dutyEmpty")}</span> : (
                  <input value={s.duty} onChange={(e) => set(steps.map((x) => (x.agentId === s.agentId ? { ...x, duty: e.target.value } : x)))} placeholder={t("proto.devAgentUi.team.dutyPlaceholder")}
                    className="h-8 rounded-[8px] border border-[var(--border-weak-base)] bg-transparent px-2 text-[12px] outline-none focus:border-[#495DFF]" />
                )}
              </div>
            </div>
          )
        })}
      </div>
      {!props.readonly && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] text-text-weak">{t("proto.devAgentUi.team.candidates")}</span>
          <div className="flex flex-wrap gap-1.5">
            {pool.map((c) => (
              <button key={c.id} type="button" onClick={() => set([...steps, { agentId: c.id, duty: "" }])}
                className="flex cursor-pointer items-center gap-1.5 rounded-[16px] border border-[var(--border-weak-base)] bg-transparent py-1 pl-1 pr-2.5 text-[12px] hover:border-[#495DFF]">
                <img src={publicUrl(c.info.avatar)} alt="" className="size-5 rounded-full" />{c.info.name}<span className="text-text-weak">· {c.from}</span>
              </button>
            ))}
            {!pool.length && <span className="text-[12px] text-text-weak">{t("proto.devAgentUi.team.noCandidates")}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

/** 团队评测（模拟）：示例用例与三项评测结果 */
function TeamEvalPanel(props: { agent: Agent }) {
  const t = useT()
  const [state, setState] = useState<"idle" | "running" | "done">("idle")
  const run = () => { setState("running"); setTimeout(() => setState("done"), 1400) }
  const rows = [
    { name: t("proto.devAgentUi.team.evalCompleteness"), score: "92", desc: "需求、技能、测试三个阶段全部完成，1 条验收标准需人工确认" },
    { name: t("proto.devAgentUi.team.evalDuty"), score: "88", desc: "各阶段交付物与下一步输入匹配，测试阶段补充了 2 条边界用例" },
    { name: t("proto.devAgentUi.team.evalDeliverables"), score: "3/3", desc: "需求文档、purchase-order-anomaly 技能包、测试报告" },
  ]
  return (
    <div className="flex flex-col gap-3" data-testid="team-eval">
      <div className="flex items-center justify-between rounded-[12px] bg-[var(--neutral-50)] px-3 py-2 text-[13px]">
        <span>{t("proto.devAgentUi.team.evalCase")}</span>
        <BrandButton variant="primary" size="small" disabled={state === "running"} onClick={run}>{state === "running" ? t("proto.devAgentUi.team.evalRunning") : state === "done" ? t("proto.devAgentUi.team.evalRerun") : t("proto.devAgentUi.team.evalRun")}</BrandButton>
      </div>
      {state === "done" ? rows.map((r) => (
        <div key={r.name} className="flex items-center gap-3 rounded-[12px] border border-[var(--border-weak-base)] px-4 py-3">
          <span className="w-[110px] text-[13px] text-text-strong">{r.name}</span>
          <span className="w-[50px] text-[18px] font-semibold text-[#495DFF]">{r.score}</span>
          <span className="text-[12px] text-text-weak">{r.desc}</span>
        </div>
      )) : <div className="rounded-[12px] border border-dashed border-[var(--border-weak-base)] py-8 text-center text-[12px] text-text-weak">{state === "running" ? t("proto.devAgentUi.team.evalRunningHint") : t("proto.devAgentUi.team.evalIdleHint")}</div>}
    </div>
  )
}

/** 开发智能体团队详情（只读）：团队配置 / 评测 / 发布管理；修改通过「编辑」进入对话 */
export function TeamDetailDialog(props: { agent: Agent; initialTab?: string; onChanged?: () => void }) {
  const t = useT()
  const actions = useDevAgentActions(props.onChanged)
  const records = useDevAgents((s) => s.records)
  const version = records.find((r) => r.agentId === props.agent.id && r.activeVersion && !r.revoked)?.activeVersion
  const navigate = useNavigate()
  const dialog = useDialog()
  const chat = (q?: string) => {
    dialog.close()
    useDevAgents.getState().pick({ agentId: props.agent.id, source: "agentTeam" })
    if (q) usePrompt.getState().setDraft(q)
    navigate("/")
  }
  return (
    <Dialog title={t("proto.devAgentUi.team.detailTitle")} fit className="!w-[760px] !max-w-[92vw] overflow-hidden">
      <div className="flex flex-col px-5 pb-5 overflow-y-auto" style={{ height: "min(720px, 80vh)" }} data-testid="team-detail">
        <TeamView m={teamModelOf(props.agent, devVersion(records, props.agent.id))} status={<DevStatusTag id={props.agent.id} />} initialTab={props.initialTab} onTrigger={version ? chat : undefined}
          evaluation={<TeamEvalPanel agent={props.agent} />}
          head={<>
            <BrandButton variant="primary" size="normal" onClick={() => actions.edit(props.agent)}>{t("kcode.agentDev.menu.edit")}</BrandButton>
          </>} />
      </div>
    </Dialog>
  )
}

/** 编辑页右侧：只读展示，与详情一致 */
export function TeamConfigView(props: { agent: Agent; head?: ReactNode }) {
  const records = useDevAgents((s) => s.records)
  return <TeamView hideHead head={props.head} m={teamModelOf(props.agent, devVersion(records, props.agent.id))} evaluation={<TeamEvalPanel agent={props.agent} />} />
}

/** 团队各成员的分工产出示例（模拟数据） */
const OUTPUTS: Record<string, string> = {
  "req-design-expert": "输出《采购订单异常检测需求》：用户故事 4 条、验收标准 9 条",
  "erp-skill-expert": "生成 purchase-order-anomaly 技能：SKILL.md、detect_anomaly.py、rules.md",
  "auto-test-expert": "执行 12 个用例，通过 11 个，1 个边界用例回退修复后通过",
  "code-dev-expert": "完成插件代码与 8 个单元测试",
}

/** 团队调试（模拟）：队长启动 → 各成员按顺序执行并交接 → 队长验收 */
export function TeamDebugDialog(props: { agent: Agent }) {
  const t = useT()
  const dialog = useDialog()
  const { lookup } = useAgentLookup()
  const steps = props.agent.team?.steps ?? []
  const captain = lookup(props.agent.team?.captain ?? "")
  const [prompt, setPrompt] = useState("为采购订单异常检测完成需求、开发和测试")
  const [shown, setShown] = useState(-1)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const total = steps.length + 2
  const run = () => {
    timers.current.forEach(clearTimeout)
    setShown(0)
    timers.current = Array.from({ length: total }, (_, i) => setTimeout(() => setShown(i + 1), 600 * (i + 1)))
  }
  const line = (key: string, avatar: string | undefined, who: string, text: string, tag?: string) => (
    <div key={key} className="flex items-start gap-2 text-[12px] leading-[18px]">
      {avatar ? <img src={publicUrl(avatar)} alt="" className="mt-0.5 size-5 rounded-full" /> : <Icon name="action-success" size="small" />}
      <span><span className="font-medium text-text-strong">{who}</span>{tag && <span className="ml-1 rounded-[4px] bg-[var(--neutral-50)] px-1 text-[11px] text-text-weak">{tag}</span>}<span className="ml-1.5 text-text-weak">{text}</span></span>
    </div>
  )
  const items = [
    line("start", captain?.avatar, captain?.name ?? t("proto.devAgentUi.team.captain"), "接收任务，拆分为流水线并启动第 1 步", t("proto.devAgentUi.team.captain")),
    ...steps.map((s, i) => { const a = lookup(s.agentId); return line(s.agentId, a?.avatar, a?.name ?? s.agentId, OUTPUTS[s.agentId] ?? `完成：${s.duty || "本步任务"}`, t("proto.devAgentUi.team.stepTag", { index: i + 1 })) }),
    line("end", captain?.avatar, captain?.name ?? t("proto.devAgentUi.team.captain"), "核对各步交付物与验收标准，验收通过", t("proto.devAgentUi.team.captain")),
  ]
  return (
    <Dialog title={t("proto.devAgentUi.debug.title", { name: props.agent.name })} fit className="w-[720px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
      <div className="flex flex-col gap-3 px-5 pb-5" data-testid="team-debug">
        <div className="flex items-end gap-2">
          <div className="flex-1"><Input label={t("proto.devAgentUi.debug.task")} value={prompt} onChange={setPrompt} /></div>
          <BrandButton variant="primary" size="normal" disabled={(shown >= 0 && shown < total) || !steps.length} onClick={run}>{shown >= total ? t("proto.devAgentUi.debug.rerun") : shown >= 0 ? t("proto.devAgentUi.debug.running") : t("proto.devAgentUi.debug.run")}</BrandButton>
        </div>
        <div className={cx("flex min-h-[240px] flex-col gap-2.5 rounded-[12px] border border-[var(--border-weak-base)] p-3")}>
          {shown < 0 ? <span className="text-[12px] text-text-weak">{t("proto.devAgentUi.debug.noResult")}</span> : items.slice(0, shown)}
          {shown >= 0 && shown < total && <span className="flex items-center gap-1.5 text-[12px] text-text-weak"><Icon name="action-in-progress" size="small" />{t("proto.devAgentUi.debug.executing")}</span>}
        </div>
        <div className="flex justify-end"><BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("common.close")}</BrandButton></div>
      </div>
    </Dialog>
  )
}