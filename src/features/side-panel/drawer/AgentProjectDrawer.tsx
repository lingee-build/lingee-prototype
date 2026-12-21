import { Markdown } from "@/ui"
import { useT } from "@/i18n"
import { useAgentProjects } from "@/mock/agent-projects"
import { ArchDiagram, ScenarioFlows, decodeArch } from "@/ui/render-card/AgentDiagramCards"

const TONE = {
  pending: { labelKey: "proto.shell.statusPending", color: "#C2700A", bg: "rgba(255,153,0,0.10)" },
  confirmed: { labelKey: "proto.shell.statusConfirmed", color: "#16855B", bg: "rgba(22,133,91,0.08)" },
}

/**
 * 需求设计文档边栏：点击对话中的文档卡时打开，只读查看；确认在左侧提问区完成。
 * 文档正文是 Markdown，「二、整体架构」「四、核心流程」处用 <!--ARCH--> / <!--FLOW--> 占位，渲染为图。
 */
export function AgentProjectDrawer(props: { id: string; working: boolean }) {
  const t = useT()
  const p = useAgentProjects((s) => s.items[props.id])
  if (!p) return null
  const tone = p.requirement.status === "confirmed" ? TONE.confirmed : TONE.pending
  const arch = decodeArch(p.arch)
  const parts = p.requirement.text.split(/(<!--ARCH-->|<!--FLOW-->)/)
  return (
    <div className="flex h-full flex-col" data-testid="agent-doc-drawer">
      <div className="px-6 pt-3 pb-3 flex items-center gap-2 shrink-0">
        <span className="text-[20px] font-[600] leading-[24px] text-text-strong">{t(p.docPath ? "proto.shell.docTitleWithDesign" : "proto.shell.docTitle")}</span>
        <span className="inline-flex items-center h-5 px-1.5 rounded-[4px] text-[12px]" style={{ color: tone.color, background: tone.bg }}>
          {t(tone.labelKey)}
        </span>
      </div>
      <div className="px-6 pb-2 text-[12px] leading-[20px] text-text-weak shrink-0">{p.docPath ?? `docs/${p.id}/requirements-design.md`}</div>
      <div className="flex-1 min-h-0 overflow-auto px-6 pb-8 text-[14px]">
        {parts.map((part, i) =>
          part === "<!--ARCH-->" ? (
            arch && <div key={i} className="my-3"><ArchDiagram data={arch} /></div>
          ) : part === "<!--FLOW-->" ? (
            <div key={i} className="my-3"><ScenarioFlows flows={arch?.flows} fallback={p.flow ?? []} /></div>
          ) : (
            <Markdown key={i} text={part} />
          ),
        )}
      </div>
    </div>
  )
}
