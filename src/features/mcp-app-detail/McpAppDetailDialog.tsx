import { Dialog, useDialog, BrandButton } from "@/ui"
import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { useMcpAppActions } from "./use-mcp-app-actions"
import { McpAppHeader } from "./McpAppHeader"
import { McpAppOverview } from "./McpAppOverview"

/** 业务组件详情弹窗（结构对齐技能详情弹窗，暂不设页签）：头部（名称 / appCode / 状态标签 / 元数据卡，右侧「编辑」「提交」）+ 概述 */
export function McpAppDetailDialog(props: { app: McpApp; onChanged?: () => void }) {
  const t = useT()
  const dialog = useDialog()
  const actions = useMcpAppActions(() => props.onChanged?.())
  return (
    <Dialog title={t("kcode.mcpApp.title")} fit className="w-[640px] !max-w-[94vw] !rounded-[24px] overflow-hidden shadow-[0px_6px_12px_rgba(0,0,0,0.08)]">
      <div className="relative flex flex-col max-h-[80vh] min-h-0">
        <McpAppHeader
          app={props.app}
          className="px-6 pb-4"
          actions={
            <>
              <BrandButton variant="secondary" size="normal" onClick={() => { dialog.close(); actions.edit(props.app) }}>
                {t("kcode.mcpApp.action.edit")}
              </BrandButton>
              <BrandButton variant="primary" size="normal" icon="submit-upload" onClick={() => { dialog.close(); actions.submit(props.app) }}>
                {t("kcode.mcpApp.action.submit")}
              </BrandButton>
            </>
          }
        />
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          <McpAppOverview app={props.app} />
        </div>
      </div>
    </Dialog>
  )
}
