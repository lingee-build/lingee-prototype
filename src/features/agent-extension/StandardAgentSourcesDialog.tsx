import { useMemo, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BrandButton, CapsuleTag, Dialog, DropdownMenu, Empty, Icon, Input, Search, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import { sleep } from "@/mock/latency"
import type { Agent } from "@/mock/fixtures/dev"
import { STANDARD_AGENT_SOURCES, renamedComponentCode, renamedSkillCode, suffixOf, type StandardAgentSource } from "@/mock/fixtures/agent-extension"

/** 官方编码（mock 查重用）：副本的智能体、技能、组件编码都不能与它们重名 */
const OFFICIAL_CODES = new Set(STANDARD_AGENT_SOURCES.flatMap((s) => [s.id, ...s.skills.map((x) => x.code), ...s.components.map((x) => x.code)]))
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { agentService, mcpAppService, skillService } from "@/services"
import { useSync } from "@/stores/sync"

type View = "list" | "form" | "downloading" | "done"
const CODE_RE = /^[a-z][a-z0-9-]{2,63}$/
/** 业务组件编码：小写字母开头，字母、数字、下划线 */
const APP_CODE_RE = /^[a-z][a-z0-9_]{2,63}$/

/**
 * 复制官方智能体：列表 → 填名称与编码 → 复制 → 完成。
 * 列表来自企业后台「可定制智能体列表」，只有 kdmanage 打了「允许定制」的才有，Build 不做准入判断。
 * 复制 = 读取完整定义 + 下载官方技能包、组件包 + 改编码写入本机；之后按普通智能体编辑、测试、提交。
 */
export function StandardAgentSourcesDialog(props: { onDownloaded: (agent: Agent) => void; onOpenAgent: (agent: Agent) => void }) {
  const t = useT()
  const dialog = useDialog()
  const queryClient = useQueryClient()
  const projects = useSync((s) => s.projects)
  const agents = useQuery({ queryKey: ["agents"], queryFn: agentService.list, staleTime: 0 })
  const skills = useQuery({ queryKey: ["skills"], queryFn: skillService.list, staleTime: 0 })
  const apps = useQuery({ queryKey: ["mcp-apps"], queryFn: mcpAppService.list, staleTime: 0 })
  const [view, setView] = useState<View>("list")
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState(STANDARD_AGENT_SOURCES[0]?.id ?? "")
  const keyword = query.trim().toLowerCase()
  const visible = STANDARD_AGENT_SOURCES.filter((x) => !keyword || `${x.name} ${x.id} ${x.description}`.toLowerCase().includes(keyword))
  const selected = visible.find((x) => x.id === selectedId) ?? visible[0]
  const downloadedCount = (source: StandardAgentSource) => (agents.data ?? []).filter((a) => a.origin?.standardId === source.id).length

  // 表单
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "workspace")
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [touched, setTouched] = useState(false)
  /** 用户改过的技能 / 组件编码（官方编码 → 新编码）；没改的跟随智能体编码的后缀 */
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<Agent>()

  const openForm = (source: StandardAgentSource) => {
    const taken = new Set((agents.data ?? []).map((a) => a.id))
    let next = `${source.id}-ent`
    for (let i = 2; taken.has(next); i++) next = `${source.id}-ent${i}`
    setName(t("proto.agentExtension.defaultName", { name: source.name }))
    setCode(next)
    setTouched(false)
    setOverrides({})
    setView("form")
  }

  const suffix = selected ? suffixOf(selected.id, code) : ""
  const derived = useMemo(() => selected ? [
    ...selected.skills.map((x) => ({ key: x.code, kind: "skill" as const, name: x.name, from: x.code, to: overrides[x.code] ?? renamedSkillCode(x.code, suffix) })),
    ...selected.components.map((x) => ({ key: x.code, kind: "component" as const, name: x.name, from: x.code, to: overrides[x.code] ?? renamedComponentCode(x.code, suffix) })),
  ] : [], [selected, suffix, overrides])
  /** 单个资源编码的问题：格式、与官方同名、与本机已有资源同名、与本次其他资源重复 */
  const derivedError = (d: (typeof derived)[number]) => {
    const value = d.to.trim()
    if (!value) return t("proto.agentExtension.form.err.resCodeRequired")
    if (!(d.kind === "skill" ? CODE_RE : APP_CODE_RE).test(value)) return t(d.kind === "skill" ? "proto.agentExtension.form.err.skillCodeFormat" : "proto.agentExtension.form.err.appCodeFormat")
    if (OFFICIAL_CODES.has(value)) return t("proto.agentExtension.form.err.official")
    if (d.kind === "skill" ? (skills.data ?? []).some((s) => s.name === value) : (apps.data ?? []).some((a) => a.appCode === value)) return t("proto.agentExtension.form.err.localExists")
    if (derived.some((o) => o !== d && o.to.trim() === value)) return t("proto.agentExtension.form.err.duplicate")
    return undefined
  }

  const codeError = (() => {
    if (!selected) return undefined
    const value = code.trim()
    if (!value) return t("proto.agentExtension.form.err.codeRequired")
    if (!CODE_RE.test(value)) return t("proto.agentExtension.form.err.codeFormat")
    if (OFFICIAL_CODES.has(value)) return t("proto.agentExtension.form.err.official")
    if ((agents.data ?? []).some((a) => a.id === value)) return t("proto.agentExtension.form.err.codeExists", { code: value })
    return undefined
  })()
  const nameError = name.trim() ? undefined : t("proto.agentExtension.form.err.nameRequired")
  const nameSame = !!selected && name.trim() === selected.name

  const alive = useRef(true)
  const resError = derived.some((d) => derivedError(d))
  const download = async () => {
    setTouched(true)
    if (!selected || codeError || nameError || resError) return
    setView("downloading")
    setProgress(0)
    const total = 2 + derived.length
    for (let i = 1; i <= total; i++) {
      await sleep(320)
      if (!alive.current) return
      setProgress(i)
    }
    const agent = await agentService.downloadStandard({ sourceId: selected.id, projectId, code: code.trim(), name: name.trim(), codes: Object.fromEntries(derived.map((d) => [d.from, d.to.trim()])) })
    await Promise.all(["agents", "skills", "mcp-apps"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
    if (!agent) return
    setResult(agent)
    setView("done")
    props.onDownloaded(agent)
  }

  const projectName = projects.find((x) => x.id === projectId)?.name ?? projectId
  const close = () => { alive.current = false; dialog.close() }

  if (view !== "list" && selected) {
    return (
      <Dialog title={view === "done" ? undefined : t("proto.agentExtension.form.title", { name: selected.name })} closeLabel={t("common.close")} fit className="w-[560px] !rounded-[24px] overflow-hidden" onClose={close}>
        <div className="flex flex-col gap-4 px-5 pb-5 [&_[data-slot=form-input-error]]:!text-[var(--text-on-error-base,#ff293b)] [&_[data-slot=form-input-error]]:!text-[12px]" data-testid={`standard-download-${view}`}>
          {view === "form" && (
            <>
              <ProjectSelect label={t("proto.agentExtension.form.project")} value={projectId} options={projects} onChange={setProjectId} />
              <div className="flex flex-col gap-1">
                <Input label={t("proto.agentExtension.form.name")} required value={name} onChange={setName} error={touched ? nameError : undefined} />
                {!nameError && nameSame && <span className="text-[12px] leading-[18px] text-[#B45309]">{t("proto.agentExtension.form.nameSame")}</span>}
              </div>
              <div className="flex flex-col gap-1">
                <Input label={t("proto.agentExtension.form.code")} required value={code} onChange={(v) => { setCode(v); setTouched(true) }} error={touched ? codeError : undefined} />
                {!(touched && codeError) && <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.agentExtension.form.codeHint", { code: selected.id })}</span>}
              </div>
              {derived.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[14px] font-medium leading-5 text-text-strong">{t("proto.agentExtension.form.resources")}</span>
                    <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.agentExtension.form.resourcesHint")}</span>
                  </div>
                  <div className="rounded-[12px] border border-[var(--border-weak-base)]">
                    {derived.map((d) => {
                      const err = touched ? derivedError(d) : undefined
                      return (
                        <div key={d.key} className="flex flex-col gap-1 border-b border-[var(--border-weak-base)] px-3 py-2 last:border-b-0">
                          <div className="flex items-center gap-2.5">
                            {d.kind === "skill" ? <DynamicSkillIcon name={d.name} size={24} /> : <ComponentIcon />}
                            <span className="w-[104px] shrink-0 truncate text-[13px] text-text-strong">{d.name}</span>
                            <input
                              aria-label={`${d.name} ${t("proto.agentExtension.form.resCode")}`}
                              value={d.to}
                              onChange={(e) => { const v = e.currentTarget.value; setTouched(true); setOverrides((o) => ({ ...o, [d.from]: v })) }}
                              className={cx("h-8 min-w-0 flex-1 rounded-[8px] border bg-[var(--input-base)] px-2 font-mono text-[12px] text-text-strong outline-none focus:border-[var(--border-selected)]", err ? "border-[var(--text-on-error-base,#ff293b)]" : "border-[var(--border-weak-base)]")}
                            />
                          </div>
                          <span className={cx("pl-[138px] text-[11px] leading-4", err ? "text-[var(--text-on-error-base,#ff293b)]" : "text-text-weak")}>{err ?? t("proto.agentExtension.form.officialCode", { code: d.from })}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              {selected.builtinSkills.length > 0 && <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.agentExtension.form.builtinNote", { names: selected.builtinSkills.map((x) => x.name).join("、") })}</span>}
              <div className="flex justify-end gap-3 pt-1">
                <BrandButton variant="auxiliary" size="normal" onClick={() => setView("list")}>{t("proto.agentExtension.form.back")}</BrandButton>
                <BrandButton variant="primary" size="normal" data-testid="standard-download-confirm" disabled={touched && (!!codeError || !!nameError || resError)} onClick={() => void download()}>{t("proto.agentExtension.action.download")}</BrandButton>
              </div>
            </>
          )}
          {view === "downloading" && (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] text-text-base">{t("proto.agentExtension.downloading", { name: name.trim() })}</span>
              {[
                { key: "agent", label: t("proto.agentExtension.step.definition"), to: code.trim() },
                ...derived.map((d) => ({ key: d.key, label: t(d.kind === "skill" ? "proto.agentExtension.step.skill" : "proto.agentExtension.step.component", { name: d.name }), to: d.to.trim() })),
                { key: "write", label: t("proto.agentExtension.step.write"), to: "" },
              ].map((d, i) => (
                <div key={d.key} className="flex items-center gap-2 rounded-[8px] bg-[var(--neutral-50)] px-3 py-2">
                  {i < progress ? <Icon name="circle-check" size="small" className="size-4 shrink-0 text-[var(--success-500)]" /> : i === progress ? <Icon name="loading" size="small" className="size-4 shrink-0 animate-spin text-[var(--primary-500)]" /> : <span className="size-4 shrink-0" />}
                  <span className="truncate text-[13px] text-text-strong">{d.label}</span>
                  <span className="ml-auto truncate font-mono text-[11px] text-text-weak">{d.to}</span>
                </div>
              ))}
            </div>
          )}
          {view === "done" && result && (
            <>
              <div className="flex flex-col items-center gap-2 pt-8 pb-2 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-[var(--success-50)]">
                  <Icon name="circle-check" size="medium" className="size-6 text-[var(--success-500)]" />
                </div>
                <span className="text-[16px] font-medium text-text-strong">{t("proto.agentExtension.done.title")}</span>
                <span className="text-[13px] leading-5 text-text-base">{t("proto.agentExtension.done.desc", { project: projectName, skills: selected.skills.length, components: selected.components.length })}</span>
                <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.agentExtension.done.next")}</span>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <BrandButton variant="auxiliary" size="normal" onClick={close}>{t("proto.agentExtension.done.close")}</BrandButton>
                <BrandButton variant="primary" size="normal" data-testid="standard-download-open" onClick={() => { close(); props.onOpenAgent(result) }}>{t("proto.agentExtension.done.open")}</BrandButton>
              </div>
            </>
          )}
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog title={t("proto.agentExtension.title")} description={t("proto.agentExtension.desc")} closeLabel={t("common.close")} width="min(920px, 94vw)" fit className="!rounded-[24px] overflow-hidden">
      <div className="flex h-[min(480px,66vh)] min-h-[420px] flex-col border-t border-[var(--border-weak-base)]" data-testid="standard-agent-sources-dialog">
        {STANDARD_AGENT_SOURCES.length === 0 ? (
          <div className="flex flex-1 items-center justify-center"><Empty description={t("proto.agentExtension.emptyAll")} /></div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex w-[300px] shrink-0 flex-col border-r border-[var(--border-weak-base)]">
              <div className="shrink-0 px-3 pb-2 pt-3">
                <Search style={{ width: "100%" }} wrapperStyle={{ width: "100%" }} value={query} onChange={setQuery} placeholder={t("proto.agentExtension.search")} />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                {visible.length === 0 ? (
                  <div className="flex h-full items-center justify-center"><Empty description={t("proto.agentExtension.empty")} /></div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {visible.map((source) => {
                      const active = selected?.id === source.id
                      const count = downloadedCount(source)
                      return (
                        <button key={source.id} type="button" data-testid={`standard-agent-source-${source.id}`} aria-pressed={active} onClick={() => setSelectedId(source.id)}
                          className={cx("flex w-full cursor-pointer items-start gap-3 rounded-[14px] border px-3 py-2.5 text-left transition-colors", active ? "border-[#5B5FFF] bg-[rgba(73,93,255,0.06)]" : "border-transparent bg-transparent hover:bg-[var(--surface-base)]")}>
                          <img src={publicUrl(source.avatar)} alt="" className="mt-0.5 size-9 shrink-0 rounded-full" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] font-medium leading-[22px] text-text-strong">{source.name}</span>
                            <span className="mt-0.5 line-clamp-2 text-[12px] leading-[18px] text-text-weak">{source.description}</span>
                            <span className="mt-1 flex items-center gap-1.5 text-[11px] leading-4 text-text-weak">
                              <span className="truncate">{t("proto.agentExtension.meta", { publisher: source.publisher, version: source.version })}</span>
                              {count > 0 && <span className="shrink-0 text-[#495DFF]">· {t("proto.agentExtension.downloaded", { count })}</span>}
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
            {selected ? <SourceDetail source={selected} downloaded={downloadedCount(selected)} onDownload={() => openForm(selected)} /> : <div className="flex-1" />}
          </div>
        )}
      </div>
    </Dialog>
  )
}

function SourceDetail(props: { source: StandardAgentSource; downloaded: number; onDownload: () => void }) {
  const t = useT()
  const { source } = props
  const componentName = (ref?: string) => source.components.find((c) => c.code === ref)?.name
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="standard-agent-source-detail">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3 pt-4">
        <div className="flex items-start gap-3">
          <img src={publicUrl(source.avatar)} alt="" className="size-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="m-0 truncate text-[16px] font-medium leading-6 text-text-strong">{source.name}</h3>
              {props.downloaded > 0 && <CapsuleTag>{t("proto.agentExtension.downloaded", { count: props.downloaded })}</CapsuleTag>}
            </div>
            <div className="mt-0.5 text-[12px] leading-[18px] text-text-weak">{t("proto.agentExtension.meta", { publisher: source.publisher, version: source.version })} · {source.id}</div>
          </div>
        </div>
        <p className="mb-0 mt-3 text-[13px] leading-5 text-text-base">{source.description}</p>
        <dl className="mt-3 grid grid-cols-[84px_1fr] gap-y-1.5 text-[12px] leading-[18px]">
          <dt className="text-text-weak">{t("proto.agentExtension.detail.connector")}</dt><dd className="m-0 text-text-strong">{source.connectorType}</dd>
          <dt className="text-text-weak">{t("proto.agentExtension.detail.updatedAt")}</dt><dd className="m-0 text-text-strong">{source.updatedAt}</dd>
        </dl>
        <div className="mt-4 text-[13px] font-medium leading-5 text-text-strong">{t("proto.agentExtension.detail.contains")}</div>
        <Group title={t("proto.agentExtension.detail.skills")} count={source.skills.length}>
          {source.skills.map((s) => (
            <Row key={s.code} icon={<DynamicSkillIcon name={s.name} size={28} />} name={s.name} code={s.code} desc={componentName(s.componentRef) ? `${s.desc} ${t("proto.agentExtension.detail.usesComponent", { name: componentName(s.componentRef)! })}` : s.desc} />
          ))}
        </Group>
        {source.components.length > 0 && (
          <Group title={t("proto.agentExtension.detail.components")} count={source.components.length}>
            {source.components.map((c) => <Row key={c.code} icon={<ComponentIcon size={28} />} name={c.name} code={c.code} desc={c.desc} />)}
          </Group>
        )}
        {source.knowledge.length > 0 && (
          <Group title={t("proto.agentExtension.detail.knowledge")} count={source.knowledge.length} note={t("proto.agentExtension.detail.knowledgeNote")}>
            {source.knowledge.map((k) => <Row key={k.id} icon={<span className="flex size-7 items-center justify-center rounded-[8px] bg-[var(--surface-base)] text-text-weak"><Icon name="folder-16" size="small" /></span>} name={k.name} desc={k.path} />)}
          </Group>
        )}
        {source.builtinSkills.length > 0 && (
          <Group title={t("proto.agentExtension.detail.builtin")} count={source.builtinSkills.length} note={t("proto.agentExtension.detail.builtinNote")}>
            {source.builtinSkills.map((s) => <Row key={s.code} icon={<DynamicSkillIcon name={s.name} size={28} />} name={s.name} desc={s.desc} muted />)}
          </Group>
        )}
      </div>
      <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-[var(--border-weak-base)] px-5 py-3">
        <span className="min-w-0 flex-1 text-[12px] leading-[18px] text-text-weak">{t("proto.agentExtension.detail.footer")}</span>
        <BrandButton data-testid="standard-agent-download" variant="primary" size="normal" icon="doc-copy" iconSize="xs" onClick={props.onDownload} className="shrink-0">{t("proto.agentExtension.action.download")}</BrandButton>
      </footer>
    </section>
  )
}

function Group(props: { title: string; count: number; note?: string; children: React.ReactNode }) {
  return (
    <div className="mt-2.5">
      <div className="mb-1.5 flex items-center gap-1.5 text-[12px] leading-[18px]">
        <span className="font-medium text-text-secondary">{props.title}</span>
        <span className="tabular-nums text-text-weak">{props.count}</span>
        {props.note && <span className="text-text-weak">· {props.note}</span>}
      </div>
      <div className="space-y-1.5">{props.children}</div>
    </div>
  )
}

function Row(props: { icon: React.ReactNode; name: string; code?: string; desc: string; muted?: boolean }) {
  return (
    <div className={cx("flex items-start gap-2.5 rounded-[12px] border border-[var(--border-weak-base)] px-3 py-2", props.muted && "bg-[var(--surface-base)]")}>
      <span className="mt-0.5 shrink-0">{props.icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-medium leading-5 text-text-strong">{props.name}</span>
          {props.code && <span className="truncate font-mono text-[11px] text-text-weak">{props.code}</span>}
        </div>
        <p className="m-0 mt-0.5 text-[12px] leading-[18px] text-text-weak">{props.desc}</p>
      </div>
    </div>
  )
}

function ComponentIcon(props: { size?: number }) {
  const size = props.size ?? 24
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[8px] bg-[rgba(73,93,255,0.08)] text-[#495DFF]" style={{ width: size, height: size }}>
      <Icon name="cube" size="small" className="size-4" />
    </span>
  )
}

function ProjectSelect(props: { label: string; value: string; options: Array<{ id: string; name: string }>; onChange: (id: string) => void }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [width, setWidth] = useState(0)
  const current = props.options.find((x) => x.id === props.value)?.name ?? props.value
  return (
    <div data-component="form-input">
      <div data-slot="form-input-label-row"><span data-slot="form-input-label">{props.label}</span></div>
      <DropdownMenu placement="bottom" gutter={4} onOpenChange={(open) => { if (open && trigger.current) setWidth(trigger.current.getBoundingClientRect().width + 2) }}>
        <DropdownMenu.Trigger ref={trigger} className="flex h-9 w-full cursor-pointer items-center justify-between rounded-2xl border border-[var(--border-weak-base)] bg-[var(--input-base)] px-3 transition-colors duration-150 hover:border-[var(--border-base)] [&[data-expanded]]:border-[var(--border-selected)]">
          <span className="truncate text-[14px] leading-5 font-normal text-text-strong">{current}</span>
          <Icon name="chevron-down" size="small" className="text-text-weak shrink-0" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="domain-select-menu" style={{ minWidth: width, width }}>
            {props.options.map((p) => (
              <DropdownMenu.Item key={p.id} onSelect={() => props.onChange(p.id)}>
                <DropdownMenu.ItemLabel className="truncate text-text-strong">{p.name}</DropdownMenu.ItemLabel>
                {props.value === p.id && <span data-slot="dropdown-menu-item-indicator"><Icon name="check" size="small" className="text-[var(--neutral-600)]" /></span>}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
    </div>
  )
}
