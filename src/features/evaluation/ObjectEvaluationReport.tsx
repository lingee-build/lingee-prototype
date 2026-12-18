import { useEffect, useState } from "react"
import { useNavigate } from "react-router"
import { loadSalesEvaluationDemo, useEvaluation, isActiveRun } from "@/services/evaluation"
import { averageQuality, passRate } from "@/vendor/build-evaluation/outcome"
import { Button } from "@/ui"
import { useT } from "@/i18n"
import { buildReportData } from "./report-document"
import "./evaluation.css"
import "@/vendor/build-evaluation/evaluation.css"

export function ObjectEvaluationReport({ objectId, open }: { objectId: string; open?: (url: string) => void }) {
  const t = useT()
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
  const rate = report ? passRate(report.cases) : null
  const status = run?.awaitingContinueAt ? t("proto.evalUi.run.pendingContinue") : run?.status === "stop_unconfirmed" ? t("proto.evalUi.run.statusUnconfirmed") :
    run?.status === "judging" ? t("proto.evalUi.progress.judging") : run?.status === "stopping" ? t("proto.eval.stopping") : run && isActiveRun(run) ? t("proto.evalUi.progress.running") : t("proto.evalUi.run.ended")
  return <section className="eval-overview" aria-label={t("proto.eval.title")} aria-busy={loading}>
    <div className="eval-overview-summary">
      <div className="eval-overview-heading">
        <h3>{t("proto.evalUi.overview.latest")}</h3>
        {run && <span className="eval-status" data-status={report?.state}>{status}</span>}
        <span className="eval-overview-case-count">{t("proto.evalUi.overview.caseCount")} <strong>{loading ? "—" : count}</strong></span>
      </div>
      <div className="eval-overview-meta">{run ? run.code : loading ? "—" : t("proto.evalUi.overview.empty")}</div>
      {report && <dl className="eval-overview-metrics">
        <div><dt>{t("proto.evalUi.run.meanScore")}</dt><dd>{averageQuality(report.cases).score ?? "—"}</dd></div>
        <div><dt>{t("proto.evalUi.run.passRate")}</dt><dd>{rate === null ? "—" : `${(rate * 100).toFixed(0)}%`}</dd></div>
      </dl>}
    </div>
    <div className="eval-overview-actions">
      {run && <Button variant="text" size="large" onClick={() => (open || navigate)(`${base}?tab=reports&run=${encodeURIComponent(run.id)}&view=report`)}>{t("proto.evalUi.run.viewReport")}</Button>}
      <Button variant="primary" size="large" onClick={() => (open || navigate)(base)}>{t("proto.evalUi.overview.enter")}</Button>
    </div>
  </section>
}