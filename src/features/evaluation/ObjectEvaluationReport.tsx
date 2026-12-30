import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { loadSalesEvaluationDemo, useEvaluation, runPhase, runPhaseLabels, runSubState, conclusionCounts, recheckRun } from "@/services/evaluation"
import { qualitySummary } from "@/services/evaluation-quality"
import { Button } from "@/ui"
import { buildReportData } from "./report-document"
import "./evaluation.css"
import "@/vendor/build-evaluation/evaluation.css"

export function ObjectEvaluationReport({ objectId, open }: { objectId: string; open?: (url: string) => void }) {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const request = loadSalesEvaluationDemo(objectId)
    if (!request) { setLoading(false); return }
    let active = true
    setLoading(true)
    void request.finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [objectId])
  const run = useEvaluation(state => state.runs[objectId]?.[0])
  const count = useEvaluation(state => state.cases[objectId]?.length ?? 0)
  const [kind, id] = objectId.split(":")
  const base = `/dev/${kind}/${encodeURIComponent(id)}/evaluation`
  const report = run && buildReportData(run)
  const counts = run ? conclusionCounts(run) : undefined
  const reportUrl = run ? `${base}?tab=reports&run=${encodeURIComponent(run.id)}&view=report` : base
  const [notice, setNotice] = useState("")
  const phase = run ? runPhase(run) : undefined
  const subState = run ? runSubState(run) : ""
  const summary = run ? qualitySummary(run.results) : undefined
  const status = phase ? runPhaseLabels[phase] : "已结束"
  /** 异常：重新确认用例是否已停止，确认后转为未完成。 */
  function recheck() {
    if (!run) return
    const error = recheckRun(objectId, run.id)
    setNotice(error ?? "已确认用例已停止。")
  }
  return <section className="eval-overview" aria-label="评测" aria-busy={loading}>
    <div className="eval-overview-summary">
      <div className="eval-overview-heading">
        <h3>最近一次评测</h3>
        {run && <span className="eval-status" data-status={report?.state}>{status}</span>}
        {(phase === "aborted" || phase === "abnormal") && subState && <span className="eval-muted eval-report-substate">{subState}</span>}
        <span className="eval-overview-case-count">用例数 <strong>{loading ? "—" : count}</strong></span>
      </div>
      <div className="eval-overview-meta">{run ? run.code : loading ? "—" : "暂无评测报告"}</div>
      {report && <dl className="eval-overview-metrics">
        <div><dt>平均分</dt><dd>{summary?.mean ?? "—"}</dd></div>
        <div><dt>通过</dt><dd>{counts ? `${counts.pass}/${run!.results.length}` : "—"}</dd></div>
      </dl>}
      {notice && <p className="eval-muted" role="status">{notice}</p>}
    </div>
    <div className="eval-overview-actions">
      {/* 继续评测在报告页确认：报告页负责确认弹窗、模型和名额检查。 */}
      {phase === "aborted" && <Button variant="secondary" size="large" onClick={() => (open || navigate)(reportUrl)}>继续评测</Button>}
      {phase === "abnormal" && <Button variant="secondary" size="large" onClick={recheck}>重新确认</Button>}
      {run && <Button variant="text" size="large" onClick={() => (open || navigate)(reportUrl)}>查看报告</Button>}
      <Button variant="primary" size="large" onClick={() => (open || navigate)(base)}>进入评测</Button>
    </div>
  </section>
}
