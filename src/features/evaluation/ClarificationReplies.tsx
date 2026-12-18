import { clarificationResponses, type EvalTurn } from "@/services/evaluation"
import { useT } from "@/i18n"

/** 当前用例、历史快照及运行结果共用同一组响应式字段。 */
export function ClarificationReplies({ rules, readOnlyField }: { rules: EvalTurn["rules"]; readOnlyField?: boolean }) {
  const t = useT()
  return <div className="eval-result-reply-list">
    <div className="eval-result-reply-columns" aria-hidden="true"><span /><span>{t("proto.evalUi.clarification.match")}</span><span>{t("proto.evalUi.clarification.reply")}</span></div>
    {rules.map((rule, index) => <div className="eval-result-reply-row" key={rule.id} aria-label={t("proto.evalUi.clarification.rowAria", { index: index + 1 })}>
      <span className="eval-result-number">{index + 1}</span>
      <div className="eval-result-reply-prompt"><span className="eval-result-mobile-label">{t("proto.evalUi.clarification.match")}</span>{readOnlyField ? <div className="eval-readonly-field">{rule.match}</div> : <p>{rule.match}</p>}</div>
      <div className="eval-result-reply-answer"><span className="eval-result-mobile-label">{t("proto.evalUi.clarification.reply")}</span>{readOnlyField ? <div className="eval-readonly-field">{rule.responses.map(answer => Array.isArray(answer) ? answer.join(" & ") : answer).join(" / ")}</div> : <p>{clarificationResponses(rule.responses)}</p>}</div>
    </div>)}
  </div>
}
