import { EvaluationJsonEditor } from "./EvaluationJsonEditor"
import { useRef, useState } from "react"
import { Icon } from "@/ui"
import { checksOf, turnsOf, type EvalCase } from "@/services/evaluation"
import { previewEvaluationCase, usesEvaluationPlaceholders, type EvaluationParameters } from "@/services/evaluation-placeholders"
import { customPlaceholderReferences, parsePlaceholderData } from "@/vendor/build-evaluation/placeholders"
const placeholderFieldPath = (field: string): string[] => field.replace(/^\[(\d+)\]/, "$1").replace(/\[(\d+)\]/g, ".$1").split(".")

/** 会话变量：某一轮用 {{名称=...}} 定义，后面的轮次用 {{var.名称}} 引用。只提示，不拦截运行。 */
export function sessionVariableWarnings(cases: EvalCase[]) {
  return cases.flatMap(item => {
    const defined = new Set<string>()
    return turnsOf(item).flatMap((turn, index) => {
      const text = [turn.input, ...checksOf(turn).map(check => check.text)].join("\n")
      const missing: string[] = []
      for (const match of text.matchAll(/\{\{([^{}]+)\}\}/g)) {
        const body = match[1].trim()
        const assigned = /^([\p{L}_][\p{L}\p{N}_]*)=/u.exec(body)
        if (assigned) { defined.add(assigned[1]); continue }
        if (body.startsWith("var.") && !defined.has(body.slice(4))) missing.push(body.slice(4))
      }
      return [...new Set(missing)].map(name => `用例「${item.name || item.code}」第 ${index + 1} 轮引用的变量「${name}」在前面的轮次中没有定义，运行时这一轮会执行失败。请先在前面的轮次用 {{${name}=...}} 定义。`)
    })
  })
}
const readField = (data: Record<string, unknown> | undefined, field: string) => {
  let value: unknown = data
  for (const key of placeholderFieldPath(field)) value = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined
  return value === undefined || value === null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value)
}
const writeField = (data: Record<string, unknown>, field: string, text: string) => {
  const next = structuredClone(data)
  const path = placeholderFieldPath(field)
  let node: Record<string, unknown> = next
  path.slice(0, -1).forEach((key, index) => {
    if (!node[key] || typeof node[key] !== "object") node[key] = /^\d+$/.test(path[index + 1]) ? [] : {}
    node = node[key] as Record<string, unknown>
  })
  node[path.at(-1)!] = text
  return next
}
import { EvaluationPlaceholderHelp } from "./EvaluationPlaceholderHelp"

export function useEvaluationPlaceholderSetup(cases: EvalCase[], sourceData?: EvaluationParameters["data"]) {
  const [text, setText] = useState(() => sourceData ? JSON.stringify(sourceData, null, 2) : "")
  const affected = cases.filter(usesEvaluationPlaceholders)
  let data: EvaluationParameters["data"] | undefined
  try { data = parsePlaceholderData(text) } catch { /* 编辑时允许暂时无效的 JSON */ }
  const previews = data ? affected.map(item => ({ item, ...previewEvaluationCase(item, data) })) : []
  const errors = [...new Set(previews.flatMap(item => item.turns.flatMap(turn => [...turn.errors, ...turn.expectedErrors])))]
  const missing = errors.flatMap(error => error.match(/^\{\{diyJson\.?(.*?)\}\}：字段不存在$/)?.[1] || [])
  const otherErrors = errors.filter(error => !/^\{\{diyJson\.?(.*?)\}\}：字段不存在$/.test(error))
  const fields = [...new Map(affected.flatMap(item => turnsOf(item).flatMap(turn =>
    [turn.input, ...checksOf(turn).map(check => check.text), ...Object.values(turn.sourceFields ?? {})].flatMap(value => customPlaceholderReferences(value))
      .map(ref => [ref.field, item.id] as const)))).keys()]
  const usage = (field: string) => affected.filter(item => turnsOf(item).some(turn => [turn.input, ...checksOf(turn).map(check => check.text), ...Object.values(turn.sourceFields ?? {})].some(value => customPlaceholderReferences(value).some(ref => ref.field === field)))).length
  const variableWarnings = sessionVariableWarnings(cases)
  return {
    affected, text, setText, previews, data, missing, otherErrors, fields, usage, variableWarnings,
    setField: (field: string, value: string) => setText(JSON.stringify(writeField(data ?? {}, field, value), null, 2)),
    valid: !!data && !errors.length,
    parameters: data && (affected.length || text.trim()) ? { data } : undefined,
  }
}

export function EvaluationPlaceholderSetup({ setup, attempted, fullscreen, onFullscreen }: { setup: ReturnType<typeof useEvaluationPlaceholderSetup>; attempted: boolean; fullscreen: boolean; onFullscreen: () => void }) {
  const help = useRef<HTMLDialogElement>(null)
  const invalid = !setup.data || (attempted && !setup.valid)
  if (!setup.affected.length && !setup.variableWarnings.length && !setup.text.trim()) return null
  return <details className="eval-placeholder-card" open={!!setup.affected.length || !!setup.variableWarnings.length}>
    <summary><strong id="evaluation-placeholder-label">运行参数</strong><Icon name="chevron-down" size="small" /></summary>
    <div className="eval-placeholder-setup">
      <div className="eval-json-surface" data-fullscreen={fullscreen ? "" : undefined}>
        <div className="eval-placeholder-toolbar">
          {fullscreen && <strong>运行参数 · JSON</strong>}
          <div className="eval-placeholder-actions">
            <button type="button" disabled={!setup.text.trim() || !setup.data} onClick={() => setup.setText(JSON.stringify(setup.data, null, 2))}><Icon name="code-lines" size="small" />格式化</button>
            <button type="button" aria-label={fullscreen ? "退出全屏" : "全屏"} onClick={onFullscreen}>
              <Icon name={fullscreen ? "fullscreen-exit" : "fullscreen-enter"} className="eval-fullscreen-icon" size="small" />{fullscreen ? "退出全屏" : "全屏"}
            </button>
          </div>
        </div>
        <div className="eval-placeholder-guide"><Icon name="info" size="small" /><p><span id="evaluation-placeholder-hint">逐项填写用例里引用的运行参数，例如单号、商品名。日期、随机数等会在发送前自动生成。</span>{" "}
          <button type="button" className="eval-placeholder-syntax-link" onClick={() => help.current?.showModal()}>参数写法</button></p></div>
        {!!setup.variableWarnings.length && <div className="eval-notice eval-variable-warnings" role="status">{setup.variableWarnings.map(warning => <p key={warning}>{warning}</p>)}<p className="eval-muted">这只是提示，仍然可以开始评测。</p></div>}
        {!!setup.fields.length && <div className="eval-parameter-form" role="group" aria-label="运行参数">
          {setup.fields.map(field => {
            const value = readField(setup.data, field)
            return <label key={field} className="eval-parameter-row" data-missing={!value || undefined}>
              <span className="eval-parameter-name">{field}<small className="eval-muted">{setup.usage(field)} 条用例引用</small></span>
              <input className="eval-parameter-input" value={value} disabled={!setup.data} placeholder="请填写" onChange={event => setup.setField(field, event.target.value)} />
              {attempted && !value && <small className="eval-field-error">请填写这个参数</small>}
            </label>
          })}
        </div>}
        <details className="eval-json-advanced" open={!setup.data || undefined}>
        <summary className="eval-muted">高级：用 JSON 编辑全部参数</summary>
        <div className="eval-json-pane">
          <div className="eval-json-editor" data-invalid={invalid}>
            <EvaluationJsonEditor value={setup.text} invalid={invalid} onChange={setup.setText} />
          </div>
          {!setup.data && <p className="eval-field-error" role="alert">请输入有效的 JSON 对象。</p>}
          <div className="eval-placeholder-diagnostics" id="evaluation-placeholder-diagnostics" role="status">
            {!!setup.missing.length && <span className="sr-only">缺少 {setup.missing.length} 个运行参数</span>}
            {setup.otherErrors.map(error => <p key={error} className="eval-field-error">{error}</p>)}
          </div>

        </div>
        </details>
        <EvaluationPlaceholderHelp drawer={help} />
        {!!setup.previews.length && <details className="eval-placeholder-preview">
          <summary className="eval-preview-heading"><Icon name="chevron-down" size="small" />预览发送内容</summary>
          {setup.previews.map(({ item, turns }) =>
            <details key={item.id} open>
              <summary>
                <Icon name="chevron-down" size="small" />
                <span className="eval-preview-name" title={item.name}>{item.name || "预览发送内容"}</span>
                <span className="eval-preview-code">{item.businessId || item.code}</span>
              </summary>
              {turns.map((turn, index) => {
                const fields = Object.entries(turn.sourceFields ?? {}).filter(([key]) => /^(session|turn):/.test(key))
                return <section key={index} className="eval-placeholder-round">
                  <strong>第 {index + 1} 轮</strong>
                  <div><b>用户输入</b><p>{turn.value}</p></div>
                  {!!turn.errors.length && <p className="eval-field-error">这一轮的用户输入缺少运行参数，无法发送。请在上方补充。</p>}
                  <PreviewAnswer criteria={turn.expected} />
                  {!!fields.length && <div><b>预期材料</b>{fields.map(([key, value]) => <p key={key}>{key} · {value}</p>)}</div>}
                  {!!turn.expectedErrors.length && <p className="eval-field-error">这一轮的预期结果缺少运行参数，无法评分。请在上方补充。</p>}
                  {!!turn.dynamic.length && <p className="eval-muted">发送前生成 · {[...new Set(turn.dynamic)].join("、")}</p>}
                </section>
              })}
            </details>
          )}
        </details>}
      </div>
    </div>
  </details>
}

function PreviewAnswer({ criteria }: { criteria: { description?: string }[] }) {
  const text = criteria.map(entry => entry.description).filter(value => value?.trim()).join("\n")
  if (!text) return null
  return <div className="eval-preview-answer"><h3>预期结果</h3><div>{text}</div></div>
}
