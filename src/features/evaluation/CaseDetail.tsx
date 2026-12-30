import { evaluationExecutionReason } from "@/vendor/build-evaluation/presentation"
import type { ReportHtmlData } from "@/vendor/build-evaluation/report-html"
import { ClarificationReplies } from "./ClarificationReplies"
import { useState } from "react"
import { BrandButton, Button, Icon, showToast } from "@/ui"
import { checkKind, checkDescription, checkOperators, checksOf, turnsOf, type EvalCase, type EvalCheck } from "@/services/evaluation"
import { downloadAttachment } from "@/services/evaluation-attachments"
import type { EvalAttachment, EvalComponent } from "@/services/evaluation"
import { TurnCard } from "./TurnCard"
import { PlaceholderNote } from "./PlaceholderGuide"


type ReportCase = ReportHtmlData["cases"][number]
type ReportCriterion = ReportCase["content"]["turns"][number]["criteria"][number]

function reportCheck(criterion: ReportCriterion): EvalCheck {
  return { id: criterion.id, kind: "natural", text: criterion.description ?? "", required: true, files: [] }
}

const names = { natural: "语义判断", keyword: "关键词匹配", regex: "正则匹配", file: "文件存在性" }
function Standards({ checks, component }: { checks: EvalCheck[]; component?: EvalComponent }) {
  if (!checks.length && !component) return null
  const answer = checks.filter(check => checkKind(check) === "natural").map(checkDescription).filter(text => text.trim()).join("\n")
  return <section className="eval-check-editor">
    <h3 className="eval-section-title">预期结果</h3>
    {component && <span className="eval-field-label eval-expected-part">产物表现</span>}
    {answer ? <div className="eval-readonly-field">{answer}</div> : component && <p className="eval-muted">未填写</p>}
    {checks.filter(check => checkKind(check) !== "natural").map(check => {
      const kind = checkKind(check)
      const method = checkOperators[check.operator || (kind === "file" ? "exists" : kind === "regex" ? "regex" : "all")]
      return <p key={check.id} className="eval-muted">{names[kind]} · {method} {check.text}</p>
    })}
    {component && <div className="eval-component-view"><span className="eval-field-label eval-expected-part">业务组件交互</span>
      <dl className="eval-component-fields"><dt>组件</dt><dd>{component.name}</dd><dt>模拟用户操作</dt><dd>{component.actions.map(action => <div key={action}>{action}</div>)}</dd><dt>验收条件</dt><dd>{component.checks.map(check => <div key={check}>{check}</div>)}</dd></dl>
    </div>}
  </section>
}
function Attachments({ files, label }: { files: EvalAttachment[]; label: string }) {
  if (!files.length) return null
  return <div className="eval-attachment-list"><span className="eval-muted">{label}</span>
    {files.map(file => <button key={file.id} type="button" className="eval-attachment-chip" onClick={() => {
      void downloadAttachment(file).catch(() => showToast({ variant: "error", title: "附件无法读取" }))
    }}><Icon name="attachment" size="small" />{file.name}</button>)}
  </div>
}

export function CaseDetail({ value, history, embedded = false, edit, editLabel = "编辑", editDisabled = false }: { value: EvalCase; history?: ReportCase; embedded?: boolean; edit?: () => void; editLabel?: string; editDisabled?: boolean }) {
  const rounds = turnsOf(value)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const allOpen = collapsed.length === 0
  return <div className="eval-conversation eval-case-detail" aria-label="用例详情">
    {!embedded && <div className="eval-toolbar"><h3>{value.code} {value.name}</h3>{edit && <BrandButton variant="primary" disabled={editDisabled} onClick={edit}>{editLabel}</BrandButton>}</div>}
    <Attachments files={value.attachments || []} label="会话附件" />
    {rounds.length > 1 && <div className="eval-toolbar"><h3>对话轮次（{rounds.length}）</h3><Button variant="ghost" onClick={() => setCollapsed(allOpen ? rounds.map(r => r.id) : [])}>{allOpen ? "全部折叠" : "全部展开"}</Button></div>}
    {rounds.map((turn, i) => {
      const evidence = history?.evidence.find(item => item.turn === i)
      const unsent = !!history && (!evidence || evidence.endReason === "placeholder_error")
      const previousClarification = history?.evidence.some(item => item.turn < i && item.endReason === "unexpected_clarification")
      const reason = evidence?.error ?? (previousClarification ? "用例未配置追问应答" : history?.reason
        ? evaluationExecutionReason(history.reason) : history?.state === "ended" ? "未记录发送原因" : "尚无发送记录")
      const reportTurn = history?.content.turns[i]
      const input = unsent ? turn.input : evidence?.input ?? reportTurn?.input ?? turn.input
      const checks = reportTurn
        ? reportTurn.criteria.map(reportCheck)
        : [...checksOf(turn), ...(rounds.length === 1 ? value.checks || [] : [])]
      const rules = reportTurn?.clarifications.map((rule, index) => ({
        id: `${turn.id}-${index}`, match: rule.question, responses: rule.answers,
      })) ?? turn.rules
      return <TurnCard key={turn.id} turnId={turn.id} number={i + 1} input={input} meta="" status={null} open={!collapsed.includes(turn.id)} toggle={() => setCollapsed(ids => ids.includes(turn.id) ? ids.filter(id => id !== turn.id) : [...ids, turn.id])}>
      <section className="eval-input-group"><h3 className="eval-section-title">{unsent ? "模板" : history ? "实际发送的问题" : "用户输入"}</h3>{unsent && <p className="eval-muted">本轮未发送 · {reason}</p>}<div className="eval-readonly-field">{input}</div>{(!history || unsent) && <PlaceholderNote text={[turn.input, ...checks.map(check => check.text)].join("\n")} earlier={rounds.slice(0, i).map(round => [round.input, ...checksOf(round).map(check => check.text)].join("\n"))} expected={[...checks.map(check => check.text), ...(turn.component ? [...turn.component.actions, ...turn.component.checks] : [])].join("\n")} />}</section>
      <Attachments files={turn.attachments} label="本轮附件" />
      {!!rules.length && <section className="eval-clarification-section"><h3 className="eval-section-title">追问自动回复 <span className="eval-section-count">（{rules.length}）</span></h3><ClarificationReplies rules={rules} readOnlyField /></section>}
      <Standards checks={checks} component={turn.component} />
      {!history && turn.sourceFields?.["运行参数示例"] && <details className="eval-input-group">
        <summary className="eval-section-title">运行参数示例</summary>
        <pre className="eval-readonly-field">{turn.sourceFields["运行参数示例"]}</pre>
      </details>}
    </TurnCard>
    })}
  </div>
}
