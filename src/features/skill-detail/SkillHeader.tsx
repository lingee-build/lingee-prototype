import type { ReactNode } from "react"
import { Icon, Tag, Tooltip } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import type { Skill } from "@/mock/fixtures/dev"
import type { SkillDetail } from "@/mock/fixtures/skill-detail"
import type { InspectionScenario } from "@/mock/fixtures/inspection-report"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { channelStatusOf, localChangedOf } from "@/features/skill-publish-scope/channel-status"

function MetaCell(props: { label: string; value: string; className?: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2 py-4">
      <div className="flex items-center gap-1.5">
        <span className={cx("text-[16px] font-medium leading-[30px]", props.className ?? "text-text-strong")}>{props.value}</span>
      </div>
      <span className="text-[14px] leading-[20px] text-[var(--neutral-500)]">{props.label}</span>
    </div>
  )
}

const Divider = () => <div className="w-[0.5px] h-[50px] bg-[var(--neutral-100)] self-center" />

/**
 * 检测结论格：唯一来源是 conclusionOf 的结论，与批量选择步、检测页签同一套词。
 * 检测失败按未检测展示（服务不可用，不算通过也不算不通过）。
 */
export function securityFromRisk(state: InspectionScenario, t: ReturnType<typeof useT>) {
  switch (state) {
    case "fail":
      return { text: t("kcode.skillDev.meta.securityCheck.failed"), color: "text-[var(--danger-600)]" }
    case "incomplete":
      return { text: t("kcode.skillDev.meta.securityCheck.incomplete"), color: "text-[var(--neutral-500)]" }
    case "passWarn":
      // 与批量选择步、检测页签同色：有提示项用警示橙，不能和「已通过」同为绿
      return { text: t("kcode.skillDev.meta.securityCheck.passedWithWarn"), color: "text-[#a16207]" }
    case "pass":
      return { text: t("kcode.skillDev.meta.securityCheck.passed"), color: "text-[var(--success-600)]" }
    default:
      return { text: t("kcode.skillDev.meta.securityCheck.notChecked"), color: "text-[var(--neutral-500)]" }
  }
}

/**
 * 技能头部（技能产物抽屉与技能详情弹窗共用）：图标 + 名称 + 企业状态标签 + 云标记 + 副标题，右侧操作区；
 * 下方四格元数据卡（开发者 / 检测结论 / 更新时间 / 版本）。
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
        <MetaCell label={t("kcode.skillDev.meta.securityCheck")} value={props.security.text} className={props.security.color} />
        <Divider />
        <MetaCell label={t("kcode.skillDev.meta.updateTime")} value={props.detail.updateTime} />
        <Divider />
        <MetaCell label={t("kcode.skillDev.meta.version")} value={props.detail.version} />
      </div>
    </div>
  )
}
