import { EvaluationPlaceholderFields } from "./EvaluationPlaceholderFields"
import { EvaluationJsonEditor } from "./EvaluationJsonEditor"
import { useRef, useState } from "react"
import { Icon } from "@/ui"
import { useT } from "@/i18n"
import type { EvalCase } from "@/services/evaluation"
import { previewEvaluationCase, usesEvaluationPlaceholders, type EvaluationParameters } from "@/services/evaluation-placeholders"
import { parsePlaceholderData } from "@/vendor/build-evaluation/placeholders"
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
  return {
    affected, text, setText, previews, data, missing, otherErrors,
    valid: !!data && !errors.length,
    parameters: data && (affected.length || text.trim()) ? { data } : undefined,
  }
}

export function EvaluationPlaceholderSetup({ setup, attempted, fullscreen, onFullscreen }: { setup: ReturnType<typeof useEvaluationPlaceholderSetup>; attempted: boolean; fullscreen: boolean; onFullscreen: () => void }) {
  const t = useT()
  const help = useRef<HTMLDialogElement>(null)
  const invalid = !setup.data || (attempted && !setup.valid)
  return <details className="eval-placeholder-card" open={!!setup.affected.length}>
    <summary><strong id="evaluation-placeholder-label">{t("proto.evalUi.placeholder.title")}</strong><Icon name="chevron-down" size="small" /></summary>
    <div className="eval-placeholder-setup">
      <div className="eval-json-surface" data-fullscreen={fullscreen ? "" : undefined}>
        <div className="eval-placeholder-toolbar">
          {fullscreen && <strong>{t("proto.evalUi.placeholder.jsonTitle")}</strong>}
          <div className="eval-placeholder-actions">
            <button type="button" disabled={!setup.text.trim() || !setup.data} onClick={() => setup.setText(JSON.stringify(setup.data, null, 2))}><Icon name="code-lines" size="small" />{t("proto.evalUi.placeholder.format")}</button>
            <button type="button" aria-label={fullscreen ? t("proto.evalUi.report.exitFullscreen") : t("proto.evalUi.report.fullscreen")} onClick={onFullscreen}>
              <Icon name={fullscreen ? "fullscreen-exit" : "fullscreen-enter"} className="eval-fullscreen-icon" size="small" />{fullscreen ? t("proto.evalUi.report.exitFullscreen") : t("proto.evalUi.report.fullscreen")}
            </button>
          </div>
        </div>
        <div className="eval-placeholder-guide"><Icon name="info" size="small" /><p><span id="evaluation-placeholder-hint">{t("proto.evalUi.placeholder.hint")}</span>{" "}
          <button type="button" className="eval-placeholder-syntax-link" onClick={() => help.current?.showModal()}>{t("proto.evalUi.placeholder.syntax")}</button></p></div>
        <EvaluationPlaceholderFields cases={setup.affected} data={setup.data} />
        <div className="eval-json-pane">
          <div className="eval-json-editor" data-invalid={invalid}>
            <EvaluationJsonEditor value={setup.text} invalid={invalid} onChange={setup.setText} />
          </div>
          {!setup.data && <p className="eval-field-error" role="alert">{t("proto.evalUi.placeholder.invalidJson")}</p>}
          <div className="eval-placeholder-diagnostics" id="evaluation-placeholder-diagnostics" role="status">
            {!!setup.missing.length && <span className="sr-only">{t("proto.evalUi.placeholder.missingFields", { count: setup.missing.length })}</span>}
            {setup.otherErrors.map(error => <p key={error} className="eval-field-error">{error}</p>)}
          </div>

        </div>
        <EvaluationPlaceholderHelp drawer={help} />
        {!!setup.previews.length && <details className="eval-placeholder-preview">
          <summary className="eval-preview-heading"><Icon name="chevron-down" size="small" />{t("proto.evalUi.placeholder.preview")}</summary>
          {setup.previews.map(({ item, turns }) =>
            <details key={item.id} open>
              <summary>
                <Icon name="chevron-down" size="small" />
                <span className="eval-preview-name" title={item.name}>{item.name || t("proto.evalUi.placeholder.preview")}</span>
                <span className="eval-preview-code">{item.businessId || item.code}</span>
              </summary>
              {turns.map((turn, index) => {
                const fields = Object.entries(turn.sourceFields ?? {}).filter(([key]) => /^(session|turn):/.test(key))
                return <section key={index} className="eval-placeholder-round">
                  <strong>{t("proto.evalUi.turn.label", { index: index + 1 })}</strong>
                  <div><b>{t("proto.eval.input")}</b><p>{turn.value}</p></div>
                  {!!turn.errors.length && <p className="eval-field-error">{t("proto.evalUi.placeholder.inputError")}</p>}
                  <PreviewAnswer criteria={turn.expected} />
                  {!!fields.length && <div><b>{t("proto.evalUi.placeholder.expectedMaterial")}</b>{fields.map(([key, value]) => <p key={key}>{key} · {value}</p>)}</div>}
                  {!!turn.expectedErrors.length && <p className="eval-field-error">{t("proto.evalUi.placeholder.expectedError")}</p>}
                  {!!turn.dynamic.length && <p className="eval-muted">{t("proto.evalUi.placeholder.generatedBeforeSend", { fields: [...new Set(turn.dynamic)].join(t("proto.evalUi.listSeparator")) })}</p>}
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
  const t = useT()
  const text = criteria.map(entry => entry.description).filter(value => value?.trim()).join("\n")
  if (!text) return null
  return <div className="eval-preview-answer"><h3>{t("proto.evalUi.expected.answer")}</h3><div>{text}</div></div>
}
