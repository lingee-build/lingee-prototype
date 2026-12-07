import { useMemo, useState } from "react"
import { BrandButton, Dialog, Icon, Tag, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import {
  applyWarningOf,
  updatedSlotOfBackup,
  useCloudBackup,
  type ArtifactBackup,
  type BackupRecord,
} from "@/stores/cloud-backup"
import { applyCloudDeleteToLocal, applyCloudRecordToLocal, CloudRefsToggle, eligibleCloudRefKeys } from "./CloudBackupSection"
import "./cloud-backup.css"

export interface CloudDiffItem {
  key: string
  name: string
  type: "update" | "delete" | "new"
  backup: ArtifactBackup
}

const typeOrder: Record<CloudDiffItem["type"], number> = { new: 0, delete: 1, update: 2 }
type ItemKind = "skill" | "agent" | "mcp"

export const cloudRecordOf = (item: CloudDiffItem): BackupRecord | undefined => {
  if (item.type === "new") return item.backup.draft ?? item.backup.published
  if (item.type === "update") {
    const slot = updatedSlotOfBackup(item.backup)
    return slot ? item.backup[slot] : undefined
  }
  return undefined
}

const itemTarget = (key: string) => key.split(":") as [ItemKind, string]

/** 批量应用云端差异：默认全选，按新增、删除、更新分区，并保留逐项风险与关联产物信息。 */
export function BatchApplyDialog(props: {
  items: CloudDiffItem[]
  onAddToLocal: (key: string) => void
  onChanged: () => void
  simulateFailure?: boolean
}) {
  const t = useT()
  const dialog = useDialog()
  const [selected, setSelected] = useState<Set<string>>(() => new Set(props.items.map((item) => item.key)))
  const [applying, setApplying] = useState(false)
  const [refSelections, setRefSelections] = useState<Record<string, string[]>>(() => {
    const store = useCloudBackup.getState()
    return Object.fromEntries(props.items.map((item) => {
      const refs = cloudRecordOf(item)?.refKeys ?? []
      return [item.key, eligibleCloudRefKeys(refs, store.backups, store.demoData)]
    }))
  })
  const ordered = useMemo(
    () => [...props.items].sort((a, b) => typeOrder[a.type] - typeOrder[b.type]),
    [props.items],
  )
  const selectedItems = ordered.filter((item) => selected.has(item.key))
  const groups = (["new", "delete", "update"] as const)
    .map((type) => ({ type, items: ordered.filter((item) => item.type === type) }))
    .filter((group) => group.items.length > 0)
  const duplicateRefs = selectedItems
    .filter((item) => item.type === "update")
    .flatMap((item) => [...new Set(cloudRecordOf(item)?.refKeys ?? [])])
    .some((key, index, all) => all.indexOf(key) !== index)

  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  const apply = async () => {
    setApplying(true)
    const succeeded: string[] = []
    const failed: string[] = []
    let failureUsed = false

    // 与弹窗列表顺序一致；共享关联产物不去重，后执行的结果覆盖先执行的结果
    for (const item of selectedItems) {
      if (props.simulateFailure && !failureUsed) {
        failureUsed = true
        failed.push(item.name)
        continue
      }
      try {
        const [kind, id] = itemTarget(item.key)
        if (item.type === "update") {
          const record = cloudRecordOf(item)
          if (!record) throw new Error("Missing cloud record")
          applyCloudRecordToLocal(kind, id, record, refSelections[item.key] ?? [])
        } else if (item.type === "delete") {
          await applyCloudDeleteToLocal(kind, id)
        } else {
          props.onAddToLocal(item.key)
        }
        succeeded.push(item.name)
      } catch {
        failed.push(item.name)
      }
    }
    props.onChanged()

    if (failed.length > 0) {
      showToast({
        variant: "error",
        title: succeeded.length > 0 ? t("proto.cloud.batchSuccess", { names: succeeded.join("、") }) : t("proto.cloud.batchFailure", { names: failed.join("、") }),
        description: succeeded.length > 0 ? t("proto.cloud.batchFailure", { names: failed.join("、") }) : undefined,
        duration: 5000,
      })
    } else {
      showToast({ variant: "success", title: t("proto.cloud.batchSuccess", { names: succeeded.join("、") }), duration: 5000 })
    }
    dialog.close()
  }

  return (
    <Dialog
      fit
      title={t("proto.cloud.batchApplyTitle")}
      width="min(760px, calc(100vw - 32px))"
      className="cloud-batch-dialog"
    >
      <div className="cloud-batch-layout">
        <div className="cloud-batch-toolbar">
          <label className="cloud-refs-toggle">
            <input
              type="checkbox"
              aria-label={t("proto.cloud.batchSelectAll")}
              checked={selected.size === ordered.length && ordered.length > 0}
              disabled={applying}
              onChange={(event) => setSelected(event.target.checked ? new Set(ordered.map((item) => item.key)) : new Set())}
            />
            <span>{t("proto.cloud.batchSelectAll")}</span>
          </label>
          <span className="cloud-batch-selected">{t("proto.cloud.batchSelected", { count: selected.size })}</span>
        </div>

        {props.simulateFailure && (
          <div className="cloud-apply-warning">
            <Icon name="info-fill" size="small" className="size-4 shrink-0" />
            <span>{t("proto.cloud.batchDemoFailureNotice")}</span>
          </div>
        )}

        <div className="cloud-batch-groups">
          {groups.map((group) => {
            const hasDuplicateNotice = group.type === "update" && duplicateRefs
            return (
              <section key={group.type} className="cloud-batch-group">
                <div className="cloud-batch-group-title">
                  <span>{t(`proto.cloud.batchSection.${group.type}`)}</span>
                  <Tag type="normal">{group.items.length}</Tag>
                </div>
                {hasDuplicateNotice && (
                  <div className="cloud-notice cloud-batch-inline-notice">
                    <Icon name="info-fill" size="small" className="size-4 shrink-0" />
                    <span>{t("proto.cloud.duplicateRefsNotice")}</span>
                  </div>
                )}
                <div className="cloud-batch-items">
                  {group.items.map((item) => {
                    const record = cloudRecordOf(item)
                    const warning = item.type === "update" && record ? applyWarningOf(item.backup, record) : undefined
                    const refs = item.type === "update" ? record?.refKeys ?? [] : []
                    return (
                      <div key={item.key} className="cloud-batch-item" data-selected={selected.has(item.key)}>
                        <div className="cloud-batch-item-head">
                          <label className="cloud-batch-item-check">
                            <input
                              type="checkbox"
                              aria-label={`选择：${item.name}`}
                              checked={selected.has(item.key)}
                              disabled={applying}
                              onChange={() => toggle(item.key)}
                            />
                            <span className="cloud-batch-item-name">{item.name}</span>
                          </label>
                        </div>
                        <div className="cloud-batch-item-meta">
                          {item.type === "delete"
                            ? t("proto.cloud.batchDeleteDesc", {
                                at: item.backup.deleteEvent?.at ?? "-",
                                device: item.backup.deleteEvent?.device ?? "-",
                              })
                            : t("proto.cloud.batchVersion", {
                                rev: record?.contentRev ?? 1,
                                at: record?.at ?? item.backup.cloudNew?.at ?? "-",
                                device: record?.device ?? item.backup.cloudNew?.device ?? "-",
                              })}
                        </div>
                        {warning?.show && (
                          <div className="cloud-apply-warning cloud-batch-item-warning">
                            <Icon name="info-fill" size="small" className="size-4 shrink-0" />
                            <span>{t(warning.older ? "proto.cloud.applyWarnOlder" : "proto.cloud.applyWarnDirty")}</span>
                          </div>
                        )}
                        {item.type === "update" && (
                          refs.length > 0
                            ? (
                              <CloudRefsToggle
                                refKeys={refs}
                                mode="apply"
                                label={t("proto.cloud.applyWithRefs")}
                                selectedKeys={refSelections[item.key] ?? []}
                                onSelectedChange={(keys) => setRefSelections((current) => ({ ...current, [item.key]: keys }))}
                              />
                            )
                            : <div className="cloud-batch-no-refs">{t("proto.cloud.applyNoRefs")}</div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        <div className="cloud-batch-actions">
          <BrandButton variant="auxiliary" disabled={applying} onClick={dialog.close}>{t("ui.common.cancel")}</BrandButton>
          <BrandButton variant="primary" disabled={selected.size === 0 || applying} onClick={() => void apply()}>
            {applying ? t("proto.cloud.batchApplying") : t("proto.cloud.batchApplyConfirm", { count: selected.size })}
          </BrandButton>
        </div>
      </div>
    </Dialog>
  )
}
