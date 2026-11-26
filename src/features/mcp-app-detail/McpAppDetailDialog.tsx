import { useState } from "react"
import { Dialog, SegmentedControl } from "@/ui"
import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { McpAppOverview } from "./McpAppOverview"
import { CloudBackupSection, CloudUpdateAlert, useCloudDemoVisible } from "@/features/cloud-backup/CloudBackupSection"
import { mcpAppService } from "@/services"

const FADE = "linear-gradient(to bottom, transparent 0, black 24px, black 100%)"

/** 业务组件详情弹窗：概览 / 云端备份两个页签 */
export function McpAppDetailDialog(props: { app: McpApp }) {
  const t = useT()
  const [tab, setTab] = useState("overview")
  const cloudVisible = useCloudDemoVisible()
  return (
    <Dialog title={t("kcode.mcpApp.title")} fit className="w-[640px] !rounded-[24px] overflow-hidden shadow-[0px_6px_12px_rgba(0,0,0,0.08)]">
      <div className="relative flex flex-col max-h-[80vh]">
        <div className="px-7 pt-4">
          <CloudUpdateAlert kind="mcp" id={props.app.appCode} onApplied={(slot) => { if (slot === "published") void mcpAppService.patch(props.app.appCode, { mcpStatus: "PUBLISHED" }) }} />
          <div className="light-segmented pb-3">
            <SegmentedControl value={tab} onChange={setTab} items={[{ value: "overview", label: "概览" }, ...(cloudVisible ? [{ value: "cloud", label: t("proto.cloud.tab") }] : [])]} />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto no-scrollbar px-7 pb-6" style={{ maskImage: FADE, WebkitMaskImage: FADE }}>
          {tab === "overview" && <McpAppOverview app={props.app} />}
          {cloudVisible && tab === "cloud" && <CloudBackupSection kind="mcp" artifact={props.app} onApplied={(slot) => {
            if (slot === "published") void mcpAppService.patch(props.app.appCode, { mcpStatus: "PUBLISHED" })
          }} />}
        </div>
      </div>
    </Dialog>
  )
}
