import { useT } from "@/i18n"
import {
  artifactKey, useCloudBackup,
  type ArtifactKind, type BackupSlot, type CloudOperationRecord,
} from "@/stores/cloud-backup"

const EMPTY_OPERATIONS: CloudOperationRecord[] = []

const formatTime = (iso: string) => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date)
}

/** 操作日志仅订阅当前产物；没有传产物信息时复用稳定空数组，避免额外重渲染。 */
export function useCloudOperations(kind?: ArtifactKind, id?: string) {
  return useCloudBackup((state) => kind && id
    ? state.backups[artifactKey(kind, id)]?.operations ?? EMPTY_OPERATIONS
    : EMPTY_OPERATIONS)
}

/** 端云操作与内容版本共用时间线，但单独分组，不计入未提交内容修改。 */
export function CloudOperationLogEntries(props: { operations: CloudOperationRecord[] }) {
  const t = useT()
  const operations = [...props.operations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (!operations.length) return null

  const slotLabel = (slot: BackupSlot) => t(slot === "draft" ? "proto.cloud.draft" : "proto.cloud.published")

  return (
    <div className="changelog-entry changelog-entry-cloud">
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="font-medium text-[14px] text-text-strong">{t("proto.cloud.log.title")}</span>
        <span className="text-[12px] text-text-weak">{t("proto.cloud.log.count", { count: operations.length })}</span>
      </div>
      <div className="flex flex-col gap-3">
        {operations.map((operation) => (
          <div key={operation.id}>
            <p className="text-[13px] leading-[21px] text-text-base break-words">
              {t(`proto.cloud.log.${operation.action}`, {
                slot: slotLabel(operation.slot),
                source: operation.source === "Web自动同步" ? "自动同步" : operation.source,
              })}
            </p>
            <div className="mt-1 text-[12px] leading-4 text-text-weak">{formatTime(operation.createdAt)} · {operation.device}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
