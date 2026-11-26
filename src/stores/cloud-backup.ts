import { create } from "zustand"
import { persist } from "zustand/middleware"

/**
 * 云端备份（端云同步）原型数据层。
 *
 * 设计要点（与需求设计稿一致）：
 * - 每个产物云端最多两个槽位：草稿备份 / 企业分发成功备份。
 * - 草稿槽：手动上传、企业提交、个人自用提交、Web 自动同步写入；只存内容摘要 + 时间 + 来源，不标识审批状态。
 * - 企业分发成功备份槽：仅审批通过变「已发布」时写入，槽位本身即代表已发布。
 * - 备份只记录「引用关系」（refKeys），不内嵌引用产物内容快照。
 * - 「云端有更新」由事件版本比对得出：云端事件 id 与本地已同步事件 id 不一致、且未被忽略。
 */
export type ArtifactKind = "skill" | "agent" | "mcp"
export type BackupSlot = "draft" | "published"
export type DeviceName = "其他客户端" | "Web端"
export type BackupSource = "手动上传" | "企业分发提交" | "个人自用提交" | "Web自动同步" | "审批通过"

export interface BackupRecord {
  slot: BackupSlot
  /** 展示用时间，格式「11-26 10:15」 */
  at: string
  source: BackupSource
  device: DeviceName
  /** 内容摘要（原型展示用，不做真实快照） */
  summary: string
  /** 引用产物 key 列表（只存引用关系） */
  refKeys: string[]
  /** 事件版本：云端有更新判断与忽略的键 */
  eventId: string
  /** 是否为预置演示数据（关闭「演示模拟数据」时隐藏） */
  demo?: boolean
}

export interface DeleteEvent {
  eventId: string
  at: string
  device: DeviceName
  demo?: boolean
}

export interface ArtifactBackup {
  key: string
  draft?: BackupRecord
  published?: BackupRecord
  /** 本地最后一次同步/覆盖对应的事件 id */
  localSyncedEventId?: string
  /** 已忽略的事件 id（忽略后不再提示，出现新事件才再提示） */
  ignoredEventIds: string[]
  /** 其他端删除事件；后台元数据保留，本地可「应用」删除 */
  deleteEvent?: DeleteEvent
}

export const artifactKey = (kind: ArtifactKind, id: string) => `${kind}:${id}`

const stamp = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
let seq = 0
const nextEventId = () => `evt-${Date.now().toString(36)}-${++seq}`

/** 预置演示数据：让评审打开就能看到「云端有更新 / 两种槽位 / 跨端删除」三种典型状态 */
const SEED: Record<string, ArtifactBackup> = {
  "skill:sk_delivery": {
    key: "skill:sk_delivery",
    draft: { slot: "draft", at: "11-26 09:30", source: "Web自动同步", device: "Web端", summary: "发货通知单查询 · Web 端最新修改", refKeys: ["mcp:kdcloud_scm_stock_table"], eventId: "seed-draft-delivery" , demo: true },
    published: { slot: "published", at: "11-24 16:20", source: "审批通过", device: "Web端", summary: "发货通知单查询 · 已发布版本", refKeys: ["mcp:kdcloud_scm_stock_table"], eventId: "seed-pub-delivery" , demo: true },
    localSyncedEventId: "seed-pub-delivery",
    ignoredEventIds: [],
  },
  "agent:scm-collab-assistant": {
    key: "agent:scm-collab-assistant",
    published: { slot: "published", at: "11-25 11:08", source: "审批通过", device: "Web端", summary: "供应链协同助手 · 已发布版本", refKeys: ["skill:sk_stock", "skill:sk_delivery"], eventId: "seed-pub-agent" , demo: true },
    localSyncedEventId: "seed-pub-agent",
    ignoredEventIds: [],
  },
  "mcp:kdcloud_scm_stock_table": {
    key: "mcp:kdcloud_scm_stock_table",
    draft: { slot: "draft", at: "11-26 10:15", source: "手动上传", device: "其他客户端", summary: "库存明细表格 · 其他客户端上传", refKeys: [], eventId: "seed-draft-stock" , demo: true },
    localSyncedEventId: "seed-draft-stock",
    ignoredEventIds: [],
  },
  "skill:sk_credit": {
    key: "skill:sk_credit",
    published: { slot: "published", at: "11-23 14:40", source: "审批通过", device: "Web端", summary: "客户信用评估 · 已发布版本", refKeys: [], eventId: "seed-pub-credit" , demo: true },
    localSyncedEventId: "seed-pub-credit",
    ignoredEventIds: [],
  },
}

interface CloudBackupState {
  backups: Record<string, ArtifactBackup>
  /** 演示模拟数据开关：关闭时预置的跨端更新/删除种子数据不参与判定与展示 */
  demoData: boolean
  setDemoData: (enabled: boolean) => void
  setDevice: (key: string, device: DeviceName) => void
  get: (key: string) => ArtifactBackup | undefined
  /** 写草稿槽：本地来源（手动上传 / 提交）写完即视为已同步；远端来源则产生「云端有更新」 */
  writeDraft: (key: string, input: { source: BackupSource; device?: DeviceName; remote?: boolean; summary: string; refKeys?: string[] }) => BackupRecord
  /** 写企业分发成功备份槽：仅审批通过；本地模拟审批写完视为已同步 */
  writePublished: (key: string, input: { device?: DeviceName; remote?: boolean; summary: string; refKeys?: string[] }) => BackupRecord
  /** 删除产物：清空两个槽（后台元数据由产物列表保留/移除由业务侧决定） */
  removeArtifact: (key: string) => void
  /** 模拟其他端删除：只记事件，不动产物；本地「应用」后才删 */
  simulateRemoteDelete: (key: string, device?: DeviceName) => void
  /** 应用其他端删除：清槽 + 清事件 */
  applyDelete: (key: string) => void
  /** 忽略某个事件版本 */
  ignoreEvent: (key: string, eventId: string) => void
  cancelIgnore: (key: string, eventId: string) => void
  /** 覆盖本地后：标记已同步到该事件 */
  markSynced: (key: string, eventId: string) => void
  /** 按演示开关过滤后的备份视图（关闭演示时隐藏预置种子数据，保留用户真实上传） */
  visibleBackup: (key: string) => ArtifactBackup | undefined
  /** 云端相对本地是否有更新（草稿 / 企业分发成功任一槽有新事件） */
  hasUpdate: (key: string) => boolean
  /** 返回有更新的槽位 */
  updatedSlotOf: (key: string) => BackupSlot | undefined
}

/** 关闭演示时剔除种子数据，得到一个只读视图 */
const viewOf = (b: ArtifactBackup | undefined, demoData: boolean): ArtifactBackup | undefined => {
  if (!b) return undefined
  if (demoData) return b
  return {
    ...b,
    draft: b.draft?.demo ? undefined : b.draft,
    published: b.published?.demo ? undefined : b.published,
    deleteEvent: b.deleteEvent?.demo ? undefined : b.deleteEvent,
  }
}

const ensure = (state: CloudBackupState, key: string): ArtifactBackup =>
  state.backups[key] ?? { key, ignoredEventIds: [] }

export const useCloudBackup = create<CloudBackupState>()(
  persist(
    (set, get) => ({
      backups: structuredClone(SEED),
      demoData: true,
      setDemoData: (enabled) => set({ demoData: enabled }),
      setDevice: () => undefined,
      get: (key) => get().backups[key],
      writeDraft: (key, input) => {
        const device: DeviceName = input.device ?? "其他客户端"
        const record: BackupRecord = {
          slot: "draft", at: stamp(), source: input.source, device,
          summary: input.summary, refKeys: input.refKeys ?? [], eventId: nextEventId(),
        }
        set((state) => {
          const prev = ensure(state, key)
          return {
            backups: {
              ...state.backups,
              [key]: {
                ...prev,
                draft: record,
                // 本地来源写完即已同步；远端来源保留旧同步点 → 触发「云端有更新」
                localSyncedEventId: input.remote ? prev.localSyncedEventId : record.eventId,
                deleteEvent: undefined,
              },
            },
          }
        })
        return record
      },
      writePublished: (key, input) => {
        const device: DeviceName = input.device ?? "Web端"
        const record: BackupRecord = {
          slot: "published", at: stamp(), source: "审批通过", device,
          summary: input.summary, refKeys: input.refKeys ?? [], eventId: nextEventId(),
        }
        set((state) => {
          const prev = ensure(state, key)
          return {
            backups: {
              ...state.backups,
              [key]: {
                ...prev,
                published: record,
                localSyncedEventId: input.remote ? prev.localSyncedEventId : record.eventId,
              },
            },
          }
        })
        return record
      },
      removeArtifact: (key) => set((state) => ({ backups: { ...state.backups, [key]: { ...ensure(state, key), draft: undefined, published: undefined, deleteEvent: undefined, localSyncedEventId: undefined } } })),
      simulateRemoteDelete: (key, device = "Web端") => set((state) => {
        const prev = ensure(state, key)
        return {
          backups: {
            ...state.backups,
            [key]: { ...prev, draft: undefined, published: undefined, deleteEvent: { eventId: nextEventId(), at: stamp(), device } },
          },
        }
      }),
      applyDelete: (key) => set((state) => {
        const prev = ensure(state, key)
        return { backups: { ...state.backups, [key]: { ...prev, deleteEvent: undefined, localSyncedEventId: undefined } } }
      }),
      ignoreEvent: (key, eventId) => set((state) => {
        const prev = ensure(state, key)
        if (prev.ignoredEventIds.includes(eventId)) return state
        return { backups: { ...state.backups, [key]: { ...prev, ignoredEventIds: [...prev.ignoredEventIds, eventId] } } }
      }),
      cancelIgnore: (key, eventId) => set((state) => {
        const prev = ensure(state, key)
        return { backups: { ...state.backups, [key]: { ...prev, ignoredEventIds: prev.ignoredEventIds.filter((x) => x !== eventId) } } }
      }),
      markSynced: (key, eventId) => set((state) => ({ backups: { ...state.backups, [key]: { ...ensure(state, key), localSyncedEventId: eventId } } })),
      visibleBackup: (key) => viewOf(get().backups[key], get().demoData),
      hasUpdate: (key) => {
        const b = viewOf(get().backups[key], get().demoData)
        if (!b) return false
        return (["draft", "published"] as const).some((slot) => {
          const record = b[slot]
          return !!record && record.eventId !== b.localSyncedEventId && !b.ignoredEventIds.includes(record.eventId)
        })
      },
      updatedSlotOf: (key) => {
        const b = viewOf(get().backups[key], get().demoData)
        if (!b) return undefined
        for (const slot of ["draft", "published"] as const) {
          const record = b[slot]
          if (record && record.eventId !== b.localSyncedEventId && !b.ignoredEventIds.includes(record.eventId)) return slot
        }
        return undefined
      },
    }),
    { name: "proto-cloud-backup", partialize: (state) => ({ backups: state.backups }) },
  ),
)

/** 删除事件是否处于待处理（存在且未被忽略） */
export const deletePending = (b?: ArtifactBackup) =>
  !!b?.deleteEvent && !b.ignoredEventIds.includes(b.deleteEvent.eventId)

/** 供非 React 代码（services）同步删云槽 */
export const removeCloudArtifact = (key: string) => useCloudBackup.getState().removeArtifact(key)
