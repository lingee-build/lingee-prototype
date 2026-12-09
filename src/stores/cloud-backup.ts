import { create } from "zustand"
import { persist } from "zustand/middleware"

/**
 * 云端备份（端云协同）原型数据层。
 *
 * 设计要点（与《需求设计说明》一致）：
 * - 每个产物云端两个槽位：草稿 / 企业分发成功备份；各只保留最新一份，写入时覆盖该槽原有内容。
 * - 两条写入链路分开：草稿（手动备份 / 提交审批 / Web 自动同步 / 一致态再备份），
 *   企业分发成功备份（仅审批通过回写，带「企业分发成功」标识）。
 * - 备份只记录「引用关系」（refKeys），不做引用产物内容快照。
 * - 「云端有更新」始终只有一条：取当前所有「本端未处理的新写入」中云端写入时间最新的一条，
 *   来源可能是草稿或企业分发成功备份；提示不标注槽名，具体来源在覆盖本地确认弹窗中标明；处理动作一次把整批标记已处理。
 * - 判断「云端这份内容是否比本地旧」用产物内容自身版本 contentRev，不用云端备份时间。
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
  /** 事件版本：忽略与演示种子识别的键 */
  eventId: string
  /** 产物内容自身的版本/修改序号：判断「云端这份内容是否比本地旧」用，不使用备份时间 */
  contentRev: number
  /** 本端是否已处理：本端发起的写入、用户处理过本次更新 → true；其他端新写入 → false */
  handled: boolean
  /** 同一分钟内连续写入时的先后顺序；新写入取代旧的待处理提示 */
  eventOrder?: number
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

export type CloudOperationAction = "backup" | "publish" | "apply" | "applyRef"

/** 当前端实际执行过的端云操作；独立保存在本地，不写入 BackupRecord，避免日志随备份循环同步。 */
export interface CloudOperationRecord {
  id: string
  action: CloudOperationAction
  createdAt: string
  slot: BackupSlot
  source: BackupSource
  device: DeviceName
}

export interface ArtifactBackup {
  key: string
  draft?: BackupRecord
  published?: BackupRecord
  /** 本地当前内容版本（模拟产物内容，用于判新旧与「是否已在云端留副本」） */
  localRev: number
  /** 上次与云端对齐时的本地内容版本；「本地有更新」= alignedRev !== localRev；忽略不推进 */
  alignedRev: number
  /** 本设备主动写入草稿槽的最近时间（悬浮第一行；不含 Web 自动同步与审批回写） */
  localBackupAt?: string
  /** 已忽略的事件 id（删除事件忽略用；出现新事件才再提示） */
  ignoredEventIds: string[]
  /** 其他端删除事件；后台元数据保留，本地可「应用」删除 */
  deleteEvent?: DeleteEvent
  /** 云端新增信息（产物不在本设备时展示「来自云端 · 新增」） */
  cloudNew?: CloudNewInfo
  /** 本端操作历史，不属于产物内容版本，也不随云端槽位上传 */
  operations?: CloudOperationRecord[]
}

export const artifactKey = (kind: ArtifactKind, id: string) => `${kind}:${id}`

const stamp = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
let seq = 0
const nextEventId = () => `evt-${Date.now().toString(36)}-${++seq}`
const nextEventOrder = () => Date.now() * 1000 + seq

/**
 * 预置演示数据按产物拆分主场景，名称中直接标识场景，避免在同一产物上叠加操作。
 * 审批双写入属于一个完整业务场景，因此保留该场景必需的两条记录。
 */
const SEED: Record<string, ArtifactBackup> = {
  // 技能：云端草稿更新（正常追赶），不叠加其他演示操作
  "skill:sk_delivery": {
    key: "skill:sk_delivery",
    localRev: 4, alignedRev: 4, localBackupAt: "11-24 09:30",
    draft: { slot: "draft", at: "11-26 15:40", source: "Web自动同步", device: "Web端", summary: "发货通知单查询 · Web 端最新修改", refKeys: [], eventId: "seed-draft-delivery", contentRev: 5, handled: false, demo: true },
    operations: [
      { id: "seed-op-delivery-apply", action: "apply", createdAt: "2026-11-25T16:20:00+08:00", slot: "draft", source: "Web自动同步", device: "Web端" },
      { id: "seed-op-delivery-backup", action: "backup", createdAt: "2026-11-24T09:30:00+08:00", slot: "draft", source: "手动上传", device: "其他客户端" },
    ],
    ignoredEventIds: [],
  },
  // 技能：关联产物覆盖，引用另一份有云端内容的本地技能
  "skill:sk_stock": {
    key: "skill:sk_stock",
    localRev: 4, alignedRev: 4, localBackupAt: "11-22 10:15",
    draft: { slot: "draft", at: "11-26 16:10", source: "Web自动同步", device: "Web端", summary: "即时库存查询 · Web 端最新修改", refKeys: ["skill:sk_delivery"], eventId: "seed-draft-stock-skill", contentRev: 5, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 技能：一次提交审批产生两条写入，只展示时间靠后的一条 —— 此处企业分发成功备份更晚，提示来源为「企业分发成功备份」
  "skill:sk_price": {
    key: "skill:sk_price",
    localRev: 3, alignedRev: 3, localBackupAt: "11-20 14:00",
    draft: { slot: "draft", at: "11-26 10:15", source: "企业分发提交", device: "Web端", summary: "价格表批量调价 · 提交发布时自动备份", refKeys: [], eventId: "seed-draft-price", contentRev: 4, handled: true, demo: true },
    published: { slot: "published", at: "11-26 18:30", source: "提交审批", device: "Web端", summary: "价格表批量调价 · 企业分发成功自动备份", refKeys: [], eventId: "seed-pub-price", contentRev: 4, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 智能体：企业分发成功备份独立成为唯一那条提示（审批通过回写）
  "agent:scm-collab-assistant": {
    key: "agent:scm-collab-assistant",
    localRev: 2, alignedRev: 2, localBackupAt: "11-25 10:02",
    draft: { slot: "draft", at: "11-26 13:55", source: "企业分发提交", device: "Web端", summary: "供应链协同助手 · 提交发布时自动备份", refKeys: ["skill:sk_stock", "skill:cloud_remote_quote"], eventId: "seed-draft-agent", contentRev: 3, handled: true, demo: true },
    published: { slot: "published", at: "11-26 14:10", source: "提交审批", device: "Web端", summary: "供应链协同助手 · 企业分发成功自动备份", refKeys: ["skill:sk_stock", "skill:cloud_remote_quote"], eventId: "seed-pub-agent", contentRev: 3, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 技能：以旧覆盖新（②④ 合并支）—— 本地没改过，但云端草稿被另一端换成更旧的内容
  "skill:sk_ar": {
    key: "skill:sk_ar",
    localRev: 5, alignedRev: 5, localBackupAt: "11-26 18:40",
    draft: { slot: "draft", at: "11-26 20:10", source: "手动上传", device: "其他客户端", summary: "应收账龄分析 · 其他客户端用旧内容覆盖", refKeys: [], eventId: "seed-draft-ar", contentRev: 2, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 技能：待提交内容对齐正式备份，仅改变本地状态，不发起审批或发布
  "skill:sk_invoice": {
    key: "skill:sk_invoice",
    localRev: 3, alignedRev: 3, localBackupAt: "11-24 10:20",
    draft: { slot: "draft", at: "11-26 16:20", source: "企业分发提交", device: "Web端", summary: "发票自动识别 · 提交发布时自动备份", refKeys: [], eventId: "seed-draft-invoice", contentRev: 4, handled: true, demo: true },
    published: { slot: "published", at: "11-26 16:30", source: "提交审批", device: "Web端", summary: "发票自动识别 · 企业分发成功自动备份", refKeys: [], eventId: "seed-pub-invoice", contentRev: 4, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 技能：双向分叉（③）—— 本地有未备份修改，云端也有新内容
  "skill:sk_supplier": {
    key: "skill:sk_supplier",
    localRev: 7, alignedRev: 4, localBackupAt: "11-24 11:00",
    draft: { slot: "draft", at: "11-26 17:20", source: "Web自动同步", device: "Web端", summary: "供应商准入核查 · Web 端最新修改", refKeys: [], eventId: "seed-draft-supplier", contentRev: 8, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 技能：已驳回后接收云端草稿，覆盖本地视为新的本地编辑，状态回到待提交
  "skill:sk_purchase": {
    key: "skill:sk_purchase",
    localRev: 4, alignedRev: 4, localBackupAt: "11-24 10:20",
    draft: { slot: "draft", at: "11-26 16:50", source: "Web自动同步", device: "Web端", summary: "采购订单下推入库 · Web 端草稿更新", refKeys: [], eventId: "seed-draft-purchase", contentRev: 5, handled: false, demo: true },
    ignoredEventIds: [],
  },
  // 技能：本地版本较旧，直接从卡片菜单进入备份即可看到回退警示
  "skill:sk_sales_stats": {
    key: "skill:sk_sales_stats",
    localRev: 2, alignedRev: 2, localBackupAt: "11-25 09:20",
    draft: { slot: "draft", at: "11-26 16:40", source: "Web自动同步", device: "Web端", summary: "销售数据统计 · 云端较新内容", refKeys: [], eventId: "seed-local-older-sales-stats", contentRev: 3, handled: true, demo: true },
    ignoredEventIds: [],
  },
  // 组件：云端删除（其他端删除了云端备份，本地待「应用」）—— 悬浮第二行空态展示删除来源与时间
  "mcp:kdcloud_scm_stock_table": {
    key: "mcp:kdcloud_scm_stock_table",
    localRev: 1, alignedRev: 1,
    ignoredEventIds: [],
    deleteEvent: { eventId: "seed-del-stock", at: "11-26 16:05", device: "Web端", demo: true },
  },
  // 智能体：云端新增（Web 端新建，本设备没有该产物）
  "agent:cloud-crm-helper": {
    key: "agent:cloud-crm-helper",
    localRev: 1, alignedRev: 1,
    draft: { slot: "draft", at: "11-26 11:20", source: "Web自动同步", device: "Web端", summary: "客户跟进助手 · Web 端新建", refKeys: ["skill:sk_credit"], eventId: "seed-new-agent", contentRev: 1, handled: false, demo: true },
    cloudNew: { name: "客户跟进助手（云端新增）", kind: "agent", at: "11-26 11:20", device: "Web端", demo: true },
    ignoredEventIds: [],
  },
  // 组件：云端新增（Web 端新建，本设备没有该产物）
  "mcp:cloud_sal_signature": {
    key: "mcp:cloud_sal_signature",
    localRev: 1, alignedRev: 1,
    draft: { slot: "draft", at: "11-26 13:05", source: "Web自动同步", device: "Web端", summary: "订单电子签章卡片 · Web 端新建", refKeys: [], eventId: "seed-new-mcp", contentRev: 1, handled: false, demo: true },
    cloudNew: { name: "订单电子签章卡片（云端新增）", kind: "mcp", at: "11-26 13:05", device: "Web端", demo: true },
    ignoredEventIds: [],
  },
  // 远端关联产物：本地没有对应产物，覆盖时只保留引用，不提供内容覆盖勾选
  "skill:cloud_remote_quote": {
    key: "skill:cloud_remote_quote",
    localRev: 1, alignedRev: 1,
    draft: { slot: "draft", at: "11-26 14:05", source: "Web自动同步", device: "Web端", summary: "云端报价测算 · 远端关联产物", refKeys: [], eventId: "seed-remote-quote", contentRev: 2, handled: true, demo: true },
    ignoredEventIds: [],
  },
}

/** 本次端云协同演示产物优先展示；云端新增添加到本地后也保持优先。 */
export const isCloudDemoArtifact = (kind: ArtifactKind, id: string) => artifactKey(kind, id) in SEED

type ResolveMode = "ignore" | "backup" | "apply"

interface CloudBackupState {
  backups: Record<string, ArtifactBackup>
  /** 演示模拟数据开关：关闭时预置的跨端更新/删除种子数据不参与判定与展示 */
  demoData: boolean
  setDemoData: (enabled: boolean) => void
  setDevice: (key: string, device: DeviceName) => void
  get: (key: string) => ArtifactBackup | undefined
  /** 写草稿槽：本端写入视为已处理并对齐；远端写入产生「云端有更新」 */
  writeDraft: (key: string, input: { source: BackupSource; device?: DeviceName; remote?: boolean; summary: string; refKeys?: string[]; contentRev?: number }) => BackupRecord
  /** 写企业分发成功备份槽：仅审批通过；本端知情的回写视为已处理，远端回写可独立触发提示 */
  writePublished: (key: string, input: { device?: DeviceName; remote?: boolean; summary: string; refKeys?: string[]; contentRev?: number }) => BackupRecord
  /** 删除产物：清空两个槽 */
  removeArtifact: (key: string) => void
  /** 模拟其他端删除：只记事件，不动产物；本地「应用」后才删 */
  simulateRemoteDelete: (key: string, device?: DeviceName) => void
  /** 应用其他端删除：清槽 + 清事件 */
  applyDelete: (key: string) => void
  /** 忽略某个事件版本（删除事件忽略用） */
  ignoreEvent: (key: string, eventId: string) => void
  cancelIgnore: (key: string, eventId: string) => void
  /** 云端新增的产物已「添加到本地」或被忽略：清除新增标记 */
  setCloudNewHandled: (key: string) => void
  /** 处理本次云端更新：整批标记已处理；ignore 不推进对齐基线，apply 可指定采用的云端内容版本 */
  resolveUpdate: (key: string, mode: ResolveMode, applyRev?: number) => void
  /** 覆盖勾选的本地关联产物：采用其云端最新内容，并收敛该关联产物的待处理提示 */
  applyCloudRef: (key: string) => void
  /** 记录当前端覆盖本地操作；云端新增、忽略等状态迁移不误记为覆盖 */
  recordOperation: (key: string, input: Omit<CloudOperationRecord, "id" | "createdAt">) => void
  /** 按演示开关过滤后的备份视图（关闭演示时隐藏预置种子数据，保留用户真实上传） */
  visibleBackup: (key: string) => ArtifactBackup | undefined
  /** 云端是否存在本端未处理的新写入 */
  hasUpdate: (key: string) => boolean
  /** 当前那一条提示对应的槽位 */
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
  state.backups[key] ?? { key, localRev: 1, alignedRev: 1, ignoredEventIds: [] }

const settled = (r?: BackupRecord): BackupRecord | undefined => r ? { ...r, handled: true } : undefined

const prependOperation = (
  prev: ArtifactBackup,
  input: Omit<CloudOperationRecord, "id" | "createdAt">,
): CloudOperationRecord[] => [
  { ...input, id: nextEventId(), createdAt: new Date().toISOString() },
  ...(prev.operations ?? []),
].slice(0, 50)

export const useCloudBackup = create<CloudBackupState>()(
  persist(
    (set, get) => ({
      backups: structuredClone(SEED),
      demoData: true,
      setDemoData: (enabled) => set({ demoData: enabled }),
      setDevice: () => undefined,
      get: (key) => get().backups[key],
      writeDraft: (key, input) => {
        let result!: BackupRecord
        set((state) => {
          const prev = ensure(state, key)
          // 远端写入默认是一份本地没见过的新内容；显式传入与本地相同的 contentRev 时静默对齐（内容相同不提示）
          const contentRev = input.contentRev ?? (input.remote ? Math.max(prev.localRev + 1, (prev.draft?.contentRev ?? 0) + 1) : prev.localRev)
          const handled = !input.remote || contentRev === prev.localRev
          const record: BackupRecord = {
            slot: "draft", at: stamp(), source: input.source, device: input.device ?? "其他客户端",
            summary: input.summary, refKeys: input.refKeys ?? [], eventId: nextEventId(), eventOrder: nextEventOrder(), contentRev, handled,
          }
          result = record
          // 本端「备份到云端」= 以本地为准：本次所有云端更新一并收干净，并推进对齐基线
          return {
            backups: {
              ...state.backups,
              [key]: {
                ...prev,
                draft: record,
                // 新写入只保留一个待处理提示；旧槽内容保留，但旧提示被本次事件取代
                published: settled(prev.published),
                alignedRev: input.remote ? prev.alignedRev : prev.localRev,
                localBackupAt: input.remote ? prev.localBackupAt : record.at,
                deleteEvent: input.remote ? prev.deleteEvent : undefined,
                cloudNew: input.remote && prev.cloudNew
                  ? { ...prev.cloudNew, at: record.at, device: record.device }
                  : prev.cloudNew,
                operations: input.remote ? prev.operations : prependOperation(prev, {
                  action: "backup", slot: record.slot, source: record.source, device: record.device,
                }),
              },
            },
          }
        })
        return result
      },
      writePublished: (key, input) => {
        let result!: BackupRecord
        set((state) => {
          const prev = ensure(state, key)
          const record: BackupRecord = {
            slot: "published", at: stamp(), source: "提交审批", device: input.device ?? "Web端",
            summary: input.summary, refKeys: input.refKeys ?? [], eventId: nextEventId(), eventOrder: nextEventOrder(),
            contentRev: input.contentRev ?? prev.localRev, handled: !input.remote,
          }
          result = record
          // 审批事件可能单独到达；补齐同次提交必然产生的草稿，保证「已发布但草稿为空」不再出现。
          const submissionDraft: BackupRecord = prev.draft ?? {
            slot: "draft", at: record.at, source: "企业分发提交", device: record.device,
            summary: `${input.summary.split(" · ")[0]} · 提交发布时自动备份`, refKeys: record.refKeys,
            eventId: nextEventId(), eventOrder: (record.eventOrder ?? 0) - 1,
            contentRev: record.contentRev, handled: record.handled,
          }
          return {
            backups: {
              ...state.backups,
              [key]: {
                ...prev,
                draft: settled(submissionDraft),
                published: record,
                operations: input.remote ? prev.operations : prependOperation(prev, {
                  action: "publish", slot: record.slot, source: record.source, device: record.device,
                }),
              },
            },
          }
        })
        return result
      },
      removeArtifact: (key) => set((state) => ({
        backups: { ...state.backups, [key]: { ...ensure(state, key), draft: undefined, published: undefined, deleteEvent: undefined, localBackupAt: undefined } },
      })),
      simulateRemoteDelete: (key, device = "Web端") => set((state) => {
        const prev = ensure(state, key)
        return {
          backups: {
            ...state.backups,
            [key]: { ...prev, draft: undefined, published: undefined, cloudNew: undefined, localBackupAt: undefined, deleteEvent: { eventId: nextEventId(), at: stamp(), device } },
          },
        }
      }),
      applyDelete: (key) => set((state) => {
        const prev = ensure(state, key)
        return { backups: { ...state.backups, [key]: { ...prev, deleteEvent: undefined, localBackupAt: undefined } } }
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
      resolveUpdate: (key, mode, applyRev) => set((state) => {
        const prev = ensure(state, key)
        const nextRev = mode === "apply" && applyRev !== undefined ? applyRev : prev.localRev
        return {
          backups: {
            ...state.backups,
            [key]: {
              ...prev,
              draft: settled(prev.draft),
              published: settled(prev.published),
              localRev: nextRev,
              // 「忽略」不算与云端对齐，不推进基线；之后覆盖本地仍按「本地有更新」提醒
              alignedRev: mode === "ignore" ? prev.alignedRev : nextRev,
              localBackupAt: mode === "backup" ? stamp() : prev.localBackupAt,
            },
          },
        }
      }),
      applyCloudRef: (key) => set((state) => {
        const prev = ensure(state, key)
        const latest = [prev.draft, prev.published]
          .filter((record): record is BackupRecord => !!record && (state.demoData || !record.demo))
          .sort((a, c) => c.at.localeCompare(a.at) || (c.eventOrder ?? 0) - (a.eventOrder ?? 0))[0]
        if (!latest) return state
        return {
          backups: {
            ...state.backups,
            [key]: {
              ...prev,
              draft: settled(prev.draft),
              published: settled(prev.published),
              localRev: latest.contentRev,
              alignedRev: latest.contentRev,
              operations: prependOperation(prev, {
                action: "applyRef", slot: latest.slot, source: latest.source, device: latest.device,
              }),
            },
          },
        }
      }),
      recordOperation: (key, input) => set((state) => {
        const prev = ensure(state, key)
        return { backups: { ...state.backups, [key]: { ...prev, operations: prependOperation(prev, input) } } }
      }),
      visibleBackup: (key) => viewOf(get().backups[key], get().demoData),
      hasUpdate: (key) => {
        const b = viewOf(get().backups[key], get().demoData)
        return !!b && updatedSlotOfBackup(b) !== undefined
      },
      updatedSlotOf: (key) => {
        const b = viewOf(get().backups[key], get().demoData)
        return b ? updatedSlotOfBackup(b) : undefined
      },
    }),
    {
      name: "proto-cloud-backup", version: 11,
      partialize: (state) => ({ backups: state.backups, demoData: state.demoData }),
      migrate: (persisted) => {
        // v3 及更早：判定基于 localSyncedEventId 单点，且种子数据会覆盖新演示数据。
        // v4：以最新 SEED 为唯一演示基准；用户真实操作产生的备份记录（非 seed- 事件）保留并补齐新字段。
        // v11：为发货通知单查询补齐预置端云操作日志，保留已有真实操作记录。
        const state = (persisted ?? {}) as Partial<Pick<CloudBackupState, "backups" | "demoData">>
        const seed = structuredClone(SEED)
        const backups: Record<string, ArtifactBackup> = { ...seed }
        const isSeedEvent = (id?: string) => !!id && id.startsWith("seed-")
        const norm = (r: BackupRecord | undefined, baseRev: number): BackupRecord | undefined =>
          r ? { ...r, contentRev: r.contentRev ?? baseRev, handled: r.handled ?? true } : undefined
        for (const [key, b] of Object.entries(state.backups ?? {})) {
          const base: ArtifactBackup = seed[key] ?? { key, localRev: 1, alignedRev: 1, ignoredEventIds: [] }
          const draft = b.draft && !isSeedEvent(b.draft.eventId) ? norm(b.draft, base.localRev) : base.draft
          const published = b.published && !isSeedEvent(b.published.eventId) ? norm(b.published, base.localRev) : base.published
          const keptReal = (b.draft && !isSeedEvent(b.draft.eventId)) || (b.published && !isSeedEvent(b.published.eventId))
          const operations = [...(b.operations ?? [])]
          for (const operation of base.operations ?? []) {
            if (!operations.some((item) => item.id === operation.id)) operations.push(operation)
          }
          backups[key] = {
            ...base,
            draft,
            published,
            deleteEvent: b.deleteEvent && !isSeedEvent(b.deleteEvent.eventId) ? b.deleteEvent : base.deleteEvent,
            cloudNew: b.cloudNew?.demo ? base.cloudNew : (b.cloudNew ?? base.cloudNew),
            localRev: base.localRev,
            alignedRev: keptReal ? base.localRev : base.alignedRev,
            localBackupAt: keptReal ? b.localBackupAt : base.localBackupAt,
            operations: b.operations || base.operations ? operations : undefined,
            ignoredEventIds: b.ignoredEventIds ?? base.ignoredEventIds,
          }
        }
        // v9 曾合并 Web 端与云端来源；回滚后把旧演示记录恢复为明确的来源端。
        const normalizeDevice = (device: string): DeviceName => device === "其他客户端" ? device : "Web端"
        for (const b of Object.values(backups)) {
          if (b.draft) b.draft.device = normalizeDevice(b.draft.device)
          if (b.published) b.published.device = normalizeDevice(b.published.device)
          if (b.deleteEvent) b.deleteEvent.device = normalizeDevice(b.deleteEvent.device)
          if (b.cloudNew) b.cloudNew.device = normalizeDevice(b.cloudNew.device)
          b.operations = b.operations?.map((operation) => ({ ...operation, device: normalizeDevice(operation.device) }))
        }
        return { backups, demoData: state.demoData ?? true }
      },
    },
  ),
)

/** 删除事件是否处于待处理（存在且未被忽略） */
export const deletePending = (b?: ArtifactBackup) =>
  !!b?.deleteEvent && !b.ignoredEventIds.includes(b.deleteEvent.eventId)

/**
 * 当前那一条「云端有更新」对应的槽位：
 * 两个槽平权参与，取本端未处理（handled=false、未忽略）中云端写入时间最新的一条。
 * 由此天然满足：始终一条提示、一次提交两条写入只展示靠后一条、处理前又来新写入就地更新为最新一条。
 */
export const updatedSlotOfBackup = (b: ArtifactBackup): BackupSlot | undefined => {
  const candidates = (["draft", "published"] as const)
    .map((slot) => ({ slot, record: b[slot] }))
    .filter((x): x is { slot: BackupSlot; record: BackupRecord } =>
      !!x.record && !x.record.handled && !b.ignoredEventIds.includes(x.record.eventId))
    .sort((a, c) => c.record.at.localeCompare(a.record.at) || (c.record.eventOrder ?? 0) - (a.record.eventOrder ?? 0))
  return candidates[0]?.slot
}

/** 覆盖本地二次确认的警示层：云端这份是否比本地旧（用内容版本，不用备份时间）、以及是否要出警示 */
export interface ApplyWarning { show: boolean; older: boolean }
export const applyWarningOf = (b: ArtifactBackup, record: BackupRecord): ApplyWarning => {
  const older = record.contentRev < b.localRev
  // 「本地当前内容在云端两槽均无同一份副本」在覆盖式双槽里等价于：上次对齐后本地又改过且未再对齐
  const localHasUpdate = b.alignedRev !== b.localRev
  return { show: older || localHasUpdate, older }
}

/** 本地内容版本是否落后于即将被覆盖的云端草稿；忽略云端更新后备份也仍需警示 */
export const localOlderThanDraft = (b?: ArtifactBackup) => !!b?.draft && b.localRev < b.draft.contentRev

/** 供非 React 代码（services）同步删云槽 */
export const removeCloudArtifact = (key: string) => useCloudBackup.getState().removeArtifact(key)
