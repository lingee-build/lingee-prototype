import { useEffect, useState, type ReactNode } from "react"
import { Button } from "@/ui"
import { useT } from "@/i18n"
import { type EvalRun } from "@/services/evaluation"
import { pointsScopeNote, pointsSourceText, pointsText, refreshRunPoints, resumeRunPoints, runPoints } from "@/services/evaluation-points"

type Demonstration = "normal" | "pending" | "unavailable" | "exhausted"

export function RunPointsSummary({ objectId, run, duration }: { objectId: string; run: EvalRun; duration?: ReactNode }) {
  const t = useT()
  const demonstrations = [["pending", t("proto.evalUi.points.pending")], ["unavailable", t("proto.evalUi.points.unavailable")], ["exhausted", t("proto.evalUi.points.exhausted")]] as const
  const [demonstration, setDemonstration] = useState<Demonstration>("normal")
  const loading = run.pointsQuery?.status === "loading"

  useEffect(() => () => resumeRunPoints(objectId, run.id), [objectId, run.id])

  function simulate(mode: Demonstration) {
    if (loading) return
    setDemonstration(mode)
    if (mode === "normal") resumeRunPoints(objectId, run.id)
    void refreshRunPoints(objectId, run.id, mode)
  }

  return <div className="eval-run-points">
    <div className="eval-meta-line">
      <p className="eval-muted eval-run-points-value" aria-live="polite" aria-atomic="true">{t("proto.evalUi.points.thisRun")} · {pointsText(runPoints(run))}{pointsSourceText(run) && ` · ${pointsSourceText(run)}`}</p>
      {duration}
    </div>
    <details className="eval-points-demo" aria-label={t("proto.evalUi.points.demoAria")}>
      <summary>{t("proto.evalUi.points.demoTitle")}<span className="eval-beta">{t("proto.evalUi.prototypeOnly")}</span></summary>
      <div className="eval-actions eval-points-demo-actions">
        {demonstrations.map(([mode, label]) => <Button key={mode} size="small" disabled={loading} aria-pressed={demonstration === mode} onClick={() => simulate(mode)}>{t("proto.evalUi.points.simulate", { label })}</Button>)}
        <Button size="small" variant="text" disabled={loading || demonstration === "normal"} onClick={() => simulate("normal")}>{t("proto.evalUi.points.resume")}</Button>
      </div>
      <p className="eval-muted" role="status">{demonstration === "normal"
        ? t("proto.evalUi.points.demoHint")
        : t(loading ? "proto.evalUi.points.switching" : "proto.evalUi.points.demoActive", { label: demonstrations.find(([mode]) => mode === demonstration)?.[1] ?? "" })}</p>
    </details>
    <p className="eval-muted eval-points-scope">{pointsScopeNote}</p>
  </div>
}