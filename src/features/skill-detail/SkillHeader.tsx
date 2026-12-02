import type { ReactNode } from "react"
import { Icon, Tag, Tooltip } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import type { Skill } from "@/mock/fixtures/dev"
import type { SkillDetail } from "@/mock/fixtures/skill-detail"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { channelStatusOf, localChangedOf } from "@/features/skill-publish-scope/channel-status"
import { summarize, type ValidationGroup } from "./validation"

function MetaCell(props: { label: string; value: string; className?: string; icon?: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2 py-4">
      <div className="flex items-center gap-1.5">
        {props.icon && <Icon name="shield-check" size="small" className={cx("size-4", props.className)} />}
        <span className={cx("text-[16px] font-medium leading-[30px]", props.className ?? "text-text-strong")}>{props.value}</span>
      </div>
      <span className="text-[14px] leading-[20px] text-[var(--neutral-500)]">{props.label}</span>
    </div>
  )
}

const Divider = () => <div className="w-[0.5px] h-[50px] bg-[var(--neutral-100)] self-center" />

/** 安全检测格的文案与颜色：没检查过显示「未检测」，检查过按阻断项数显示「无风险 / 有风险」 */
export function securityOf(checked: boolean, groups: ValidationGroup[], t: ReturnType<typeof useT>) {
  if (!checked) return { text: t("kcode.skillDev.meta.securityCheck.notDetected"), color: "text-[var(--warning-600)]" }
  return summarize(groups).block === 0
    ? { text: t("kcode.skillDev.meta.securityCheck.noRisk"), color: "text-[var(--success-600)]" }
    : { text: t("kcode.skillDev.meta.securityCheck.hasRisk"), color: "text-[var(--orange-600)]" }
}

/**
 * 技能头部（技能产物抽屉与技能详情弹窗共用）：图标 + 名称 + 企业状态标签 + 云标记 + 副标题，右侧操作区；
 * 下方四格元数据卡（开发者 / 安全检测 / 更新时间 / 版本）。
 */
export function SkillHeader(props: {
  skill: Skill
  detail: SkillDetail
  security: { text: string; color: string }
  actions?: ReactNode
  className?: string
}) {
  const t = useT()
  const { skill } = props
  const submitted = skill.enterpriseStatus !== "saved"
  const rejectionReason = skill.reason ? t("ui.tile.rejectionReason", { reason: skill.reason }) : ""

  return (
    <div className={cx("flex flex-col gap-4 shrink-0", props.className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <DynamicSkillIcon name={skill.displayName} size={60} />
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[16px] font-medium leading-[24px] text-text-strong truncate min-w-0" title={skill.displayName}>
                {skill.displayName}
              </span>
              {/* 企业分发状态；发布范围不放在标签里，放在下方「发布范围」区块。个人分发放到副标题 */}
              {submitted &&
                (skill.enterpriseStatus === "rejected" && rejectionReason ? (
                  <Tooltip value={rejectionReason} placement="top" gutter={4}>
                    <Tag type="error" className="whitespace-nowrap shrink-0 cursor-pointer">
                      {t(`kcode.skillDev.enterpriseStatus.${skill.enterpriseStatus}`)}
                    </Tag>
                  </Tooltip>
                ) : (
                  <Tag type={skill.enterpriseStatus === "rejected" ? "error" : "normal"} className="whitespace-nowrap shrink-0">
                    {t(`kcode.skillDev.enterpriseStatus.${skill.enterpriseStatus}`)}
                  </Tag>
                ))}
              {localChangedOf(skill) && (
                /* 云标记 hover：两通道状态行（描述性措辞，见需求项 3）——本地与云端有差异才亮云，差异细节 hover 看 */
                <Tooltip
                  value={
                    <div className="flex flex-col">
                      {(["enterprise", "personal"] as const).map((route) => (
                        <span key={route}>{channelStatusOf(skill, route).text}</span>
                      ))}
                    </div>
                  }
                  placement="top"
                  gutter={4}
                >
                  <span className="flex items-center gap-1 whitespace-nowrap shrink-0">
                    <Icon name="cloud" size="small" className="size-4 text-[var(--neutral-500)]" />
                  </span>
                </Tooltip>
              )}
            </div>
            <span className="text-[14px] text-[var(--text-tile-desc)] font-medium leading-[22px] truncate" title={skill.name}>
              {skill.name}
              {skill.personalInstalled && <span className="font-normal text-[12px]"> · {t("kcode.skillDev.personalStatus.published")}</span>}
            </span>
          </div>
        </div>
        {props.actions && <div className="flex shrink-0 items-center gap-2">{props.actions}</div>}
      </div>

      <div className="flex border border-[var(--neutral-130)] rounded-[16px]">
        <MetaCell label={t("kcode.skillDev.meta.developer")} value={props.detail.developer} />
        <Divider />
        <MetaCell label={t("kcode.skillDev.meta.securityCheck")} value={props.security.text} className={props.security.color} icon />
        <Divider />
        <MetaCell label={t("kcode.skillDev.meta.updateTime")} value={props.detail.updateTime} />
        <Divider />
        <MetaCell label={t("kcode.skillDev.meta.version")} value={props.detail.version} />
      </div>
    </div>
  )
}
