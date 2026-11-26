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
export type BackupSource = "手动上传" | "企业分发提交" | "个人自用提交" | "Web自动同步" | "提交审批"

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

/** 云端新增：产物仅存在于云端（如 Web 端新建），本地列表没有对应卡片 */
export interface CloudNewInfo {
  name: string
  kind: ArtifactKind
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
  /** 云端新增信息（产物不在本设备时展示「来自云端 · 新增」） */
  cloudNew?: CloudNewInfo
}

export const artifactKey = (kind: ArtifactKind, id: string) => `${kind}:${id}`

const stamp = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
let seq = 0
const nextEventId = () => `evt-${Date.now().toString(36)}-${++seq}`

/** 预置演示数据：覆盖典型场景——草稿备份有更新（Web 同步 / 其他客户端手动）/ 企业分发成功备份有更新 / 双槽均有更新 / 云端删除 / 云端新增 */
const SEED: Record<string, ArtifactBackup> = {
  // 技能：草稿备份有更新（Web 端自动同步，本地未同步）
  "skill:sk_delivery": {
    key: "skill:sk_delivery",
    draft: { slot: "draft", at: "11-26 15:40", source: "Web自动同步", device: "Web端", summary: "发货通知单查询 · Web 端最新修改", refKeys: ["mcp:kdcloud_scm_stock_table"], eventId: "seed-draft-delivery", demo: true },
    published: { slot: "published", at: "11-24 16:20", source: "提交审批", device: "Web端", summary: "发货通知单查询 · 企业分发成功自动备份", refKeys: ["mcp:kdcloud_scm_stock_table"], eventId: "seed-pub-delivery", demo: true },
    localSyncedEventId: "seed-pub-delivery",
    ignoredEventIds: [],
  },
  // 技能：草稿备份有更新（供演示会话最后一轮卡片使用）
  "skill:sk_stock": {
    key: "skill:sk_stock",
    draft: { slot: "draft", at: "11-26 16:10", source: "Web自动同步", device: "Web端", summary: "即时库存查询 · Web 端最新修改", refKeys: ["mcp:kdcloud_scm_stock_table"], eventId: "seed-draft-stock-skill", demo: true },
    published: { slot: "published", at: "11-22 09:00", source: "提交审批", device: "Web端", summary: "即时库存查询 · 企业分发成功自动备份", refKeys: ["mcp:kdcloud_scm_stock_table"], eventId: "seed-pub-stock-skill", demo: true },
    localSyncedEventId: "seed-pub-stock-skill",
    ignoredEventIds: [],
  },
  // 技能：双槽均有更新（其他客户端手动备份 + 审批回写，本地均未同步）——演示两个槽位都比本地新时的提示策略
  "skill:sk_price": {
    key: "skill:sk_price",
    draft: { slot: "draft", at: "11-26 10:15", source: "手动上传", device: "其他客户端", summary: "价格表批量调价 · 其他客户端手动备份", refKeys: [], eventId: "seed-draft-price", demo: true },
    published: { slot: "published", at: "11-25 18:30", source: "提交审批", device: "Web端", summary: "价格表批量调价 · 企业分发成功自动备份", refKeys: [], eventId: "seed-pub-price", demo: true },
    ignoredEventIds: [],
  },
  // 智能体：企业分发成功备份有更新（审批通过回写，本地未同步）
  "agent:scm-collab-assistant": {
    key: "agent:scm-collab-assistant",
    draft: { slot: "draft", at: "11-25 10:02", source: "企业分发提交", device: "其他客户端", summary: "供应链协同助手 · 提交时自动备份", refKeys: ["skill:sk_stock", "skill:sk_delivery"], eventId: "seed-draft-agent", demo: true },
    published: { slot: "published", at: "11-26 14:10", source: "提交审批", device: "Web端", summary: "供应链协同助手 · 企业分发成功自动备份", refKeys: ["skill:sk_stock", "skill:sk_delivery"], eventId: "seed-pub-agent", demo: true },
    localSyncedEventId: "seed-draft-agent",
    ignoredEventIds: [],
  },
  // 组件：云端删除（其他端删除了云端备份，本地待「应用」）
  "mcp:kdcloud_scm_stock_table": {
    key: "mcp:kdcloud_scm_stock_table",
    localSyncedEventId: undefined,
    ignoredEventIds: [],
    deleteEvent: { eventId: "seed-del-stock", at: "11-26 16:05", device: "Web端", demo: true },
  },
  // 智能体：云端新增（Web 端新建，本设备没有该产物）
  "agent:cloud-crm-helper": {
    key: "agent:cloud-crm-helper",
    draft: { slot: "draft", at: "11-26 11:20", source: "Web自动同步", device: "Web端", summary: "客户跟进助手 · Web 端新建", refKeys: ["skill:sk_credit"], eventId: "seed-new-agent", demo: true },
    cloudNew: { name: "客户跟进助手（云端新增）", kind: "agent", at: "11-26 11:20", device: "Web端", demo: true },
    ignoredEventIds: [],
  },
  // 组件：云端新增（Web 端新建，本设备没有该产物）
  "mcp:cloud_sal_signature": {
    key: "mcp:cloud_sal_signature",
    draft: { slot: "draft", at: "11-26 13:05", source: "Web自动同步", device: "Web端", summary: "订单电子签章卡片 · Web 端新建", refKeys: [], eventId: "seed-new-mcp", demo: true },
    cloudNew: { name: "订单电子签章卡片（云端新增）", kind: "mcp", at: "11-26 13:05", device: "Web端", demo: true },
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
  /** 云端新增的产物已「添加到本地」或被忽略：清除新增标记 */
  setCloudNewHandled: (key: string) => void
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
    cloudNew: b.cloudNew?.demo ? undefined : b.cloudNew,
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
          slot: "published", at: stamp(), source: "提交审批", device,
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
      setCloudNewHandled: (key) => set((state) => ({ backups: { ...state.backups, [key]: { ...ensure(state, key), cloudNew: undefined } } })),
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
        return b ? updatedSlotOfBackup(b) : undefined
      },
    }),
    { name: "proto-cloud-backup", version: 2, partialize: (state) => ({ backups: state.backups, demoData: state.demoData }),
      migrate: (persisted) => {
        // v1 的问题：localStorage 里存的是旧版种子（缺 demo 标记、缺新增演示场景），且整体替换 SEED。
        // v2：种子文案更新（提交审批 / 企业分发成功自动备份）。迁移时演示种子记录（seed- 事件）以最新 SEED 为准，
        // 用户真实操作产生的备份记录（非 seed- 事件）原样保留，保证「演示模拟数据」开关与最新演示文案都生效。
        const state = (persisted ?? {}) as Partial<Pick<CloudBackupState, "backups" | "demoData">>
        const seed = structuredClone(SEED)
        const backups: Record<string, ArtifactBackup> = { ...seed }
        const isSeedEvent = (id?: string) => !!id && id.startsWith("seed-")
        for (const [key, b] of Object.entries(state.backups ?? {})) {
          const base = seed[key] ?? { key, ignoredEventIds: [] as string[] }
          const draft = b.draft && !isSeedEvent(b.draft.eventId) ? b.draft : base.draft
          const published = b.published && !isSeedEvent(b.published.eventId) ? b.published : base.published
          const keptReal = (b.draft && !isSeedEvent(b.draft.eventId)) || (b.published && !isSeedEvent(b.published.eventId))
          backups[key] = {
            ...base,
            draft,
            published,
            deleteEvent: b.deleteEvent && !isSeedEvent(b.deleteEvent.eventId) ? b.deleteEvent : base.deleteEvent,
            cloudNew: b.cloudNew?.demo ? base.cloudNew : (b.cloudNew ?? base.cloudNew),
            localSyncedEventId: keptReal ? b.localSyncedEventId : base.localSyncedEventId,
            ignoredEventIds: b.ignoredEventIds ?? base.ignoredEventIds,
          }
        }
        return { backups, demoData: state.demoData ?? true }
      } },
  ),
)

/** 删除事件是否处于待处理（存在且未被忽略） */
export const deletePending = (b?: ArtifactBackup) =>
  !!b?.deleteEvent && !b.ignoredEventIds.includes(b.deleteEvent.eventId)

/**
 * 云端相对本地有更新的槽位（方案2）：两个槽位都比本地新时，先提示时间最近的一份，
 * 用户处理（覆盖本地 / 忽略）后重新评估，另一份若仍新则再提示。
 */
export const updatedSlotOfBackup = (b: ArtifactBackup): BackupSlot | undefined => {
  const candidates = (["draft", "published"] as const)
    .map((slot) => ({ slot, record: b[slot] }))
    .filter((x): x is { slot: BackupSlot; record: BackupRecord } =>
      !!x.record && x.record.eventId !== b.localSyncedEventId && !b.ignoredEventIds.includes(x.record.eventId))
    .sort((a, c) => c.record.at.localeCompare(a.record.at))
  return candidates[0]?.slot
}

/** 供非 React 代码（services）同步删云槽 */
export const removeCloudArtifact = (key: string) => useCloudBackup.getState().removeArtifact(key)
