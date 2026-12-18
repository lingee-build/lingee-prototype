import { BrandButton, CapsuleTag, ConfirmDialog, Empty, showToast, Tile, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { publicUrl } from "@/lib/public-url"
import { DEV_GRID } from "@/features/dev-page/DevPageLayout"
import { tenantVisible, useDevAgents } from "@/stores/dev-agents"
import { useAgentLookup, useStartDevSession } from "./use-dev-agent"

/** 开发资产 → 已安装的：从租户市场安装的开发智能体。撤销或失去授权后不能开启新会话；卸载不删除源资产 */
export function InstalledAgentList(props: { query: string }) {
  const t = useT()
  const dialog = useDialog()
  const { role, records, installs, install, uninstall } = useDevAgents()
  const { lookup } = useAgentLookup()
  const start = useStartDevSession()
  const keyword = props.query.trim().toLowerCase()
  const rows = installs
    .map((i) => ({ i, info: lookup(i.agentId), rec: records.find((r) => r.agentId === i.agentId && r.scope === "tenant") }))
    .filter((x) => x.info && (!keyword || `${x.info.name} ${x.info.desc}`.toLowerCase().includes(keyword)))
  if (!rows.length) return <div className="flex-1 flex items-center justify-center p-2"><Empty description={t("proto.devAgentUi.installed.empty")} /></div>
  return (
    <div className={DEV_GRID} data-testid="installed-agents">
      {rows.map(({ i, info, rec }) => {
        const ok = !!rec?.activeVersion && !rec.revoked && tenantVisible(rec, role)
        const update = ok && rec!.activeVersion !== i.version ? rec!.activeVersion : undefined
        return (
          <Tile
            key={i.agentId}
            className="dev-page-tile tile-filled tile-icon-40"
            icon={<img src={publicUrl(info!.avatar)} alt="" className="shrink-0 h-[40px] w-[40px]" />}
            name={info!.name}
            desc={info!.desc}
            subname={<span className="text-[12px] text-text-weak">{info!.owner} · {t("proto.devAgentUi.installed.version", { version: i.version })}</span>}
            footer={
              <div className="flex w-full flex-wrap items-center gap-2">
                <CapsuleTag className="!text-[#495DFF] !bg-[rgba(73,93,255,0.08)]">{t("proto.discover.forBuild")}</CapsuleTag>
                {!ok && <CapsuleTag className="!text-[var(--red-600,#d93026)]">{t("proto.devAgentUi.installed.revoked")}</CapsuleTag>}
                <span className="ml-auto flex gap-1">
                  {update && <BrandButton variant="secondary" size="small" onClick={() => { install(i.agentId); showToast({ variant: "success", title: t("proto.devAgentUi.installed.updatedToast", { version: update }) }) }}>{t("proto.discover.updateTo", { version: update })}</BrandButton>}
                  <BrandButton variant="text" size="small" onClick={() => dialog.show(() => (
                    <ConfirmDialog title={t("proto.devAgentUi.installed.uninstallTitle", { name: info!.name })} description={t("proto.devAgentUi.installed.uninstallDesc")} confirmText={t("proto.devAgentUi.action.uninstallConfirm")} cancelText={t("common.cancel")} variant="danger"
                      onConfirm={() => { uninstall(i.agentId); showToast({ variant: "success", title: t("proto.devAgentUi.installed.uninstalled") }) }} />
                  ))}>{t("proto.devAgentUi.menu.uninstall")}</BrandButton>
                  <BrandButton variant="primary" size="small" disabled={!ok} onClick={() => start(i.agentId, "installed")}>{t("proto.discover.use")}</BrandButton>
                </span>
              </div>
            }
          />
        )
      })}
    </div>
  )
}