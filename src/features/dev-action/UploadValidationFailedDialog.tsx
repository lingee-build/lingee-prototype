import { Dialog as Radix } from "radix-ui"
import { BrandButton, Dialog, Icon } from "@/ui"
import { tSync } from "@/i18n"

/**
 * 「上传前校验未通过」（业务组件云端测试 / 提交共有的一道校验，PRD §2 名词表）：
 * 列出未通过的原因；「去修复」按现有修复会话流程走，「取消」不上传。
 * 文案与线上 kcode.mcpApp.action.fixMessage.* 对齐。
 */
export function UploadValidationFailedDialog(props: {
  appCode: string
  issues: string[]
  onCancel: () => void
  onGoFix: () => void
}) {
  const t = tSync
  return (
    <Dialog title={t("proto.mcpApp.uploadValidation.title")} fit className="w-[480px] !rounded-[24px] overflow-hidden shadow-[0px_6px_16px_0px_rgba(0,0,0,0.12)]">
      <div className="flex flex-col gap-3 px-5 pb-5">
        <Radix.Description className="text-[13px] leading-[20px] text-text-base">
          {t("kcode.mcpApp.action.fixMessage.title", { appCode: props.appCode })}
        </Radix.Description>
        <div className="flex flex-col gap-1 rounded-[10px] border border-[color-mix(in_srgb,var(--danger-500)_35%,transparent)] bg-[var(--danger-50)] px-3 py-2.5">
          <span className="text-[12px] font-semibold text-[var(--danger-600)]">{t("kcode.mcpApp.action.fixMessage.errorsHeader")}</span>
          {props.issues.map((issue) => (
            <span key={issue} className="flex items-start gap-1.5 text-[13px] leading-[20px] text-text-strong">
              <Icon name="warning-circle" size="small" className="mt-[3px] size-3.5 shrink-0 text-[var(--danger-600)]" />
              {issue}
            </span>
          ))}
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <BrandButton variant="auxiliary" size="normal" onClick={props.onCancel}>{t("kcode.mcpApp.delete.cancel")}</BrandButton>
          <BrandButton variant="auxiliary" size="normal" className="!border-[#fca5a5] !text-[#dc2626]" onClick={props.onGoFix}>
            {t("kcode.skillDev.batch.dialog.goFix")}
          </BrandButton>
        </div>
      </div>
    </Dialog>
  )
}
