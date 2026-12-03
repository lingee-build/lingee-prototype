import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { connectorType, connectorsOf, str } from "./info"

function ApplicationIcon(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 20 20" fill="none">
      <rect x="2.5" y="2.5" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11.5" y="2.5" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="2.5" y="11.5" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11.5" y="11.5" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

type Tool = { name: string; tag: string; desc?: string; writeArtifact?: boolean }

/**
 * 工具清单：虚拟入口工具固定一条，其余按 info.json 的 mcpConnector[].relateTools[] 展开。
 * 标签只有两种：virtual（入口）/ mcp（业务工具）。
 * 描述行固定 "type · X"：从未提交时 X = info.json 的 code（ERP 项没有 code 就只有 type）；
 * 提交后 X 换成 archive.json 里 tmanage 快照的 connectorName（按工具名匹配）。
 */
function toolsOf(app: McpApp, t: ReturnType<typeof useT>): Tool[] {
  const tools: Tool[] = [{ name: app.appCode || "entryTool", tag: "virtual", desc: t("kcode.mcpApp.preview.tool.entryToolDesc") }]
  const serverName = new Map<string, string>()
  for (const conn of app.connectors ?? []) {
    for (const rt of conn.relateTools ?? []) serverName.set(rt.name, conn.connectorName || "")
  }
  for (const conn of connectorsOf(app)) {
    const type = connectorType(conn)
    const list = Array.isArray(conn.relateTools) ? conn.relateTools : []
    for (const tool of list) {
      if (!tool || typeof tool !== "object") continue
      const name = str(tool.name)
      if (!name) continue
      const desc = [type, serverName.get(name) || str(conn.code)].filter(Boolean).join(" · ")
      tools.push({ name, tag: "mcp", desc: desc || undefined, writeArtifact: tool.writeArtifact === true || tool.writeArtifact === "true" })
    }
  }
  return tools
}

/** 关联工具（概述里的一个分区） */
export function McpAppRelatedTools(props: { app: McpApp }) {
  const t = useT()
  const tools = toolsOf(props.app, t)
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
      {tools.map((tool) => (
        <div key={`${tool.tag}:${tool.name}`} className="flex items-center gap-2 rounded-[16px] border border-[rgba(0,0,0,0.06)] bg-surface-base px-3 py-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg" style={{ background: "linear-gradient(135deg, #EBFADC 0%, #D4FCE9 100%)" }}>
            <ApplicationIcon className="size-5 text-[#34A853]" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[14px] font-semibold text-text-strong" title={tool.name}>{tool.name}</span>
              <span className="shrink-0 rounded-[21px] border border-[var(--gray-blue-400)] px-2 py-px text-[12px] leading-[18px] text-[var(--gray-blue-700)]">{tool.tag}</span>
              {/* 写产物的工具可被其他组件依赖，是组件间依赖的接口，单独标出来 */}
              {tool.writeArtifact && (
                <span className="shrink-0 rounded-[21px] border border-[var(--blue-300)] bg-[var(--blue-50)] px-2 py-px text-[12px] leading-[18px] text-[var(--blue-600)]">{t("proto.mcpApp.tool.writeArtifact")}</span>
              )}
            </div>
            {tool.desc && <div className="truncate text-[12px] leading-[18px] text-[var(--text-tile-desc)]" title={tool.desc}>{tool.desc}</div>}
          </div>
        </div>
      ))}
    </div>
  )
}
