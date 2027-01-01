import { useEffect, useMemo, useRef, useState } from "react"
import { BrandButton, Dialog, Icon, showToast, Tooltip, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import { useSync } from "@/stores/sync"
import { devStore } from "@/mock/dev-store"
import { TeamAvatar } from "@/features/dev-agent/AgentPicker"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { pickAvatar } from "@/features/agent-config/form"
import {
  flattenAssociations,
  latestReleaseBackups,
  type BackupAssociation,
  type ReleaseAgentPurpose,
  type ReleaseArtifactType,
  type ReleaseBackup,
} from "./release-backup-data"
import { useReleaseBackupStore } from "./release-backup-store"
import { TOOL_ICON_BUTTON } from "@/features/dev-page/DevPageLayout"

const nextAssociationType: Record<ReleaseArtifactType, ReleaseArtifactType | null> = {
  agent: "skill",
  skill: "mcpApp",
  mcpApp: null,
}

function expectedAssociationTypes(parentType: ReleaseArtifactType, agentPurpose: ReleaseAgentPurpose, depth: number): ReleaseArtifactType[] {
  if (agentPurpose === "dev") {
    if (depth === 0) return ["agent"]
    if (depth === 1 && parentType === "agent") return ["skill"]
    return []
  }
  if (agentPurpose === "devTeam") return depth === 0 ? ["agent"] : []
  const nextType = nextAssociationType[parentType]
  return nextType ? [nextType] : []
}

function isAssociationDownloadable(association: BackupAssociation, agentPurpose: ReleaseAgentPurpose) {
  return agentPurpose === "business" ? association.source === "local" : association.backupStatus === "backed"
}

/** 备份恢复是低频的查看/下载入口，做成工具栏图标按钮，与刷新并列。 */
export function ReleaseBackupEntry(props: { type: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose }) {
  const t = useT()
  const dialog = useDialog()
  const label = t("proto.releaseBackup.entry")
  return (
    <Tooltip value={label} placement="top" gutter={4}>
      <button
        type="button"
        aria-label={label}
        data-testid="release-archive-entry"
        className={TOOL_ICON_BUTTON}
        onClick={() => dialog.show(() => <ReleaseBackupDialog artifactType={props.type} agentPurpose={props.agentPurpose} />, undefined, { closeOnOverlayClick: false })}
      >
        <Icon name="cloud-restore" size="small" />
      </button>
    </Tooltip>
  )
}
export function releaseBackupHintKey(type: ReleaseArtifactType, agentPurpose?: ReleaseAgentPurpose, published?: boolean) {
  return type === "agent" && agentPurpose && agentPurpose !== "business"
    ? `proto.releaseBackup.hint.${agentPurpose}${published ? ".published" : ""}`
    : `proto.releaseBackup.hint.${type}`
}

export function ReleaseBackupHint(props: { type: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose; published?: boolean }) {
  const t = useT()
  const hintKey = releaseBackupHintKey(props.type, props.agentPurpose, props.published)
  return (
    <div className="flex items-start gap-2 rounded-[12px] bg-[rgba(73,93,255,0.06)] px-3 py-2.5" role="note">
      <Icon name="archive" size="small" className="mt-0.5 size-4 shrink-0 text-[var(--primary-600)]" />
      <span className="text-[13px] leading-[20px] text-text-base">{t(hintKey)}</span>
    </div>
  )
}

function backupDisplayName(name: string) {
  return name.replace(/[（(](?:发布新增|发布覆盖)[）)]$/, "")
}

function BackupArtifactAvatar(props: { type: ReleaseArtifactType; name: string; size: number }) {
  if (props.type === "agent") {
    const agent = devStore.agents.find((item) => item.name === props.name)
    if (agent?.purpose === "devTeam") {
      return <TeamAvatar members={agent.team?.steps.map((step) => step.agentId) ?? []} size={props.size} />
    }
    return (
      <img
        src={publicUrl(agent?.avatar || pickAvatar(agent?.id ?? props.name))}
        alt=""
        width={props.size}
        height={props.size}
        className="block shrink-0 rounded-full"
      />
    )
  }
  return <DynamicSkillIcon name={props.name} size={props.size} />
}

function AssociationStatusBadge(props: { association: BackupAssociation; agentPurpose: ReleaseAgentPurpose }) {
  const t = useT()
  const downloadable = isAssociationDownloadable(props.association, props.agentPurpose)
  const business = props.agentPurpose === "business"
  const hint = business
    ? t(downloadable ? "proto.releaseBackup.association.localHint" : "proto.releaseBackup.association.remoteHint")
    : t(downloadable ? "proto.releaseBackup.association.backedHint" : "proto.releaseBackup.association.unbackedHint")
  const label = t(downloadable ? "proto.releaseBackup.status.backed" : "proto.releaseBackup.status.unbacked")
  return (
    <Tooltip value={hint} placement="top" gutter={4} contentStyle={{ zIndex: 1200 }}>
      <span
        className={cx(
          "inline-flex h-5 shrink-0 cursor-default items-center gap-1 rounded-[6px] px-1.5 text-[12px] leading-[18px]",
          downloadable ? "bg-[rgba(73,93,255,0.08)] text-[var(--primary-600)]" : "bg-[var(--surface-base)] text-text-weak",
        )}
      >
        <Icon name={downloadable ? "check" : "cloud"} size="small" className="size-3 shrink-0" />
        {label}
      </span>
    </Tooltip>
  )
}

function AssociationRow(props: { association: BackupAssociation; agentPurpose: ReleaseAgentPurpose }) {
  const t = useT()
  const downloadable = isAssociationDownloadable(props.association, props.agentPurpose)
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-[8px] py-1.5 pl-2 pr-1">
      <BackupArtifactAvatar type={props.association.type} name={props.association.name} size={28} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cx("truncate text-[13px] leading-5", downloadable ? "text-text-base" : "text-text-weak")}>{props.association.name}</span>
          <span className="shrink-0 text-[12px] leading-[18px] text-text-weak">{t(`proto.releaseBackup.type.${props.association.type}`)}</span>
        </span>
        <span className="block truncate font-mono text-[12px] leading-[18px] text-text-weak">{props.association.code}</span>
      </span>
      <AssociationStatusBadge association={props.association} agentPurpose={props.agentPurpose} />
    </div>
  )
}

function AssociationBranch(props: { last: boolean }) {
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none absolute -left-[14px] -top-[7px] h-[32px] w-[22px] rounded-bl-[8px] border-b border-l border-[var(--border-weak-base)]" />
      {!props.last && <span aria-hidden="true" className="pointer-events-none absolute -left-[14px] -top-[7px] bottom-0 w-px bg-[var(--border-weak-base)]" />}
    </>
  )
}

function AssociationTree(props: {
  parentType: ReleaseArtifactType
  associations: BackupAssociation[]
  agentPurpose: ReleaseAgentPurpose
  depth?: number
  nested?: boolean
}) {
  const depth = props.depth ?? 0
  const expectedTypes = expectedAssociationTypes(props.parentType, props.agentPurpose, depth)
  const associations = props.associations.filter((association) => expectedTypes.includes(association.type))
  return (
    <div className="flex flex-col gap-0.5">
      {associations.map((association, index) => {
        const children = association.children ?? []
        return (
          <div key={association.id} className={props.nested ? "relative" : undefined}>
            {props.nested && <AssociationBranch last={index === associations.length - 1} />}
            <AssociationRow association={association} agentPurpose={props.agentPurpose} />
            {expectedAssociationTypes(association.type, props.agentPurpose, depth + 1).length > 0 && children.length > 0 ? (
              <div className="ml-[22px] pl-[14px]">
                <AssociationTree {...props} parentType={association.type} associations={children} depth={depth + 1} nested />
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

interface DownloadProgress {
  directory: string
  percent: number
}

function BackupCard(props: {
  backup: ReleaseBackup
  agentPurpose: ReleaseAgentPurpose
  downloadedTo?: string
  progress?: DownloadProgress
  picking: boolean
  onDownload: () => void
}) {
  const t = useT()
  const { backup } = props
  const name = backupDisplayName(backup.name)
  const associations = flattenAssociations(backup.associations)
  const downloadableCount = associations.filter((association) => isAssociationDownloadable(association, props.agentPurpose)).length
  const downloading = props.picking || !!props.progress
  return (
    <article className="rounded-[16px] border border-[var(--border-weak-base)] bg-background-white px-4 py-3.5">
      <div className="flex items-start gap-3">
        <BackupArtifactAvatar type={backup.type} name={name} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex min-h-[22px] items-center">
            <span className="truncate text-[14px] font-medium leading-[22px] text-text-strong" title={name}>{name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-[12px] leading-[18px] text-text-weak">
            <span className="min-w-0 truncate font-mono" title={backup.code}>{backup.code}</span>
            <span aria-hidden="true" className="h-3 w-px shrink-0 bg-[var(--border-weak-base)]" />
            <span className="shrink-0 whitespace-nowrap">{t("proto.releaseBackup.backupTime")} {backup.backedAt}</span>
          </div>
          {props.progress ? (
            <div className="mt-1 flex items-center gap-1 text-[12px] leading-[18px] text-[var(--primary-600)]" role="status">
              <Icon name="loading" size="small" className="size-3.5 shrink-0 animate-spin" />
              <span className="min-w-0 truncate">{t("proto.releaseBackup.download.progress", { directory: props.progress.directory })}</span>
              <span className="shrink-0 tabular-nums">{props.progress.percent}%</span>
            </div>
          ) : null}
        </div>
        <BrandButton
          variant="secondary"
          size="small"
          disabled={downloading}
          aria-label={t("proto.releaseBackup.downloadOne", { name })}
          onClick={props.onDownload}
          className="shrink-0 gap-1"
        >
          <Icon name={downloading ? "loading" : "download"} size="small" className={cx("size-3.5 shrink-0", downloading && "animate-spin")} />
          {t(downloading ? "proto.releaseBackup.download.ing" : props.downloadedTo ? "proto.releaseBackup.download.again" : "proto.releaseBackup.download.action")}
        </BrandButton>
      </div>
      {props.downloadedTo && !props.progress ? (
        <div role="status" className="mt-3 flex items-center gap-2 rounded-[12px] border border-[var(--success-500)] bg-[rgba(4,181,69,0.06)] px-3 py-2">
          <Icon name="circle-check" size="small" className="size-4 shrink-0 text-[var(--success-500)]" />
          <span className="min-w-0 truncate text-[13px] leading-5 text-text-base" title={props.downloadedTo}>{t("proto.releaseBackup.downloadedTo", { directory: props.downloadedTo })}</span>
        </div>
      ) : null}
      {associations.length > 0 ? (
        <div className="mt-3 rounded-[12px] bg-[var(--surface-base)] px-2 py-1.5">
          <div className="px-2 pb-0.5 pt-1 text-[12px] leading-[18px] text-text-weak">
            {t("proto.releaseBackup.associations", { count: associations.length })}
            <span className="mx-1.5 text-[var(--border-weak-base)]">·</span>
            {t("proto.releaseBackup.associationsDownload", { count: downloadableCount })}
          </div>
          <AssociationTree parentType={backup.type} associations={backup.associations} agentPurpose={props.agentPurpose} />
        </div>
      ) : null}
    </article>
  )
}

const OTHER_PROJECTS_KEY = "__other"

type ProjectGroup = { project: { id: string; name: string; label: string; time?: string }; items: ReleaseBackup[] }

/**
 * 分组口径：本地项目列表中的项目按本地名称展示并排在前面；不在列表中的按备份记录的项目名称展示；
 * 没有项目名称的历史备份合并为「其他项目」放在最后。显示名称重复时，名称后加该组最近一次备份时间。
 */
function buildProjectGroups(
  projects: readonly { id: string; name: string }[],
  backups: readonly ReleaseBackup[],
  labels: { other: string; withTime: (name: string, time: string) => string },
): ProjectGroup[] {
  const byProject = new Map<string, ReleaseBackup[]>()
  for (const backup of backups) {
    const items = byProject.get(backup.projectId)
    if (items) items.push(backup)
    else byProject.set(backup.projectId, [backup])
  }
  const local = projects.flatMap((project) => {
    const items = byProject.get(project.id)
    if (!items?.length) return []
    byProject.delete(project.id)
    return [{ project: { id: project.id, name: project.name, label: project.name }, items }]
  })
  const legacy: ReleaseBackup[] = []
  const remote: ProjectGroup[] = []
  for (const [projectId, items] of byProject) {
    const name = items.find((item) => item.projectName)?.projectName
    if (name) remote.push({ project: { id: projectId, name, label: name }, items })
    else legacy.push(...items)
  }
  const latest = (group: ProjectGroup) => group.items.reduce((max, item) => (item.backedAt > max ? item.backedAt : max), "")
  remote.sort((a, b) => latest(b).localeCompare(latest(a)))
  const groups = [...local, ...remote]
  if (legacy.length) groups.push({ project: { id: OTHER_PROJECTS_KEY, name: labels.other, label: labels.other }, items: legacy })
  const nameCount = new Map<string, number>()
  groups.forEach((group) => nameCount.set(group.project.name, (nameCount.get(group.project.name) ?? 0) + 1))
  return groups.map((group) => {
    if (nameCount.get(group.project.name)! < 2) return group
    const time = latest(group).slice(5)
    return { ...group, project: { ...group.project, time, label: labels.withTime(group.project.name, time) } }
  })
}

/** 重名项目的备份时间单独放第二行，避免名称截断时把用于区分的时间一起截掉。 */
function ProjectNavItem(props: { text: string; time?: string; title?: string; count: number; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      title={props.title ?? props.text}
      aria-current={props.active ? "true" : undefined}
      onClick={props.onSelect}
      className={cx(
        "flex min-h-9 w-full shrink-0 items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] leading-5 transition-colors",
        props.active
          ? "bg-[var(--surface-segmented-selected)] font-medium text-text-strong"
          : "text-text-base hover:bg-[var(--surface-segmented-hover)] hover:text-text-strong",
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{props.text}</span>
        {props.time ? <span className="truncate text-[12px] font-normal leading-[18px] text-text-weak">{props.time}</span> : null}
      </span>
      <span className="shrink-0 tabular-nums text-[12px] text-text-weak">{props.count}</span>
    </button>
  )
}

export function ReleaseBackupDialog(props: { artifactType: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose }) {
  const t = useT()
  const agentPurpose = props.agentPurpose ?? "business"
  const showProjectFilter = agentPurpose === "business"
  const dialogTitle = t("proto.releaseBackup.titleFor", {
    type: props.artifactType === "agent"
      ? t(`proto.releaseBackup.agentType.${agentPurpose}`)
      : t(`proto.releaseBackup.type.${props.artifactType}`),
  })
  const projects = useSync((state) => state.projects)
  const backups = useReleaseBackupStore((state) => state.backups)
  const downloaded = useReleaseBackupStore((state) => state.downloaded)
  const recordDownload = useReleaseBackupStore((state) => state.recordDownload)
  const [projectFilter, setProjectFilter] = useState("")
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({})
  const [pickingId, setPickingId] = useState<string | null>(null)
  const intervals = useRef(new Set<ReturnType<typeof setInterval>>())
  const timeouts = useRef(new Set<ReturnType<typeof setTimeout>>())
  const visibleBackups = useMemo(() => latestReleaseBackups(backups)
    .filter((backup) => (
      backup.type === props.artifactType
      && (backup.type !== "agent" || (backup.agentPurpose ?? "business") === agentPurpose)
    ))
    .sort((a, b) => b.backedAt.localeCompare(a.backedAt)), [backups, props.artifactType, agentPurpose])

  useEffect(() => () => {
    intervals.current.forEach(clearInterval)
    timeouts.current.forEach(clearTimeout)
  }, [])

  const projectGroups = useMemo(() => buildProjectGroups(projects, visibleBackups, {
    other: t("proto.releaseBackup.otherProjects"),
    withTime: (name, time) => t("proto.releaseBackup.projectWithTime", { name, time }),
  }), [projects, visibleBackups, t])
  const groups = projectFilter ? projectGroups.filter((group) => group.project.id === projectFilter) : projectGroups

  const requestDownload = async (backup: ReleaseBackup) => {
    if (pickingId || progress[backup.id]) return
    const directoryPicker = (window as unknown as {
      showDirectoryPicker?: (options: { mode: "readwrite" }) => Promise<{ name: string }>
    }).showDirectoryPicker
    if (!directoryPicker) {
      showToast({ variant: "error", title: t("proto.releaseBackup.download.unsupported") })
      return
    }
    setPickingId(backup.id)
    let directory: { name: string }
    try {
      directory = await directoryPicker.call(window, { mode: "readwrite" })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        showToast({ variant: "error", title: t("proto.releaseBackup.download.failed") })
      }
      return
    } finally {
      setPickingId(null)
    }

    const name = backupDisplayName(backup.name)
    const associationCount = flattenAssociations(backup.associations)
      .filter((association) => isAssociationDownloadable(association, agentPurpose)).length
    let percent = 0
    setProgress((current) => ({ ...current, [backup.id]: { directory: directory.name, percent } }))
    const interval = setInterval(() => {
      percent = Math.min(100, percent + 14)
      setProgress((current) => ({ ...current, [backup.id]: { directory: directory.name, percent } }))
      if (percent < 100) return
      clearInterval(interval)
      intervals.current.delete(interval)
      const timeout = setTimeout(() => {
        recordDownload(backup.id, directory.name)
        setProgress((current) => {
          const next = { ...current }
          delete next[backup.id]
          return next
        })
        timeouts.current.delete(timeout)
        showToast({
          variant: "success",
          title: t("proto.releaseBackup.download.success"),
          description: t("proto.releaseBackup.download.completed", { name, count: associationCount, directory: directory.name }),
        })
      }, 250)
      timeouts.current.add(timeout)
    }, 120)
    intervals.current.add(interval)
  }

  return (
    <Dialog title={dialogTitle} fit className="w-[calc(100vw-32px)] max-w-[820px] !rounded-[24px] overflow-hidden">
      <div className="flex h-[min(640px,calc(100vh-64px))] min-h-[440px]">
        {showProjectFilter && projectGroups.length > 0 ? (
          <nav
            aria-label={t("proto.releaseBackup.projectFilter")}
            className="lingee-scrollbar lingee-scrollbar--overlay flex w-[200px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-border-weak-base px-3 py-4"
          >
            <ProjectNavItem
              text={t("proto.releaseBackup.allProjects")}
              count={visibleBackups.length}
              active={!projectFilter}
              onSelect={() => setProjectFilter("")}
            />
            {projectGroups.map(({ project, items }) => (
              <ProjectNavItem
                key={project.id}
                text={project.name}
                time={project.time}
                title={project.label}
                count={items.length}
                active={projectFilter === project.id}
                onSelect={() => setProjectFilter(project.id)}
              />
            ))}
          </nav>
        ) : null}
        <main className="lingee-scrollbar lingee-scrollbar--overlay min-w-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="space-y-5">
            {groups.length === 0 && (
              <div className="flex h-full min-h-[240px] items-center justify-center text-[13px] text-text-weak">
                {t("proto.releaseBackup.empty")}
              </div>
            )}
            {groups.map(({ project, items }) => (
              <section key={project.id}>
                {!projectFilter && projectGroups.length > 1 && (
                  <h3 className="mb-2 px-1 text-[12px] font-medium leading-[18px] text-text-weak">{project.label}</h3>
                )}
                <div className="space-y-2" aria-label={project.label}>
                  {items.map((backup) => (
                    <BackupCard
                      key={backup.id}
                      backup={backup}
                      agentPurpose={agentPurpose}
                      downloadedTo={downloaded[backup.id]}
                      progress={progress[backup.id]}
                      picking={pickingId === backup.id}
                      onDownload={() => void requestDownload(backup)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </main>
      </div>
    </Dialog>
  )
}
