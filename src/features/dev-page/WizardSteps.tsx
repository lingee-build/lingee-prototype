import type { ComponentProps } from "react"
import { cx } from "@/lib/cx"

type WizardStepsProps = Omit<ComponentProps<"ol">, "children"> & {
  steps: string[]
  /** 1-based；传入 steps.length + 1 表示全部完成 */
  current: number
}

/** 开发资产向导共用步骤条：只表达进度，不承载各业务的阶段状态。 */
export function WizardSteps({ steps, current, className, ...props }: WizardStepsProps) {
  return (
    <ol {...props} className={cx("mb-5 flex w-full shrink-0 items-center", className)}>
      {steps.map((label, index) => {
        const step = index + 1
        const active = current === step
        const done = current > step
        const reached = current >= step
        return (
          <li key={label} className="contents" aria-current={active ? "step" : undefined}>
            {index > 0 && <span aria-hidden="true" className={cx("mx-1.5 mb-[18px] h-0.5 min-w-0 flex-1 rounded-full", reached ? "bg-[#B7C1FF]" : "bg-[rgba(0,0,0,0.08)]")} />}
            <span className="flex shrink-0 flex-col items-center gap-1.5">
              <span
                className={cx(
                  "flex size-8 items-center justify-center rounded-full text-[14px] tabular-nums",
                  active && "bg-[#495DFF] font-medium text-[#fff]",
                  done && "bg-[color-mix(in_srgb,var(--primary-600)_10%,transparent)] text-[#495DFF]",
                  current < step && "bg-[var(--surface-base)] text-text-weak",
                )}
              >
                {done ? "✓" : step}
              </span>
              <span className={cx("whitespace-nowrap text-[12px] leading-[18px]", active ? "font-medium text-[#495DFF]" : "text-text-weak")}>{label}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
