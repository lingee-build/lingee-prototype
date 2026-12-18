import { useRef, useState } from "react"
import { readMigrationPackage, writeMigrationPackage, type Bundle, type SkillIssue } from "./package"
import { sleep } from "@/mock/latency"
import { pickAvatar } from "@/features/agent-config/form"
import { publicUrl } from "@/lib/public-url"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { tSync, useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { BrandButton, Dialog, Icon, showToast, useDialog } from "@/ui"
import { devStore } from "@/mock/dev-store"
import type { Agent, Skill, McpApp } from "@/mock/fixtures/dev"
import { useSync } from "@/stores/sync"
import { CHECK_ORDER, presetCheckResults } from "@/mock/fixtures/skill-check"
import { useStartFixSessions } from "@/features/dev-page/use-fix-sessions"

const card = "rounded-[12px] border border-[var(--border-weak-base)] p-4"
const button = "cursor-pointer text-[var(--primary-600)] hover:underline"
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** 技能检测接口（原型以 mock 模拟，结果与技能开发页一致）：只返回不通过 / 警告项 */
async function checkSkill(skill: Skill): Promise<SkillIssue[]> {
  await sleep(300 + Math.random() * 300)
  return CHECK_ORDER.flatMap(key => {
    const r = presetCheckResults[skill.id]?.[key]
    if (!r || (r.status !== "fail" && r.status !== "warn")) return []
    return [{ skillId: skill.id, checkId: key, reason: r.reason || tSync("proto.agentMigration.checkFailed"), detail: r.detail, status: r.status, blocking: key === "security" || key === "S1" }]
  })
}

/** 迁移包无法解析时的演示数据：取一个带技能的业务智能体，换新 id 避免误覆盖演示数据 */
function mockBundle(file: File, projectId: string): Bundle {
  const source = devStore.agents.find(a => a.purpose === "business" && a.skills.length) ?? devStore.agents.find(a => a.purpose === "business") ?? devStore.agents[0]
  const name = file.name.replace(/\.zip$/i, "") || source?.name || tSync("proto.agentMigration.demoAgentName")
  const base: Agent = source ? structuredClone(source) : { id: "", projectId, name, desc: "", avatar: "", status: "saved", domain: "", createdAt: new Date().toISOString(), purpose: "business", role: "", skills: [], knowledge: [], changelog: { pending: [], versions: [] } } as Agent
  const bundle = collect({ ...base, knowledge: [] })
  bundle.agent = { ...bundle.agent, id: `mock-${crypto.randomUUID()}`, name, projectId }
  bundle.missing = bundle.missing.filter(m => !m.startsWith(tSync("proto.agentMigration.missing.kbPrefix")))
  return bundle
}

function collect(agent: Agent): Bundle {
  const skills: Skill[] = [], components: McpApp[] = [], missing: string[] = []
  for (const ref of agent.skills) {
    if (ref.builtin) { missing.push(tSync("proto.agentMigration.missing.builtinSkill", { name: ref.name })); continue }
    const skill = devStore.skills.find(s => s.id === ref.id || s.name === ref.skillName)
    if (!skill) { missing.push(tSync("proto.agentMigration.missing.skill", { name: ref.name })); continue }
    if (!skills.some(s => s.id === skill.id)) skills.push(skill)
    if (skill.componentRef) {
      const app = devStore.mcpApps.find(a => a.appCode === skill.componentRef)
      if (app && !components.some(a => a.appCode === app.appCode)) components.push(app)
      else if (!app) missing.push(tSync("proto.agentMigration.missing.skillComponent", { skill: skill.displayName, component: skill.componentRef }))
    }
  }
  agent.knowledge.forEach(k => missing.push(tSync("proto.agentMigration.missing.kb", { name: k.name })))
  return { agent: structuredClone(agent), skills: structuredClone(skills), components: structuredClone(components), missing }
}

async function download(bundle: Bundle) {
  const blob = await writeMigrationPackage(bundle)
  const url = URL.createObjectURL(blob), a = document.createElement("a")
  a.href = url; a.download = tSync("proto.agentMigration.packageFileName", { name: bundle.agent.name }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Contents({ bundle }: { bundle: Bundle }) {
  const t = useT()
  const sep = t("proto.session.listSeparator")
  return <div className="flex flex-col gap-3 text-[14px]">
    <div className={card}><div className="font-medium">{t("proto.agentMigration.contents.agent")}</div><div className="mt-2 text-text-weak">{bundle.agent.name}</div></div>
    <div className={card}><div className="font-medium">{t("proto.agentMigration.contents.skills", { count: bundle.skills.length })}</div><div className="mt-2 text-text-weak">{bundle.skills.map(s => s.displayName).join(sep) || t("proto.agentMigration.contents.none")}</div></div>
    <div className={card}><div className="font-medium">{t("proto.agentMigration.contents.components", { count: bundle.components.length })}</div><div className="mt-2 text-text-weak">{bundle.components.map(c => t(`proto.agentMigration.contents.packageKind.${c.packageKind === "dist" ? "dist" : c.packageKind === "source" ? "source" : "missing"}`, { name: c.appName })).join(sep) || t("proto.agentMigration.contents.none")}</div></div>
    {!!bundle.missing.length && <div className="rounded-[12px] bg-[#fff8e8] p-4 text-[#946200]"><div className="font-medium">{t("proto.agentMigration.contents.missing", { count: bundle.missing.length })}</div><ul className="mt-2 list-disc pl-5">{bundle.missing.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
  </div>
}

export function AgentMigrationExportDialog({ agent }: { agent: Agent }) {
  const t = useT()
  const dialog = useDialog(), [bundle] = useState(() => collect(agent)), [busy, setBusy] = useState(false)
  const unresolved = bundle.missing.some(x => x.includes(tSync("proto.agentMigration.missing.unresolvedSuffix")))
  return <Dialog title={t("proto.agentMigration.exportTitle")} fit className="w-[640px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
    <div className="max-h-[65vh] overflow-auto px-6 pb-4"><p className="mb-4 text-[14px] text-text-weak">{t("proto.agentMigration.exportDesc")}</p><Contents bundle={bundle} />{unresolved && <p className="mt-3 text-[13px] text-[#946200]">{t("proto.agentMigration.exportIncompleteHint")}</p>}</div>
    <div className="flex justify-end gap-3 px-6 pb-6"><BrandButton variant="secondary" size="normal" onClick={dialog.close}>{t("proto.agentMigration.cancel")}</BrandButton><BrandButton variant="primary" size="normal" disabled={busy} onClick={() => { setBusy(true); void download(bundle).then(dialog.close).finally(() => setBusy(false)) }}>{t(unresolved ? "proto.agentMigration.exportIncomplete" : "proto.agentMigration.export")}</BrandButton></div>
  </Dialog>
}

export function AgentMigrationImportDialog({ onDone }: { onDone: () => void }) {
  const dialog = useDialog(), projects = useSync(s => s.projects), input = useRef<HTMLInputElement>(null)
  const startFixSessions = useStartFixSessions()
  const [demo, setDemo] = useState<"actual" | "pass" | "fail">("actual")
  const [checking, setChecking] = useState<{ done: number; total: number }>()
  const [projectId, setProjectId] = useState(projects[0]?.id ?? ""), [file, setFile] = useState<File>(), [bundle, setBundle] = useState<Bundle>(), [error, setError] = useState(""), [step, setStep] = useState<"pick" | "preview" | "result">("pick"), [choices, setChoices] = useState<Record<string, string>>({}), [resultName, setResultName] = useState("")
  const inspect = async () => {
    if (!file) return
    try {
      // 原型演示：包解析失败也不拦截，改用 mock 数据展示预检与导入结果
      const data = await readMigrationPackage(file, projectId).catch(e => { console.warn("[迁移包] 解析失败，使用 mock 数据", e); return mockBundle(file, projectId) })
      setBundle(data); setError(""); setChoices({}); setStep("preview")
      setChecking({ done: 0, total: data.skills.length })
      const issues = [...(data.issues ?? [])]
      for (const [i, skill] of data.skills.entries()) {
        const results = await checkSkill(skill)
        results.forEach(r => { if (!issues.some(x => x.skillId === skill.id && x.checkId === r.checkId && x.reason === r.reason)) issues.push(r) })
        setChecking({ done: i + 1, total: data.skills.length })
      }
      setBundle({ ...data, issues }); setChecking(undefined)
    } catch (e) { setChecking(undefined); setError(e instanceof Error ? e.message : t("proto.agentMigration.readFailed")) }
  }
  const agentConflict = bundle && devStore.agents.some(a => a.id === bundle.agent.id)
  const skillConflicts = bundle?.skills.filter(s => devStore.skills.some(x => x.projectId === projectId && (x.id === s.id || x.name === s.name))) ?? []
  const componentConflicts = bundle?.components.filter(c => devStore.mcpApps.some(x => x.projectId === projectId && x.appCode === c.appCode)) ?? []
  const missingSkills = bundle?.agent.skills.filter(ref => !bundle.skills.some(s => s.name === ref.skillName || s.id === ref.id) && !devStore.skills.some(s => (ref.source === "marketplace" ? s.enterpriseStatus === "published" : s.projectId === projectId) && (s.id === ref.id || s.name === ref.skillName))) ?? []
  const issues = bundle?.issues ?? []
  const blocking = issues.some(i => i.blocking)
  const needsConfirmation = skillConflicts.length > 0 || componentConflicts.length > 0 || missingSkills.length > 0 || (bundle?.missing.length ?? 0) > 0
  const unresolved = needsConfirmation && !choices.confirmed
  const commit = (repair = false) => {
    if (!bundle) return
    const skills = bundle.skills.map(s => {
      const existing = devStore.skills.find(x => x.projectId === projectId && (x.id === s.id || x.name === s.name))
      if (existing) {
        const replacement = { ...s, id: existing.id, projectId, enterpriseStatus: "saved" as const, personalInstalled: false, everPublished: false }
        devStore.skills = devStore.skills.map(x => x === existing ? replacement : x)
        return replacement
      }
      const added = { ...s, projectId, enterpriseStatus: "saved" as const, personalInstalled: false, everPublished: false }
      devStore.skills.push(added); return added
    })
    bundle.components.forEach(c => { devStore.mcpApps = devStore.mcpApps.filter(x => !(x.projectId === projectId && x.appCode === c.appCode)); devStore.mcpApps.push({ ...c, projectId, mcpStatus: "", buildStatus: null, tested: false, artifacts: [] }) })
    const id = bundle.agent.id, name = bundle.agent.name
    devStore.agents = devStore.agents.filter(a => a.id !== id)
    const agent: Agent = { ...bundle.agent, avatar: bundle.agent.avatar || pickAvatar(bundle.agent.id), id, name, projectId, purpose: "business", status: "saved", backendStatus: undefined, isChanged: false, rejectionRemark: undefined, createdAt: new Date().toISOString(), knowledge: [], skills: bundle.agent.skills.map(ref => { const source = bundle.skills.find(s => s.id === ref.id || s.name === ref.skillName); const target = source && skills.find(s => s.id === source.id || s.name === source.name); return target ? { ...ref, id: target.id, name: target.displayName, skillName: target.name, source: "local" } : ref }), changelog: { pending: [], versions: [] } }
    devStore.agents.unshift(agent); setResultName(name); setStep("result"); onDone()
    if (repair && issues.length) {
      const entries = skills.flatMap(skill => {
        const original = bundle.skills.find(s => s.name === skill.name)
        const items = issues.filter(issue => issue.skillId === original?.id && !issue.blocking).map(issue => ({ checkId: issue.checkId, reason: issue.reason, detail: issue.detail, status: issue.status }))
        return items.length ? [{ skill, items }] : []
      })
      if (entries.length) { dialog.close(); void startFixSessions(entries) }
    }
  }
  const projectName = projects.find(p => p.id === projectId)?.name
  const t = useT()
  const [over, setOver] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const take = (f?: File) => { if (!f) return; setFile(f); setError("") }
  const avatar = bundle ? publicUrl(bundle.agent.avatar || pickAvatar(bundle.agent.id)) : ""

  // 演示切换（右键预检区域循环切换）：实际结果 → 全部通过 → 有问题；仅影响展示
  const DEMO_LABEL = { actual: "proto.agentMigration.demo.actual", pass: "proto.agentMigration.demo.pass", fail: "proto.agentMigration.demo.fail" } as const
  const cycleDemo = (e: React.MouseEvent) => {
    e.preventDefault()
    const next = demo === "actual" ? "pass" : demo === "pass" ? "fail" : "actual"
    setDemo(next); setChoices({}); showToast({ variant: "default", title: t("proto.agentMigration.styleToast", { style: t(DEMO_LABEL[next]) }) })
  }
  const names = bundle?.skills.map(s => s.displayName) ?? []
  const demoGroups: IssueGroup[] = [
    { id: "d1", name: names[0] ?? "采购订单查询", items: [
      { skillId: "d1", checkId: "yaml", reason: t("proto.agentMigration.demo.issue.descMissing"), status: "warn" },
      { skillId: "d1", checkId: "body", reason: t("proto.agentMigration.demo.issue.noExample"), status: "warn" },
      { skillId: "d1", checkId: "security", reason: t("proto.agentMigration.demo.issue.injection"), status: "fail", blocking: true },
    ] },
    { id: "d2", name: names[1] ?? "供应商风险分析", items: [
      { skillId: "d2", checkId: "script", reason: t("proto.agentMigration.demo.issue.noDeps"), status: "warn" },
    ] },
  ]
  type Dep = { level: Level; title: string; desc?: string }
  const actualDeps: Dep[] = bundle ? [
    ...(agentConflict ? [{ level: "warn" as const, title: t("proto.agentMigration.dep.agentExists"), desc: t("proto.agentMigration.dep.agentExistsDesc") }] : []),
    ...skillConflicts.map(s => ({ level: "warn" as const, title: t("proto.agentMigration.dep.skillExists", { name: s.displayName }), desc: t("proto.agentMigration.dep.skillExistsDesc") })),
    ...componentConflicts.map(c => ({ level: "warn" as const, title: t("proto.agentMigration.dep.componentExists", { name: c.appName }), desc: t("proto.agentMigration.dep.componentExistsDesc") })),
    ...missingSkills.map(ref => ({ level: "warn" as const, title: t(ref.source === "marketplace" ? "proto.agentMigration.dep.cloudSkillMissing" : "proto.agentMigration.dep.projectSkillMissing", { name: ref.name }), desc: t("proto.agentMigration.dep.skillMissingDesc") })),
    ...bundle.missing.map(m => ({ level: "warn" as const, title: m })),
  ] : []
  const demoDeps: Dep[] = [
    { level: "warn", title: t("proto.agentMigration.dep.agentExists"), desc: t("proto.agentMigration.dep.agentExistsDesc") },
    { level: "warn", title: t("proto.agentMigration.dep.skillExists", { name: names[0] ?? "采购订单查询" }), desc: t("proto.agentMigration.dep.skillExistsDesc") },
    { level: "warn", title: t("proto.agentMigration.dep.cloudSkillMissing", { name: "客户信用查询" }), desc: t("proto.agentMigration.dep.skillMissingDesc") },
  ]
  const actualGroups: IssueGroup[] = bundle ? bundle.skills.map(s => ({ id: s.id, name: s.displayName, items: issues.filter(i => i.skillId === s.id) })).filter(g => g.items.length) : []
  const groups = demo === "pass" ? [] : demo === "fail" ? demoGroups : actualGroups
  const deps = demo === "pass" ? [] : demo === "fail" ? demoDeps : actualDeps
  const isBlocked = groups.some(g => g.items.some(i => i.blocking))
  const canFix = groups.some(g => g.items.some(i => !i.blocking))
  const disabled = !!checking || isBlocked
  const skillCount = bundle?.skills.length || (demo === "actual" ? 0 : 3)

  return <Dialog title={t(step === "pick" ? "proto.agentMigration.importTitle" : step === "preview" ? "proto.agentMigration.previewTitle" : "proto.agentMigration.resultTitle")} fit className="w-[640px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
    <div className="flex max-h-[68vh] flex-col gap-5 overflow-auto px-6 pb-2 text-[14px]">
      {step === "pick" && <>
        <label className="flex flex-col gap-2"><span className="text-[14px] font-medium text-text-strong">{t("proto.agentMigration.importToProject")}</span>
          <select className="h-9 w-full cursor-pointer rounded-[8px] border border-[var(--border-weak-base)] bg-transparent px-3 text-[14px] focus:border-[var(--primary-500)] focus:outline-none" value={projectId} onChange={e => setProjectId(e.target.value)}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <div
          className={cx("flex h-[180px] flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed transition-colors", over ? "border-[var(--primary-500)] bg-[rgba(73,93,255,0.04)]" : "border-[var(--border-weak-base)]")}
          onDragOver={e => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files[0]) }}
        >
          <input ref={input} type="file" accept=".zip,application/zip" className="hidden" onChange={e => { take(e.currentTarget.files?.[0]); e.currentTarget.value = "" }} />
          <Icon name="folder-plus-24" size="medium" className="text-text-weak" />
          {file
            ? <span className="flex items-center gap-2 text-[14px] text-text-strong">{file.name}<button type="button" aria-label={t("proto.agentMigration.removeFile")} onClick={() => setFile(undefined)} className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] border-none bg-transparent hover:bg-[var(--neutral-50)]"><Icon name="close-small" size="small" /></button></span>
            : <span className="text-[14px] text-text-strong">{t("proto.agentMigration.dropHint")} <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-[14px] text-[var(--primary-500)] hover:underline" onClick={() => input.current?.click()}>{t("proto.agentMigration.chooseFile")}</button></span>}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[16px] font-medium text-text-strong">{t("proto.agentMigration.requirements")}</span>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-weak">
            <li>{t("proto.agentMigration.requirement.oneAgent")}</li>
            <li>{t("proto.agentMigration.requirement.bundle")}</li>
          </ul>
        </div>
        {error && <p role="alert" className="m-0 text-[13px] text-[#dc2626]">{error}</p>}
      </>}

      {step === "preview" && bundle && <div className="flex flex-col gap-5" onContextMenu={cycleDemo}>
        <div className="flex items-center gap-3 rounded-[12px] border border-[var(--border-weak-base)] px-4 py-3">
          <img src={avatar} alt="" className="h-10 w-10 shrink-0" />
          <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-medium text-text-strong">{bundle.agent.name}</div><div className="mt-0.5 truncate text-[12px] text-text-weak">{t("proto.agentMigration.previewSummary", { project: projectName ?? "", skills: bundle.skills.length, components: bundle.components.length })}</div></div>
        </div>

        {deps.length > 0 && <div className="flex flex-col gap-2">
          <Heading title={t("proto.agentMigration.depHeader")} level={deps.some(d => d.level === "block") ? "block" : "warn"} text={t("proto.agentMigration.depHeaderCount", { count: deps.length })} />
          <div className="overflow-hidden rounded-[12px] border border-[var(--border-weak-base)]">
            {deps.map((d, i) => <div key={i} className="flex items-start gap-2 border-b border-[var(--border-weak-base)] px-3.5 py-2.5 last:border-b-0"><LevelIcon level={d.level} /><div className="min-w-0 flex-1"><div className="text-[13px] text-text-strong">{d.title}</div>{d.desc && <div className="mt-0.5 text-[12px] text-text-weak">{d.desc}</div>}</div></div>)}
          </div>
        </div>}

        <div className="flex flex-col gap-2">
          {checking
            ? <>
              <div className="flex items-center justify-between text-[13px]"><span className="flex items-center gap-2 font-medium text-text-strong"><Icon name="loading" size="small" className="size-3.5 animate-spin text-[#495DFF]" />{t("proto.agentMigration.checking")}</span><span className="text-text-weak">{checking.done}/{checking.total}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--neutral-100)]"><div className="h-full rounded-full bg-[#495DFF] transition-all" style={{ width: `${checking.total ? (checking.done / checking.total) * 100 : 100}%` }} /></div>
            </>
            : groups.length
              ? <>
                <Heading title={t("proto.agentMigration.checkHeader")} level={isBlocked ? "block" : "warn"} text={t("proto.agentMigration.checkHeaderCount", { count: groups.length })} />
                <div className="overflow-hidden rounded-[12px] border border-[var(--border-weak-base)]">
                  {groups.map(g => {
                    const gBlock = g.items.some(i => i.blocking)
                    return <div key={g.id} className="border-b border-[var(--border-weak-base)] last:border-b-0">
                      <div className="flex cursor-pointer select-none items-center gap-2 bg-[color-mix(in_srgb,var(--primary-600)_6%,transparent)] px-3.5 py-2" onClick={() => setCollapsed(c => ({ ...c, [g.id]: !c[g.id] }))}>
                        <Icon name="chevron-right" size="small" className="size-3 shrink-0 text-text-weak transition-transform" style={{ transform: collapsed[g.id] ? "rotate(0deg)" : "rotate(90deg)" }} />
                        <DynamicSkillIcon name={g.name} size={22} />
                        <span className="truncate text-[13px] font-semibold text-text-strong">{g.name}</span>
                        <span className={cx("ml-auto shrink-0 text-[12px]", gBlock ? "text-[#dc2626]" : "text-[#d97706]")}>{collapsed[g.id] ? t("proto.agentMigration.itemsCount", { count: g.items.length }) : ""}{gBlock ? t("proto.agentMigration.blocksImport") : t("proto.agentMigration.hasWarning")}</span>
                      </div>
                      {!collapsed[g.id] && <div className="flex flex-col gap-1.5 px-3.5 py-2.5">
                        {g.items.map((i, k) => {
                          const lv: Level = i.blocking ? "block" : "warn"
                          return <div key={k} className="flex items-start gap-2">
                            <LevelIcon level={lv} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 text-[13px] text-text-strong">{t(`kcode.skillDev.batch.dialog.chk.${i.checkId}`)}<span className={cx("rounded-[4px] px-1.5 text-[11px] leading-[18px]", lv === "block" ? "bg-[#fef2f2] text-[#dc2626]" : "bg-[#fffbeb] text-[#d97706]")}>{t(lv === "block" ? "proto.agentMigration.badge.block" : "proto.agentMigration.badge.warn")}</span></div>
                              <div className={cx("mt-0.5 text-[12px]", lv === "block" ? "text-[#dc2626]" : "text-[#b45309]")}>{i.reason}</div>
                            </div>
                          </div>
                        })}
                        <div className="mt-0.5 text-[12px] text-text-weak">{t(gBlock ? "proto.agentMigration.fixInSource" : "proto.agentMigration.fixAfterImport")}</div>
                      </div>}
                    </div>
                  })}
                </div>
              </>
              : <div className="flex items-center gap-2 rounded-[12px] border border-[var(--border-weak-base)] px-3.5 py-3 text-[13px] text-text-strong"><span className="flex size-[18px] shrink-0 items-center justify-center rounded-full bg-[#16a34a]"><svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5.2l2 2 4-4.4" /></svg></span>{skillCount ? t("proto.agentMigration.allPassed", { count: skillCount }) : t("proto.agentMigration.noSkillToCheck")}</div>}
        </div>

      </div>}

      {step === "result" && bundle && <div className="flex flex-col items-center gap-3 py-6 text-center">
        <img src={avatar} alt="" className="h-14 w-14" />
        <p className="m-0 text-[16px] font-medium text-text-strong">{t("proto.agentMigration.resultHeading", { name: resultName })}</p>
        <p className="m-0 text-[13px] text-text-weak">{t("proto.agentMigration.resultNext")}</p>
      </div>}
    </div>
    <div className="flex justify-end gap-3 px-6 pb-6 pt-4">{step === "pick"
      ? <><BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("proto.agentMigration.cancel")}</BrandButton><BrandButton variant="primary" size="normal" disabled={!file || !projectId} onClick={() => void inspect()}>{t("proto.agentMigration.startPreview")}</BrandButton></>
      : step === "preview"
        ? <><BrandButton variant="auxiliary" size="normal" onClick={() => { setStep("pick"); setDemo("actual") }}>{t("proto.agentMigration.prev")}</BrandButton>{!checking && canFix && !isBlocked && <BrandButton variant="secondary" size="normal" disabled={disabled} onClick={() => commit(true)}>{t("proto.agentMigration.importAndFix")}</BrandButton>}<BrandButton variant="primary" size="normal" disabled={disabled} onClick={() => commit(false)}>{t("proto.agentMigration.confirmImport")}</BrandButton></>
        : <BrandButton variant="primary" size="normal" onClick={dialog.close}>{t("proto.agentMigration.done")}</BrandButton>}</div>
  </Dialog>
}

type Level = "warn" | "block"
type IssueGroup = { id: string; name: string; items: SkillIssue[] }

/** 警告 / 阻塞图标：有色实心底 + 白色图标 */
function LevelIcon({ level }: { level: Level }) {
  return <span className={cx("mt-[1px] flex size-[18px] shrink-0 items-center justify-center rounded-full", level === "block" ? "bg-[#dc2626]" : "bg-[#f59e0b]")}>
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round">{level === "block" ? <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" /> : <><path d="M5 1.8v4" /><circle cx="5" cy="8.2" r=".5" fill="#fff" /></>}</svg>
  </span>
}

function Heading({ title, level, text }: { title: string; level: Level; text: string }) {
  return <div className="flex items-center gap-2"><span className="text-[14px] font-medium text-text-strong">{title}</span><span className={cx("rounded-[4px] px-1.5 text-[12px] leading-[20px]", level === "block" ? "bg-[#fef2f2] text-[#dc2626]" : "bg-[#fffbeb] text-[#d97706]")}>{text}</span></div>
}
