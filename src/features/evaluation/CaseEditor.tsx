import { AttachmentRow } from "./AttachmentRow"
import { createPortal, flushSync } from "react-dom"
import { TurnCard } from "./TurnCard"
import { saveAttachment, downloadAttachment } from "@/services/evaluation-attachments"
import { useCallback, useEffect, useId, useRef, useState, useLayoutEffect, type TextareaHTMLAttributes } from "react"
import { Button, BrandButton, Icon, Tooltip, ConfirmDialog, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { caseValidation, checkKind, checkValidation, checkDescription, checksOf, turnsOf, type EvalCheck, type EvalCase, type EvalTurn, type EvalAttachment } from "@/services/evaluation"

function useDeleteConfirmation() {
  const dialog = useDialog()
  const t = useT()
  return (title: string, description: string, onConfirm: () => void, hasContent = true) => {
    if (!hasContent) { onConfirm(); return }
    dialog.show(() => <ConfirmDialog variant="danger" title={title} description={description} cancelText={t("proto.eval.cancel")} confirmText={t("proto.eval.delete")} onConfirm={onConfirm} />)
  }
}

export function AttachmentInput({ files, onChange, label, tip, children, onUploadingChange }: { onUploadingChange?: (uploading: boolean) => void; children?: React.ReactNode; files: EvalAttachment[]; onChange: (files: EvalAttachment[]) => void; label: string; tip?: string }) {
  const t = useT()
  const [error, setError] = useState("")
  const [uploading, setUploading] = useState(false)
  /** label 仍用固定值做逻辑判断，显示时再翻译。 */
  const labelText = label === "附件" ? t("proto.evalUi.attachment.title") : label === "会话附件" ? t("proto.evalUi.attachment.session") : label === "本轮附件" ? t("proto.evalUi.attachment.turn") : label
  return <div className={`eval-attachments${label === "附件" ? " eval-attachments-inline" : ""}`}><div className="eval-field-heading"><span className="eval-field-label">{children ? t("proto.eval.input") : labelText}</span>{tip && (label === "会话附件" || label === "本轮附件") && <Tooltip value={tip}><button type="button" className="eval-field-help" aria-label={tip}><Icon name="help" size="small" /></button></Tooltip>}</div><label className="eval-upload-trigger eval-add-action">{!uploading && <Icon name="plus-small" size="small" />}<span>{uploading ? t("proto.evalUi.attachment.uploading") : t("proto.evalUi.attachment.add")}</span><input aria-label={labelText} className="eval-file-input" type="file" multiple disabled={uploading} onChange={async e => {
    const chosen = Array.from(e.target.files || []); e.target.value = ""
    setUploading(true)
    onUploadingChange?.(true)
    try {
      const next = await Promise.all(chosen.map(saveAttachment))
      onChange([...files, ...next]); setError("")
    } catch { setError(t("proto.evalUi.attachment.saveFailed")) } finally { setUploading(false); onUploadingChange?.(false) }
  }} /></label>{children && <div className="eval-input-content">{children}</div>}{uploading && <p role="status">{t("proto.evalUi.attachment.uploading")}</p>}{error && <p role="alert">{error}</p>}{files.map(f => <AttachmentRow key={f.id} file={f} download={() => { void downloadAttachment(f).catch(() => setError(t("proto.evalUi.attachment.unreadableRewrite"))) }} remove={() => onChange(files.filter(x => x.id !== f.id))} />)}</div>
}
function StandardInput(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const resize = () => {
      if (!el.clientWidth) return
      el.style.height = "auto"
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
    }
    resize()
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (width !== el.clientWidth) { width = el.clientWidth; resize() }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [props.value])
  return <textarea {...props} ref={ref} rows={props.rows ?? 1} />
}
function simplifyCheck(check: EvalCheck): EvalCheck {
  return { ...check, kind: checkKind(check), text: !check.kind || check.kind === "natural" ? checkDescription(check) : check.text, condition: undefined, reference: undefined, files: [] }
}
function ExpectedAnswer({ label, checks, onChange }: {
  label: string
  checks: EvalCheck[]
  onChange: (value: EvalCheck[]) => void
}) {
  checks = checks.map(simplifyCheck)
  const t = useT()
  const natural = checks.filter(check => !check.kind || check.kind === "natural")
  const legacy = checks.filter(check => check.kind && check.kind !== "natural")
  const answer = natural.map(check => check.text).filter(text => text.trim()).join("\n")
  return <section className="eval-check-editor" aria-label={label}>
    <h3 className="eval-section-title">{label}</h3>
    <p className="eval-muted">{t("proto.evalUi.expected.hint")}</p>
    <div className="eval-standard-field" data-kind="natural">
      <StandardInput rows={3} aria-label={label} value={answer} onChange={event => {
        const text = event.target.value
        onChange(text.trim() ? [{ id: natural[0]?.id ?? crypto.randomUUID(), kind: "natural", text, required: true, files: [] }, ...legacy] : legacy)
      }} />
    </div>
    {legacy.map(check => <p key={check.id} className="eval-muted">{checkDescription(check)}</p>)}
  </section>
}
export function CaseEditor({ draft, update, save, cancel, editing }: { draft: EvalCase; update: (c: EvalCase) => void; save: (c: EvalCase) => void; cancel: () => void; editing: boolean }) {
  const t = useT()
  const confirmDelete = useDeleteConfirmation()
  const prefix = useId()
  const [uploadingCount, setUploadingCount] = useState(0)
  const onUploadingChange = useCallback((uploading: boolean) => {
    setUploadingCount(count => count + (uploading ? 1 : -1))
  }, [])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const fieldProps = (key: string, label: string, message: string) => ({
    id: `${prefix}-${key}`, name: key, autoComplete: "off", "aria-label": label, "data-required-message": message,
    "aria-invalid": !!errors[`${prefix}-${key}`],
    "aria-describedby": errors[`${prefix}-${key}`] ? `${prefix}-${key}-error` : undefined,
  })
  const fieldError = (key: string) => errors[`${prefix}-${key}`] ? <span className="eval-field-error" id={`${prefix}-${key}-error`} role="alert">{errors[`${prefix}-${key}`]}</span> : null
  const formRef = useRef<HTMLFormElement>(null)
  const currentDraft = useRef(draft)
  currentDraft.current = draft
  const turns = turnsOf(draft).map((t, i, list) => ({ ...t, checks: [...checksOf(t, i && t.inherit ? list[0].expected : undefined), ...(list.length === 1 ? draft.checks || [] : [])].map(simplifyCheck) }))
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => Object.fromEntries(turns.map((t, i) => [t.id, i === 0])))
  const pointerStart = useRef<{id:number;index:number;x:number;y:number;width:number} | undefined>(undefined)
  const [drag,setDrag] = useState<{index:number;target?:number;x:number;y:number;width:number}>()
  const dragRef = useRef(drag);dragRef.current=drag
  function finishDrag(cancelled = false) {
    const active=dragRef.current
    if (!cancelled && active && active.target !== undefined && active.index !== active.target) {
      const items=[...turnsOf(currentDraft.current)]
      const [item]=items.splice(active.index,1);items.splice(active.target,0,item)
      items[0]={...items[0],inherit:false};update({...currentDraft.current,turns:items})
    }
    const start=pointerStart.current
    pointerStart.current=undefined;dragRef.current=undefined;setDrag(undefined)
    if (start && formRef.current?.hasPointerCapture(start.id)) formRef.current.releasePointerCapture(start.id)
  }
  const allExpanded = turns.every(t => expanded[t.id] ?? true)
  const hasTurnErrors = (turn: typeof turns[number]) => [
    `${turn.id}-input`, ...turn.checks.map(c => c.id),
    ...turn.rules.flatMap(r => [`${r.id}-match`, ...r.responses.flatMap((answer, n) => (Array.isArray(answer) ? answer : [answer]).map((_, k) => `${r.id}-response-${n}-${k}`))]),
  ].some(key => !!errors[`${prefix}-${key}`])
  const setTurn = (index: number, patch: Partial<EvalTurn>) => update({ ...currentDraft.current, turns: turnsOf(currentDraft.current).map((t, i) => i === index ? { ...t, ...patch } : t) })
  function move(index: number, delta: number) {
    const next = [...turns]; [next[index], next[index + delta]] = [next[index + delta], next[index]]
    next[0] = { ...next[0], inherit: false }; update({ ...draft, turns: next })
  }
  function targetTurn(event: PointerEvent, from: number) {
    const form=formRef.current
    const target=form?.ownerDocument.elementFromPoint(event.clientX,event.clientY)
    if (!form || !target || !form.contains(target)) return
    const card=target.closest<HTMLElement>('[data-turn-index]')
    if (card) return Number(card.dataset.turnIndex)
    const cards=[...form.querySelectorAll<HTMLElement>('[data-turn-index]')]
    for (const [index,next] of cards.entries()) {
      const previous=cards[index-1]
      if (previous && event.clientY>=previous.getBoundingClientRect().bottom && event.clientY<=next.getBoundingClientRect().top) return from<index ? index-1 : index
    }
  }
  const dragHandlers=useRef({move:(_event:PointerEvent)=>{},release:(_event:PointerEvent)=>{},cancel:()=>{}})
  dragHandlers.current={
    move(event) {
      const start=pointerStart.current
      if (!start || start.id!==event.pointerId || !dragRef.current && Math.hypot(event.clientX-start.x,event.clientY-start.y)<5) return
      event.preventDefault()
      const width=Math.min(start.width,window.innerWidth-16)
      const next={index:start.index,target:targetTurn(event,start.index),x:Math.max(8,Math.min(event.clientX-20,window.innerWidth-width-8)),y:Math.max(22,Math.min(event.clientY,window.innerHeight-22)),width}
      dragRef.current=next;setDrag(next)
    },
    release(event) {
      if (pointerStart.current?.id!==event.pointerId) return
      if (dragRef.current) dragRef.current={...dragRef.current,target:targetTurn(event,dragRef.current.index)}
      finishDrag()
    },
    cancel(){finishDrag(true)},
  }
  useEffect(()=>{
    const move=(event:PointerEvent)=>dragHandlers.current.move(event)
    const release=(event:PointerEvent)=>dragHandlers.current.release(event)
    const cancel=(event:PointerEvent)=>{if(pointerStart.current?.id===event.pointerId)dragHandlers.current.cancel()}
    const blur=()=>dragHandlers.current.cancel()
    const key=(event:KeyboardEvent)=>{if(pointerStart.current && event.key==='Escape'){event.preventDefault();event.stopPropagation();dragHandlers.current.cancel()}}
    window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',release,true);window.addEventListener('pointercancel',cancel,true);window.addEventListener('keydown',key,true);window.addEventListener('blur',blur)
    return ()=>{window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',release,true);window.removeEventListener('pointercancel',cancel,true);window.removeEventListener('keydown',key,true);window.removeEventListener('blur',blur)}
  },[])
  return <form ref={formRef} className="eval-form" noValidate data-reordering={drag ? "" : undefined} onLostPointerCapture={()=>finishDrag(true)} onSubmit={e => {
    e.preventDefault()
    if (uploadingCount > 0 || e.currentTarget.querySelector('input[type="file"]:disabled')) return
    const fields = Array.from(e.currentTarget.querySelectorAll('textarea[required], input[required], input[data-check-field]')) as (HTMLInputElement | HTMLTextAreaElement)[]
    const nextErrors: Record<string, string> = {}
    let firstInvalid: HTMLInputElement | HTMLTextAreaElement | undefined
    const configuredChecks = [...(draft.checks || []), ...turns.flatMap(t => t.checks)]
    for (const f of fields) {
      const check = configuredChecks.find(c => `${prefix}-${c.id}` === f.id)
      f.setCustomValidity(check ? checkValidation(check) : f.value.trim() ? "" : f.dataset.requiredMessage || t("proto.evalUi.form.required"))
      if (!f.checkValidity()) {
        nextErrors[f.id] = f.validationMessage
        firstInvalid ??= f
      }
    }
    flushSync(() => {
      setErrors(nextErrors)
      const id = firstInvalid?.closest<HTMLElement>("[data-turn-id]")?.dataset.turnId
      if (id) setExpanded(prev => ({ ...prev, [id]: true }))
    })
    if (firstInvalid) {
      firstInvalid.scrollIntoView({ block: "center", behavior: "auto" })
      firstInvalid.focus({ preventScroll: true })
      return
    }
    if (!(draft.checks?.length || turns.some(t => t.checks.length))) {
      flushSync(() => { setErrors({ ...nextErrors, checks: t("proto.evalUi.form.needCheck") }); setExpanded(prev => ({ ...prev, [turns[0].id]: true })) })
      formRef.current?.querySelector<HTMLElement>(".eval-check-editor")?.scrollIntoView({ block: "center" })
      formRef.current?.querySelector<HTMLTextAreaElement>(".eval-check-editor textarea")?.focus()
      return
    }
    const validation = caseValidation(draft)
    if (validation) { setErrors({ ...nextErrors, checks: validation }); return }
    const normalized = turns.map(t => ({ ...t, inherit: false, expected: t.checks.map(checkDescription).join("；") }))
    if (draft.attachments?.length) normalized[0].attachments = [...new Map([...draft.attachments,...normalized[0].attachments].map(file=>[file.id,file])).values()]
    save({ ...draft, attachments: [], name: draft.name.trim(), input: turns[0].input, expected: normalized[0].expected, turns: normalized, checks: turns.length === 1 ? [] : draft.checks?.map(simplifyCheck), demo: false })
  }} onInput={e => { const el = e.target as HTMLInputElement
    if (!el.setCustomValidity) return
    el.setCustomValidity("")
    if (el.value.trim()) setErrors(prev => { const next = { ...prev }; delete next[el.id]; return next }) }}>
    <header className="eval-editor-header">
      <Button type="button" variant="ghost" icon="chevron-left" className="eval-editor-back" aria-label={t("proto.evalUi.case.backToList")} title={t("proto.evalUi.case.backToList")} disabled={uploadingCount > 0} onClick={cancel} />
      <div className="eval-grow"><input className="eval-editor-name" {...fieldProps("name", t("proto.eval.caseName"), t("proto.evalUi.case.nameRequired"))} required title={draft.name} placeholder={t("proto.evalUi.case.namePlaceholder")} value={draft.name} onChange={e => update({...draft,name:e.target.value})}/>{fieldError("name")}
        <div className="eval-editor-meta"><span className="eval-muted">{draft.code && `${draft.code} · `}{t("proto.evalUi.case.turnCount", { count: turns.length })}</span>{turns.length > 1 && <Button variant="ghost" onClick={() => setExpanded(Object.fromEntries(turns.map(t => [t.id,!allExpanded])))}>{allExpanded ? t("proto.evalUi.collapseAll") : t("proto.evalUi.expandAll")}</Button>}</div>
      </div>
      <div className="eval-paired-actions eval-editor-actions"><BrandButton type="button" variant="secondary" disabled={uploadingCount > 0} onClick={cancel}>{t("proto.eval.cancel")}</BrandButton><BrandButton type="submit" variant="primary" disabled={uploadingCount > 0}>{t("proto.eval.save")}</BrandButton></div>
    </header>
    {(draft.sourceProject || draft.difficulty !== undefined) && <div className="eval-case-identity">{draft.sourceProject && <label>{t("proto.evalUi.case.sourceProject")}<input readOnly value={draft.sourceProject}/></label>}{draft.difficulty !== undefined && <label>{t("proto.evalUi.case.difficulty")}<input aria-label={t("proto.evalUi.case.difficulty")} value={draft.difficulty} onChange={e=>update({...draft,difficulty:e.target.value})}/>{/^(L?4|专家)$/i.test(draft.difficulty) && <small>{t("proto.evalUi.case.expertNote")}</small>}</label>}</div>}
    {turns.map((turn, index) => <TurnCard key={turn.id} turnId={turn.id} number={index + 1} input={turn.input}
      reorder={{index,compact:!!drag,active:drag?.index===index,target:drag?.target===index&&drag.index!==index}}
      handle={<span className="eval-turn-grip" aria-disabled={uploadingCount > 0 || turns.length < 2} title={turns.length < 2 ? t("proto.evalUi.turn.dragDisabled") : t("proto.evalUi.turn.drag")} onPointerDown={event=>{if(event.button!==0 || !event.isPrimary || uploadingCount > 0 || turns.length < 2)return;pointerStart.current={id:event.pointerId,index,x:event.clientX,y:event.clientY,width:Math.min(400,formRef.current?.clientWidth ?? 400)};formRef.current?.setPointerCapture(event.pointerId)}}><span className="eval-grip-dots" aria-hidden="true"/></span>}
      meta={(expanded[turn.id] ?? true) ? "" : [turn.attachments.length && t("proto.evalUi.turn.metaAttachments", { count: turn.attachments.length }), turn.rules.length && t("proto.evalUi.turn.metaRules", { count: turn.rules.length }), turn.checks.length && t("proto.evalUi.turn.metaChecks")].filter(Boolean).join(" · ")}
      status={!(expanded[turn.id] ?? true) && hasTurnErrors(turn) ? <span className="eval-field-error">{t("proto.evalUi.turn.incomplete")}</span> : null}
      open={expanded[turn.id] ?? true} toggle={() => setExpanded(prev => ({ ...prev, [turn.id]: !(prev[turn.id] ?? true) }))}
      actions={turns.length > 1 ? <><Button variant="ghost" className="eval-turn-move" aria-disabled={!index} aria-label={t("proto.evalUi.turn.moveUp")} title={t("proto.evalUi.turn.moveUp")} onClick={() => {if(index)move(index,-1)}}><Icon name="arrow-up" size="small"/></Button><Button variant="ghost" className="eval-turn-move" data-direction="down" aria-disabled={index === turns.length - 1} aria-label={t("proto.evalUi.turn.moveDown")} title={t("proto.evalUi.turn.moveDown")} onClick={() => {if(index<turns.length-1)move(index,1)}}><Icon name="arrow-up" size="small"/></Button>{turns.length > 1 && <Button variant="ghost" icon="trash-16" aria-label={t("proto.evalUi.turn.delete")} title={t("proto.evalUi.turn.delete")} onClick={() => confirmDelete(t("proto.evalUi.turn.deleteTitle", { index: index + 1 }), t("proto.evalUi.turn.deleteDescription"), () => { const next = turnsOf(currentDraft.current).filter(t => t.id !== turn.id); if (next.length) { next[0] = { ...next[0], inherit: false }; update({ ...currentDraft.current, turns: next }) } })}></Button>}</> : undefined}>
      <AttachmentInput onUploadingChange={onUploadingChange} label="附件" files={index === 0 ? [...draft.attachments ?? [],...turn.attachments] : turn.attachments} onChange={attachments => { const i = turnsOf(currentDraft.current).findIndex(t => t.id === turn.id); if (i >= 0) update({...currentDraft.current,attachments: i === 0 ? [] : currentDraft.current.attachments,turns:turnsOf(currentDraft.current).map((item,n)=>n===i?{...item,attachments}:item)}) }}>
        <StandardInput className="eval-user-input" rows={2} {...fieldProps(`${turn.id}-input`, t("proto.eval.input"), t("proto.evalUi.turn.inputRequired", { index: index + 1 }))} required value={turn.input} onChange={e => setTurn(index, { input: e.target.value })} />{fieldError(`${turn.id}-input`)}
      </AttachmentInput>
      {Object.entries(turn.sourceFields||{}).map(([key,value])=><label className="eval-source-field" key={key}><span>{key}{/^(turn|session):/.test(key) && <small>{t("proto.evalUi.case.sourceFieldNote")}</small>}</span><StandardInput aria-label={key} value={value} onChange={e=>setTurn(index,{sourceFields:{...turn.sourceFields,[key]:e.target.value}})}/></label>)}
      <section className="eval-clarification-section eval-clarification-edit"><div className="eval-toolbar"><div className="eval-field-heading"><h3 className="eval-section-title">{t("proto.evalUi.clarification.title")}{turn.rules.length > 0 && <span className="eval-section-count">{t("proto.evalUi.countParen", { count: turn.rules.length })}</span>}</h3></div><Button variant="ghost" className="eval-add-action eval-clarification-add" icon="plus-small" onClick={() => setTurn(index, { rules: [...turn.rules, { id: crypto.randomUUID(), match: "", responses: [""] }] })}>{t("proto.evalUi.clarification.add")}</Button></div>
      <div className="eval-clarification-hint"><Icon name="info" size="small"/><span>{t("proto.evalUi.clarification.hint")}</span></div>
      {turn.rules.length > 0 && <div className="eval-clarification-list">
        <div className="eval-clarification-columns" aria-hidden="true"><span /><span>{t("proto.evalUi.clarification.match")}</span><span>{t("proto.evalUi.clarification.reply")}</span><span /></div>
        {turn.rules.map((rule, ruleIndex) => <section className="eval-clarification-row" key={rule.id} aria-label={t("proto.evalUi.clarification.rowAria", { index: ruleIndex + 1 })}>
          <span className="eval-clarification-number">{ruleIndex + 1}</span>
          <div className="eval-clarification-cell eval-clarification-prompt">
            <label className="eval-clarification-mobile-label" htmlFor={`${prefix}-${rule.id}-match`}>{t("proto.evalUi.clarification.match")}</label>
            <StandardInput {...fieldProps(`${rule.id}-match`, t("proto.evalUi.clarification.match"), t("proto.evalUi.clarification.matchRequired", { index: index + 1 }))} required value={rule.match} placeholder={t("proto.evalUi.clarification.matchPlaceholder")} onChange={e => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, match: e.target.value } : r) })} />
            {fieldError(`${rule.id}-match`)}
          </div>
          <div className="eval-clarification-cell eval-clarification-answer">
            <label className="eval-clarification-mobile-label" htmlFor={`${prefix}-${rule.id}-response`}>{t("proto.evalUi.clarification.reply")}</label>
            {rule.responses.map((response, answerIndex) => <div key={answerIndex}>
              {rule.responses.length > 1 && <span className="eval-muted">{t("proto.evalUi.clarification.answerLabel", { index: answerIndex + 1 })}</span>}
              {(Array.isArray(response) ? response : [response]).map((option, optionIndex) => {
                const key = `${rule.id}-response-${answerIndex}-${optionIndex}`
                return <div key={key}>
                  <StandardInput {...fieldProps(key, t("proto.evalUi.clarification.replyAria", { answer: answerIndex + 1, option: optionIndex + 1 }), t("proto.evalUi.clarification.replyRequired"))} required value={option} placeholder={t("proto.evalUi.clarification.replyPlaceholder")} onChange={e => {
                    const text = e.target.value
                    setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.map((v, n) => n !== answerIndex ? v : Array.isArray(v) ? v.map((x, k) => k === optionIndex ? text : x) : text) } : r) })
                  }} />
                  {fieldError(key)}
                  {Array.isArray(response) && response.length > 1 && <Button variant="ghost" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.map((v, n) => n === answerIndex ? (response.length === 2 ? response[1 - optionIndex] : response.filter((_, k) => k !== optionIndex)) : v) } : r) })}>{t("proto.evalUi.clarification.removeOption")}</Button>}
                </div>
              })}
              <Button variant="ghost" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.map((v, n) => n === answerIndex ? [...(Array.isArray(v) ? v : [v]), ""] : v) } : r) })}>{t("proto.evalUi.clarification.addOption")}</Button>
              {rule.responses.length > 1 && <Button variant="ghost" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.filter((_, n) => n !== answerIndex) } : r) })}>{t("proto.evalUi.clarification.deleteAnswer")}</Button>}
            </div>)}
            <Button variant="ghost" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: [...r.responses, ""] } : r) })}>{t("proto.evalUi.clarification.addAnswer")}</Button>
            <p className="eval-muted">{t("proto.evalUi.clarification.multiHint")}</p>
          </div>
          <div className="eval-clarification-remove-slot"><Tooltip value={t("proto.evalUi.clarification.delete")}><button type="button" className="eval-standard-delete eval-clarification-remove" aria-label={t("proto.evalUi.clarification.deleteAria", { index: ruleIndex + 1 })} onClick={() => confirmDelete(t("proto.evalUi.clarification.deleteTitle", { index: ruleIndex + 1 }), t("proto.evalUi.clarification.deleteDescription"), () => setTurn(index, { rules: turn.rules.filter(r => r.id !== rule.id) }), !!(rule.match.trim() || rule.responses.flat().some(v => v.trim())))}><Icon name="trash-16" size="small" /></button></Tooltip></div>
        </section>)}
      </div>}
      </section>
      <ExpectedAnswer label={t("proto.evalUi.expected.answer")} checks={turn.checks} onChange={checks => turns.length === 1 ? update({ ...currentDraft.current, checks: [], turns: [{ ...turn, checks, inherit: false }] }) : setTurn(index, { checks, inherit: false })} />
    </TurnCard>)}
    <Button variant="ghost" className="eval-add-turn eval-add-action" icon="plus-small" onClick={() => {
      const id = crypto.randomUUID()
      flushSync(() => { update({ ...draft, checks: turns.length === 1 ? [] : draft.checks, turns: [...turns, { id, input: "", expected: "", attachments: [], rules: [] }] }); setExpanded(prev => ({ ...prev, [id]: true })) })
      formRef.current?.querySelector<HTMLTextAreaElement>(`[data-turn-id="${id}"] textarea`)?.focus()
    }}>{t("proto.evalUi.turn.add")}</Button>
    {drag && createPortal(<div className="eval-turn-drag-preview" style={{left:drag.x,top:drag.y,width:drag.width}}><span className="eval-grip-dots"/><strong>{t("proto.evalUi.turn.label", { index: drag.index + 1 })}</strong><span className="eval-turn-drag-input">{turns[drag.index]?.input.trim().split('\n')[0] || t("proto.evalUi.turn.emptyInput")}</span></div>,document.body)}
    {errors.checks && <p className="eval-field-error" role="alert">{errors.checks}</p>}

  </form>
}
