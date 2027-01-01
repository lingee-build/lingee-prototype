import { clarificationResponses, type EvalTurn } from "@/services/evaluation"

/** 当前用例、历史快照及运行结果共用同一组响应式字段。 */
export function ClarificationReplies({ rules, readOnlyField }: { rules: EvalTurn["rules"]; readOnlyField?: boolean }) {
  return <div className="eval-result-reply-list">
    <div className="eval-result-reply-columns" aria-hidden="true"><span /><span>预期追问</span><span>自动回复</span></div>
    {rules.map((rule, index) => <div className="eval-result-reply-row" key={rule.id} aria-label={`追问自动回复 ${index + 1}`}>
      <span className="eval-result-number">追问 {index + 1}</span>
      <div className="eval-result-reply-prompt"><span className="eval-result-mobile-label">预期追问</span>{readOnlyField ? <div className="eval-readonly-field">{rule.match}</div> : <p>{rule.match}</p>}</div>
      <div className="eval-result-reply-answer"><span className="eval-result-mobile-label">自动回复</span>{readOnlyField ? <div className="eval-readonly-field">{rule.responses.map(answer => Array.isArray(answer) ? answer.join(" & ") : answer).join(" / ")}</div> : <p>{clarificationResponses(rule.responses)}</p>}</div>
    </div>)}
  </div>
}
