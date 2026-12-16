import { useEffect, useMemo, useRef, useState } from "react"
import { BrandButton, Dialog, DropdownMenu, Icon, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { useSync } from "@/stores/sync"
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

export function ReleaseBackupCreateEntry(props: { createLabel: string; onCreate: () => void; type: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose }) {
  const t = useT()
  const dialog = useDialog()
  return (
    <div className="flex items-stretch">
      <BrandButton variant="primary" size="normal" icon="plus-fill" iconSize="xs" className="!rounded-r-none" onClick={props.onCreate}>
        {props.createLabel}
      </BrandButton>
      <DropdownMenu placement="bottom-end" gutter={4}>
        <DropdownMenu.Trigger asChild>
          <BrandButton
            variant="primary"
            size="normal"
            className="-ml-px !rounded-l-none !px-2"
            aria-label={t("proto.releaseBackup.createMenu")}
            data-testid="release-archive-menu-trigger"
          >
            <span aria-hidden="true" className="mr-1 h-4 w-px bg-current opacity-30" />
            <Icon name="chevron-down-16" size="small" />
          </BrandButton>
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
    </div>
  )
}

export function ReleaseBackupHint(props: { type: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose; published?: boolean }) {
  const t = useT()
  const hintKey = props.type === "agent" && props.agentPurpose && props.agentPurpose !== "business"
    ? `proto.releaseBackup.hint.${props.agentPurpose}${props.published ? ".published" : ""}`
    : `proto.releaseBackup.hint.${props.type}`
  return (
    <div className="flex items-start gap-2 rounded-[12px] bg-[rgba(73,93,255,0.06)] px-3 py-2.5" role="note">
      <Icon name="archive" size="small" className="mt-0.5 size-4 shrink-0 text-[var(--primary-600)]" />
      <span className="text-[13px] leading-[20px] text-text-base">{t(hintKey)}</span>
    </div>
  )
}

function AssociationTree(props: {
  parentType: ReleaseArtifactType
  associations: BackupAssociation[]
  agentPurpose: ReleaseAgentPurpose
  depth?: number
}) {
  const t = useT()
  const depth = props.depth ?? 0
  const expectedTypes = expectedAssociationTypes(props.parentType, props.agentPurpose, depth)
  const associations = props.associations.filter((association) => expectedTypes.includes(association.type))
  return (
    <div className="space-y-1">
      {associations.map((association) => {
        const downloadable = isAssociationDownloadable(association, props.agentPurpose)
        const hint = props.agentPurpose === "business"
          ? t(downloadable ? "proto.releaseBackup.association.localHint" : "proto.releaseBackup.association.remoteHint")
          : t(downloadable ? "proto.releaseBackup.association.backedHint" : "proto.releaseBackup.association.unbackedHint")
        return (
          <div key={association.id}>
            <div className="flex min-w-0 items-center gap-2 rounded-[8px] px-2 py-2 hover:bg-[var(--surface-base)]">
              <input
                type="checkbox"
                aria-label={t("proto.releaseBackup.association.select", { name: association.name })}
                className="size-4 shrink-0 accent-[var(--primary-600)]"
                checked={downloadable}
                disabled
                title={hint}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] leading-5 text-text-weak">{association.name}</span>
                  <span className="shrink-0 rounded-[4px] border border-[var(--border-weak-base)] px-1 text-[11px] leading-[16px] text-text-weak">{t(`proto.releaseBackup.type.${association.type}`)}</span>
                </div>
                <div className="truncate font-mono text-[11px] leading-4 text-text-weak">{association.code}</div>
              </div>
              {props.agentPurpose === "business" ? (
                <span
                  className={cx(
                    "shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px] leading-4",
                    downloadable ? "bg-[rgba(73,93,255,0.08)] text-[var(--primary-600)]" : "bg-[var(--surface-base)] text-text-weak",
                  )}
                  title={hint}
                >
                  {t(`proto.releaseBackup.source.${association.source}`)}
                </span>
              ) : null}
            </div>
            {expectedAssociationTypes(association.type, props.agentPurpose, depth + 1).length > 0 && association.children?.length ? (
              <div className="ml-4 border-l border-[var(--border-weak-base)] pl-2">
                <AssociationTree {...props} parentType={association.type} associations={association.children} depth={depth + 1} />
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function BackupCard(props: {
  backup: ReleaseBackup
  agentPurpose: ReleaseAgentPurpose
  selected: boolean
  expanded: boolean
  downloadedTo?: string
  onSelect: () => void
  onExpand: () => void
}) {
  const t = useT()
  const { backup } = props
  const associationCount = flattenAssociations(backup.associations).length
  return (
    <article className={cx("overflow-hidden rounded-[12px] border bg-background-white", props.selected ? "border-[var(--primary-600)]" : "border-[var(--border-weak-base)]")}>
      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0 accent-[var(--primary-600)]"
            checked={props.selected}
            onChange={props.onSelect}
            aria-label={t("proto.releaseBackup.select", { name: backup.name })}
          />
          <span className="min-w-0 flex-1">
            <span className="text-[14px] font-medium leading-5 text-text-strong">{backup.name}</span>
            <span className="mt-1 block truncate font-mono text-[12px] leading-[18px] text-text-weak">{backup.code}</span>
            {props.downloadedTo ? <span className="mt-1 block text-[12px] leading-[18px] text-[var(--primary-600)]">{t("proto.releaseBackup.downloadedTo", { project: props.downloadedTo })}</span> : null}
          </span>
        </label>
        <div className="flex shrink-0 items-center justify-between gap-3 pl-7 sm:flex-col sm:items-end sm:pl-0">
          <span className="whitespace-nowrap text-[12px] leading-[18px] text-text-weak">{t("proto.releaseBackup.backupTime")} {backup.backedAt}</span>
          {associationCount > 0 ? (
            <button
              type="button"
              className="flex cursor-pointer items-center gap-1 rounded-[6px] border-none bg-transparent px-2 py-1 text-[12px] text-text-base hover:bg-[var(--surface-base)]"
              aria-expanded={props.expanded}
              onClick={props.onExpand}
            >
              <Icon name="chevron-down-16" size="small" className={cx("size-3.5 transition-transform", !props.expanded && "-rotate-90")} />
              {t("proto.releaseBackup.associations", { count: associationCount })}
            </button>
          ) : null}
        </div>
      </div>
      {associationCount > 0 && props.expanded ? (
        <div className="border-t border-[var(--border-weak-base)] bg-[var(--surface-raised-stronger-non-alpha)] px-3 py-3">
          <AssociationTree parentType={backup.type} associations={backup.associations} agentPurpose={props.agentPurpose} />
        </div>
      ) : null}
    </article>
  )
}

export function ReleaseBackupDialog(props: { artifactType: ReleaseArtifactType; agentPurpose?: ReleaseAgentPurpose }) {
  const t = useT()
  const agentPurpose = props.agentPurpose ?? "business"
  const dialogTitle = t("proto.releaseBackup.titleFor", {
    type: props.artifactType === "agent"
      ? t(`proto.releaseBackup.agentType.${agentPurpose}`)
      : t(`proto.releaseBackup.type.${props.artifactType}`),
  })
  const hideProjectFilter = props.artifactType === "agent" && agentPurpose !== "business"
  const projects = useSync((state) => state.projects)
  const backups = useReleaseBackupStore((state) => state.backups)
  const downloaded = useReleaseBackupStore((state) => state.downloaded)
  const recordDownload = useReleaseBackupStore((state) => state.recordDownload)
  const [projectFilter, setProjectFilter] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [downloading, setDownloading] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const visibleBackups = useMemo(() => latestReleaseBackups(backups).filter((backup) => (
    backup.type === props.artifactType
    && (backup.type !== "agent" || (backup.agentPurpose ?? "business") === agentPurpose)
  )), [backups, props.artifactType, agentPurpose])

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const selected = visibleBackups.find((backup) => backup.id === selectedId)
  const selectedAssociationCount = selected
    ? flattenAssociations(selected.associations).filter((association) => isAssociationDownloadable(association, agentPurpose)).length
    : 0
  const projectGroups = useMemo(() => projects
    .map((project) => ({ project, items: visibleBackups.filter((backup) => backup.projectId === project.id) }))
    .filter((group) => group.items.length > 0), [projects, visibleBackups])
  const activeProjectFilter = projectFilter || projectGroups[0]?.project.id || ""
  const groups = hideProjectFilter ? projectGroups : projectGroups.filter((group) => group.project.id === activeProjectFilter)
  const requestDownload = async () => {
    if (!selected || downloading) return
    const directoryPicker = (window as unknown as {
      showDirectoryPicker?: (options: { mode: "readwrite" }) => Promise<{ name: string }>
    }).showDirectoryPicker
    if (!directoryPicker) {
      showToast({ variant: "error", title: t("proto.releaseBackup.download.unsupported") })
      return
    }
    setDownloading(true)
    try {
      const directory = await directoryPicker.call(window, { mode: "readwrite" })
      const associationCount = selectedAssociationCount
      timer.current = setTimeout(() => {
        recordDownload(selected.id, directory.name)
        setDownloading(false)
        showToast({
          variant: "success",
          title: t("proto.releaseBackup.download.success"),
          description: t("proto.releaseBackup.download.completed", {
            name: selected.name,
            count: associationCount,
            directory: directory.name,
          }),
        })
      }, 500)
    } catch (error) {
      setDownloading(false)
      if (error instanceof DOMException && error.name === "AbortError") return
      showToast({ variant: "error", title: t("proto.releaseBackup.download.failed") })
    }
  }

  return (
    <Dialog title={dialogTitle} fit className="w-[calc(100vw-32px)] max-w-[960px] !rounded-[24px] overflow-hidden">
      <div className="flex h-[min(640px,calc(100vh-64px))] min-h-[440px] flex-col">
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {!hideProjectFilter ? <div role="navigation" className="shrink-0 border-b border-[var(--border-weak-base)] p-3 md:w-[176px] md:border-b-0 md:border-r" aria-label={t("proto.releaseBackup.projectFilter")}>
            <div className="mb-2 hidden px-2 text-[12px] font-medium leading-[18px] text-text-weak md:block">{t("proto.releaseBackup.projectFilter")}</div>
            <div className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
              {projects.map((project) => {
                const count = visibleBackups.filter((item) => item.projectId === project.id).length
                return (
                  <button
                    key={project.id}
                    type="button"
                    className={cx(
                      "flex shrink-0 cursor-pointer items-center justify-between gap-3 rounded-[8px] border-none px-3 py-2 text-left text-[13px] leading-5",
                      activeProjectFilter === project.id ? "bg-[rgba(73,93,255,0.08)] text-[var(--primary-600)]" : "bg-transparent text-text-base hover:bg-[var(--surface-base)]",
                    )}
                    onClick={() => {
                      setProjectFilter(project.id)
                      setSelectedId(null)
                    }}
                  >
                    <span className="whitespace-nowrap">{project.name}</span>
                    <span className="text-[12px]">{count}</span>
                  </button>
                )
              })}
            </div>
          </div> : null}
          <main className="min-w-0 flex-1 overflow-y-auto p-4">
            <div className="space-y-5">
              {groups.length === 0 && (
                <div className="flex h-full min-h-[240px] items-center justify-center text-[13px] text-text-weak">
                  {t("proto.releaseBackup.empty")}
                </div>
              )}
              {groups.map(({ project, items }) => (
                <section key={project.id}>
                  <header className="mb-2 px-1">
                    <h3 className="text-[14px] font-medium leading-5 text-text-strong">{project.name}</h3>
                  </header>
                  <div className="space-y-2">
                    {items.map((backup) => (
                      <BackupCard
                        key={backup.id}
                        backup={backup}
                        agentPurpose={agentPurpose}
                        selected={selectedId === backup.id}
                        expanded={!!expanded[backup.id]}
                        downloadedTo={downloaded[backup.id]}
                        onSelect={() => setSelectedId((current) => current === backup.id ? null : backup.id)}
                        onExpand={() => setExpanded((current) => ({ ...current, [backup.id]: !current[backup.id] }))}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </main>
        </div>
        <footer className="flex shrink-0 flex-col gap-3 border-t border-[var(--border-weak-base)] px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            {selected ? (
              <>
                <div className="truncate text-[13px] font-medium leading-5 text-text-strong">{t("proto.releaseBackup.selected", { name: selected.name })}</div>
                <div className="text-[12px] leading-[18px] text-text-weak">{t("proto.releaseBackup.downloadSummary", { count: selectedAssociationCount })}</div>
              </>
            ) : <span className="text-[13px] leading-5 text-text-weak">{t("proto.releaseBackup.selectPrompt")}</span>}
          </div>
          <div className="flex items-center gap-2">
            <BrandButton
              variant="primary"
              size="normal"
              icon="download"
              disabled={!selected || downloading}
              title={selected ? t("proto.releaseBackup.download.action") : t("proto.releaseBackup.selectPrompt")}
              onClick={() => void requestDownload()}
            >
              {t(downloading ? "proto.releaseBackup.download.ing" : "proto.releaseBackup.download.action")}
            </BrandButton>
          </div>
        </footer>
      </div>
    </Dialog>
  )
}
