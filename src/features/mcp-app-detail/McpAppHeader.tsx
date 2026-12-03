import type { ReactNode } from "react"
import { Tag, Tooltip } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { accounts } from "@/mock/fixtures/accounts"
import { useAuth } from "@/stores/auth"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { onlineTag } from "./status"

function MetaCell(props: { label: string; value: string; className?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2 py-4 min-w-0">
      <span className={cx("text-[16px] font-medium leading-[30px] truncate", props.className ?? "text-text-strong")} title={props.value}>
        {props.value}
      </span>
      <span className="text-[14px] leading-[20px] text-[var(--neutral-500)]">{props.label}</span>
    </div>
  )
}

const Divider = () => <div className="w-[0.5px] h-[50px] bg-[var(--neutral-100)] self-center" />

/**
 * 业务组件头部（结构对齐技能头部）：图标 + 名称 + 本地 / 线上状态标签 + appCode 副标题，右侧操作区；
 * 下方元数据卡（开发者 / 更新时间 / 版本）——业务组件没有安全检测，这一格不强行补。
 */
export function McpAppHeader(props: { app: McpApp; actions?: ReactNode; className?: string }) {
  const t = useT()
  const account = useAuth((s) => s.account)
  const { app } = props
  const online = onlineTag(app.mcpStatus)
  const latest = [...app.artifacts].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]
  // 更新时间 = 最近一次构建打包的时间；从未构建过时 archive.json 没有记录，显示「未构建」而不是「-」
  const updateTime = latest ? latest.createdAt.slice(0, 10).replace(/-/g, ".") : t("kcode.mcpApp.status.notBuilt")
  const developer = app.developer || accounts.find((x) => x.account === account)?.displayName || "-"
  const rejectTip = app.mcpStatus === "REJECTED" && app.reviewRemark ? t("proto.mcpApp.reviewRemark", { reason: app.reviewRemark }) : undefined

  return (
    <div className={cx("flex flex-col gap-4 shrink-0", props.className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <DynamicSkillIcon name={app.appName || app.appCode} size={60} />
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[16px] font-medium leading-[24px] text-text-strong truncate" title={app.appName}>
                {app.appName || app.appCode || t("kcode.mcpApp.preview.defaultTitle")}
              </span>
              {/* 对齐技能详情：提交过才在名称旁显示线上状态胶囊；已驳回为红色，hover 看原因。构建状态放在「组件属性」里 */}
              {app.mcpStatus &&
                (rejectTip ? (
                  <Tooltip value={rejectTip} placement="top" gutter={4}>
                    <Tag type="error" className="shrink-0 cursor-pointer whitespace-nowrap">
                      {t(online.labelKey)}
                    </Tag>
                  </Tooltip>
                ) : (
                  <Tag type="normal" className="shrink-0 whitespace-nowrap">
                    {t(online.labelKey)}
                  </Tag>
                ))}
            </div>
             {/* appCode 副标题 */}
             <span className="truncate font-mono text-[13px] text-[var(--text-tile-desc)] font-medium leading-[22px]" title={app.appCode}>
               {app.appCode}
             </span>
           </div>
        </div>
        {props.actions && <div className="flex shrink-0 items-center gap-2">{props.actions}</div>}
      </div>

      <div className="flex border border-[var(--neutral-130)] rounded-[16px]">
        <MetaCell label={t("kcode.skillDev.meta.developer")} value={developer} />
        <Divider />
        <MetaCell label={t("kcode.skillDev.meta.updateTime")} value={updateTime} />
        <Divider />
        <MetaCell label={t("kcode.mcpApp.preview.field.version")} value={latest ? app.version : t("kcode.mcpApp.status.notBuilt")} />
      </div>
    </div>
  )
}
