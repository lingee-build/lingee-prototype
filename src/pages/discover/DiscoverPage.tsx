import { useState } from "react"
import { BrandButton, CapsuleTag, Dialog, Empty, SegmentedControl, showToast, Tile, useDialog } from "@/ui"
import { publicUrl } from "@/lib/public-url"
import { DEV_GRID } from "@/features/dev-page/DevPageLayout"
import { tenantVisible, useDevAgents } from "@/stores/dev-agents"
import { InstalledAgentList } from "@/features/dev-agent/InstalledAgentList"
import { devToolName } from "@/features/dev-agent/catalog"
import { useAgentLookup, useStartDevSession, type AgentInfo } from "@/features/dev-agent/use-dev-agent"
import { useT } from "@/i18n"

function DetailDialog(props: { info: AgentInfo; version: string; installed?: string; onInstall: () => void }) {
  const dialog = useDialog()
  const t = useT()
  return (
    <Dialog title={t("proto.discover.agentDetail")} fit className="w-[560px] !rounded-[24px] overflow-hidden">
      <div className="flex flex-col gap-4 px-5 pb-5">
        <div className="flex items-center gap-3">
          <img src={publicUrl(props.info.avatar)} alt="" className="size-12 rounded-[14px]" />
          <div className="flex flex-col">
            <span className="text-[16px] font-medium text-text-strong">{props.info.name}</span>
            <span className="text-[12px] text-text-weak">{t("proto.discover.publisher", { owner: props.info.owner, version: props.version })}</span>
          </div>
        </div>
        <p className="m-0 text-[13px] leading-[20px] text-text-base">{props.info.desc}</p>
        <div className="flex flex-wrap gap-1.5 text-[12px]">
          {props.info.devTools.map((x) => <span key={x} className="rounded-[6px] bg-[var(--neutral-50)] px-2 py-0.5">{devToolName(x)}</span>)}
        </div>
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("proto.discover.close")}</BrandButton>
          {props.installed !== props.version && (
            <BrandButton variant="primary" size="normal" onClick={() => { dialog.close(); props.onInstall() }}>{props.installed ? t("proto.discover.updateTo", { version: props.version }) : t("proto.discover.installToBuild")}</BrandButton>
          )}
        </div>
      </div>
    </Dialog>
  )
}

/** 发现（公共菜单，原插件中心内容并入）：开发智能体仅展示租户级已生效且对当前用户可见的发布，不在 Work 展示 */
export function Component() {
  return <div className="flex-1 min-h-0 w-full bg-background-page"><DiscoverPage /></div>
}
function DiscoverPage() {
  const t = useT()
  const dialog = useDialog()
  const [tab, setTab] = useState("agent")
  const { role, records, installs, install } = useDevAgents()
  const { lookup } = useAgentLookup()
  const start = useStartDevSession()
  const items = records.filter((r) => r.scope === "tenant" && r.activeVersion && !r.revoked && tenantVisible(r, role))
  const doInstall = (id: string, name: string, version: string) => {
    install(id)
    showToast({ variant: "success", title: t("proto.discover.installedToast", { name, version }), description: t("proto.discover.installedToastDesc") })
  }
  return (
    <div className="size-full overflow-y-auto" data-testid="plugin-center">
      <div className="mx-auto flex w-full flex-col gap-4" style={{ maxWidth: 1200, padding: "0 40px 24px 24px" }}>
        <div className="flex items-center" style={{ height: 52 }}>
          <h2 className="text-text-strong" style={{ fontSize: 18, fontWeight: 500 }}>{t("proto.discover.title")}</h2>
        </div>
        <SegmentedControl value={tab} onChange={setTab} items={[{ value: "agent", label: t("proto.discover.tabAgent") }, { value: "installed", label: t("proto.discover.tabInstalled", { count: installs.length }) }, { value: "other", label: t("proto.discover.tabOther") }]} />
        {tab === "installed" ? (
          <InstalledAgentList query="" />
        ) : tab === "other" ? (
          <div className="flex items-center justify-center py-20"><Empty description={t("proto.discover.emptyOther")} /></div>
        ) : !items.length ? (
          <Empty description={t("proto.discover.emptyAgents")} />
        ) : (
          <div className={DEV_GRID}>
            {items.map((r) => {
              const info = lookup(r.agentId)
              if (!info) return null
              const installed = installs.find((i) => i.agentId === r.agentId)?.version
              const version = r.activeVersion!
              return (
                <Tile
                  key={r.id}
                  className="dev-page-tile tile-filled tile-icon-40 cursor-pointer"
                  onClick={() => dialog.show(() => <DetailDialog info={info} version={version} installed={installed} onInstall={() => doInstall(r.agentId, info.name, version)} />)}
                  icon={<img src={publicUrl(info.avatar)} alt="" className="shrink-0 h-[40px] w-[40px]" />}
                  name={info.name}
                  desc={info.desc}
                  subname={<span className="text-[12px] text-text-weak">{info.owner} · v{version}</span>}
                  footer={
                    <div className="flex w-full items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <CapsuleTag className="!text-[#495DFF] !bg-[rgba(73,93,255,0.08)]">{t("proto.discover.forBuild")}</CapsuleTag>
                      <span className="ml-auto flex gap-1">
                        {!installed && <BrandButton variant="primary" size="small" onClick={() => doInstall(r.agentId, info.name, version)}>{t("proto.discover.install")}</BrandButton>}
                        {installed && installed !== version && <BrandButton variant="secondary" size="small" onClick={() => doInstall(r.agentId, info.name, version)}>{t("proto.discover.updateTo", { version })}</BrandButton>}
                        {installed && <BrandButton variant="text" size="small" onClick={() => start(r.agentId, "installed")}>{t("proto.discover.use")}</BrandButton>}
                      </span>
                    </div>
                  }
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
