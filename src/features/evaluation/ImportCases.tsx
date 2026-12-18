import { EvaluationSelect } from "./EvaluationSelect"
import { CaseDetail } from "./CaseDetail"
import { useRef, useState } from "react"
import { Button, Icon } from "@/ui"
import { useT } from "@/i18n"
import { saveCases, useEvaluation, turnsOf, type EvalAttachment } from "@/services/evaluation"
import { saveAttachment, removeEvaluationAttachments } from "@/services/evaluation-attachments"
import type { ImportPreview } from "@/services/evaluation-import"
export function ImportCases({ objectId, close, onImported }: { objectId: string; close: () => void; onImported: () => void }) {
  const t = useT()
  const [mode, setMode] = useState<"append" | "overwrite">("append")
  const [preview, setPreview] = useState<ImportPreview>()
  const [files, setFiles] = useState<File[]>([])
  const [issues, setIssues] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [workbookName, setWorkbookName] = useState("")
  const workbookInput = useRef<HTMLInputElement>(null)
  const attachmentInput = useRef<HTMLInputElement>(null)
  const locked = useRef(false)
  const cleanupPending = useRef<string[]>([])
  const existing = useEvaluation(s => s.cases[objectId]) || []
  const skipped = mode === "append" ? preview?.cases.filter(c => c.businessId && existing.some(e => e.businessId === c.businessId)).length ?? 0 : 0
  const existingIds = new Set(existing.map(item => item.businessId).filter(Boolean))
  const candidates = preview?.cases.filter(item => mode === "overwrite" || !item.businessId || !existingIds.has(item.businessId)) ?? []
  const candidateIds = new Set(candidates.map(item => item.id))
  const requiredNames = [...new Set(preview?.references.filter(ref => candidateIds.has(ref.caseId)).flatMap(ref => ref.names) ?? [])]
  const matches = requiredNames.map(name => ({ name, count: files.filter(file => file.name === name).length }))
  const matchedCount = matches.filter(item => item.count === 1).length
  const attachmentRows = [...new Set([...requiredNames, ...files.map(file => file.name)])].flatMap(name => {
    const selected = files.map((file, index) => ({ file, index })).filter(item => item.file.name === name)
    const state = !requiredNames.includes(name) ? "unreferenced" : selected.length > 1 ? "duplicate" : selected.length ? "matched" : "pending"
    const status = state === "unreferenced" ? t("proto.evalUi.import.statusUnreferenced") : state === "duplicate" ? t("proto.evalUi.import.statusDuplicate", { count: selected.length }) : state === "matched" ? t("proto.evalUi.import.statusMatched") : t("proto.evalUi.import.statusPending")
    return selected.length ? selected.map(({ index }) => ({ name, index, state, status })) : [{ name, index: -1, state, status }]
  })
  const attachmentsReady = matchedCount === requiredNames.length
  const selectImportFile = async (file: File) => {
    if (busy) return
    setPreview(undefined); setIssues([]); setFiles([]); setWorkbookName(file.name)
    setBusy(true)
    try {
      const { openEvaluationImport } = await import("@/services/evaluation-import-package")
      const { parseEvaluationWorkbook } = await import("@/services/evaluation-import")
      const bundle = await openEvaluationImport(file, message => message)
      const parsed = await parseEvaluationWorkbook(await bundle.workbook.arrayBuffer())
      setFiles(await bundle.attachments(parsed.references.map(ref => ref.names).flat()))
      setPreview(parsed)
    } catch (error) {
      setIssues([error instanceof Error ? error.message : t("proto.evalUi.import.readFailed")])
    } finally { setBusy(false) }
  }
  const confirmationFooter = <footer className="eval-import-footer"><div className="eval-import-footer-actions"><Button variant="primary" disabled={busy || !candidates.length} onClick={async () => {
        if (!preview || locked.current) return
        locked.current = true; setBusy(true); setIssues([])
        const before = useEvaluation.getState().cases[objectId]
        const saved: EvalAttachment[] = []
        try {
          if (cleanupPending.current.length) { await removeEvaluationAttachments(cleanupPending.current); cleanupPending.current = [] }
          const { attachmentImportIssues } = await import("@/services/evaluation-import")
          const ids = new Set((before ?? []).map(item => item.businessId).filter(Boolean))
          const items = structuredClone(mode === "overwrite"
            ? preview.cases
            : preview.cases.filter(item => !item.businessId || !ids.has(item.businessId)))
          const importing = new Set(items.map(item => item.id))
          const references = preview.references.filter(ref => importing.has(ref.caseId))
          const errors = attachmentImportIssues({ ...preview, references }, files)
          if (errors.length) { setIssues(errors.map(e => t("proto.evalUi.import.rowError", { row: e.row, field: e.field, message: e.message }))); return }
          for (const name of new Set(references.flatMap(r => r.names))) saved.push(await saveAttachment(files.find(f => f.name === name)!))
          for (const ref of references) {
            const c = items.find(c => c.id === ref.caseId)!
            const attachments = ref.names.map(name => saved.find(f => f.name === name)!)
            if (ref.turnId) c.turns!.find(t => t.id === ref.turnId)!.attachments = attachments
            else c.attachments = [...(c.attachments||[]),...attachments.filter(a=>!c.attachments?.some(x=>x.id===a.id))]
          }
          for(const c of items)for(const t of c.turns||[]) t.attachments=t.attachments.filter(a=>!c.attachments?.some(x=>x.id===a.id))
          const latest = useEvaluation.getState().cases[objectId]
          if (mode === "overwrite" && (latest !== before))
            throw Error(t("proto.evalUi.import.listChanged"))
          const next = mode === "overwrite" ? items : [
            ...(latest ?? []),
            ...items.filter(c => !c.businessId || !latest?.some(e => e.businessId === c.businessId)),
          ]
          if (!saveCases(objectId, next, mode === "overwrite")) throw Error(t("proto.evalUi.import.saveFailed"))
          onImported()
        } catch (e) {
          cleanupPending.current = [...new Set([...cleanupPending.current, ...saved.map(f => f.id)])]
          let cleanupError = ""
          try { await removeEvaluationAttachments(cleanupPending.current); cleanupPending.current = [] }
          catch { cleanupError = t("proto.evalUi.import.cleanupFailed") }
          setIssues([e instanceof Error ? e.message : t("proto.evalUi.import.saveFailedRetry"), cleanupError].filter(Boolean))
        } finally { locked.current = false; setBusy(false) }
      }}>{mode === "overwrite" ? t("proto.evalUi.import.confirmOverwrite") : t("proto.evalUi.import.confirmAppend")}</Button></div></footer>
  return <section className="eval-import" aria-label={t("proto.evalUi.import.title")}><div className="eval-import-scroll">
    <Button variant="ghost" className="eval-return-to-list" disabled={busy} onClick={close}><Icon name="arrow-left" size="small" />{t("proto.evalUi.case.backToList")}</Button>
    <header><h3>{t("proto.evalUi.import.title")}</h3><p className="eval-import-intro">{t("proto.evalUi.import.intro")}</p></header>
    <section className="eval-import-files" aria-label={t("proto.evalUi.import.filesAria")}>
      <div className="eval-import-file-heading"><h4>{t("proto.evalUi.import.files")}</h4>
        <a className="eval-add-action" href={`${import.meta.env.BASE_URL}templates/Build评测-问题集导入模板-v1.0.0.xlsx`} download="Build评测-问题集导入模板-v1.0.0.xlsx"><Icon name="spec-download" size="small" />{t("proto.evalUi.import.downloadTemplate")}</a>
      </div>
      <button type="button" className="eval-import-drop" disabled={busy} aria-describedby="eval-import-formats"
        onClick={() => workbookInput.current?.click()}
        onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = busy ? "none" : "copy" }}
        onDrop={event => {
          event.preventDefault()
          const file = event.dataTransfer.files[0]
          if (!busy && file) void selectImportFile(file)
        }}>
        <Icon name="folder-plus-24" size="medium" />
        <strong>{workbookName ? t("proto.evalUi.import.replaceFile") : t("proto.evalUi.import.dropHint")}</strong>
        <span id="eval-import-formats" className="eval-muted">{t("proto.evalUi.import.formats")}</span>
        {workbookName && <span className="eval-import-filename">{workbookName}</span>}
      </button>
      <p className="eval-import-template-note eval-muted">{t("proto.evalUi.import.templateNote")}</p>
      <input ref={workbookInput} id="eval-import-workbook" className="eval-import-native-input" type="file" accept=".xlsx,.zip" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ""
        if (!file) return
        void selectImportFile(file)
      }} />
      {preview && (requiredNames.length > 0 || files.length > 0) && <section className="eval-import-attachments" aria-labelledby="import-attachments-title">
        <div className="eval-import-file-heading"><h4 id="import-attachments-title">{t("proto.evalUi.import.referencedAttachments")}</h4>
          {!!requiredNames.length && <span role="status">{t("proto.evalUi.import.matched", { matched: matchedCount, total: requiredNames.length })}</span>}
        </div>
        {!requiredNames.length ? <p className="eval-muted">{preview.errors.length ? t("proto.evalUi.import.noReferenceErrors") : t("proto.evalUi.import.noReference")}</p> : <>
          <p className="eval-muted">{t("proto.evalUi.import.matchHint")}</p>
          <ul className="eval-import-match-list" aria-label={t("proto.evalUi.import.matchAria")}>
            {attachmentRows.map(({ name, index, state, status }) => <li key={`${name}-${index}`}>
              <span className="eval-import-filename">{name}</span>
              <span className={state === "pending" || state === "duplicate" ? "eval-import-match-error" : "eval-muted"}>{status}</span>
              {index >= 0 ? <Button variant="ghost" disabled={busy} aria-label={t("proto.evalUi.import.removeAttachment", { name, index: index + 1 })} onClick={() => { setFiles(current => current.filter((_, i) => i !== index)); setIssues([]) }}>{t("proto.evalUi.remove")}</Button> : <span className="eval-import-no-action" aria-hidden="true">—</span>}
            </li>)}
          </ul>
          <Button variant="secondary" disabled={busy} onClick={() => attachmentInput.current?.click()}>{t("proto.evalUi.import.chooseAttachments")}</Button>
          <input ref={attachmentInput} className="eval-import-native-input" type="file" aria-label={t("proto.evalUi.import.chooseAttachmentsAria")} multiple disabled={busy} onChange={e => {
            const added = Array.from(e.target.files || []); e.target.value = ""
            setFiles(current => [...current, ...added]); setIssues([])
          }} />
        </>}
      </section>}
    </section>
    <div className="eval-import-mode">
      <label htmlFor="eval-import-mode">{t("proto.evalUi.import.mode")}</label>
      <EvaluationSelect
        id="eval-import-mode"
        describedBy="eval-import-mode-hint"
        label={t("proto.evalUi.import.mode")}
        value={mode}
        options={[
          { value: "append", label: t("proto.evalUi.import.append") },
          { value: "overwrite", label: t("proto.evalUi.import.overwrite") },
        ]}
        disabled={busy}
        onChange={value => setMode(value === "overwrite" ? "overwrite" : "append")}
      />
      <p id="eval-import-mode-hint" className="eval-muted">
        {mode === "overwrite" ? t("proto.evalUi.import.overwriteHint") : t("proto.evalUi.import.appendHint")}
      </p>
    </div>
    {busy && <p role="status">{t("proto.evalUi.import.processing")}</p>}
    {!!preview?.ignored.length && <section className="eval-import-ignored" aria-label={t("proto.evalUi.import.ignoredAria")}>
      <strong role="status">{t("proto.evalUi.import.ignored", { count: preview.ignored.length })}</strong>
      <p>{t("proto.evalUi.import.ignoredHint")}</p>
      <ul>{preview.ignored.map((item, index) => (
        <li key={index}><bdi>{item.field}</bdi><span>{t("proto.evalUi.import.excelRows", { rows: item.rows.join(", ") })}</span></li>
      ))}</ul>
    </section>}
    {!!preview?.errors.length && <ul className="eval-import-errors eval-error" role="alert">{preview.errors.map((e, i) => <li key={i}>{t("proto.evalUi.import.rowErrorCompact", { row: e.row, field: e.field, message: e.message })}</li>)}</ul>}
    {!!issues.length && <ul className="eval-import-errors eval-error" role="alert">{issues.map((s, i) => <li key={i}>{s}</li>)}</ul>}
    {preview && !preview.errors.length && attachmentsReady && <>
      <section className="eval-import-results">
        <h3>{t("proto.evalUi.import.previewTitle", { count: candidates.length })}</h3>
        <p role="status">{mode === "overwrite" ? t("proto.evalUi.import.previewOverwrite", { count: existing.length }) : t("proto.evalUi.import.previewAppend", { count: skipped })}</p>
        {candidates.map(c => <details className="eval-import-preview" key={c.id}><summary><Icon name="chevron-down-16" size="small"/><strong>{c.name}</strong><span className="eval-muted">{t("proto.evalUi.case.turnCount", { count: turnsOf(c).length })}</span></summary><CaseDetail value={c} embedded /></details>)}
      </section>
      </>}
  </div>{preview && !preview.errors.length && attachmentsReady && confirmationFooter}</section>
}