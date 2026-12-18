import { evaluationRegex, normalizeEvaluationText, suggestEvaluationRegex as suggestRegex } from "@/services/evaluation-text"
import { useId, useState } from "react"
import { BrandButton } from "@/ui"
import { useT } from "@/i18n"

export { suggestEvaluationRegex as suggestRegex } from "@/services/evaluation-text"

export function RegexAssistant({ apply, close, exclude = false }: { apply: (pattern: string) => void; close: () => void; exclude?: boolean }) {
  const t = useT()
  const id = useId()
  const [intent, setIntent] = useState("")
  const [result, setResult] = useState<ReturnType<typeof suggestRegex>>()
  const [error, setError] = useState("")
  const [sample, setSample] = useState("")
  const match = result ? evaluationRegex(result.pattern).exec(normalizeEvaluationText(sample)) : null
  return <section className="eval-regex-assistant" aria-label={t("proto.evalUi.regex.title")}>
      <label htmlFor={`${id}-intent`}>{exclude ? t("proto.evalUi.regex.intentExclude") : t("proto.evalUi.regex.intentInclude")}</label>
      <textarea id={`${id}-intent`} autoFocus rows={2} value={intent} placeholder={t("proto.evalUi.regex.intentPlaceholder")} onChange={e => { setIntent(e.target.value); setResult(undefined); setError("") }} />
      <div className="eval-regex-actions"><BrandButton variant={result ? "auxiliary" : "primary"} disabled={!intent.trim()} onClick={() => {
        const next = suggestRegex(intent.trim())
        setResult(next)
        setError(next ? "" : t("proto.evalUi.regex.generateFailed"))
      }}>{result ? t("proto.evalUi.regex.regenerate") : t("proto.evalUi.regex.generate")}</BrandButton></div>
      {error && <p role="alert" className="eval-field-error">{error}</p>}
      {result && <>
        <label htmlFor={`${id}-pattern`}>{t("proto.evalUi.regex.pattern")}</label>
        <textarea id={`${id}-pattern`} rows={2} readOnly value={result.pattern} className="eval-check-literal" />
        <p className="eval-muted">{result.explanation}</p>
        <label htmlFor={`${id}-sample`}>{t("proto.evalUi.regex.sample")}</label>
        <textarea id={`${id}-sample`} rows={2} placeholder={t("proto.evalUi.regex.samplePlaceholder")} value={sample} onChange={e => setSample(e.target.value)} />
        <p className="eval-muted" role="status">{match ? t("proto.evalUi.regex.matched", { text: match[0] || t("proto.evalUi.regex.emptyText") }) : sample ? t("proto.evalUi.regex.noMatch") : t("proto.evalUi.regex.emptySample")}</p>
      </>}
      {result && <div className="eval-regex-actions"><BrandButton variant="primary" onClick={() => { if (result) { apply(result.pattern); close() } }}>{t("proto.evalUi.regex.apply")}</BrandButton></div>}
  </section>
}