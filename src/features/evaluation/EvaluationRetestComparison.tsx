import { useId, useState } from "react"
import { Button, Icon } from "@/ui"
import { caseContentKey, turnsOf, caseConclusion, caseScore, type EvalResult, type EvalRun } from "@/services/evaluation"
import { qualityOf } from "@/services/evaluation-quality"

/** 对比以结论为准：通过 / 未通过 / 无结论（执行失败、未执行、仍在执行）。 */
function resultStatus(result: EvalResult) {
  const kind = caseConclusion(result).kind
  return kind === "pass" ? "pass" : kind === "fail" ? "fail" : "none"
}

const resultLabel = (result: EvalResult) => ({ pass: "通过", fail: "未通过", none: "无结论" })[resultStatus(result)]

function conclusionChange(before: EvalResult, after: EvalResult) {
  const was = resultStatus(before), now = resultStatus(after)
  if (now === "pass") return was === "pass" ? "仍通过" : "转为通过"
  if (now === "fail") return was === "fail" ? "仍未通过" : "新增未通过"
  return "本次无结论"
}

/**
 * 与上次对比：只对比两次报告都有的用例。重跑沿用来源报告的模型、运行参数和 SaaS 连接器，
 * 一般可以直接比较分数；条件不同（模型、评分规则、用例内容）时只对比结论，并写明原因。
 */
export function EvaluationRetestComparison({ source, current, open, onToggle, onSource }: {
  source: EvalRun
  current: EvalRun
  open: boolean
  onToggle: () => void
  onSource: (id?: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const id = useId()
  const old = new Map(source.results.map(item => [item.id, item]))
  const oldCases = new Map(source.caseSnapshot?.cases.map(item => [item.id, item]))
  const nextCases = new Map(current.caseSnapshot?.cases.map(item => [item.id, item]))
  const reasons = [
    (!source.models || !current.models) && "缺少模型记录",
    !!source.models && !!current.models && JSON.stringify(source.models) !== JSON.stringify(current.models) && "执行或评分模型不同",
    (source.checkPolicySnapshot !== current.checkPolicySnapshot || JSON.stringify(source.scoring) !== JSON.stringify(current.scoring)) && "评分规则不同",
    JSON.stringify(source.placeholderData ?? {}) !== JSON.stringify(current.placeholderData ?? {}) && "运行参数不同",
    (source.mcpSource ?? "") !== (current.mcpSource ?? "") && "SaaS 连接器不同",
    source.environment !== current.environment && "执行环境不同",
  ].filter((reason): reason is string => !!reason)
  const rows = current.results.flatMap(after => {
    const before = old.get(after.id)
    if (!before) return []
    const oldCase = oldCases.get(after.id)
    const newCase = nextCases.get(after.id)
    const changed = JSON.stringify(turnsOf(before).map(t => t.input)) !== JSON.stringify(turnsOf(after).map(t => t.input)) ||
      !!oldCase && !!newCase && caseContentKey([oldCase]) !== caseContentKey([newCase])
    const previousScore = caseScore(before)
    const score = caseScore(after)
    const delta = !reasons.length && !changed && previousScore !== undefined && score !== undefined ? Number((score - previousScore).toFixed(1)) : null
    const resultChanged = resultStatus(before) !== resultStatus(after) || !!delta || qualityOf(before).issue !== qualityOf(after).issue
    const issue = resultStatus(after) !== "pass" || !!qualityOf(after).issue
    const change = conclusionChange(before, after)
    return [{ id: after.id, before, after, previousScore, score, delta, changed, resultChanged, issue, change, improved: change === "转为通过" }]
  })
  const changedCount = rows.filter(row => row.changed).length
  const deltaNote = reasons.length ? `两次评测的条件不同（${reasons.join("；")}），只对比结论，不显示分差。`
    : changedCount ? `${changedCount} 条用例的内容有变化，这些用例只对比结论，不显示分差。` : ""
  const partial = rows.length !== source.results.length || rows.length !== current.results.length
  const relevant = (row: typeof rows[number]) => row.changed || row.resultChanged || row.issue
  const canFilter = rows.length > 5 && rows.some(row => !relevant(row))
  const visible = rows.filter(row => !canFilter || showAll || relevant(row))
    .sort((a, b) => Number(b.issue) - Number(a.issue) || Number(b.improved) - Number(a.improved))
  const count = rows.filter(row => row.resultChanged).length
  const tally = (change: string) => rows.filter(row => row.change === change).length
  const status = (result: EvalResult, score: number | undefined) => <span className="eval-diff-result" data-outcome={resultStatus(result) === "none" ? "unknown" : resultStatus(result)}>
    {resultLabel(result)}{score !== undefined && <span>{score}</span>}
  </span>
  const rowView = (row: typeof rows[number]) => <li key={row.id} className="eval-diff-case eval-diff-columns">
    <span className="eval-diff-name">{row.after.name} <small>{row.after.businessId || row.after.code}</small></span>
    {status(row.before, row.previousScore)}
    <span className="eval-diff-current" data-changed={resultStatus(row.before) !== resultStatus(row.after) || !!row.delta}>{status(row.after, row.score)}</span>
    <span><span className="eval-diff-change" data-change={row.change}>{row.change}</span>{row.delta ? <strong className="eval-diff-delta" data-direction={row.delta > 0 ? "up" : "down"}> {row.delta > 0 ? "+" : ""}{row.delta}</strong> : null}</span>
    {row.changed && <small className="eval-diff-changed">用例内容有变化</small>}
  </li>
  return <>
    <div className="eval-report-tools"><div className="eval-retest-heading" data-expanded={open}>
      <span className="eval-retest-origin">由 <button type="button" className="eval-diff-link eval-retest-source-code" aria-label={`打开来源报告 ${source.code}`} onClick={() => onSource()}>{source.code}</button> 重跑生成</span>
      <button type="button" className="eval-retest-disclosure" aria-expanded={open} aria-controls={id} aria-label="与来源报告对比" onClick={onToggle}>
        <span className="eval-retest-headline">转为通过 {tally("转为通过")} · 仍未通过 {tally("仍未通过")} · 新增未通过 {tally("新增未通过")}{count ? "" : " · 结果无变化"}</span>
        <Icon name="chevron-down" size="small" />
      </button>
    </div></div>
    <section className="eval-retest-panel" hidden={!open}>
    <section id={id} hidden={!open} className="eval-retest" aria-label="与上次对比">
      <div className="eval-diff-summary">
        <span>对比用例 <strong>{rows.length}</strong></span>
        <span>转为通过 <strong>{tally("转为通过")}</strong></span>
        <span>仍未通过 <strong>{tally("仍未通过")}</strong></span>
        <span>新增未通过 <strong>{tally("新增未通过")}</strong></span>
        <span>本次无结论 <strong>{tally("本次无结论")}</strong></span>
      </div>
      {partial && <p className="eval-diff-note">本次重跑 {current.results.length} 条用例，来源报告 {source.results.length} 条，只对比两次都有的 {rows.length} 条。</p>}
      {source.objectContentSummary !== current.objectContentSummary && <p className="eval-diff-note">本次重跑使用了新版被测对象。</p>}
      {deltaNote && <p className="eval-diff-note">{deltaNote}</p>}
      <div className="eval-diff-toolbar">
        {!visible.length && <p className="eval-diff-note" role="status">暂无变化或待排查问题</p>}
        {canFilter && <Button variant="secondary" className="eval-diff-filter" aria-pressed={!showAll} onClick={() => setShowAll(value => !value)}><span className="eval-diff-filter-indicator" aria-hidden="true" />仅看变化和问题</Button>}
      </div>
      {!!visible.length && <>
        <div className="eval-diff-columns eval-diff-column-labels"><span>评测用例</span><span>来源报告</span><span>本次重跑</span><span>结论变化 / 分差</span></div>
        <ul className="eval-diff-list">{visible.map(rowView)}</ul>
      </>}
    </section>
    </section>
  </>
}
