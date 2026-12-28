import { useState } from "react"
import { BrandButton, Dialog, Icon, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import type { Agent } from "@/mock/fixtures/dev"

export type AgentSubmitRoute = "enterprise" | "personal"

const LABEL: Record<AgentSubmitRoute, string> = { enterprise: "proto.agentInstall.route.enterprise", personal: "proto.agentInstall.route.personal" }

const DESC: Record<AgentSubmitRoute, string> = {
  enterprise: "proto.agentInstall.route.enterpriseDesc",
  personal: "proto.agentInstall.route.personalDesc",
}

/**
 * 提交智能体第 1 步：选择路径（企业分发 / 个人自用）。卡片结构与样式照抄技能的 SkillSubmitPathDialog。
 * 企业分发不可用时（审核中 / 已发布且无修改）置灰并说明原因，个人自用始终可选。
 */
export function AgentSubmitPathDialog(props: { agent: Agent; enterpriseDisabledReason?: string; /** 个人自用不可用的原因（标品二开的智能体） */ personalDisabledReason?: string; onConfirm: (route: AgentSubmitRoute) => void; /** 确认前的校验（耗时）：返回 false 则不继续 */ precheck?: (route: AgentSubmitRoute) => Promise<boolean> }) {
  const t = useT()
  const dialog = useDialog()
  const disabledEnt = !!props.enterpriseDisabledReason
  const disabledPer = !!props.personalDisabledReason
  const [checking, setChecking] = useState(false)
  const [route, setRoute] = useState<AgentSubmitRoute>(disabledEnt && !disabledPer ? "personal" : "enterprise")
  const option = (value: AgentSubmitRoute, icon: "building" | "user", iconClass: string, disabled?: boolean) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setRoute(value)}
      className={cx(
        "w-full cursor-pointer rounded-[16px] border-2 bg-transparent px-5 py-5 text-left disabled:cursor-not-allowed disabled:opacity-50",
        route === value ? "border-[#495DFF]" : "border-[var(--border-weak-base)]",
      )}
    >
      <div className="flex items-center gap-2">
        <span className={cx("flex size-7 items-center justify-center rounded-[8px]", iconClass)}>
          <Icon name={icon} size="small" className="size-4" />
        </span>
        <span className="text-[16px] font-medium text-text-strong">{t(LABEL[value])}</span>
      </div>
      <div className="mt-2 text-[13px] leading-[20px] text-text-weak">{disabled ? (value === "enterprise" ? props.enterpriseDisabledReason : props.personalDisabledReason) : t(DESC[value])}</div>
    </button>
  )
  return (
    <Dialog title={t("proto.agentInstall.route.title")} fit className="w-[520px] !rounded-[24px] overflow-hidden">
      <div className="space-y-3 px-5 pb-5">
        {option("enterprise", "building", "bg-[rgba(73,93,255,0.08)] text-[#495DFF]", disabledEnt)}
        {option("personal", "user", "bg-[var(--orange-50)] text-[var(--orange-600)]", disabledPer)}
        <div className="flex justify-end gap-3 pt-6">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("kcode.skillSubmit.pathSelect.cancel")}</BrandButton>
          <BrandButton
            variant="primary"
            size="normal"
            disabled={checking || (route === "enterprise" ? disabledEnt : disabledPer)}
            onClick={async () => {
              if (props.precheck) {
                setChecking(true)
                const ok = await props.precheck(route)
                setChecking(false)
                if (!ok) return
              }
              dialog.close()
              props.onConfirm(route)
            }}
          >
            <span className="flex items-center">{checking && <Icon name="loading" size="small" className="mr-1 size-3.5 animate-spin" />}{t("kcode.skillSubmit.pathSelect.submit")}</span>
          </BrandButton>
        </div>
      </div>
    </Dialog>
  )
}
