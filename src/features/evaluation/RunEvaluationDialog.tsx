import { useEffect, useRef, useState } from "react"
import { Dialog as Radix } from "radix-ui"
import { EvaluationPlaceholderSetup, useEvaluationPlaceholderSetup } from "./EvaluationPlaceholderSetup"
import type { EvalCase, EvalRun } from "@/services/evaluation"
import type { EvaluationParameters } from "@/services/evaluation-placeholders"
import { BrandButton, Dialog, DropdownMenu, Icon } from "@/ui"
import { useT } from "@/i18n"
import { useSync } from "@/stores/sync"
import { EvaluationModelSelect } from "./EvaluationModelSelect"
import { resolveEvaluationModels, resolveRerunModels, evaluationModelText, type EvalModelIds, type EvalModelSnapshot, type EvalRunModels } from "@/services/evaluation-models"

const salesDemoObject = "skill:sale-order-management-eval-demo"
const salesDemoParameters: EvaluationParameters["data"] = {
  order: { no: "XSDD-240817-000013", amount: "5.00" },
  product: { name: "绿茶", qty: "2", amount: "4.00" },
}

export function RunEvaluationDialog({ objectId, qualityOnly, cases, sourceRun, name, count, totalCaseCount, scope, initial, defaults, rerun, originalModels, missingCount, version, breakdown, onClose, onStart }: {
  objectId: string; cases: EvalCase[]; sourceRun?: EvalRun; qualityOnly?: boolean; name: string; count: number; totalCaseCount: number; scope: string; initial: EvalModelIds; defaults: EvalModelIds; rerun: boolean; missingCount: number
  originalModels?: EvalRunModels
  version?: string; breakdown?: string
  onClose: () => void; onStart: (models: EvalRunModels, configuration: {concurrency: number; executions: EvalModelSnapshot[]; parameters?: EvaluationParameters}) => void | Promise<void>
}) {
  const t = useT()
  const models = useSync(s => s.models)
  const ready = useSync(s => s.ready)
  const [selection, setSelection] = useState(() => ({...initial, judging: !rerun && initial.execution === initial.judging ? models.find(model => model.id !== initial.execution)?.id ?? initial.judging : initial.judging}))
  const modelSelectionEdited = useRef(false)
  useEffect(() => {
    if (rerun || !ready || !models.length || modelSelectionEdited.current) return
    setSelection(current => {
      const execution = current.execution || defaults.execution || models[0].id
      const judging = current.judging || (models.find(model => model.id !== execution)?.id || defaults.judging || execution)
      return current.execution === execution && current.judging === judging ? current : { execution, judging }
    })
  }, [rerun,ready,models,defaults.execution,defaults.judging])
  const [concurrency, setConcurrency] = useState(sourceRun?.concurrency ?? 5)
  const [additional, setAdditional] = useState<string[]>([])
  const [starting, setStarting] = useState(false)
  const submitting = useRef(false)
  const returnFocus = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => {
    const trigger = returnFocus.current
    return () => { queueMicrotask(() => { if (trigger?.isConnected) trigger.focus() }) }
  }, [])
  const sources = ["skill:query-sales-order", salesDemoObject].includes(objectId)
    ? ["sit_test", "xkmcp_test"].map(name => ({ name, description: "连接器：金蝶ERP · 领域 scmc" }))
    : []
  const [mcpSource, setMcpSource] = useState(() => sourceRun ? sourceRun.mcpSource ?? "" : sources.length === 1 ? sources[0].name : "")
  const [editorFullscreen, setEditorFullscreen] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const [error, setError] = useState("")
  const close = () => { if (!submitting.current) onClose() }
  const modelError = (id: string) => !ready ? undefined : !models.length ? t("proto.eval.models.empty")
    : !id ? t(rerun ? "proto.eval.models.legacy" : "proto.eval.models.required")
    : !models.some(model => model.id === id) ? t("proto.eval.models.unavailable") : undefined
  const resolve = () => rerun ? resolveRerunModels(originalModels, useSync.getState().models) : resolveEvaluationModels(selection, useSync.getState().models)
  const defaultParameters = objectId === salesDemoObject && !qualityOnly && !sourceRun ? salesDemoParameters : undefined
  const placeholders = useEvaluationPlaceholderSetup(qualityOnly ? [] : cases, sourceRun?.placeholderData ?? defaultParameters)
  const valid = Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 5 && (qualityOnly || placeholders.valid) && ready && !!resolve() && (!!selection.execution || additional.length>0)
  async function start(event: React.FormEvent) {
    event.preventDefault()
    if (submitting.current) return
    setAttempted(true)
    if (!qualityOnly && sources.length > 1 && !mcpSource) {
      document.getElementById("eval-mcp-source")?.focus()
      return
    }
    if (!valid) {
      if (!qualityOnly && !placeholders.valid) {
        const card = document.querySelector<HTMLDetailsElement>(".eval-run-dialog .eval-placeholder-card")
        if (card) card.open = true
        card?.querySelector<HTMLElement>(".cm-content")?.focus()
      }
      return
    }
    const resolved = resolve()
    if (!resolved) { setError(t("proto.eval.models.changed")); return }
    submitting.current = true
    setStarting(true)
    setError("")
    try {
      const executions = [resolved.execution, ...additional.filter(id=>id!==resolved.execution.id).map(id=>resolveEvaluationModels({execution:id,judging:selection.judging},useSync.getState().models)?.execution)]
      if (executions.some(model=>!model)) throw new Error(t("proto.evalUi.start.executionUnavailable"))
      await onStart(resolved, {concurrency, executions: executions as EvalModelSnapshot[], parameters: mcpSource ? { data: placeholders.data ?? {}, mcpSource } : placeholders.parameters})
    }
    catch (error) { setError(error instanceof Error ? error.message : t("proto.eval.models.startFailed")) }
    finally { submitting.current = false; setStarting(false) }
  }
  return <Radix.Root open modal onOpenChange={open => { if (!open) close() }}>
    <Radix.Portal>
      <Radix.Overlay data-component="dialog-overlay" className="eval-run-overlay" />
      <Dialog fit title={t("proto.evalUi.start.title")} width={`min(${placeholders.affected.length ? 720 : 560}px, calc(100vw - 32px))`} className="eval-run-dialog" onClose={close} onEscapeKeyDown={event => {
        const syntax = document.querySelector<HTMLDialogElement>('.eval-syntax-drawer[open]')
        if (syntax) { event.preventDefault(); syntax.close(); return }
        if (document.querySelector('.eval-run-dialog .eval-placeholder-field [aria-expanded="true"]')) {
          event.preventDefault()
          return
        }
        if (!editorFullscreen) return
        event.preventDefault()
        setEditorFullscreen(false)
      }}>
        <form className="eval-run-setup" data-editor-fullscreen={editorFullscreen ? "" : undefined} onSubmit={start} aria-busy={starting}>
          <div className="eval-run-scroll">
          <dl className="eval-run-context">
            <div><dt>{t("proto.evalUi.start.target")}</dt><dd>{name}</dd></div>
            <div><dt>{t("proto.evalUi.start.caseCount")}</dt><dd>{!sourceRun && count === totalCaseCount ? t("proto.evalUi.start.allCases") : `${qualityOnly ? t("proto.evalUi.start.qualityCases") : scope} · ${t("proto.eval.models.count", { count })}`}</dd></div>
            <div><dt>{t("proto.evalUi.start.caseVersion")}</dt><dd>{sourceRun?.code || t("proto.evalUi.start.currentVersion")}</dd></div>
          </dl>
          {(qualityOnly || rerun) && <p className="eval-run-note">{qualityOnly ? t("proto.evalUi.start.qualityOnlyNote") : t("proto.evalUi.start.rerunNote")}</p>}
          {!!missingCount && <p className="eval-run-note" role="status">{t("proto.eval.models.deletedCases", { count: missingCount })}</p>}
          <div className="eval-run-settings">
          {rerun ? (["execution", "judging"] as const).map(role => <div className="eval-model-field" key={role}>
            <span>{t(`proto.eval.models.${role}`)}</span><span className="eval-run-locked-value">{evaluationModelText(originalModels?.[role])}</span>
          </div>) : (["execution", "judging"] as const).map(role => <EvaluationModelSelect key={role}
            label={role==="execution"?t("proto.eval.models.execution"):t("proto.eval.models.judging")}
            multiple={role==="execution" ? [selection.execution,...additional].filter(Boolean) : undefined}
            onMultipleChange={ids=>{modelSelectionEdited.current=true;setSelection(current=>({...current,execution:ids[0]||""}));setAdditional(ids.slice(1))}}
            value={selection[role]} models={models} disabled={starting || !ready}
            defaultId={defaults[role]} defaultLabel={t(`proto.eval.models.${role}Default`)}
            error={modelError(selection[role])}
            onChange={id => { modelSelectionEdited.current=true; setSelection(current => ({ ...current, [role]: id })); setError("") }} />)}
          <div className="eval-model-field eval-concurrency-field"><label htmlFor="eval-concurrency">{t("proto.evalUi.start.concurrency")}</label><div className="eval-concurrency-stepper"><button type="button" aria-label={t("proto.evalUi.start.decreaseConcurrency")} disabled={starting||concurrency<=1} onClick={()=>setConcurrency(n=>n-1)}>−</button><input id="eval-concurrency" aria-label={t("proto.evalUi.start.concurrency")} inputMode="numeric" value={concurrency} disabled={starting} onChange={e=>setConcurrency(Math.max(1,Math.min(5,Math.trunc(Number(e.target.value))||1)))}/><button type="button" aria-label={t("proto.evalUi.start.increaseConcurrency")} disabled={starting||concurrency>=5} onClick={()=>setConcurrency(n=>n+1)}>+</button></div></div>

          </div>
          {(rerun || additional.length > 0 || selection.judging === selection.execution) && <div className="eval-run-model-notice"><Icon name="info-fill" size="small" /><div>{additional.length > 0 && <p>{t("proto.evalUi.start.multipleModels", { count: additional.length + 1 })}</p>}{selection.judging === selection.execution && <p id="evaluation-model-judge-hint">{t("proto.evalUi.start.sameModelHint")}</p>}{rerun && <p>{t("proto.evalUi.start.rerunLocked")}</p>}</div></div>}
          {!qualityOnly && <div className="eval-model-field eval-mcp-source-field">
            <label id="eval-mcp-source-label" htmlFor="eval-mcp-source">{t("proto.evalUi.start.mcpSource")}</label>
            {sourceRun ? <div className="eval-run-locked-value eval-mcp-source-name" role="group" aria-labelledby="eval-mcp-source-label">{mcpSource || t("proto.evalUi.start.notRecorded")}</div> : <DropdownMenu placement="bottom-start" gutter={6}>
              <DropdownMenu.Trigger id="eval-mcp-source" className="eval-model-trigger" disabled={starting || !!sourceRun || !sources.length}
                aria-labelledby="eval-mcp-source-label eval-mcp-source-value" aria-describedby="evaluation-mcp-source-hint"
                aria-invalid={attempted && sources.length > 1 && !mcpSource}>
                <span id="eval-mcp-source-value" className="eval-mcp-source-name" data-placeholder={!mcpSource ? "" : undefined}>{mcpSource || t("proto.evalUi.start.chooseMcpSource")}</span>
                <Icon name="chevron-down" size="small" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content className="kcode-model-selector__popover eval-model-popover eval-mcp-source-popover">
                {sources.map(source => <DropdownMenu.Item key={source.name} role="menuitemradio" aria-checked={mcpSource === source.name}
                  className="kcode-model-selector__model-option eval-mcp-source-option" onSelect={() => setMcpSource(source.name)}>
                  <div className="eval-mcp-source-copy"><span className="eval-mcp-source-name" data-slot="dropdown-menu-item-label">{source.name}</span>
                    <span data-slot="dropdown-menu-item-description">{source.description}</span></div>
                  {mcpSource === source.name && <Icon name="check" size="small" />}
                </DropdownMenu.Item>)}
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu>}
            <p id="evaluation-mcp-source-hint" role="status" className={attempted && sources.length > 1 && !mcpSource ? "eval-field-error" : "eval-muted"}>
              {!sources.length ? t("proto.evalUi.start.noMcpSource") : attempted && !mcpSource ? t("proto.evalUi.start.chooseMcpSource") : t("proto.evalUi.start.mcpSourceHint")}
            </p>
          </div>}
          {!qualityOnly && <EvaluationPlaceholderSetup setup={placeholders} attempted={attempted} fullscreen={editorFullscreen} onFullscreen={() => setEditorFullscreen(value => !value)} />}
          {!ready && <p role="status" className="eval-muted">{t("proto.eval.models.loading")}</p>}
          {error && <p className="eval-field-error" role="alert">{error}</p>}
          </div>
          <div className="eval-run-dialog-actions"><div className="eval-paired-actions">
            <button className="eval-dialog-cancel" type="button" disabled={starting} onClick={close}>{t("proto.eval.cancel")}</button>
            <BrandButton variant="primary" type="submit" disabled={starting || !ready || !count || !models.length || !qualityOnly && !placeholders.valid}>
              {starting ? t("proto.evalUi.start.starting") : t("proto.evalUi.start.submit")}
            </BrandButton>
          </div></div>
        </form>
      </Dialog>
    </Radix.Portal>
  </Radix.Root>
}
