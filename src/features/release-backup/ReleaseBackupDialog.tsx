import { useEffect, useMemo, useRef, useState } from "react"
import { BrandButton, Dialog, DropdownMenu, Icon, SegmentedControl, showToast, Tooltip, useDialog } from "@/ui"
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

export function ReleaseBackupCreateEntry(props: { createLabel: string; onCreate: () => void }) {
  return (
    <BrandButton variant="primary" size="normal" icon="plus-fill" iconSize="xs" onClick={props.onCreate}>
      {props.createLabel}
    </BrandButton>
  )
}

export function ReleaseBackupMenuButton(props: { type: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose }) {
  const t = useT()
  const dialog = useDialog()
  return (
    <DropdownMenu placement="bottom-end" gutter={4}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={t("proto.releaseBackup.entry")}
          data-testid="release-archive-menu-trigger"
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent transition-colors hover:bg-surface-base-hover [--icon-base:var(--icon-strong-base)]"
        >
          <Icon name="dot-grid" size="small" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="w-[208px] p-1" style={{ zIndex: 1000 }}>
          <DropdownMenu.Item
            className="flex cursor-pointer items-center gap-2 rounded-[8px] px-3 py-2"
            onSelect={() => dialog.show(() => <ReleaseBackupDialog artifactType={props.type} agentPurpose={props.agentPurpose} />, undefined, { closeOnOverlayClick: false })}
          >
            <Icon name="archive" size="small" className="size-4 shrink-0 text-text-weak" />
            <DropdownMenu.ItemLabel className="text-[13px] font-medium leading-5 text-text-strong">{t("proto.releaseBackup.entry")}</DropdownMenu.ItemLabel>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  )
}

/** 备份提示的文案 key：智能体按用途（开发 / 团队）和是否已发布取不同措辞 */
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

function ProjectTabLabel(props: { text: string; count: number }) {
  return <span className="inline-flex items-center gap-1">{props.text}<span className="tabular-nums opacity-60">{props.count}</span></span>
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

  const projectGroups = useMemo(() => projects
    .map((project) => ({ project, items: visibleBackups.filter((backup) => backup.projectId === project.id) }))
    .filter((group) => group.items.length > 0), [projects, visibleBackups])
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
      <div className="flex h-[min(640px,calc(100vh-64px))] min-h-[440px] flex-col">
        {showProjectFilter && projectGroups.length > 0 ? (
          <div className="shrink-0 px-4 pb-1 pt-1">
            <SegmentedControl
              className="w-full"
              layout="scroll"
              aria-label={t("proto.releaseBackup.projectFilter")}
              value={projectFilter || "__all"}
              onChange={(value) => setProjectFilter(value === "__all" ? "" : value)}
              items={[
                { value: "__all", label: <ProjectTabLabel text={t("proto.releaseBackup.allProjects")} count={visibleBackups.length} /> },
                ...projectGroups.map(({ project, items }) => ({
                  value: project.id,
                  label: <ProjectTabLabel text={project.name} count={items.length} />,
                })),
              ]}
            />
          </div>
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
                  <h3 className="mb-2 px-1 text-[12px] font-medium leading-[18px] text-text-weak">{project.name}</h3>
                )}
                <div className="space-y-2" aria-label={project.name}>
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
