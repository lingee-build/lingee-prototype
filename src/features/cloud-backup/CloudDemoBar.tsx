import { useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { BrandButton, ConfirmDialog, Icon, Switch, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { devStore } from "@/mock/dev-store"
import type { Skill, Agent, McpApp } from "@/mock/fixtures/dev"
import {
  artifactKey, useCloudBackup, deletePending, type ArtifactKind, type ArtifactBackup,
} from "@/stores/cloud-backup"
import "./cloud-backup.css"

/** 列出某类产物的所有 key（当前内存数据） */
const keysOf = (kind: ArtifactKind): string[] => {
  if (kind === "skill") return devStore.skills.map((x: Skill) => artifactKey("skill", x.id))
  if (kind === "agent") return devStore.agents.map((x: Agent) => artifactKey("agent", x.id))
  return devStore.mcpApps.map((x: McpApp) => artifactKey("mcp", x.appCode))
}

const nameOf = (key: string) => {
  const [kind, id] = key.split(":")
  if (kind === "skill") return devStore.skills.find((x: Skill) => x.id === id)?.displayName ?? id
  if (kind === "agent") return devStore.agents.find((x: Agent) => x.id === id)?.name ?? id
  return devStore.mcpApps.find((x: McpApp) => x.appCode === id)?.appName ?? id
}

/** 「云端新增 → 添加到本地」时写入 devStore 的样板产物（原型演示） */
const addToLocalStore = (key: string) => {
  const [kind, id] = key.split(":")
  if (kind === "agent") {
    devStore.agents.push({
      id, projectId: "scm-skills", name: nameOf(key), desc: "来自 Web 端新建的智能体，添加到本地后可继续编辑。", avatar: "/preset-agent-avatar-2.png",
      status: "saved", domain: "sales", createdAt: new Date().toISOString(),
      role: `你是「${nameOf(key)}」，帮助用户完成对应业务操作。`,
      skills: [], knowledge: [],
      changelog: { pending: [{ createdAt: new Date().toISOString(), operator: "云端", summary: "来自云端新增，添加到本地" }], versions: [] },
    } as Agent)
  } else if (kind === "mcp") {
    devStore.mcpApps.push({
      appCode: id, appName: nameOf(key), appDescription: "来自 Web 端新建的业务组件，添加到本地后可继续编辑。", projectId: "workspace",
      mcpStatus: "", buildStatus: null, tested: false, packageKind: "source", version: "1.0.0", artifacts: [], info: null,
    } as McpApp)
  }
}

interface DiffItem { key: string; name: string; type: "update" | "delete" | "new"; backup: ArtifactBackup }

/** 演示模拟数据开关：关闭后预置的跨端更新/删除数据不显示 */
export function CloudDemoSwitch() {
  const t = useT()
  const demoData = useCloudBackup((s) => s.demoData)
  const setDemoData = useCloudBackup((s) => s.setDemoData)
  return (
    <span className="cloud-demo-switch" title={t("proto.cloud.demoDataTip")}>
      <Switch checked={demoData} onChange={setDemoData} />
      <span>{t("proto.cloud.demoData")}</span>
    </span>
  )
}

/**
 * 产物页顶部的云端差异汇总：展示当前类型产物中「云端有更新 / 其他端已删除」的数量，
 * 支持一键应用（逐项覆盖或删除本地）与一键忽略。
 */
export function CloudDiffSummary(props: { kind: ArtifactKind }) {
  const t = useT()
  const dialog = useDialog()
  const queryClient = useQueryClient()
  const backups = useCloudBackup((s) => s.backups)
  const demoData = useCloudBackup((s) => s.demoData)

  const { updates, deletes, news } = useMemo(() => {
    const items: DiffItem[] = []
    const localKeys = new Set(keysOf(props.kind))
    for (const [key, raw] of Object.entries(backups)) {
      if (!key.startsWith(`${props.kind}:`)) continue
      const b: ArtifactBackup = demoData ? raw : {
        ...raw,
        draft: raw.draft?.demo ? undefined : raw.draft,
        published: raw.published?.demo ? undefined : raw.published,
        deleteEvent: raw.deleteEvent?.demo ? undefined : raw.deleteEvent,
        cloudNew: raw.cloudNew?.demo ? undefined : raw.cloudNew,
      }
      // 云端新增：产物不在本设备本地列表
      if (b.cloudNew && !localKeys.has(key)) {
        items.push({ key, name: b.cloudNew.name, type: "new", backup: b })
        continue
      }
      const updateSlot = (["draft", "published"] as const).find((slot) => {
        const r = b[slot]
        return !!r && r.eventId !== b.localSyncedEventId && !b.ignoredEventIds.includes(r.eventId)
      })
      if (updateSlot) items.push({ key, name: nameOf(key), type: "update", backup: b })
      else if (deletePending(b)) items.push({ key, name: nameOf(key), type: "delete", backup: b })
    }
    return {
      updates: items.filter((x) => x.type === "update"),
      deletes: items.filter((x) => x.type === "delete"),
      news: items.filter((x) => x.type === "new"),
    }
  }, [props.kind, backups, demoData])

  if (updates.length === 0 && deletes.length === 0 && news.length === 0) return null
  const count = updates.length + deletes.length + news.length
  const desc = [
    updates.length > 0 && t("proto.cloud.summaryUpd", { n: updates.length }),
    deletes.length > 0 && t("proto.cloud.summaryDel", { n: deletes.length }),
    news.length > 0 && t("proto.cloud.summaryNew", { n: news.length }),
  ].filter(Boolean).join(" · ")

  const addToLocal = (key: string) => {
    addToLocalStore(key)
    useCloudBackup.getState().setCloudNewHandled(key)
    void queryClient.invalidateQueries({ queryKey: [props.kind === "skill" ? "skills" : props.kind === "agent" ? "agents" : "mcpApps"] })
    showToast({ variant: "success", title: t("proto.cloud.addToLocalSuccess") })
  }

  const applyAll = () => dialog.show(() => (
    <ConfirmDialog
      tone="info"
      title={t("proto.cloud.applyAll")}
      description={t("proto.cloud.applyAllConfirm", { count })}
      cancelText="取消"
      confirmText={t("proto.cloud.applyAll")}
      onConfirm={() => {
        const store = useCloudBackup.getState()
        updates.forEach((item) => {
          const slot = (["draft", "published"] as const).find((s) => {
            const r = item.backup[s]
            return !!r && r.eventId !== item.backup.localSyncedEventId && !item.backup.ignoredEventIds.includes(r.eventId)
          })
          if (slot) store.markSynced(item.key, item.backup[slot]!.eventId)
        })
        deletes.forEach((item) => store.applyDelete(item.key))
        news.forEach((item) => addToLocal(item.key))
        showToast({ variant: "success", title: t("proto.cloud.applyAllSuccess", { count }) })
      }}
    />
  ))

  const ignoreAll = () => {
    const store = useCloudBackup.getState()
    updates.forEach((item) => {
      (["draft", "published"] as const).forEach((s) => {
        const r = item.backup[s]
        if (r && r.eventId !== item.backup.localSyncedEventId) store.ignoreEvent(item.key, r.eventId)
      })
    })
    deletes.forEach((item) => {
      if (item.backup.deleteEvent) store.ignoreEvent(item.key, item.backup.deleteEvent.eventId)
    })
    news.forEach((item) => store.setCloudNewHandled(item.key))
    showToast({ variant: "success", title: t("proto.cloud.ignoreAllSuccess", { count }) })
  }

  return (
    <div className="cloud-diff-summary">
      <Icon name="cloud-upload" size="small" className="size-4 shrink-0 text-[var(--primary-600)]" />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-text-strong">{t("proto.cloud.summaryTitle")}</div>
        <div className="truncate text-[12px] text-text-weak">{desc}</div>
      </div>
      {news.length > 0 && news.length === count && (
        <BrandButton variant="secondary" size="small" onClick={() => news.forEach((item) => addToLocal(item.key))}>{t("proto.cloud.addToLocal")}</BrandButton>
      )}
      <BrandButton variant="secondary" size="small" onClick={applyAll}>{t("proto.cloud.applyAll")}</BrandButton>
      <BrandButton variant="auxiliary" size="small" onClick={ignoreAll}>{t("proto.cloud.ignoreAll")}</BrandButton>
    </div>
  )
}
