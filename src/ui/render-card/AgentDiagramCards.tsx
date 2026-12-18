/**
 * 智能体规划架构图 / 执行流程图（方案二的对话内卡片，也嵌在需求设计文档里）。
 * 架构图表达：① 智能体负责什么 ② 技能及其职责 ③ 技能下的业务组件及关系 ④ 知识检索范围。接口清单不上图，写在文档「MCP 接口依赖」。
 * 卡片指令只能带字符串，结构化数据用 encodeURIComponent(JSON) 放在 config.data。
 */
import { useT } from "@/i18n"

export interface ArchTool { name: string; kind: "ERP" | "第三方"; rw: "读" | "写" }
export interface ArchSkill { name: string; duty: string; tools: ArchTool[]; component?: { name: string; relation: string } }
export interface ArchData {
  agent: { name: string; duty: string }
  skills: ArchSkill[]
  knowledge?: { name: string; scope: string }[]
}

export const encodeArch = (d: ArchData) => encodeURIComponent(JSON.stringify(d))
export const decodeArch = (s?: string): ArchData | undefined => {
  try { return s ? (JSON.parse(decodeURIComponent(s)) as ArchData) : undefined } catch { return undefined }
}

const LINE = "var(--neutral-200, #c9cfd8)"
const LABEL = "text-[12px] leading-[18px] text-text-weak"

function Tag(props: { children: React.ReactNode; tone: "erp" | "third" | "write" | "app" | "kb" }) {
  const tone = {
    erp: { c: "var(--primary-600)", b: "rgba(73,93,255,0.08)" },
    third: { c: "#7A4DD8", b: "rgba(122,77,216,0.08)" },
    write: { c: "#C2700A", b: "rgba(255,153,0,0.10)" },
    app: { c: "#16855B", b: "rgba(22,133,91,0.08)" },
    kb: { c: "#0E7490", b: "rgba(14,116,144,0.08)" },
  }[props.tone]
  return <span className="inline-flex items-center h-[18px] px-1 rounded-[4px] text-[11px] leading-[18px] shrink-0" style={{ color: tone.c, background: tone.b }}>{props.children}</span>
}

export function ArchDiagram({ data }: { data: ArchData }) {
  const t = useT()
  const n = data.skills.length
  return (
    <div>
      {/* ① 智能体 */}
      <div className="rounded-[12px] border border-[var(--primary-200,#c7cdff)] bg-[rgba(73,93,255,0.04)] px-4 py-3 text-center">
        <div className="text-[14px] font-medium leading-[22px] text-text-strong">{data.agent.name}</div>
        <div className="text-[12px] leading-[20px] text-text-base">{data.agent.duty}</div>
      </div>
      <div className="flex justify-center"><span className="h-4 w-px" style={{ background: LINE }} /></div>
      <div className="mb-1.5 text-center text-[12px] leading-[18px] text-text-weak">{t("proto.arch.dispatch", { count: n })}</div>
      {/* ② 技能 + MCP 接口，③ 业务组件 */}
      <div className="grid gap-2 items-start" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))" }}>
        {data.skills.map((s) => (
          <div key={s.name} className="flex flex-col items-stretch min-w-0">
            <div className="rounded-[10px] border border-[var(--neutral-100)] bg-[var(--neutral-50)] px-2.5 py-2 min-w-0">
              <div className="text-[13px] font-medium leading-[20px] text-text-strong" title={s.name}>{s.name}</div>
              <div className="mt-0.5 text-[12px] leading-[18px] text-text-weak">{s.duty}</div>
              {s.tools.some((tool) => tool.rw === "写") && <div className="mt-1.5"><Tag tone="write">{t("proto.arch.hasWrite")}</Tag></div>}
            </div>
            {s.component && (
              <>
                <div className="relative h-5"><span className="absolute left-1/2 top-0 bottom-0 w-px border-l border-dashed" style={{ borderColor: LINE }} /></div>
                <div className="rounded-[10px] border border-dashed border-[#9fd3bd] bg-[rgba(22,133,91,0.04)] px-2.5 py-2">
                  <div className="flex items-start gap-1 flex-wrap"><Tag tone="app">{t("proto.arch.mcpApp")}</Tag><span className="text-[12px] font-medium leading-[18px] text-text-strong">{s.component.name}</span></div>
                  <div className="mt-0.5 text-[11px] leading-[16px] text-text-weak">{s.component.relation}</div>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
      {/* ④ 知识检索 */}
      <div className="mt-3 rounded-[12px] border border-[var(--neutral-100)] px-3 py-2.5">
        <div className="flex items-center gap-1.5 mb-1"><Tag tone="kb">{t("proto.arch.kb")}</Tag><span className={LABEL}>{data.knowledge?.length ? t("proto.arch.kbUsed") : t("proto.arch.kbUnused")}</span></div>
        {data.knowledge?.map((k) => (
          <div key={k.name} className="text-[12px] leading-[20px] text-text-base"><span className="font-medium text-text-strong">{k.name}</span>：{k.scope}</div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-3 flex-wrap">
        <span className="flex items-center gap-1"><Tag tone="write">{t("proto.arch.hasWrite")}</Tag><span className={LABEL}>{t("proto.arch.confirm")}</span></span>
        <span className="flex items-center gap-1"><Tag tone="app">{t("proto.arch.mcpApp")}</Tag><span className={LABEL}>{t("proto.arch.mcpAppDesc")}</span></span>
      </div>
    </div>
  )
}

export function AgentArchCard(props: { config: Record<string, string> }) {
  const t = useT()
  const data = decodeArch(props.config.data)
  if (!data) return null
  return (
    <div data-testid="agent-arch-card" className="w-full rounded-[16px] border border-[var(--neutral-100)] bg-[var(--background-base,#fff)] p-4">
      <div className="text-[12px] leading-[20px] text-text-weak mb-3">{t("proto.arch.plan")}</div>
      <ArchDiagram data={data} />
    </div>
  )
}

export function FlowDiagram({ steps }: { steps: string[] }) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {steps.map((s, i) => (
        <div key={s} className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--neutral-100)] bg-[var(--neutral-50)] px-2.5 py-1.5 text-[13px] leading-[20px] text-text-strong">
            <span className="flex items-center justify-center size-4 rounded-full text-[10px] bg-[var(--primary-600)] [color:#fff]">{i + 1}</span>
            {s}
          </span>
          {i < steps.length - 1 && <span className="text-text-weak text-[12px]">→</span>}
        </div>
      ))}
    </div>
  )
}

export function AgentFlowCard(props: { config: Record<string, string> }) {
  const t = useT()
  const steps = (props.config.steps ?? "").split("|").filter(Boolean)
  return (
    <div data-testid="agent-flow-card" className="w-full rounded-[16px] border border-[var(--neutral-100)] bg-[var(--background-base,#fff)] p-4">
      <div className="text-[12px] leading-[20px] text-text-weak mb-3">{t("proto.arch.flow")}</div>
      <FlowDiagram steps={steps} />
      {props.config.note && <div className="mt-3 text-[12px] leading-[20px] text-text-weak">{props.config.note}</div>}
    </div>
  )
}
