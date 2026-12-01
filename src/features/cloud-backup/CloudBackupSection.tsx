import { useMemo, useState } from "react"
import { BrandButton, ConfirmDialog, Icon, Tag, Tooltip, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import type { Skill, Agent, McpApp } from "@/mock/fixtures/dev"
import { devStore } from "@/mock/dev-store"
import {
  artifactKey, useCloudBackup, deletePending, applyWarningOf,
  type ArtifactKind, type ArtifactBackup, type BackupSlot, type BackupRecord,
  type BackupSource, type DeviceName,
} from "@/stores/cloud-backup"
import "./cloud-backup.css"

type Artifact = Skill | Agent | McpApp

/** 产物 id：技能/智能体用 id，组件用 appCode */
const idOf = (kind: ArtifactKind, artifact: Artifact) => kind === "mcp" ? (artifact as McpApp).appCode : (artifact as Skill | Agent).id

/** 按 kind + id 从演示数据里找产物（覆盖本地弹窗需要从卡片 / 提示条两处打开） */
export const findArtifact = (kind: ArtifactKind, id: string): Artifact | undefined =>
  (kind === "skill" ? devStore.skills.find((x) => x.id === id)
    : kind === "agent" ? devStore.agents.find((x) => x.id === id)
      : devStore.mcpApps.find((x) => x.appCode === id)) as Artifact | undefined

/** 从产物推导引用产物 key：智能体看 skills，技能看 componentRef，组件无引用 */
export function refKeysOf(kind: ArtifactKind, artifact: Artifact): string[] {
  if (kind === "agent") {
    const agent = artifact as Agent
    return agent.skills
      .filter((s) => !s.builtin)
      .map((s) => devStore.skills.find((x) => x.name === s.skillName || x.id === s.skillName))
      .filter((x): x is Skill => !!x)
      .map((x) => artifactKey("skill", x.id))
  }
  if (kind === "skill") {
    const ref = (artifact as Skill).componentRef
    return ref ? [artifactKey("mcp", ref)] : []
  }
  return []
}

const nameOfKey = (key: string) => {
  const [kind, id] = key.split(":")
  if (kind === "skill") return devStore.skills.find((x) => x.id === id)?.displayName ?? id
  if (kind === "agent") return devStore.agents.find((x) => x.id === id)?.name ?? id
  return devStore.mcpApps.find((x) => x.appCode === id)?.appName ?? id
}

/** 本次备份是否会覆盖云端草稿：云端草稿是一份本端尚未处理过的写入（来自其他端 / 晚于本端上次对齐） */
export const draftWillBeOverwritten = (b?: ArtifactBackup) => !!b?.draft && !b.draft.handled

/** 引用产物范围 = 本地引用 ∪ 云端备份中记录的引用（去重），供各入口统一判定与写入 */
export const mergedRefKeys = (kind: ArtifactKind, artifact: Artifact): string[] => {
  const key = artifactKey(kind, idOf(kind, artifact))
  const b = useCloudBackup.getState().backups[key]
  return [...new Set([...refKeysOf(kind, artifact), ...(b?.draft?.refKeys ?? []), ...(b?.published?.refKeys ?? [])])]
}

/**
 * 关联产物折叠清单：整体一个开关（默认勾选），清单默认折叠、只读展示，
 * 每行括号内展示该产物在云端的最新备份（时间 · 来源端，草稿与企业分发成功两槽取时间最新者），
 * 不做逐项勾选以保持引用关系完整。
 */
function CloudRefsToggle(props: {
  kind: ArtifactKind
  artifact: Artifact
  refKeys: string[]
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  className?: string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const backupsRaw = useCloudBackup((s) => s.backups)
  const demoData = useCloudBackup((s) => s.demoData)

  /** 每个引用产物在云端的最新备份记录：两槽取时间最新；演示开关关闭时剔除种子数据 */
  const latestBy = useMemo(() => {
    const view = (b?: ArtifactBackup) =>
      !b || demoData ? b : { ...b, draft: b.draft?.demo ? undefined : b.draft, published: b.published?.demo ? undefined : b.published }
    const map: Record<string, BackupRecord | undefined> = {}
    for (const k of props.refKeys) {
      const b = view(backupsRaw[k])
      map[k] = [b?.draft, b?.published]
        .filter((x): x is BackupRecord => !!x)
        .sort((a, c) => c.at.localeCompare(a.at))[0]
    }
    return map
  }, [backupsRaw, demoData, props.refKeys])

  if (props.refKeys.length === 0) return null

  return (
    <div className={cx("cloud-refs-block", props.className)}>
      <div className="cloud-refs-row">
        <label className="cloud-refs-toggle">
          <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
          <span>{props.label}</span>
        </label>
        <button type="button" className="cloud-refs-expand" onClick={() => setOpen(!open)}>
          {open ? t("proto.cloud.refsCollapse") : t("proto.cloud.refsExpand")}
          <Icon name={open ? "chevron-up" : "chevron-down"} size="small" className="size-3.5" />
        </button>
      </div>
      {open && (
        <ul className="cloud-refs-list">
          {props.refKeys.map((k) => {
            const latest = latestBy[k]
            const name = nameOfKey(k).replace(/（[^）]*）\s*$/, "")
            return (
              <li key={k} className="cloud-refs-item">
                <span>
                  {name}
                  <span className="cloud-refs-latest">
                    {latest
                      ? `（${t("proto.cloud.refLatest", { at: latest.at, device: latest.device })}）`
                      : `（${t("proto.cloud.refNotBacked")}）`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** 操作文案：Web 自动同步已由「来源 Web端」表达端信息，简写为「自动同步」避免重复 */
const opText = (record: BackupRecord) => (record.source === "Web自动同步" ? "自动同步" : record.source)

/** 订阅单个产物的备份（按演示开关过滤），用 useMemo 保证 selector 返回稳定值 */
function useBackup(key: string) {
  const raw = useCloudBackup((s) => s.backups[key])
  const demoData = useCloudBackup((s) => s.demoData)
  return useMemo(() => {
    if (!raw || demoData) return raw
    return {
      ...raw,
      draft: raw.draft?.demo ? undefined : raw.draft,
      published: raw.published?.demo ? undefined : raw.published,
      deleteEvent: raw.deleteEvent?.demo ? undefined : raw.deleteEvent,
      cloudNew: raw.cloudNew?.demo ? undefined : raw.cloudNew,
    }
  }, [raw, demoData])
}

/** 演示模拟数据开关是否开启；关闭时本次需求相关 UI（角标 / 提示 / 备份按钮 / 云端备份页签等）全部隐藏 */
export function useCloudDemoVisible() {
  return useCloudBackup((s) => s.demoData)
}

/** 卡片上的轻量提示：云端有更新（一条，带来源标识）/ 在其他端已删除。可点开详情，可忽略 */
export function CloudBadge(props: { kind: ArtifactKind; id: string; onOpen: () => void; compact?: boolean }) {
  const t = useT()
  const visible = useCloudDemoVisible()
  const key = artifactKey(props.kind, props.id)
  const backup = useBackup(key)
  const resolveUpdate = useCloudBackup((s) => s.resolveUpdate)
  const ignoreEvent = useCloudBackup((s) => s.ignoreEvent)
  const updatedSlot = useCloudBackup((s) => s.updatedSlotOf(key))
  const updated = updatedSlot ? backup?.[updatedSlot] : undefined
  const deleted = deletePending(backup)
  if (!visible || (!updated && !deleted)) return null

  const stop = (e: React.MouseEvent) => e.stopPropagation()
  if (deleted) {
    return (
      <span className="cloud-badge cloud-badge-danger" onClick={stop}>
        <Icon name="info" size="small" className="size-3.5" />
        <span>{t("proto.cloud.deleteBadge")}</span>
        {backup?.deleteEvent && !props.compact && (
          <button type="button" className="cloud-badge-x" title={t("proto.cloud.ignore")} onClick={(e) => { stop(e); ignoreEvent(key, backup.deleteEvent!.eventId) }}>{t("proto.cloud.ignore")}</button>
        )}
        <button type="button" className="cloud-badge-x" title={t("proto.cloud.apply")} onClick={(e) => { stop(e); props.onOpen() }}>{t("proto.cloud.applyDelete")}</button>
      </span>
    )
  }
  if (!updated || !updatedSlot) return null
  return (
    <span className="cloud-badge" onClick={stop}>
      <Icon name="cloud-upload" size="small" className="size-3.5" />
      <Tooltip value={t("proto.cloud.updatedFrom", { slot: t(`proto.cloud.${updatedSlot}`), at: updated.at, device: updated.device })} placement="top" gutter={4}>
        <button type="button" className="cloud-badge-main" onClick={(e) => { stop(e); props.onOpen() }}>{t("proto.cloud.updateBadge")}</button>
      </Tooltip>
      <span className="cloud-badge-source">{t(`proto.cloud.${updatedSlot}`)}</span>
      {!props.compact && (
        <button type="button" className="cloud-badge-x" title={t("proto.cloud.ignore")} onClick={(e) => {
          stop(e)
          resolveUpdate(key, "ignore")
          showToast({ variant: "success", title: t("proto.cloud.ignoreSuccess") })
        }}>{t("proto.cloud.ignore")}</button>
      )}
    </span>
  )
}

/**
 * 会话最后一张产物卡片上的备份按钮：恒定动作「备份到云端」，不随云端状态切换。
 * 悬浮固定两行：上次本地备份云端草稿 / 云端草稿最新（含两种空态：云端无备份、已被其他端删除）。
 */
export function CloudBackupCardButton(props: { kind: ArtifactKind; id: string }) {
  const t = useT()
  const visible = useCloudDemoVisible()
  const key = artifactKey(props.kind, props.id)
  const backup = useBackup(key)
  if (!visible) return null

  const firstLine = backup?.localBackupAt
    ? t("proto.cloud.hoverLocal", { at: backup.localBackupAt })
    : t("proto.cloud.hoverLocalNone")
  const secondLine = backup?.deleteEvent
    ? t("proto.cloud.hoverDeleted", { device: backup.deleteEvent.device, at: backup.deleteEvent.at })
    : backup?.draft
      ? t("proto.cloud.hoverCloud", { device: backup.draft.device, at: backup.draft.at })
      : t("proto.cloud.hoverCloudNone")

  return (
    <Tooltip
      value={<div className="cloud-hover-tip"><div>{firstLine}</div><div>{secondLine}</div></div>}
      placement="top"
      gutter={6}
    >
      <span data-slot="render-card-backup" className="flex cursor-pointer items-center gap-1 whitespace-nowrap">
        <Icon name="cloud-upload" size="small" />
        {t("proto.cloud.upload")}
      </span>
    </Tooltip>
  )
}

/** 详情顶部的云端更新提示条：始终一条、带来源标识；操作为「忽略 / 覆盖本地」 */
export function CloudUpdateAlert(props: { kind: ArtifactKind; id: string; onApplied?: (slot: BackupSlot) => void }) {
  const t = useT()
  const dialog = useDialog()
  const visible = useCloudDemoVisible()
  const key = artifactKey(props.kind, props.id)
  const backup = useBackup(key)
  const resolveUpdate = useCloudBackup((s) => s.resolveUpdate)
  const updatedSlot = useCloudBackup((s) => s.updatedSlotOf(key))
  const updated = updatedSlot ? backup?.[updatedSlot] : undefined
  if (!visible || !updated || !updatedSlot) return null

  const apply = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    dialog.show(() => (
      <ApplyToLocalDialog
        kind={props.kind} id={props.id} slot={updatedSlot} record={updated}
        onApplied={(slot) => props.onApplied?.(slot)}
      />
    ))
  }

  return (
    <div className="cloud-alert" onClick={(e) => apply(e)}>
      <Icon name="cloud-upload" size="small" className="size-5 shrink-0 text-[var(--primary-600)]" />
      <span className="flex-1 text-[14px] leading-[22px] text-[var(--gray-800)]">
        {t("proto.cloud.updatedFromFull", { slot: t(`proto.cloud.${updatedSlot}`), at: updated.at, device: updated.device })}
      </span>
      <button type="button" className="cloud-alert-ignore" onClick={(e) => {
        e.stopPropagation()
        resolveUpdate(key, "ignore")
        showToast({ variant: "success", title: t("proto.cloud.ignoreSuccess") })
      }}>{t("proto.cloud.ignore")}</button>
      <button type="button" className="cloud-alert-action" onClick={(e) => apply(e)}>{t("proto.cloud.apply")}</button>
    </div>
  )
}

/**
 * 覆盖本地二次确认：两层。
 * 第 1 层常规层恒有；第 2 层警示层在「本地当前内容在云端两槽均无副本 / 云端这份属于回退版本」时出现，
 * 文案按云端内容相对本地的新旧分两支（云端较旧 = ②④ 合并支）。
 */
export function ApplyToLocalDialog(props: {
  kind: ArtifactKind
  id: string
  slot: BackupSlot
  record: BackupRecord
  onApplied?: (slot: BackupSlot, refs: string[]) => void
}) {
  const t = useT()
  const dialog = useDialog()
  const key = artifactKey(props.kind, props.id)
  const store = useCloudBackup()
  const backup = store.get(key)
  const warning = backup ? applyWarningOf(backup, props.record) : { show: false, older: false }
  const artifact = findArtifact(props.kind, props.id)
  const refKeys = useMemo(
    () => artifact ? mergedRefKeys(props.kind, artifact) : props.record.refKeys,
    [props.kind, props.id, props.record.refKeys, artifact],
  )
  const [applyRefs, setApplyRefs] = useState(true)

  const confirm = () => {
    store.resolveUpdate(key, "apply", props.record.contentRev)
    props.onApplied?.(props.slot, applyRefs ? refKeys : [])
    showToast({ variant: "success", title: t("proto.cloud.applySuccessHandled") })
    dialog.close()
  }

  return (
    <div className="cloud-upload-dialog cloud-apply-dialog">
      <div className="cloud-upload-title">{t("proto.cloud.applyTitle")}</div>
      <div className="cloud-apply-layer">
        {t("proto.cloud.applyLayerBase", { slot: t(`proto.cloud.${props.slot}`), device: props.record.device, at: props.record.at })}
      </div>
      {warning.show && (
        <div className="cloud-apply-warning">
          <Icon name="info-fill" size="small" className="size-4 shrink-0" />
          <span>
            {warning.older
              ? t("proto.cloud.applyWarnOlder", { device: props.record.device, at: props.record.at })
              : t("proto.cloud.applyWarnDirty")}
          </span>
        </div>
      )}
      {artifact && (
        <CloudRefsToggle
          kind={props.kind} artifact={artifact} refKeys={refKeys}
          checked={applyRefs} onChange={setApplyRefs} label={t("proto.cloud.applyWithRefs")}
        />
      )}
      <div className="cloud-upload-actions flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>取消</BrandButton>
        <BrandButton variant="primary" size="normal" onClick={confirm}>{t("proto.cloud.applyConfirm")}</BrandButton>
      </div>
    </div>
  )
}

function SlotRow(props: {
  record?: BackupRecord
  slot: BackupSlot
  onApply: (slot: BackupSlot, record: BackupRecord) => void
  isUpdated: boolean
}) {
  const t = useT()
  const { record, slot } = props
  const label = t(`proto.cloud.${slot}`)
  if (!record) {
    return (
      <div className="cloud-slot cloud-slot-empty">
        <div className="flex items-center gap-2 text-[var(--neutral-500)]">
          <Icon name={slot === "draft" ? "cloud" : "shield-check"} size="small" className="size-4" />
          <span className="text-[13px] font-medium">{label}</span>
        </div>
        <span className="text-[12px] text-[var(--neutral-400)]">{t("proto.cloud.empty")}</span>
      </div>
    )
  }
  return (
    <div className={cx("cloud-slot", props.isUpdated && "cloud-slot-updated")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Icon name={slot === "draft" ? "cloud" : "shield-check"} size="small" className={cx("size-4", slot === "published" ? "text-[var(--success-600)]" : "text-[var(--primary-600)]")} />
            <span className="text-[13px] font-medium text-text-strong">{label}</span>
            {props.isUpdated && <Tag type="primary" size="large">{t("proto.cloud.updateBadge")}</Tag>}
          </div>
          <div className="mt-1 text-[12px] text-text-weak">{t("proto.cloud.from", { device: record.device, op: opText(record) })} · {record.at}</div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <BrandButton variant="secondary" size="small" onClick={() => props.onApply(slot, record)}>{t("proto.cloud.apply")}</BrandButton>
        </div>
      </div>
    </div>
  )
}

/** 详情抽屉/弹窗里的「云端备份」页签内容 */
export function CloudBackupSection(props: {
  kind: ArtifactKind
  artifact: Artifact
  /** 覆盖本地成功后回传，调用方据此刷新本地状态与列表 */
  onApplied?: (slot: BackupSlot, refs: string[]) => void
}) {
  const t = useT()
  const dialog = useDialog()
  const visible = useCloudDemoVisible()
  const key = artifactKey(props.kind, idOf(props.kind, props.artifact))
  const store = useCloudBackup()
  const backup = useBackup(key)
  const updatedSlot = store.updatedSlotOf(key)
  const [applyRefs, setApplyRefs] = useState(true)
  const name = props.kind === "skill" ? (props.artifact as Skill).displayName : props.kind === "agent" ? (props.artifact as Agent).name : (props.artifact as McpApp).appName
  // 引用产物范围 = 本地引用 ∪ 云端备份中记录的引用（云端记录的引用产物即使本地没有也能一同备份/覆盖）
  const refKeys = useMemo(() => mergedRefKeys(props.kind, props.artifact), [props.kind, props.artifact, store.backups])

  // 演示开关关闭：本次需求相关内容全部不展示（页签由调用方一并隐藏）
  if (!visible) return null

  const doApply = (slot: BackupSlot, record: BackupRecord) => {
    dialog.show(() => (
      <ApplyToLocalDialog
        kind={props.kind} id={idOf(props.kind, props.artifact)} slot={slot} record={record}
        onApplied={props.onApplied}
      />
    ))
  }

  return (
    <div className="cloud-section">
      <div className="cloud-section-head">
        <div className="text-[13px] leading-[20px] text-text-weak">{t("proto.cloud.emptyHint")}</div>
        {/* 原型演示入口：模拟其他端写入 / 审批回写 / 本地修改 / 删除，验证各场景 */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button type="button" className="cloud-link" onClick={() => {
            store.writeDraft(key, { source: "Web自动同步", device: "Web端", remote: true, summary: `${name} · Web 端最新修改`, refKeys })
            showToast({ variant: "success", title: t("proto.cloud.mockRemoteUpdate") })
          }}>+ {t("proto.cloud.mockRemoteUpdate")}</button>
          <button type="button" className="cloud-link" onClick={() => {
            store.writePublished(key, { device: "Web端", remote: true, summary: `${name} · 企业分发成功自动备份`, refKeys })
            showToast({ variant: "success", title: t("proto.cloud.mockApproveBackfill") })
          }}>+ {t("proto.cloud.mockApproveBackfill")}</button>
          <button type="button" className="cloud-link" onClick={() => {
            store.simulateLocalEdit(key)
            showToast({ variant: "success", title: t("proto.cloud.mockLocalEdit") })
          }}>+ {t("proto.cloud.mockLocalEdit")}</button>
          <button type="button" className="cloud-link" onClick={() => {
            store.simulateRemoteDelete(key, "Web端")
            showToast({ variant: "success", title: t("proto.cloud.mockRemoteDelete") })
          }}>+ {t("proto.cloud.mockRemoteDelete")}</button>
        </div>
      </div>
      <SlotRow record={backup?.draft} slot="draft" onApply={doApply} isUpdated={updatedSlot === "draft"} />
      <SlotRow record={backup?.published} slot="published" onApply={doApply} isUpdated={updatedSlot === "published"} />

      <CloudRefsToggle
        kind={props.kind} artifact={props.artifact} refKeys={refKeys}
        checked={applyRefs} onChange={setApplyRefs} label={t("proto.cloud.applyWithRefs")}
      />

      {backup?.deleteEvent && (
        <div className="cloud-slot cloud-slot-danger">
          <div className="flex items-center gap-2">
            <Icon name="info" size="small" className="size-4" />
            <span className="text-[13px] font-medium">{t("proto.cloud.deleteBadge")}</span>
          </div>
          <div className="mt-1 text-[12px] text-text-weak">{t("proto.cloud.deleteTip", { at: backup.deleteEvent.at, device: backup.deleteEvent.device })}</div>
          <BrandButton variant="secondary" size="small" className="mt-2" onClick={() => {
            dialog.show(() => (
              <ConfirmDialog variant="danger" title={t("proto.cloud.applyDeleteTitle")} description={t("proto.cloud.applyDeleteDesc")} cancelText="取消" confirmText={t("proto.cloud.applyDelete")}
                onConfirm={() => { store.applyDelete(key); props.onApplied?.("draft", []); showToast({ variant: "success", title: "已应用删除" }) }} />
            ))
          }}>{t("proto.cloud.applyDelete")}</BrandButton>
        </div>
      )}
    </div>
  )
}

/** 上传到云端弹窗：手动上传写草稿槽，可勾选同时备份引用产物 */
export function UploadToCloudDialog(props: {
  kind: ArtifactKind
  artifact: Artifact
  onDone?: () => void
}) {
  const t = useT()
  const dialog = useDialog()
  const key = artifactKey(props.kind, idOf(props.kind, props.artifact))
  const store = useCloudBackup()
  const backup = store.backups[key]
  const draft = backup?.draft
  // 覆盖提示只在云端草稿是一份本端未处理过的写入时出现；覆盖本设备刚备份的草稿不打扰
  const overwrite = draftWillBeOverwritten(backup)
  // 引用产物范围 = 本地引用 ∪ 云端备份中记录的引用
  const refKeys = useMemo(() => mergedRefKeys(props.kind, props.artifact), [props.kind, props.artifact, store.backups])
  const [withRefs, setWithRefs] = useState(true)
  const name = props.kind === "skill" ? (props.artifact as Skill).displayName : props.kind === "agent" ? (props.artifact as Agent).name : (props.artifact as McpApp).appName
  const currentDevice = useCloudBackupMode.getState().device

  const upload = () => {
    // 若本次备份同时处理了一条「云端有更新」，把两条反馈合并为一条 toast
    const hadUpdate = store.hasUpdate(key)
    const record = store.writeDraft(key, {
      source: "手动上传", device: currentDevice, summary: `${name} · 手动备份`,
      refKeys: withRefs ? refKeys : [],
    })
    // 勾选时把引用产物各自写一份到它们自己的草稿槽
    if (withRefs) {
      refKeys.forEach((ref) => store.writeDraft(ref, { source: "手动上传", device: currentDevice, summary: `${nameOfKey(ref)} · 随引用产物备份`, refKeys: [] }))
    }
    showToast({ variant: "success", title: t(hadUpdate ? "proto.cloud.uploadSuccessHandled" : "proto.cloud.uploadSuccess") })
    dialog.close()
    props.onDone?.()
    void record
  }

  return (
    <div className="cloud-upload-dialog">
      <div className="cloud-upload-title">{t("proto.cloud.uploadTitle")}</div>
      {overwrite && draft && <div className="cloud-notice"><Icon name="info-fill" size="small" className="size-4" />{t("proto.cloud.uploadHasDraft", { at: draft.at, device: draft.device, op: opText(draft) })}</div>}
      <CloudRefsToggle
        kind={props.kind} artifact={props.artifact} refKeys={refKeys}
        checked={withRefs} onChange={setWithRefs} label={t("proto.cloud.uploadWithRefs")}
      />
      <div className="cloud-upload-actions flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>取消</BrandButton>
        <BrandButton variant="primary" size="normal" onClick={upload}>{t("proto.cloud.uploadConfirm")}</BrandButton>
      </div>
    </div>
  )
}

/** 当前端（客户端 / Web）：原型用它在提交弹窗里区分提示，Web 端自动同步 */
import { create } from "zustand"
export type CloudMode = "client" | "web"
interface CloudModeState { device: DeviceName; mode: CloudMode; set: (mode: CloudMode) => void }
export const useCloudBackupMode = create<CloudModeState>()((set) => ({
  device: "其他客户端", mode: "client",
  set: (mode) => set({ mode, device: mode === "web" ? "Web端" : "其他客户端" }),
}))

/** 提交时写草稿的公共方法（技能 / 智能体 / 组件共用；个人自用也写草稿），返回写入的记录（含时间，供 toast 使用） */
export function writeDraftOnSubmit(kind: ArtifactKind, artifact: Artifact, source: BackupSource, withRefs: boolean): BackupRecord {
  const key = artifactKey(kind, idOf(kind, artifact))
  const name = kind === "skill" ? (artifact as Skill).displayName : kind === "agent" ? (artifact as Agent).name : (artifact as McpApp).appName
  // 引用产物范围 = 本地引用 ∪ 云端备份中记录的引用
  const refKeys = mergedRefKeys(kind, artifact)
  const mode = useCloudBackupMode.getState()
  const store = useCloudBackup.getState()
  const record = store.writeDraft(key, { source, device: mode.device, summary: `${name} · ${source}`, refKeys: withRefs ? refKeys : [] })
  if (withRefs) refKeys.forEach((ref) => store.writeDraft(ref, { source, device: mode.device, summary: `${nameOfKey(ref)} · 随引用产物备份`, refKeys: [] }))
  return record
}

/** 审批通过写企业分发成功备份槽（服务端行为，本端知情，原型本地模拟） */
export function writePublishedOnApprove(kind: ArtifactKind, artifact: Artifact) {
  const key = artifactKey(kind, idOf(kind, artifact))
  const name = kind === "skill" ? (artifact as Skill).displayName : kind === "agent" ? (artifact as Agent).name : (artifact as McpApp).appName
  useCloudBackup.getState().writePublished(key, { device: "Web端", summary: `${name} · 企业分发成功自动备份`, refKeys: refKeysOf(kind, artifact) })
}
