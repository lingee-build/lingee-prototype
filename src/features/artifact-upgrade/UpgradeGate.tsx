import { ENABLE_ARTIFACT_UPGRADE, SHOW_TENANT_UPGRADE_PROMPT, guardUpgrade, needsUpgrade, initializeTenant, completeUpgrade, useUpgradeStore, legacySessions } from "./upgrade-state"
export { guardUpgrade, needsUpgrade, useUpgradeStore, legacySessions } from "./upgrade-state"
import { useSync } from "@/stores/sync"
import { useAuth } from "@/stores/auth"
import { WarningCircleIcon } from "@/ui/dialog/ConfirmDialog"
import { devStore } from "@/mock/dev-store"
import { useEffect, useState, type ReactNode } from "react"
import { Dialog as Radix } from "radix-ui"
import { useLocation, useNavigate } from "react-router"
import { Icon, showToast } from "@/ui"
import { useT } from "@/i18n"

/** 独立的公共强制弹窗，不可通过 Esc、空白区域或其他弹窗关闭。 */
export function UpgradeHost() {
  const t = useT()
  const pending = useUpgradeStore((s) => s.pending)
  const navigate = useNavigate()
  const location = useLocation()
  const account = useAuth((s) => s.account)
  const { ready, user, projects } = useSync()
  const tenant = `${account ?? ""}:${user?.tenantName ?? ""}`
  const inDev = location.pathname.startsWith("/dev/") || location.pathname.startsWith("/p/")
  useEffect(() => {
    if (account && ready && user && inDev) initializeTenant(tenant, projects.map((x) => x.id))
  }, [account, ready, tenant, projects, inDev])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  if (!pending || !account || !inDev || (pending.mode === "tenant" ? !SHOW_TENANT_UPGRADE_PROMPT : !ENABLE_ARTIFACT_UPGRADE)) return null
  const batch = pending.mode === "tenant"
  const upgrade = async () => {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      // 原型模拟快速升级；仅在内存记录升级标记，不执行真实产物迁移。
      await new Promise((resolve) => setTimeout(resolve, 180))
      completeUpgrade(pending.ids)
      showToast({ variant: "success", title: batch ? t("proto.upgrade.toastBatchDone", { count: pending.ids.length }) : t("proto.upgrade.toastDone") })
      pending.resume()
    } catch {
      setError(t("proto.upgrade.failed"))
    } finally { setBusy(false) }
  }
  return (
    <Radix.Root open modal>
      <Radix.Portal>
        <Radix.Overlay data-component="dialog-overlay" style={{ zIndex: 1000 }} />
        <Radix.Content
          className="fixed left-1/2 top-1/2 z-[1001] w-[480px] max-w-[calc(100vw-40px)] -translate-x-1/2 -translate-y-1/2 rounded-[24px] bg-background-page px-5 pt-5 pb-6 shadow-[0px_6px_16px_0px_rgba(0,0,0,0.12)] outline-none"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <div className="flex items-center gap-2">
            <div className="flex size-6 shrink-0 items-center justify-center">
              <WarningCircleIcon className="size-5 text-[var(--primary-600)]" />
            </div>
            <Radix.Title className="text-16-medium text-text-strong">{t(batch ? "proto.upgrade.titleBatch" : "proto.upgrade.title")}</Radix.Title>
          </div>
          <Radix.Description className="ml-8 mt-2 text-14-regular leading-[22px] text-text-base">
            {t(batch ? "proto.upgrade.descBatch" : "proto.upgrade.desc")}
          </Radix.Description>
          {batch && <div className="ml-8 mt-3 space-y-3 text-14-regular leading-[22px] text-text-base">
            <p>{t("proto.upgrade.detailPrefix")}<strong className="font-medium text-text-strong">{t("proto.upgrade.detailStrong")}</strong></p>
          </div>}
          {!batch && pending.ids.length > 1 && <p className="mt-2 text-12-regular text-text-base">{t("proto.upgrade.multi", { count: pending.ids.length })}</p>}
          {error && <p role="alert" className="mt-3 text-14-regular text-[var(--danger-600)]">{error}</p>}
          {batch && <p className="ml-8 mt-4 text-[12px] leading-5 text-text-weak break-words">
            {t("proto.upgrade.scope", { tenant: user?.tenantName ?? "", projects: projects.length, count: pending.ids.length })}
          </p>}
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" className="h-[34px] cursor-pointer rounded-[8px] border-none bg-transparent px-3 text-14-regular text-text-base transition-colors hover:bg-surface-base-hover disabled:opacity-50" disabled={busy} onClick={() => {
              const path = pending.ids.some((id) => devStore.agents.some((agent) => agent.id === id)) ? "/dev/agent" : "/dev/skill"
              useUpgradeStore.setState({ pending: undefined })
              setError("")
              if (location.pathname.startsWith("/p/")) {
                const sessionId = location.pathname.split("/").pop() ?? ""
                const linked = legacySessions[sessionId] ?? []
                // 选择稍后时回到列表，避免留在尚未升级的开发会话继续修改。
                if (!batch || needsUpgrade(linked).length) navigate(path)
              }
            }}>{t(batch ? "proto.upgrade.later" : "proto.upgrade.cancel")}</button>
            <button type="button" className="h-[34px] cursor-pointer rounded-[8px] border-none bg-[var(--brand-button-primary-base)] px-4 text-14-regular [color:#fff] transition-opacity hover:opacity-90 disabled:opacity-50" disabled={busy} onClick={() => void upgrade()}>{t(error ? "proto.upgrade.retry" : batch ? "proto.upgrade.upgradeAll" : "proto.upgrade.upgradeNow")}</button>
          </div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}

/** 旧产物整张卡片锁定，升级状态只保留在本次页面生命周期。 */
export function UpgradeCard(props: { id: string; children: ReactNode }) {
  const t = useT()
  useUpgradeStore((s) => s.upgraded)
  const locked = ENABLE_ARTIFACT_UPGRADE && needsUpgrade([props.id]).length > 0
  return (
    <div className="relative min-w-0">
      <div inert={locked || undefined}>{props.children}</div>
      {locked && (
        <button
          type="button"
          aria-label={t("proto.upgrade.cardAria")}
          className="absolute inset-0 z-10 flex cursor-pointer items-end rounded-[24px] border-none p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-600)]"
          style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.45) 42%, rgba(255,255,255,0.98) 76%)", boxShadow: "inset 0 0 0 1px rgba(125,120,160,0.08)" }}
          onClick={() => guardUpgrade([props.id], () => {})}
        >
          <span className="flex w-full items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-[12px] leading-5 text-[var(--text-tile-desc)]">
              <Icon name="shield-check" size="small" className="!size-3.5 opacity-60" />
              {t("proto.upgrade.noImpact")}
            </span>
            <span className="shrink-0 rounded-[8px] px-3 py-1.5 text-[12px] font-medium leading-[18px]" style={{ background: "#F0EDFF", color: "#6655D5" }}>{t("proto.upgrade.upgradeNow")}</span>
          </span>
        </button>
      )}
    </div>
  )
}
