import { useId, useState } from "react"
import { Button, Icon } from "@/ui"
import { useT } from "@/i18n"
import { caseContentKey, turnsOf, type EvalResult, type EvalRun } from "@/services/evaluation"
import { qualityOf } from "@/services/evaluation-quality"

type Result = EvalResult | undefined

function resultStatus(result: Result) {
  if (!result || result.status === "skipped" || result.status === "cancelled") return "not-executed"
  const quality = qualityOf(result)
  if (quality.state === "质量通过") return "pass"
  if (quality.state === "质量未通过") return "fail"
  return "unknown"
}

export function EvaluationRetestComparison({ source, current, open, onToggle, onSource }: {
  source: EvalRun
  current: EvalRun
  open: boolean
  onToggle: () => void
  onSource: (id?: string) => void
}) {
  const t = useT()
  const [showAll, setShowAll] = useState(false)
  const [showMissed, setShowMissed] = useState(false)
  const id = useId()
  const resultLabel = (result: Result, missing: string) => {
    if (!result) return missing
    const status = resultStatus(result)
    return status === "not-executed" ? t("proto.evalUi.retest.notExecuted") : status === "unknown" ? qualityOf(result).state : t(`proto.evalUi.verdict.${status}`)
  }
  const old = new Map(source.results.map(item => [item.id, item]))
  const next = new Map(current.results.map(item => [item.id, item]))
  const oldCases = new Map(source.caseSnapshot?.cases.map(item => [item.id, item]))
  const nextCases = new Map(current.caseSnapshot?.cases.map(item => [item.id, item]))
  const rows = [...new Set([...old.keys(), ...next.keys()])].map(id => {
    const before = old.get(id)
    const after = next.get(id)
    const oldCase = oldCases.get(id)
    const newCase = nextCases.get(id)
    const missed = !!before && resultStatus(after) === "not-executed"
    const previous = before && qualityOf(before)
    const quality = after && qualityOf(after)
    const delta = previous?.total != null && quality?.total != null ? quality.total - previous.total : null
    const changed = !!before && !!after && (
      JSON.stringify(turnsOf(before).map(t => t.input)) !== JSON.stringify(turnsOf(after).map(t => t.input)) ||
      !!oldCase && !!newCase && caseContentKey([oldCase]) !== caseContentKey([newCase])
    )
    const resultChanged = !missed && (resultStatus(before) !== resultStatus(after) || !!delta || previous?.issue !== quality?.issue)
    const issue = resultStatus(after) !== "not-executed" && (resultStatus(after) !== "pass" || !!quality?.issue)
    return { id, before, after, missed, delta, changed, resultChanged, issue, improved: resultStatus(before) === "fail" && resultStatus(after) === "pass" }
  })
  const reasons = [
    (source.status !== "completed" || current.status !== "completed") && t("proto.evalUi.retest.reasonIncomplete"),
    rows.some(row => !row.before || !row.after) && t("proto.evalUi.retest.reasonScope"),
    JSON.stringify(source.models) !== JSON.stringify(current.models) && t("proto.evalUi.retest.reasonModel"),
    (source.checkPolicySnapshot !== current.checkPolicySnapshot || JSON.stringify(source.scoring) !== JSON.stringify(current.scoring)) && t("proto.evalUi.retest.reasonRules"),
    rows.some(row => row.changed) && t("proto.evalUi.retest.reasonVersion"),
    (source.environment !== current.environment || source.concurrency !== current.concurrency) && t("proto.evalUi.retest.reasonEnvironment"),
    (!source.models || !source.caseSnapshot || !current.caseSnapshot) && t("proto.evalUi.retest.reasonMissing"),
  ].filter(Boolean)
  const compared = rows.filter(row => !row.missed)
  const missed = rows.filter(row => row.missed)
  const relevant = (row: typeof rows[number]) => row.changed || row.resultChanged || row.issue
  const canFilter = compared.length > 5 && compared.some(row => !relevant(row))
  const visible = compared.filter(row => !canFilter || showAll || relevant(row))
    .sort((a, b) => Number(b.issue) - Number(a.issue) || Number(b.improved) - Number(a.improved))
  const count = rows.filter(row => row.resultChanged).length
  const status = (result: Result, missing: string) => <span className="eval-diff-result" data-outcome={resultStatus(result)}>
    {resultLabel(result, missing)}{result && qualityOf(result).total != null && <span>{qualityOf(result).total}</span>}
  </span>
  const rowView = (row: typeof rows[number]) => <li key={row.id} className="eval-diff-case eval-diff-columns">
    <span className="eval-diff-name">{(row.after ?? row.before)?.name} <small>{(row.after ?? row.before)?.businessId || (row.after ?? row.before)?.code}</small></span>
    {status(row.before, t("proto.evalUi.retest.notInSource"))}
    <span className="eval-diff-current" data-changed={resultStatus(row.before) !== resultStatus(row.after) || !!row.delta}>{status(row.after, t("proto.evalUi.retest.notInThisRun"))}</span>
    <span>{!reasons.length && row.delta ? <strong className="eval-diff-delta" data-direction={row.delta > 0 ? "up" : "down"}>{row.delta > 0 ? "+" : ""}{row.delta}</strong> : row.improved ? t("proto.evalUi.retest.turnedPass") : "—"}</span>
    {row.changed && <small className="eval-diff-changed">{t("proto.evalUi.retest.caseChanged")}</small>}
  </li>
  const renderCases = (items: typeof rows) => <>
    <div className="eval-diff-columns eval-diff-column-labels"><span>{t("proto.evalUi.tabs.casesLabel")}</span><span>{t("proto.evalUi.retest.sourceReport")}</span><span>{t("proto.evalUi.retest.thisRetest")}</span><span>{t("proto.evalUi.retest.scoreDelta")}</span></div>
    <ul className="eval-diff-list">{items.map(rowView)}</ul>
  </>
  return <>
    <div className="eval-report-tools"><div className="eval-retest-heading" data-expanded={open}>
      <button type="button" className="eval-retest-disclosure" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span>{t("proto.evalUi.retest.title")}</span><span className="eval-retest-headline">{count ? t("proto.evalUi.retest.changed", { count }) : t("proto.evalUi.retest.unchanged")}{!!missed.length && ` · ${t("proto.evalUi.retest.missed", { count: missed.length })}`}</span>
        <Icon name="chevron-down" size="small" />
      </button>
      <Button variant="ghost" className="eval-diff-link eval-retest-source-code" aria-label={t("proto.evalUi.retest.openSource", { code: source.code ?? "" })} onClick={() => onSource()}>{t("proto.evalUi.retest.sourceReport")} {source.code}</Button>
    </div></div>
    <section className="eval-retest-panel" hidden={!open}>
    <section id={id} hidden={!open} className="eval-retest" aria-label={t("proto.evalUi.retest.aria")}>
      <div className="eval-diff-summary">
        <span>{t("proto.evalUi.retest.coverage")} <strong>{compared.filter(row => row.before).length}/{source.results.length}</strong></span>
        <span>{t("proto.evalUi.retest.turnedPass")} <strong>{rows.filter(row => row.improved).length}</strong></span>
        <span>{t("proto.evalUi.retest.stillIssue")} <strong>{rows.filter(row => row.issue).length}</strong></span>
        <span>{t("proto.evalUi.retest.missedLabel")} <strong>{missed.length}</strong></span>
      </div>
      {source.objectContentSummary !== current.objectContentSummary && <p className="eval-diff-note">{t("proto.evalUi.retest.newTarget")}</p>}
      {!!reasons.length && <p className="eval-diff-note">{t("proto.evalUi.retest.reasons", { reasons: reasons.join(t("proto.evalUi.retest.reasonSeparator")) })}</p>}
      <div className="eval-diff-toolbar">
        {!visible.length && <p className="eval-diff-note" role="status">{t("proto.evalUi.retest.empty")}</p>}
        {canFilter && <Button variant="secondary" className="eval-diff-filter" aria-pressed={!showAll} onClick={() => setShowAll(value => !value)}><span className="eval-diff-filter-indicator" aria-hidden="true" />{t("proto.evalUi.retest.changesOnly")}</Button>}
      </div>
      {!!visible.length && renderCases(visible)}
      {!!missed.length && <><Button variant="ghost" aria-expanded={showMissed} onClick={() => setShowMissed(value => !value)}>{showMissed ? t("proto.evalUi.retest.hideMissed") : t("proto.evalUi.retest.showMissed")}{t("proto.evalUi.countParen", { count: missed.length })}</Button>{showMissed && renderCases(missed)}</>}
    </section>
    </section>
  </>
}