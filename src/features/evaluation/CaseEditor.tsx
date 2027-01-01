import { AttachmentRow } from "./AttachmentRow"
import { createPortal, flushSync } from "react-dom"
import { TurnCard } from "./TurnCard"
import { saveAttachment, downloadAttachment } from "@/services/evaluation-attachments"
import { useCallback, useEffect, useId, useRef, useState, useLayoutEffect, type TextareaHTMLAttributes, type ReactNode } from "react"
import { Button, BrandButton, Icon, Tooltip, ConfirmDialog, useDialog } from "@/ui"
import { InfoTip } from "./InfoTip"
import { caseValidation, checkKind, checkValidation, checkDescription, checksOf, turnsOf, type EvalCheck, type EvalCase, type EvalTurn, type EvalAttachment } from "@/services/evaluation"

function useDeleteConfirmation() {
  const dialog = useDialog()
  return (title: string, description: string, onConfirm: () => void, hasContent = true) => {
    if (!hasContent) { onConfirm(); return }
    dialog.show(() => <ConfirmDialog variant="danger" title={title} description={description} cancelText="取消" confirmText="删除" onConfirm={onConfirm} />)
  }
}

export function AttachmentInput({ files, onChange, label, tip, children, onUploadingChange }: { onUploadingChange?: (uploading: boolean) => void; children?: React.ReactNode; files: EvalAttachment[]; onChange: (files: EvalAttachment[]) => void; label: string; tip?: string }) {
  const [error, setError] = useState("")
  const [uploading, setUploading] = useState(false)
  return <div className={`eval-attachments${label === "附件" ? " eval-attachments-inline" : ""}`}><div className="eval-field-heading"><span className="eval-field-label">{children ? "用户输入" : label}</span>{tip && (label === "会话附件" || label === "本轮附件") && <InfoTip label={tip} text={tip} />}</div><label className="eval-upload-trigger eval-add-action">{!uploading && <Icon name="plus-small" size="small" />}<span>{uploading ? "正在保存附件…" : "添加附件"}</span><input aria-label={label} className="eval-file-input" type="file" multiple disabled={uploading} onChange={async e => {
    const chosen = Array.from(e.target.files || []); e.target.value = ""
    setUploading(true)
    onUploadingChange?.(true)
    try {
      const next = await Promise.all(chosen.map(saveAttachment))
      onChange([...files, ...next]); setError("")
    } catch { setError("附件保存失败，请重试。") } finally { setUploading(false); onUploadingChange?.(false) }
  }} /></label>{children && <div className="eval-input-content">{children}</div>}{uploading && <p role="status">正在保存附件…</p>}{error && <p role="alert">{error}</p>}{files.map(f => <AttachmentRow key={f.id} file={f} download={() => { void downloadAttachment(f).catch(() => setError("附件无法读取，请重新添加。")) }} remove={() => onChange(files.filter(x => x.id !== f.id))} />)}</div>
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
      // 收起测量时页面滚动条可能消失，输入框会变宽、测得偏矮；按最终宽度再补足，避免最后一行被裁掉。
      for (let i = 0; i < 3 && el.scrollHeight > el.clientHeight; i++) el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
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
function ExpectedAnswer({ label, checks, onChange, children, withComponent = false }: {
  label: string
  checks: EvalCheck[]
  onChange: (value: EvalCheck[]) => void
  children?: ReactNode
  withComponent?: boolean
}) {
  checks = checks.map(simplifyCheck)
  const natural = checks.filter(check => !check.kind || check.kind === "natural")
  const legacy = checks.filter(check => check.kind && check.kind !== "natural")
  const answer = natural.map(check => check.text).filter(text => text.trim()).join("\n")
  return <section className="eval-check-editor" aria-label={label}>
    <h3 className="eval-section-title">{label}<InfoTip label="预期结果说明" text="被测对象回复（有业务组件交互时叫被测对象表现）和业务组件交互至少填写一项。前者由评分模型评分；预期结果里只能用运行参数占位符，日期、随机数和会话变量请改为文字描述，多项要求可分行填写；业务组件交互的验收条件由评测直接检查，不满足时判为未通过。" /></h3>
    <span className="eval-field-label eval-expected-part">{withComponent ? "被测对象表现" : "被测对象回复"}</span>
    <div className="eval-standard-field" data-kind="natural">
      <StandardInput rows={3} aria-label={withComponent ? "被测对象表现" : "被测对象回复"} placeholder={withComponent ? "例如：填好物料和数量后提交，回复中给出单号" : "例如：回复中给出提交后的单号"} value={answer} onChange={event => {
        const text = event.target.value
        onChange(text.trim() ? [{ id: natural[0]?.id ?? crypto.randomUUID(), kind: "natural", text, required: true, files: [] }, ...legacy] : legacy)
      }} />
    </div>
    {legacy.map(check => <p key={check.id} className="eval-muted">{checkDescription(check)}</p>)}
    {children}
  </section>
}
export function CaseEditor({ draft, update, save, cancel, editing }: { draft: EvalCase; update: (c: EvalCase) => void; save: (c: EvalCase) => void; cancel: () => void; editing: boolean }) {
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
      f.setCustomValidity(check ? checkValidation(check) : f.value.trim() ? "" : f.dataset.requiredMessage || "请填写此项")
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
    if (!(draft.checks?.length || turns.some(t => t.checks.length || t.component?.checks.some(c => c.trim())))) {
      flushSync(() => { setErrors({ ...nextErrors, checks: "请填写被测对象回复或业务组件的验收条件。" }); setExpanded(prev => ({ ...prev, [turns[0].id]: true })) })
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
      <Button type="button" variant="ghost" size="large" className="eval-editor-back eval-return-to-list" disabled={uploadingCount > 0} onClick={cancel}><Icon name="arrow-left" size="small" />返回用例列表</Button>
      <div className="eval-grow"><input className="eval-editor-name" {...fieldProps("name", "用例名称", "请填写用例名称，不能仅包含空格。")} required title={draft.name} placeholder="例如：缺少单号时先询问" value={draft.name} onChange={e => update({...draft,name:e.target.value})}/>{fieldError("name")}
        <div className="eval-editor-meta"><span className="eval-muted">{draft.code && `${draft.code} · `}{turns.length} 轮对话</span>{turns.length > 1 && <Button variant="ghost" onClick={() => setExpanded(Object.fromEntries(turns.map(t => [t.id,!allExpanded])))}>{allExpanded ? "全部折叠" : "全部展开"}</Button>}</div>
      </div>
      <div className="eval-paired-actions eval-editor-actions"><BrandButton type="button" variant="secondary" size="large" disabled={uploadingCount > 0} onClick={cancel}>取消</BrandButton><BrandButton type="submit" variant="primary" size="large" disabled={uploadingCount > 0}>保存</BrandButton></div>
    </header>
    {(draft.sourceProject || draft.difficulty !== undefined) && <details className="eval-optional-section eval-case-more"><summary className="eval-optional-summary"><Icon name="chevron-down" size="small" /><span>更多信息</span><span className="eval-muted">导入的用例才有：来源项目、难度</span></summary><div className="eval-case-identity">{draft.sourceProject && <label>来源项目<input readOnly value={draft.sourceProject}/></label>}{draft.difficulty !== undefined && <label>难度<input aria-label="难度" value={draft.difficulty} onChange={e=>update({...draft,difficulty:e.target.value})}/>{/^(L?4|专家)$/i.test(draft.difficulty) && <small>L4 专家难度按原值保留，不改变八维标尺。</small>}</label>}</div></details>}
    {turns.map((turn, index) => <TurnCard key={turn.id} turnId={turn.id} number={index + 1} input={turn.input}
      reorder={{index,compact:!!drag,active:drag?.index===index,target:drag?.target===index&&drag.index!==index}}
      handle={<span className="eval-turn-grip" aria-disabled={uploadingCount > 0 || turns.length < 2} title={turns.length < 2 ? "添加对话轮次后可拖动调整顺序" : "拖动调整轮次顺序"} onPointerDown={event=>{if(event.button!==0 || !event.isPrimary || uploadingCount > 0 || turns.length < 2)return;pointerStart.current={id:event.pointerId,index,x:event.clientX,y:event.clientY,width:Math.min(400,formRef.current?.clientWidth ?? 400)};formRef.current?.setPointerCapture(event.pointerId)}}><span className="eval-grip-dots" aria-hidden="true"/></span>}
      meta={(expanded[turn.id] ?? true) ? "" : [turn.attachments.length && `附件 ${turn.attachments.length}`, turn.rules.length && `追问自动回复 ${turn.rules.length}`, (turn.checks.length || turn.component) && "已填写预期结果"].filter(Boolean).join(" · ")}
      status={!(expanded[turn.id] ?? true) && hasTurnErrors(turn) ? <span className="eval-field-error">有未填项</span> : null}
      open={expanded[turn.id] ?? true} toggle={() => setExpanded(prev => ({ ...prev, [turn.id]: !(prev[turn.id] ?? true) }))}
      actions={turns.length > 1 ? <><Button variant="ghost" className="eval-turn-move" aria-disabled={!index} aria-label="上移" title="上移" onClick={() => {if(index)move(index,-1)}}><Icon name="arrow-up" size="small"/></Button><Button variant="ghost" className="eval-turn-move" data-direction="down" aria-disabled={index === turns.length - 1} aria-label="下移" title="下移" onClick={() => {if(index<turns.length-1)move(index,1)}}><Icon name="arrow-up" size="small"/></Button>{turns.length > 1 && <Button variant="ghost" icon="trash-16" aria-label="删除轮次" title="删除轮次" onClick={() => confirmDelete(`删除第 ${index + 1} 轮对话`, "将移除本轮输入、附件、追问自动回复及预期结果，保存用例后生效。", () => { const next = turnsOf(currentDraft.current).filter(t => t.id !== turn.id); if (next.length) { next[0] = { ...next[0], inherit: false }; update({ ...currentDraft.current, turns: next }) } })}></Button>}</> : undefined}>
      <AttachmentInput onUploadingChange={onUploadingChange} label="附件" files={index === 0 ? [...draft.attachments ?? [],...turn.attachments] : turn.attachments} onChange={attachments => { const i = turnsOf(currentDraft.current).findIndex(t => t.id === turn.id); if (i >= 0) update({...currentDraft.current,attachments: i === 0 ? [] : currentDraft.current.attachments,turns:turnsOf(currentDraft.current).map((item,n)=>n===i?{...item,attachments}:item)}) }}>
        <StandardInput className="eval-user-input" rows={2} {...fieldProps(`${turn.id}-input`, "用户输入", `请填写第 ${index + 1} 轮的用户输入，不能仅包含空格。`)} required value={turn.input} onChange={e => setTurn(index, { input: e.target.value })} />{fieldError(`${turn.id}-input`)}
      </AttachmentInput>
      {Object.keys(turn.sourceFields||{}).length > 0 && <details className="eval-optional-section"><summary className="eval-optional-summary"><Icon name="chevron-down" size="small" /><span>参考材料</span><InfoTip label="参考材料说明" text="导入时带进来的材料，评分时会和预期结果一起发给评分模型作参考。必须满足的要求请写进预期结果。" /><span className="eval-muted">{Object.keys(turn.sourceFields||{}).length} 项</span></summary>
      {Object.entries(turn.sourceFields||{}).map(([key,value])=><label className="eval-source-field" key={key}><span>{key}</span><StandardInput aria-label={key} value={value} onChange={e=>setTurn(index,{sourceFields:{...turn.sourceFields,[key]:e.target.value}})}/></label>)}</details>}
      {/* 必填项在前：用户输入、预期结果；选填的追问自动回复默认收起，填了内容自动展开。 */}
      <ExpectedAnswer label="预期结果" checks={turn.checks} onChange={checks => turns.length === 1 ? update({ ...currentDraft.current, checks: [], turns: [{ ...turn, checks, inherit: false }] }) : setTurn(index, { checks, inherit: false })} withComponent={!!turn.component}>
        {turn.component ? <section className="eval-component-edit" aria-label="业务组件交互">
          <div className="eval-expected-part-row"><span className="eval-field-label eval-expected-part">业务组件交互</span><Tooltip value="移除业务组件交互"><button type="button" className="eval-standard-delete" aria-label="移除业务组件交互" onClick={() => setTurn(index, { component: undefined })}><Icon name="trash-16" size="small" /></button></Tooltip></div>
          <label className="eval-field-label" htmlFor={`${prefix}-${turn.id}-component`}>组件</label>
          <StandardInput id={`${prefix}-${turn.id}-component`} value={turn.component.name} placeholder="例如：采购单" onChange={e => setTurn(index, { component: { ...turn.component!, name: e.target.value } })} />
          <label className="eval-field-label" htmlFor={`${prefix}-${turn.id}-actions`}>模拟用户操作<InfoTip label="组件操作写法" text="每行一条，用固定写法：点击「按钮名」、回传字段 a.b 为 X。不要写否定句，例如「不要点取消」，系统无法识别。" /></label>
          <StandardInput id={`${prefix}-${turn.id}-actions`} rows={2} value={turn.component.actions.join("\n")} placeholder={"例如：点击「提交」"} onChange={e => setTurn(index, { component: { ...turn.component!, actions: e.target.value.split("\n") } })} />
          <label className="eval-field-label" htmlFor={`${prefix}-${turn.id}-checks`}>验收条件<InfoTip label="验收条件说明" text="每行一条，例如：卡片显示「提交成功」。不满足时这条用例直接判为未通过，不进入评分。" /></label>
          <StandardInput id={`${prefix}-${turn.id}-checks`} rows={2} value={turn.component.checks.join("\n")} placeholder={"例如：卡片显示「提交成功」"} onChange={e => setTurn(index, { component: { ...turn.component!, checks: e.target.value.split("\n") } })} />
        </section>
        : <div className="eval-clarification-actions"><Button variant="ghost" icon="plus-small" onClick={() => setTurn(index, { component: { name: "", actions: [], checks: [] } })}>添加业务组件交互</Button><InfoTip label="业务组件交互说明" text="被测对象要打开业务组件时填写：组件、模拟用户操作和验收条件。" /></div>}
      </ExpectedAnswer>
      <details className="eval-optional-section" open={turn.rules.length > 0 || undefined}>
      <summary className="eval-optional-summary"><Icon name="chevron-down" size="small" /><span>追问自动回复</span><span className="eval-muted">选填{turn.rules.length > 0 ? ` · 已填写 ${turn.rules.length} 条` : " · 被测对象会追问时再填写"}</span></summary>
      <section className="eval-clarification-section eval-clarification-edit"><div className="eval-toolbar"><div className="eval-field-heading"><h3 className="eval-section-title">追问自动回复{turn.rules.length > 0 && <span className="eval-section-count">（{turn.rules.length}）</span>}</h3></div><Button variant="ghost" className="eval-add-action eval-clarification-add" icon="plus-small" onClick={() => setTurn(index, { rules: [...turn.rules, { id: crypto.randomUUID(), match: "", responses: [""] }] })}>添加自动回复</Button></div>
      <div className="eval-clarification-hint"><Icon name="info" size="small"/><span>如果模型提出了对应的追问，评测会按顺序发送这里填写的答案。</span></div>
      {turn.rules.length > 0 && <div className="eval-clarification-list">
        {turn.rules.map((rule, ruleIndex) => <section className="eval-clarification-row" key={rule.id} aria-label={`自动回复 ${ruleIndex + 1}`}>
          <span className="eval-clarification-number">追问 {ruleIndex + 1}</span>
          <div className="eval-clarification-cell eval-clarification-prompt">
            <label className="eval-clarification-mobile-label" htmlFor={`${prefix}-${rule.id}-match`}>预期追问</label>
            <StandardInput {...fieldProps(`${rule.id}-match`, "预期追问", `请填写第 ${index + 1} 轮自动回复的预期追问，不能仅包含空格。`)} required value={rule.match} placeholder="例如：需要查询哪个核算组织？" onChange={e => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, match: e.target.value } : r) })} />
            {fieldError(`${rule.id}-match`)}
          </div>
          <div className="eval-clarification-cell eval-clarification-answer">
            <label className="eval-clarification-mobile-label" htmlFor={`${prefix}-${rule.id}-response`}>自动回复</label>
            {rule.responses.map((response, answerIndex) => <div key={answerIndex}>
              {rule.responses.length > 1 && <span className="eval-muted">问题 {answerIndex + 1} 的答案</span>}
              {(Array.isArray(response) ? response : [response]).map((option, optionIndex) => {
                const key = `${rule.id}-response-${answerIndex}-${optionIndex}`
                return <div key={key} className="eval-clarification-option">
                  <StandardInput {...fieldProps(key, `自动回复 ${answerIndex + 1} · ${optionIndex + 1}`, "请填写自动回复，不能仅包含空格。")} required value={option} placeholder="例如：华东公司" onChange={e => {
                    const text = e.target.value
                    setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.map((v, n) => n !== answerIndex ? v : Array.isArray(v) ? v.map((x, k) => k === optionIndex ? text : x) : text) } : r) })
                  }} />
                  {fieldError(key)}
                  {Array.isArray(response) && response.length > 1 && <Tooltip value="移除此选项"><button type="button" className="eval-standard-delete eval-clarification-option-remove" aria-label="移除此选项" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.map((v, n) => n === answerIndex ? (response.length === 2 ? response[1 - optionIndex] : response.filter((_, k) => k !== optionIndex)) : v) } : r) })}><Icon name="trash-16" size="small" /></button></Tooltip>}
                </div>
              })}
              <div className="eval-clarification-actions"><Button variant="ghost" icon="plus-small" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.map((v, n) => n === answerIndex ? [...(Array.isArray(v) ? v : [v]), ""] : v) } : r) })}>添加多选项</Button><InfoTip label="多选项说明" text="被测对象给出多选题时，同时选中这些选项。单选题只能填一项。" />
              {rule.responses.length > 1 && <Button variant="ghost" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: r.responses.filter((_, n) => n !== answerIndex) } : r) })}>删除此答案</Button>}</div>
            </div>)}
            <div className="eval-clarification-actions"><Button variant="ghost" icon="plus-small" onClick={() => setTurn(index, { rules: turn.rules.map(r => r.id === rule.id ? { ...r, responses: [...r.responses, ""] } : r) })}>添加答案</Button><InfoTip label="答案说明" text="被测对象一次提出多个问题时，按问题顺序分别填写答案。" /></div>
          </div>
          <div className="eval-clarification-remove-slot"><Tooltip value="删除自动回复"><button type="button" className="eval-standard-delete eval-clarification-remove" aria-label={`删除自动回复 ${ruleIndex + 1}`} onClick={() => confirmDelete(`删除自动回复 ${ruleIndex + 1}`, "将移除这组预期追问和自动回复，保存用例后生效。", () => setTurn(index, { rules: turn.rules.filter(r => r.id !== rule.id) }), !!(rule.match.trim() || rule.responses.flat().some(v => v.trim())))}><Icon name="trash-16" size="small" /></button></Tooltip></div>
        </section>)}
      </div>}
      </section>
      </details>
    </TurnCard>)}
    <Button variant="ghost" className="eval-add-turn eval-add-action" icon="plus-small" onClick={() => {
      const id = crypto.randomUUID()
      flushSync(() => { update({ ...draft, checks: turns.length === 1 ? [] : draft.checks, turns: [...turns, { id, input: "", expected: "", attachments: [], rules: [] }] }); setExpanded(prev => ({ ...prev, [id]: true })) })
      formRef.current?.querySelector<HTMLTextAreaElement>(`[data-turn-id="${id}"] textarea`)?.focus()
    }}>添加一轮对话</Button>
    {drag && createPortal(<div className="eval-turn-drag-preview" style={{left:drag.x,top:drag.y,width:drag.width}}><span className="eval-grip-dots"/><strong>第 {drag.index+1} 轮</strong><span className="eval-turn-drag-input">{turns[drag.index]?.input.trim().split('\n')[0] || "尚未填写用户输入"}</span></div>,document.body)}
    {errors.checks && <p className="eval-field-error" role="alert">{errors.checks}</p>}

  </form>
}
