import { UpgradeCard } from "@/features/artifact-upgrade/UpgradeGate"
import { BrandButton, CapsuleTag, Empty, Tile, useDialog } from "@/ui"
import { StandardTag } from "@/features/agent-extension/standard"
import { useT } from "@/i18n"
import type { McpApp } from "@/mock/fixtures/dev"
import { mcpAppService } from "@/services"
import { DEV_GRID, DevPageLayout } from "@/features/dev-page/DevPageLayout"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { useDevList } from "@/features/dev-page/use-dev-list"
import { useDuplicatedCodes } from "@/features/dev-page/duplicated-codes"
import { useStartSession } from "@/features/dev-page/use-start-session"
import { McpAppDetailDialog } from "@/features/mcp-app-detail/McpAppDetailDialog"
import { runModeLabel } from "@/features/mcp-app-detail/info"
import { actionRank, matchCategory } from "@/features/mcp-app-detail/status"
import { StatusText } from "@/features/mcp-app-detail/McpAppStatusLine"
import { McpAppCardActions } from "./McpAppCardActions"
import { McpAppUploadDialog } from "./McpAppUploadDialog"
import { ReleaseBackupEntry } from "@/features/release-backup/ReleaseBackupDialog"

/**
 * 业务组件开发页：卡片列表 + 状态页签（待提交 / 审核中 / 已发布 / 需处理）+ 搜索。
 * 卡片左下是审核状态、右下是本地构建状态；点卡片看详情，「导入」上传 zip 包。
 */
export function McpAppDevPage() {
  const t = useT()
  const dialog = useDialog()
  const startSession = useStartSession()
  const data = useDevList<McpApp>({
    queryKey: "mcp-apps",
    fetch: mcpAppService.list,
    matchTab: matchCategory,
    searchText: (app) => `${app.appName} ${app.appCode} ${app.appDescription}`,
  })
  const refresh = () => void data.refresh()
  // 其余页签按名称排；「需处理」内已下架 > 发布后被驳回 > 首次驳回，最该先处理的排最前
  const list = [...data.list].sort((a, b) =>
    data.tab === "ACTION" ? actionRank(a) - actionRank(b) || a.appName.localeCompare(b.appName) : a.appName.localeCompare(b.appName),
  )
  // 同名业务组件（编码不同）的卡片补编码，否则列表里看着像重复数据
  const sameName = useDuplicatedCodes(list, (app) => app.appName, (app) => app.appCode)

  return (
    <DevPageLayout
      title={t("kcode.mcpApp.title")}
      searchWrapperStyle={{ background: "color-mix(in srgb, var(--surface-raised-stronger-non-alpha) 64%, transparent)" }}
      toolIcons={<ReleaseBackupEntry type="mcpApp" />}
      addBeforeAction={
        <>
          <BrandButton
            variant="secondary"
            size="normal"
            icon="import-24"
            iconSize="xs"
            className="[&_[data-component=icon]]:!w-[14px] [&_[data-component=icon]]:!h-[14px]"
            onClick={() => dialog.show(() => <McpAppUploadDialog onUploaded={refresh} />)}
          >
            {t("kcode.mcpApp.upload.button")}
          </BrandButton>
          <BrandButton variant="primary" size="normal" icon="plus-fill" iconSize="xs" onClick={() => startSession("/mcp-apps-builder ")}>{t("kcode.mcpApp.add")}</BrandButton>
        </>
      }
      tabs={[
        { value: "all", label: t("kcode.mcpApp.filter.all") },
        { value: "STAGED", label: t("kcode.mcpApp.filter.draft") },
        { value: "PENDING", label: t("kcode.mcpApp.filter.pendingReview") },
        { value: "PUBLISHED", label: t("kcode.mcpApp.filter.published") },
        { value: "ACTION", label: t("kcode.mcpApp.filter.action") },
      ]}
      tab={data.tab}
      onTabChange={data.setTab}
      searchValue={data.query}
      onSearchChange={data.setQuery}
      onRefresh={data.refresh}
      searchPlaceholder={t("kcode.mcpApp.search")}
    >
      {data.loading ? (
        <div className="text-14-regular text-text-weak py-8 text-center">{t("kcode.mcpApp.loading")}</div>
      ) : list.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-2">
          <Empty description={data.filtered ? t("kcode.mcpApp.empty.noMatch") : undefined} />
        </div>
      ) : (
        <div className={DEV_GRID}>
          {list.map((app) => (
            <UpgradeCard key={app.appCode} id={app.appCode}>
            <Tile
              className="dev-page-tile tile-filled skill-dev-tile group cursor-pointer"
              name={app.appName}
              desc={app.appDescription}
              subname={
                <>
                  <CapsuleTag>{runModeLabel(app, t)}</CapsuleTag>
                  <StandardTag origin={app.origin} />
                  {sameName.has(app.appCode) && <span className="truncate text-[12px] leading-[16px] text-text-weak">{app.appCode}</span>}
                </>
              }
              icon={<DynamicSkillIcon name={app.appName || app.appCode} size={48} />}
              onClick={() => dialog.show(() => <McpAppDetailDialog app={app} onChanged={refresh} />)}
              footer={
                <div className="flex w-full items-center gap-2">
                  {/* 与详情头部同一口径；已驳回 / 已下架 hover 看处理记录 */}
                  <StatusText app={app} />
                  <span
                    className={`ml-auto text-[12px] leading-[18px] whitespace-nowrap ${app.buildStatus === "success" ? "text-[var(--success-600)]" : "text-text-base"}`}
                  >
                    {t(app.buildStatus === "success" ? "kcode.mcpApp.status.built" : "kcode.mcpApp.status.notBuilt")}
                  </span>
                </div>
              }
              action={<McpAppCardActions app={app} onChanged={refresh} />}
            />
            </UpgradeCard>
          ))}
        </div>
      )}
    </DevPageLayout>
  )
}
