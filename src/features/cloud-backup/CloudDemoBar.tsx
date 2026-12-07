import { useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { BrandButton, Icon, Switch, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { devStore } from "@/mock/dev-store"
import type { Skill, Agent, McpApp } from "@/mock/fixtures/dev"
import {
  artifactKey, useCloudBackup, deletePending, updatedSlotOfBackup, type ArtifactKind, type ArtifactBackup,
} from "@/stores/cloud-backup"
import { BatchApplyDialog, cloudRecordOf, type CloudDiffItem } from "./BatchApplyDialog"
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
const addToLocalStore = (key: string, name: string) => {
  const [kind, id] = key.split(":")
  if (kind === "skill") {
    devStore.skills.push({
      id, name: id, displayName: name, desc: "来自 Web 端新建的技能，添加到本地后可继续编辑。",
      category: "通用", projectId: "workspace", personalInstalled: false, enterpriseStatus: "saved", everPublished: false,
    })
  } else if (kind === "agent") {
    devStore.agents.push({
      id, projectId: "scm-skills", name, desc: "来自 Web 端新建的智能体，添加到本地后可继续编辑。", avatar: "/preset-agent-avatar-2.png",
      status: "saved", domain: "sales", createdAt: new Date().toISOString(),
      role: `你是「${name}」，帮助用户完成对应业务操作。`,
      skills: [], knowledge: [],
      changelog: { pending: [{ createdAt: new Date().toISOString(), operator: "云端", summary: "来自云端新增，添加到本地" }], versions: [] },
    } as Agent)
  } else if (kind === "mcp") {
    devStore.mcpApps.push({
      appCode: id, appName: name, appDescription: "来自 Web 端新建的业务组件，添加到本地后可继续编辑。", projectId: "workspace",
      mcpStatus: "", buildStatus: null, tested: false, packageKind: "source", version: "1.0.0", artifacts: [], info: null,
    } as McpApp)
  }
}

type DiffItem = CloudDiffItem

const listQueryKey = (kind: ArtifactKind) => kind === "skill" ? "skills" : kind === "agent" ? "agents" : "mcp-apps"

/** 演示模拟数据开关：关闭后预置的跨端更新/删除数据不显示 */
export function CloudDemoSwitch(props: { kind: ArtifactKind }) {
  const t = useT()
  const demoData = useCloudBackup((s) => s.demoData)
  const setDemoData = useCloudBackup((s) => s.setDemoData)
  const ignoredCloudNewKey = props.kind === "agent" ? "agent:cloud-crm-helper" : props.kind === "mcp" ? "mcp:cloud_sal_signature" : undefined
  const updateIgnoredCloudNew = () => {
    if (!ignoredCloudNewKey) return
    const store = useCloudBackup.getState()
    store.writeDraft(ignoredCloudNewKey, {
      remote: true,
      source: "Web自动同步",
      device: "Web端",
      summary: "已忽略的云端新增 · 普通内容更新",
      refKeys: store.get(ignoredCloudNewKey)?.draft?.refKeys ?? [],
    })
    showToast({ variant: "success", title: t("proto.cloud.demoIgnoredCloudNewUpdateDone") })
  }
  return (
    <div className="flex items-center gap-2">
      <span className="cloud-demo-switch" title={t("proto.cloud.demoDataTip")}>
        <Switch checked={demoData} onChange={setDemoData} />
        <span>{t("proto.cloud.demoData")}</span>
      </span>
      <button
        type="button"
        className="cloud-link shrink-0"
        onClick={() => {
          localStorage.removeItem("proto-cloud-backup")
          window.location.reload()
        }}
      >{t("proto.cloud.resetDemo")}</button>
      {ignoredCloudNewKey && (
        <details className="cloud-demo-scenarios cloud-demo-scenarios-global">
          <summary>{t("proto.cloud.demoEdgeScenarios")}</summary>
          <div className="cloud-demo-scenario-actions">
            <button type="button" className="cloud-link" onClick={updateIgnoredCloudNew}>{t("proto.cloud.demoIgnoredCloudNewUpdate")}</button>
          </div>
        </details>
      )}
    </div>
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
      // 云端新增：产物不在本设备本地列表；明确忽略后不再因普通云端写入重新出现
      if (!localKeys.has(key) && !b.cloudNew) continue
      if (b.cloudNew && !localKeys.has(key)) {
        items.push({ key, name: b.cloudNew.name, type: "new", backup: b })
        continue
      }
      // 云端有更新始终只有一条：取本端未处理的新写入中时间最新的一条（草稿 / 企业分发成功备份平权）
      const updateSlot = updatedSlotOfBackup(b)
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

  // 按「来源端 + 动作」分组，逐条列出：如「有 1 条来源于 Web端 的更新」
  const groups = (() => {
    const deviceOf = (item: DiffItem): string => {
      if (item.type === "new") return item.backup.cloudNew?.device ?? "Web端"
      if (item.type === "delete") return item.backup.deleteEvent?.device ?? "Web端"
      const slot = updatedSlotOfBackup(item.backup)
      return (slot && item.backup[slot]?.device) || "Web端"
    }
    const map = new Map<string, { type: DiffItem["type"]; device: string; n: number }>()
    for (const item of [...updates, ...deletes, ...news]) {
      const device = deviceOf(item)
      const k = `${item.type}|${device}`
      const g = map.get(k) ?? { type: item.type, device, n: 0 }
      g.n += 1
      map.set(k, g)
    }
    const order: Record<DiffItem["type"], number> = { update: 0, delete: 1, new: 2 }
    return [...map.values()].sort((a, b) => order[a.type] - order[b.type] || b.n - a.n)
  })()
  const actionKey = (type: DiffItem["type"]) => type === "update" ? "proto.cloud.action.upd" : type === "delete" ? "proto.cloud.action.del" : "proto.cloud.action.new"

  const addToLocal = (key: string, notify = true) => {
    const item = news.find((x) => x.key === key)
    addToLocalStore(key, item?.name ?? nameOf(key))
    const store = useCloudBackup.getState()
    store.resolveUpdate(key, "apply", item ? cloudRecordOf(item)?.contentRev : undefined)
    store.setCloudNewHandled(key)
    void queryClient.invalidateQueries({ queryKey: [listQueryKey(props.kind)] })
    if (notify) showToast({ variant: "success", title: t("proto.cloud.addToLocalSuccess") })
  }

  const openBatchApply = (simulateFailure = false) => dialog.show(() => (
    <BatchApplyDialog
      items={[...news, ...deletes, ...updates]}
      onAddToLocal={(key) => addToLocal(key, false)}
      onChanged={() => void queryClient.invalidateQueries({ queryKey: [listQueryKey(props.kind)] })}
      simulateFailure={simulateFailure}
    />
  ))

  const updateCloudNew = () => {
    const item = news[0]
    if (!item?.backup.cloudNew) return
    const record = cloudRecordOf(item)
    useCloudBackup.getState().writeDraft(item.key, {
      remote: true,
      source: "Web自动同步",
      device: item.backup.cloudNew.device,
      summary: `${item.name} · 云端再次更新`,
      refKeys: record?.refKeys ?? [],
    })
    showToast({ variant: "success", title: t("proto.cloud.demoCloudNewUpdateDone") })
  }

  const deleteCloudNew = () => {
    const item = news[0]
    if (!item) return
    useCloudBackup.getState().simulateRemoteDelete(item.key)
  }

  const ignoreAll = () => {
    const store = useCloudBackup.getState()
    // 忽略本次更新：整批标记已处理，但不推进本地对齐基线（之后覆盖本地仍会按「本地有更新」提醒）
    updates.forEach((item) => store.resolveUpdate(item.key, "ignore"))
    deletes.forEach((item) => {
      if (item.backup.deleteEvent) store.ignoreEvent(item.key, item.backup.deleteEvent.eventId)
    })
    news.forEach((item) => store.setCloudNewHandled(item.key))
    showToast({ variant: "success", title: t("proto.cloud.ignoreAllSuccess", { count }) })
  }

  return (
    <div className="cloud-diff-wrap">
      <div className="cloud-diff-summary">
        <Icon name="cloud-upload" size="small" className="size-4 shrink-0 text-[var(--primary-600)]" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-text-strong">{t("proto.cloud.summaryTitle")}</div>
          <div className="text-[12px] text-text-weak leading-[18px]">
            {groups.map((g, i) => (
              <div key={i}>{t("proto.cloud.summaryLine", { n: g.n, device: g.device, action: t(actionKey(g.type)) })}</div>
            ))}
          </div>
        </div>
        {news.length > 0 && news.length === count && (
          <BrandButton variant="secondary" size="small" onClick={() => news.forEach((item) => addToLocal(item.key))}>{t("proto.cloud.addToLocal")}</BrandButton>
        )}
        <BrandButton variant="secondary" size="small" onClick={() => openBatchApply()}>{t("proto.cloud.applyAll")}</BrandButton>
        <BrandButton variant="auxiliary" size="small" onClick={ignoreAll}>{t("proto.cloud.ignoreAll")}</BrandButton>
      </div>
      <details className="cloud-demo-scenarios">
        <summary>{t("proto.cloud.demoScenarios")}</summary>
        <div className="cloud-demo-scenario-actions">
          <button
            type="button"
            className="cloud-link"
            disabled={count < 2}
            title={count < 2 ? t("proto.cloud.batchDemoFailureNeedTwo") : undefined}
            onClick={() => openBatchApply(true)}
          >{t("proto.cloud.batchDemoFailure")}</button>
          {news.length > 0 && <button type="button" className="cloud-link" onClick={updateCloudNew}>{t("proto.cloud.demoCloudNewUpdate")}</button>}
          {news.length > 0 && <button type="button" className="cloud-link" onClick={deleteCloudNew}>{t("proto.cloud.demoCloudNewDelete")}</button>}
        </div>
      </details>
    </div>
  )
}
