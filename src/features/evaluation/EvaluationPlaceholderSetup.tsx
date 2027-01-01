import { useState } from "react"
import { PlaceholderGuideLink } from "./PlaceholderGuide"
import { EvaluationJsonEditor } from "./EvaluationJsonEditor"
import { Button, Icon } from "@/ui"
import { InfoTip } from "./InfoTip"
import { checksOf, turnsOf, type EvalCase } from "@/services/evaluation"
import { previewEvaluationCase, usesEvaluationPlaceholders, type EvaluationParameters } from "@/services/evaluation-placeholders"
import { customPlaceholderReferences, parsePlaceholderData } from "@/vendor/build-evaluation/placeholders"
const placeholderFieldPath = (field: string): string[] => field.replace(/^\[(\d+)\]/, "$1").replace(/\[(\d+)\]/g, ".$1").split(".")

/** 提示里的用例名：去掉演示用例名末尾的「（…场景）」说明。 */
const caseLabel = (item: EvalCase) => (item.name || item.code || "").replace(/[（(][^（()）]*场景[)）]$/u, "")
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
      return [...new Set(missing)].map(name => `用例「${caseLabel(item)}」第 ${index + 1} 轮引用了会话变量「${name}」，但前面的轮次没有定义，运行时这条用例会执行失败。请用 {{${name}=…}} 先定义。`)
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
/** 用例里引用的全部运行参数字段。 */
const parameterFields = (cases: EvalCase[]) => [...new Set(cases.filter(usesEvaluationPlaceholders).flatMap(item => turnsOf(item).flatMap(turn =>
  [turn.input, ...checksOf(turn).map(check => check.text), ...Object.values(turn.sourceFields ?? {})].flatMap(value => customPlaceholderReferences(value)).map(ref => ref.field))))]
export function useEvaluationPlaceholderSetup(cases: EvalCase[], sourceData?: EvaluationParameters["data"]) {
  // 默认用 JSON 填写：预填所有运行参数的骨架，用户只需要填值；没有值的字段写成空字符串。
  const [data, setData] = useState<EvaluationParameters["data"]>(() => parameterFields(cases).reduce(
    (current, field) => readField(current, field) ? current : writeField(current, field, ""), sourceData ? structuredClone(sourceData) : {}))
  // JSON 填写：和逐项填写共用同一份数据；JSON 无效时不能开始评测，也不能切回逐项填写。
  const [mode, setMode] = useState<"form" | "json">("json")
  const [text, setTextState] = useState(() => JSON.stringify(data, null, 2))
  const [jsonInvalid, setJsonInvalid] = useState(false)
  const setText = (value: string) => {
    setTextState(value)
    try { setData(parsePlaceholderData(value)); setJsonInvalid(false) } catch { setJsonInvalid(true) }
  }
  const affected = cases.filter(usesEvaluationPlaceholders)
  const previews = affected.map(item => ({ item, ...previewEvaluationCase(item, data) }))
  const errors = [...new Set(previews.flatMap(item => item.turns.flatMap(turn => [...turn.errors, ...turn.expectedErrors])))]
  const missingPattern = /^\{\{diyJson\.?(.*?)\}\}：字段不存在$/
  // 预期结果里只能用运行参数：日期、随机数、会话变量要到发送前才有值，开始评测前无法确定预期结果。
  const expectedOnlyPattern = /^(\{\{.+?\}\})：预期答案仅支持静态 diyJson$/
  const expectedOnly = previews.flatMap(({ item, turns }) => turns.flatMap((turn, index) => {
    const tokens = [...new Set(turn.expectedErrors.flatMap(error => error.match(expectedOnlyPattern)?.[1] ?? []))]
    return tokens.length ? [`用例「${caseLabel(item)}」第 ${index + 1} 轮的预期结果用了 ${tokens.join("、")}，这里只能用运行参数。请改为文字描述，例如"与第 1 轮的单号一致"。`] : []
  }))
  const missing = errors.flatMap(error => error.match(missingPattern)?.[1] || [])
  const otherErrors = [...expectedOnly, ...errors.filter(error => !missingPattern.test(error) && !expectedOnlyPattern.test(error))]
  const fields = [...new Map(affected.flatMap(item => turnsOf(item).flatMap(turn =>
    [turn.input, ...checksOf(turn).map(check => check.text), ...Object.values(turn.sourceFields ?? {})].flatMap(value => customPlaceholderReferences(value))
      .map(ref => [ref.field, item.id] as const)))).keys()]
  const usage = (field: string) => affected.filter(item => turnsOf(item).some(turn => [turn.input, ...checksOf(turn).map(check => check.text), ...Object.values(turn.sourceFields ?? {})].some(value => customPlaceholderReferences(value).some(ref => ref.field === field)))).length
  const emptyFields = fields.filter(field => !readField(data, field).trim())
  const variableWarnings = sessionVariableWarnings(cases)
  return {
    affected, previews, data, missing, otherErrors, fields, usage, emptyFields, variableWarnings,
    mode, text, setText, jsonInvalid, expectedOnlyPattern,
    toJson: () => { setTextState(JSON.stringify(data, null, 2)); setJsonInvalid(false); setMode("json") },
    toForm: () => { if (!jsonInvalid) setMode("form") },
    format: () => { if (!jsonInvalid) setTextState(JSON.stringify(data, null, 2)) },
    setField: (field: string, value: string) => setData(current => writeField(current, field, value)),
    valid: !jsonInvalid && !errors.length && !emptyFields.length,
    parameters: affected.length || Object.keys(data).length ? { data } : undefined,
  }
}

/** 运行参数：逐项填写用例里引用的参数。重跑时沿用来源报告的值，只读展示。 */
export function EvaluationPlaceholderSetup({ setup, attempted, locked }: { setup: ReturnType<typeof useEvaluationPlaceholderSetup>; attempted: boolean; locked?: boolean }) {
  if (!setup.affected.length && !setup.variableWarnings.length) return null
  const sendHint = locked ? "这一轮的用户输入缺少运行参数，无法发送。" : "这一轮的用户输入缺少运行参数，无法发送。请在上方补充。"
  const expectedHint = locked ? "这一轮的预期结果缺少运行参数，无法评分。" : "这一轮的预期结果缺少运行参数，无法评分。请在上方补充。"
  const expectedOnlyHint = "这一轮的预期结果里只能用运行参数，请修改用例。"
  const json = setup.mode === "json" && !locked
  return <section className="eval-placeholder-card" aria-labelledby="evaluation-placeholder-label">
    <h3 id="evaluation-placeholder-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 44, margin: 0, fontSize: "inherit" }}><span className="eval-placeholder-title">运行参数{!locked && !!setup.fields.length && (json
      ? <Button size="small" className="eval-json-toggle" disabled={setup.jsonInvalid} title={setup.jsonInvalid ? "JSON 有误，修正后才能切回" : undefined} onClick={setup.toForm}>逐项填写</Button>
      : <Button size="small" icon="code-lines" className="eval-json-toggle" onClick={setup.toJson}>以 JSON 格式填写</Button>)}</span><PlaceholderGuideLink section="运行参数" icon /></h3>
    <div className="eval-placeholder-setup">
      {!!setup.variableWarnings.length && <div className="eval-notice eval-variable-warnings" role="status">{setup.variableWarnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
      {json && <div className="eval-json-pane">
        <div className="eval-json-toolbar"><span className="eval-muted">全部运行参数，按 JSON 填写</span><button type="button" className="eval-link-button" disabled={setup.jsonInvalid} onClick={setup.format}>格式化</button></div>
        <div className="eval-json-editor" data-invalid={setup.jsonInvalid || (attempted && !!setup.emptyFields.length)}>
          <EvaluationJsonEditor value={setup.text} invalid={setup.jsonInvalid} onChange={setup.setText} />
        </div>
        {setup.jsonInvalid && <p className="eval-field-error" role="alert">请输入有效的 JSON 对象。</p>}
        {!setup.jsonInvalid && !!setup.emptyFields.length && <p className={attempted ? "eval-field-error" : "eval-muted"}>还没填写：{setup.emptyFields.join("、")}</p>}
      </div>}
      {!json && !!setup.fields.length && <div className="eval-parameter-form" role="group" aria-labelledby="evaluation-placeholder-label">
        {setup.fields.map(field => {
          const value = readField(setup.data, field)
          const empty = !value.trim()
          return <label key={field} className="eval-parameter-row" data-missing={!locked && empty || undefined}>
            <span className="eval-parameter-name">{field}<small className="eval-muted">{setup.usage(field)} 条用例引用</small></span>
            <input className="eval-parameter-input" data-parameter-field={field} value={value} readOnly={locked}
              placeholder={locked ? undefined : "请填写"} aria-invalid={!locked && attempted && empty || undefined}
              onChange={event => setup.setField(field, event.target.value)} />
            {!locked && attempted && empty && <small className="eval-field-error">请填写这个参数</small>}
          </label>
        })}
      </div>}
      {!locked && !!setup.otherErrors.length && <div className="eval-placeholder-diagnostics" id="evaluation-placeholder-diagnostics" role="status">
        {setup.otherErrors.map(error => <p key={error} className="eval-field-error">{error}</p>)}
      </div>}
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
                {!!turn.errors.length && <p className="eval-field-error">{sendHint}</p>}
                <PreviewAnswer criteria={turn.expected} />
                {!!fields.length && <div><b>预期材料</b>{fields.map(([key, value]) => <p key={key}>{key} · {value}</p>)}</div>}
                {!!turn.expectedErrors.length && <p className="eval-field-error">{turn.expectedErrors.some(error => setup.expectedOnlyPattern.test(error)) ? expectedOnlyHint : expectedHint}</p>}
                {!!turn.dynamic.length && <p className="eval-muted">发送前生成 · {[...new Set(turn.dynamic)].join("、")}</p>}
              </section>
            })}
          </details>
        )}
      </details>}
    </div>
  </section>
}

function PreviewAnswer({ criteria }: { criteria: { description?: string }[] }) {
  const text = criteria.map(entry => entry.description).filter(value => value?.trim()).join("\n")
  if (!text) return null
  return <div className="eval-preview-answer"><h3>预期结果</h3><div>{text}</div></div>
}
