import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { loadSalesEvaluationDemo, useEvaluation, runPhase, runPhaseLabels, conclusionCounts, continueRun } from "@/services/evaluation"
import { resolveRerunModels } from "@/services/evaluation-models"
import { useSync } from "@/stores/sync"
import { averageQuality } from "@/vendor/build-evaluation/outcome"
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
  /** 已中止时在概览里直接继续；模型不可用时打开报告，由报告页给出提示。 */
  function resume() {
    if (!run) return
    if (resolveRerunModels(run.models, useSync.getState().models)) continueRun(objectId, run.id)
    ;(open || navigate)(reportUrl)
  }
  const status = run ? runPhaseLabels[runPhase(run)] : "已结束"
  return <section className="eval-overview" aria-label="评测" aria-busy={loading}>
    <div className="eval-overview-summary">
      <div className="eval-overview-heading">
        <h3>最近一次评测</h3>
        {run && <span className="eval-status" data-status={report?.state}>{status}</span>}
        <span className="eval-overview-case-count">用例数 <strong>{loading ? "—" : count}</strong></span>
      </div>
      <div className="eval-overview-meta">{run ? run.code : loading ? "—" : "暂无评测报告"}</div>
      {report && <dl className="eval-overview-metrics">
        <div><dt>平均分</dt><dd>{averageQuality(report.cases).score ?? "—"}</dd></div>
        <div><dt>通过</dt><dd>{counts ? `${counts.pass}/${run!.results.length}` : "—"}</dd></div>
      </dl>}
    </div>
    <div className="eval-overview-actions">
      {run && runPhase(run) === "aborted" && <Button variant="secondary" size="large" onClick={resume}>继续评测</Button>}
      {run && <Button variant="text" size="large" onClick={() => (open || navigate)(reportUrl)}>查看报告</Button>}
      <Button variant="primary" size="large" onClick={() => (open || navigate)(base)}>进入评测</Button>
    </div>
  </section>
}
