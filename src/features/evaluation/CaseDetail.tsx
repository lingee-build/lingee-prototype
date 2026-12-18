import { evaluationExecutionReason } from "@/vendor/build-evaluation/presentation"
import type { ReportHtmlData } from "@/vendor/build-evaluation/report-html"
import { ClarificationReplies } from "./ClarificationReplies"
import { useState } from "react"
import { useT } from "@/i18n"
import { BrandButton, Button, Icon, showToast } from "@/ui"
import { checkKind, checkDescription, checkOperators, checksOf, turnsOf, type EvalCase, type EvalCheck } from "@/services/evaluation"
import { downloadAttachment } from "@/services/evaluation-attachments"
import type { EvalAttachment } from "@/services/evaluation"
import { TurnCard } from "./TurnCard"


type ReportCase = ReportHtmlData["cases"][number]
type ReportCriterion = ReportCase["content"]["turns"][number]["criteria"][number]

function reportCheck(criterion: ReportCriterion): EvalCheck {
  return { id: criterion.id, kind: "natural", text: criterion.description ?? "", required: true, files: [] }
}

function Standards({ checks }: { checks: EvalCheck[] }) {
  const t = useT()
  if (!checks.length) return null
  const names: Record<string, string> = { natural: t("proto.evalUi.check.natural"), keyword: t("proto.evalUi.check.keyword"), regex: t("proto.evalUi.check.regex"), file: t("proto.evalUi.check.file") }
  const answer = checks.filter(check => checkKind(check) === "natural").map(checkDescription).filter(text => text.trim()).join("\n")
  return <section className="eval-check-editor">
    <h3 className="eval-section-title">{t("proto.evalUi.expected.answer")}</h3>
    {answer && <div className="eval-readonly-field">{answer}</div>}
    {checks.filter(check => checkKind(check) !== "natural").map(check => {
      const kind = checkKind(check)
      const method = checkOperators[check.operator || (kind === "file" ? "exists" : kind === "regex" ? "regex" : "all")]
      return <p key={check.id} className="eval-muted">{names[kind]} · {method} {check.text}</p>
    })}
  </section>
}
function Attachments({ files, label }: { files: EvalAttachment[]; label: string }) {
  const t = useT()
  if (!files.length) return null
  return <div className="eval-attachment-list"><span className="eval-muted">{label}</span>
    {files.map(file => <button key={file.id} type="button" className="eval-attachment-chip" onClick={() => {
      void downloadAttachment(file).catch(() => showToast({ variant: "error", title: t("proto.evalUi.attachment.unreadable") }))
    }}><Icon name="attachment" size="small" />{file.name}</button>)}
  </div>
}

export function CaseDetail({ value, history, embedded = false, edit, editLabel, editDisabled = false }: { value: EvalCase; history?: ReportCase; embedded?: boolean; edit?: () => void; editLabel?: string; editDisabled?: boolean }) {
  const t = useT()
  const rounds = turnsOf(value)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const allOpen = collapsed.length === 0
  return <div className="eval-conversation eval-case-detail" aria-label={t("proto.evalUi.case.detail")}>
    {!embedded && <div className="eval-toolbar"><h3>{value.code} {value.name}</h3>{edit && <BrandButton variant="primary" disabled={editDisabled} onClick={edit}>{editLabel ?? t("proto.eval.edit")}</BrandButton>}</div>}
    <Attachments files={value.attachments || []} label={t("proto.evalUi.attachment.session")} />
    {rounds.length > 1 && <div className="eval-toolbar"><h3>{t("proto.evalUi.case.turnCount", { count: rounds.length })}</h3><Button variant="ghost" onClick={() => setCollapsed(allOpen ? rounds.map(r => r.id) : [])}>{allOpen ? t("proto.evalUi.collapseAll") : t("proto.evalUi.expandAll")}</Button></div>}
    {rounds.map((turn, i) => {
      const evidence = history?.evidence.find(item => item.turn === i)
      const unsent = !!history && (!evidence || evidence.endReason === "placeholder_error")
      const previousClarification = history?.evidence.some(item => item.turn < i && item.endReason === "unexpected_clarification")
      const reason = evidence?.error ?? (previousClarification ? t("proto.evalUi.case.noClarificationReply") : history?.reason
        ? evaluationExecutionReason(history.reason) : history?.state === "ended" ? t("proto.evalUi.case.reasonNotRecorded") : t("proto.evalUi.case.notSent"))
      const reportTurn = history?.content.turns[i]
      const input = unsent ? turn.input : evidence?.input ?? reportTurn?.input ?? turn.input
      const checks = reportTurn
        ? reportTurn.criteria.map(reportCheck)
        : [...checksOf(turn), ...(rounds.length === 1 ? value.checks || [] : [])]
      const rules = reportTurn?.clarifications.map((rule, index) => ({
        id: `${turn.id}-${index}`, match: rule.question, responses: rule.answers,
      })) ?? turn.rules
      return <TurnCard key={turn.id} turnId={turn.id} number={i + 1} input={input} meta="" status={null} open={!collapsed.includes(turn.id)} toggle={() => setCollapsed(ids => ids.includes(turn.id) ? ids.filter(id => id !== turn.id) : [...ids, turn.id])}>
      <section className="eval-input-group"><h3 className="eval-section-title">{unsent ? t("proto.evalUi.case.template") : history ? t("proto.evalUi.case.sentInput") : t("proto.eval.input")}</h3>{unsent && <p className="eval-muted">{t("proto.evalUi.case.notSentReason", { reason })}</p>}<div className="eval-readonly-field">{input}</div></section>
      <Attachments files={turn.attachments} label={t("proto.evalUi.attachment.turn")} />
      {!!rules.length && <section className="eval-clarification-section"><h3 className="eval-section-title">{t("proto.evalUi.clarification.title")} <span className="eval-section-count">{t("proto.evalUi.countParen", { count: rules.length })}</span></h3><ClarificationReplies rules={rules} readOnlyField /></section>}
      <Standards checks={checks} />
      {!history && turn.sourceFields?.["diyJson 示例"] && <details className="eval-input-group">
        <summary className="eval-section-title">{t("proto.evalUi.case.sampleData")}</summary>
        <pre className="eval-readonly-field">{turn.sourceFields["diyJson 示例"]}</pre>
      </details>}
    </TurnCard>
    })}
  </div>
}
