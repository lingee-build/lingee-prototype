import { useEffect, useRef, useState } from "react"
import { Dialog as Radix } from "radix-ui"
import { EvaluationPlaceholderSetup, useEvaluationPlaceholderSetup } from "./EvaluationPlaceholderSetup"
import { useEvaluation, type EvalCase, type EvalRun } from "@/services/evaluation"
import type { EvaluationParameters } from "@/services/evaluation-placeholders"
import { BrandButton, Dialog, DropdownMenu, Icon, Tooltip } from "@/ui"
import { InfoTip } from "./InfoTip"
import { useT } from "@/i18n"
import { useSync } from "@/stores/sync"
import { EvaluationModelSelect } from "./EvaluationModelSelect"
import { resolveEvaluationModels, resolveRerunModels, evaluationModelText, type EvalModelIds, type EvalModelSnapshot, type EvalRunModels } from "@/services/evaluation-models"

const salesDemoObject = "skill:sale-order-management-eval-demo"
const salesDemoParameters: EvaluationParameters["data"] = {
  order: { no: "XSDD-240817-000013", amount: "5.00" },
  product: { name: "绿茶", qty: "2", amount: "4.00" },
}

export function RunEvaluationDialog({ objectId, qualityOnly, cases, sourceRun, name, count, totalCaseCount, scope, initial, defaults, rerun, originalModels, missingCount, onClose, onStart }: {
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
  // 上次选择：这个产物最近一份报告用的连接器，仍在可选列表里时默认选中，并标「上次选择」。
  const lastSource = useEvaluation.getState().runs[objectId]?.find(run => run.mcpSource)?.mcpSource
  const lastChoice = lastSource && sources.some(source => source.name === lastSource) ? lastSource : undefined
  const [mcpSource, setMcpSource] = useState(() => sourceRun ? sourceRun.mcpSource ?? "" : sources.length === 1 ? sources[0].name : lastChoice ?? "")
  const [attempted, setAttempted] = useState(false)
  const [error, setError] = useState("")
  const close = () => { if (!submitting.current) onClose() }
  const modelError = (id: string) => !ready ? undefined : !models.length ? t("proto.eval.models.empty")
    : !id ? t(rerun ? "proto.eval.models.legacy" : "proto.eval.models.required")
    : !models.some(model => model.id === id) ? t("proto.eval.models.unavailable") : undefined
  const resolve = () => rerun ? resolveRerunModels(originalModels, useSync.getState().models) : resolveEvaluationModels(selection, useSync.getState().models)
  const defaultParameters = objectId === salesDemoObject && !qualityOnly && !sourceRun ? salesDemoParameters : undefined
  const placeholders = useEvaluationPlaceholderSetup(qualityOnly ? [] : cases, sourceRun?.placeholderData ?? defaultParameters)
  // 重跑沿用来源报告的设置且不能修改：来源报告缺少需要的值时，无法重跑。
  const lockedGap = !rerun || qualityOnly ? undefined
    : placeholders.emptyFields.length ? `来源报告缺少运行参数「${placeholders.emptyFields.join("」「")}」，无法重跑。要更换设置，请点「运行评测」。`
    : sources.length && !mcpSource ? "来源报告缺少 SaaS 连接器，无法重跑。要更换设置，请点「运行评测」。"
    : !placeholders.valid ? "来源报告的运行参数无法用于当前用例，无法重跑。要更换设置，请点「运行评测」。"
    : undefined
  const valid = Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 5 && (qualityOnly || placeholders.valid) && !lockedGap && ready && !!resolve() && (!!selection.execution || additional.length>0)
  async function start(event: React.FormEvent) {
    event.preventDefault()
    if (submitting.current) return
    setAttempted(true)
    if (!qualityOnly && sources.length > 1 && !mcpSource) {
      document.getElementById("eval-mcp-source")?.focus()
      return
    }
    if (!valid) {
      if (!qualityOnly && !rerun && !placeholders.valid) {
        document.querySelector<HTMLElement>(".eval-run-dialog .eval-json-editor .cm-content")?.focus()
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
      if (executions.some(model=>!model)) throw new Error("所选执行模型已不可用，请重新选择。")
      await onStart(resolved, {concurrency, executions: executions as EvalModelSnapshot[], parameters: mcpSource ? { data: placeholders.data ?? {}, mcpSource } : placeholders.parameters})
    }
    catch (error) { setError(error instanceof Error ? error.message : t("proto.eval.models.startFailed")) }
    finally { submitting.current = false; setStarting(false) }
  }
  return <Radix.Root open modal onOpenChange={open => { if (!open) close() }}>
    <Radix.Portal>
      <Radix.Overlay data-component="dialog-overlay" className="eval-run-overlay" />
      <Dialog fit title={"运行评测"} width={`min(${placeholders.affected.length ? 720 : 560}px, calc(100vw - 32px))`} className="eval-run-dialog" onClose={close}
        // 弹窗里打开了「占位符写法」等抽屉时，Esc 只关最上层的抽屉，不连带关闭运行弹窗。
        onEscapeKeyDown={event => { const drawers = document.querySelectorAll<HTMLDialogElement>("dialog[open]"); if (!drawers.length) return; event.preventDefault(); drawers[drawers.length - 1].close() }}>
        <form className="eval-run-setup" onSubmit={start} aria-busy={starting}>
          <div className="eval-run-scroll">
          <dl className="eval-run-context">
            <div><dt>被测对象</dt><dd>{name}</dd></div>
            <div><dt>执行用例数</dt><dd>{!sourceRun && count === totalCaseCount ? "全量用例" : `${qualityOnly ? "待补评用例" : scope} · ${count} 条用例`}</dd></div>
          </dl>
          {(qualityOnly || rerun) && <p className="eval-run-note">{qualityOnly ? "沿用原业务证据，只为缺少有效分数的用例补评。" : <>重跑沿用来源报告的用例、运行参数、模型、评分标准和 SaaS 连接器，只换成最新的被测对象，不能修改。改了用例或要换设置，请用「运行评测」。</>}</p>}
          {!!missingCount && <p className="eval-run-note" role="status">{t("proto.eval.models.deletedCases", { count: missingCount })}</p>}
          <div className="eval-run-settings">
          {rerun ? (["execution", "judging"] as const).map(role => <div className="eval-model-field" key={role}>
            <span>{t(`proto.eval.models.${role}`)}</span><span className="eval-run-locked-value">{evaluationModelText(originalModels?.[role])}</span>
          </div>) : (["execution", "judging"] as const).map(role => <EvaluationModelSelect key={role}
            label={role==="execution"?"执行模型":"评分模型"}
            multiple={role==="execution" ? [selection.execution,...additional].filter(Boolean) : undefined}
            onMultipleChange={ids=>{modelSelectionEdited.current=true;setSelection(current=>({...current,execution:ids[0]||""}));setAdditional(ids.slice(1))}}
            value={selection[role]} models={models} disabled={starting || !ready}
            defaultId={defaults[role]} defaultLabel={t(`proto.eval.models.${role}Default`)}
            error={modelError(selection[role])}
            onChange={id => { modelSelectionEdited.current=true; setSelection(current => ({ ...current, [role]: id })); setError("") }} />)}
          <div className="eval-model-field eval-concurrency-field"><label htmlFor="eval-concurrency">并发数<InfoTip label="并发数说明" text="同时执行的用例条数，最多 5 条。调大能更快跑完，但被测对象和业务服务的压力也更大。" /></label><div className="eval-concurrency-stepper"><Tooltip value="最少 1 条" inactive={starting||concurrency>1} className="eval-concurrency-tip"><button type="button" aria-label="减少并发数" disabled={starting||concurrency<=1} onClick={()=>setConcurrency(n=>n-1)}>−</button></Tooltip><input id="eval-concurrency" aria-label="并发数" inputMode="numeric" value={concurrency} disabled={starting} onChange={e=>setConcurrency(Math.max(1,Math.min(5,Math.trunc(Number(e.target.value))||1)))}/><Tooltip value="最多 5 条" inactive={starting||concurrency<5} className="eval-concurrency-tip"><button type="button" aria-label="增加并发数" disabled={starting||concurrency>=5} onClick={()=>setConcurrency(n=>n+1)}>+</button></Tooltip></div></div>

          </div>
          {(additional.length > 0 || !rerun && selection.judging === selection.execution) && <div className="eval-run-model-notice"><Icon name="info" size="small" /><div>{additional.length > 0 && <p>将生成 {additional.length + 1} 份报告。<InfoTip label="多模型说明" text={`已选 ${additional.length + 1} 个执行模型，每个模型各运行一次，共享本次评测的并发上限。`} /></p>}{!rerun && selection.judging === selection.execution && <p id="evaluation-model-judge-hint">执行与评分使用同一模型，可能有相似的判断偏差。建议换用其他模型评分。</p>}</div></div>}
          {!qualityOnly && <div className="eval-model-field eval-mcp-source-field">
            <label id="eval-mcp-source-label" htmlFor="eval-mcp-source">SaaS 连接器<InfoTip label="连接器说明" text="仅用于本次运行。" /></label>
            {sourceRun ? <div className="eval-run-locked-value eval-mcp-source-name" role="group" aria-labelledby="eval-mcp-source-label">{mcpSource || "未记录"}</div> : <DropdownMenu placement="bottom-start" gutter={6}>
              <DropdownMenu.Trigger id="eval-mcp-source" className="eval-model-trigger" disabled={starting || !!sourceRun || !sources.length}
                aria-labelledby="eval-mcp-source-label eval-mcp-source-value" aria-describedby="evaluation-mcp-source-hint"
                aria-invalid={attempted && sources.length > 1 && !mcpSource}>
                <span id="eval-mcp-source-value" className="eval-mcp-source-name" data-placeholder={!mcpSource ? "" : undefined}>{mcpSource || "请选择 SaaS 连接器"}</span>{mcpSource && mcpSource === lastChoice && <span className="eval-last-choice">上次选择</span>}
                <Icon name="chevron-down" size="small" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content className="kcode-model-selector__popover eval-model-popover eval-mcp-source-popover">
                {sources.map(source => <DropdownMenu.Item key={source.name} role="menuitemradio" aria-checked={mcpSource === source.name}
                  className="kcode-model-selector__model-option eval-mcp-source-option" onSelect={() => setMcpSource(source.name)}>
                  <div className="eval-mcp-source-copy"><span className="eval-mcp-source-name" data-slot="dropdown-menu-item-label">{source.name}{source.name === lastChoice && <span className="eval-last-choice">上次选择</span>}</span>
                    <span data-slot="dropdown-menu-item-description">{source.description}</span></div>
                  {mcpSource === source.name && <Icon name="check" size="small" />}
                </DropdownMenu.Item>)}
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu>}
            <p id="evaluation-mcp-source-hint" role="status" className={attempted && sources.length > 1 && !mcpSource ? "eval-field-error" : "eval-muted"}>
              {!sources.length ? "当前沙箱没有适用于此被测对象的 SaaS 连接器。" : attempted && !mcpSource ? "请选择 SaaS 连接器" : ""}
            </p>
          </div>}
          {!qualityOnly && <EvaluationPlaceholderSetup locked={rerun} setup={placeholders} attempted={attempted} />}
          {lockedGap && <p className="eval-field-error" role="alert">{lockedGap}</p>}
          {!ready && <p role="status" className="eval-muted">{t("proto.eval.models.loading")}</p>}
          {error && <p className="eval-field-error" role="alert">{error}</p>}
          </div>
          <div className="eval-run-dialog-actions"><div className="eval-paired-actions">
            <button className="eval-dialog-cancel" type="button" disabled={starting} onClick={close}>取消</button>
            <BrandButton variant="primary" type="submit" disabled={starting || !ready || !count || !models.length || !!lockedGap || !qualityOnly && !rerun && !placeholders.valid}>
              {starting ? "正在开始…" : "开始评测"}
            </BrandButton>
          </div></div>
        </form>
      </Dialog>
    </Radix.Portal>
  </Radix.Root>
}
