import type { ReactNode } from "react"
import { Icon, Tooltip } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { formatDateTime, hasHandleRecord, statusColor, statusKey } from "./status"

/**
 * 已驳回 / 已下架的处理记录浮层：原因、处理人、时间，已下架多一行影响说明。
 * 卡片状态文字与详情状态胶囊共用，两处看到的信息一致
 */
export function HandleRecordTip(props: { app: McpApp; children: ReactNode }) {
  const t = useT()
  const app = props.app
  if (!hasHandleRecord(app)) return <>{props.children}</>
  const offline = app.mcpStatus === "OFFLINE"
  const lines = [
    `${t(offline ? "proto.mcpApp.record.offlineReason" : "proto.mcpApp.record.rejectReason")}：${app.reviewRemark || t("proto.mcpApp.record.noReason")}`,
    `${t("proto.mcpApp.record.operator")}：${app.reviewer || "-"}`,
    `${t(offline ? "proto.mcpApp.record.offlineTime" : "proto.mcpApp.record.reviewTime")}：${formatDateTime(app.reviewedAt) || "-"}`,
    ...(offline ? [`${t("proto.mcpApp.record.impact")}：${t("proto.mcpApp.record.impactContent")}`] : []),
  ]
  return (
    <Tooltip
      placement="top"
      gutter={4}
      className="inline-flex min-w-0"
      value={
        <div data-slot="mcp-app-record-tip" className="flex flex-col gap-[2px] text-[12px] leading-[18px] whitespace-normal break-words">
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      }
    >
      {props.children}
    </Tooltip>
  )
}

/** 卡片底部的审核状态文字；有处理记录时后面跟信息图标，提示可以悬停看原因 */
export function StatusText(props: { app: McpApp }) {
  const t = useT()
  const app = props.app
  const text = (
    <span className={cx("text-[12px] leading-[18px] whitespace-nowrap", statusColor(app.mcpStatus), hasHandleRecord(app) && "cursor-pointer")}>
      {t(statusKey(app.mcpStatus))}
    </span>
  )
  if (!hasHandleRecord(app)) return text
  return (
    <HandleRecordTip app={app}>
      <span className="inline-flex items-center gap-[2px]">
        {text}
        <Icon name="info" size="xs" className="shrink-0 text-text-weak" />
      </span>
    </HandleRecordTip>
  )
}
