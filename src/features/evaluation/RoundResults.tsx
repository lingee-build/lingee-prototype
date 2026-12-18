import { ClarificationReplies } from "./ClarificationReplies"
import { clarificationResponses } from "@/services/evaluation"
import { CheckTypeIcon } from "./CheckTypeIcon"
import { sessionAttachmentTip } from "./attachment-help"
import { AttachmentRow } from "./AttachmentRow"
import { useState } from "react"
import { TurnCard } from "./TurnCard"
import { downloadAttachment } from "@/services/evaluation-attachments"
import { Button, showToast, Icon, Tooltip } from "@/ui"
import { tSync, useT, type Translate } from "@/i18n"
import { clarificationText, responseText, fileCheckTime, executionIssues, checkKind, checkOperators, checkDescription, aggregateChecks, checksOf, executionLabel, verdictLabel, type CheckResult, type EvalCheck, turnsOf, type EvalTurnResult, type EvalTurn, type EvalResult, type EvalAttachment } from "@/services/evaluation"
function resultRounds(result: EvalResult): EvalTurnResult[] {
  return result.roundResults || turnsOf(result).map(turn => ({ ...turn, status: result.status, response: result.response, evidence: result.evidence, clarification: "" }))
}
const attachmentLabel = (t: Translate, label: string) => label === "会话附件" ? t("proto.evalUi.attachment.session") : label === "本轮附件" ? t("proto.evalUi.attachment.turn") : label === "附件" ? t("proto.evalUi.attachment.title") : label
export function Files({ files, label }: { files: EvalAttachment[]; label: string }) {
  const t = useT()
  const tip = sessionAttachmentTip()
  return files.length ? <div className="eval-message"><div className="eval-field-heading"><strong>{attachmentLabel(t, label)}</strong>{label === "会话附件" && <Tooltip value={tip}><button type="button" className="eval-field-help" aria-label={tip}><Icon name="help" size="small" /></button></Tooltip>}</div><div className="eval-attachments">{files.map(f => <AttachmentRow key={f.id} file={f} download={() => { void downloadAttachment(f).catch(() => showToast({ variant: "error", title: t("proto.evalUi.attachment.unreadable") })) }} />)}</div></div> : null
}
const checkTypeNames = (t: Translate) => ({ natural: t("proto.evalUi.check.natural"), keyword: t("proto.evalUi.check.keyword"), regex: t("proto.evalUi.check.regex"), file: t("proto.evalUi.check.file") })
const verdictText = (t: Translate, verdict: "passed" | "failed" | "unknown" | "na" | "skipped") => t(`proto.evalUi.verdict.${verdict}`)
export function CheckResults({ checks, results, label }: { checks: EvalCheck[]; results?: CheckResult[]; label: string }) {
  const t = useT()
  if (!checks.length) return null
  return <section className="eval-check-results"><h3 className="eval-section-title">{label} <span className="eval-section-count">{t("proto.evalUi.countParen", { count: checks.length })}</span></h3>
    {checks.some(c => ["keyword", "regex"].includes(checkKind(c))) && <p className="eval-muted">{t("proto.evalUi.check.keywordScope")}</p>}
    {checks.some(c => checkKind(c) === "file") && <p className="eval-muted">{t("proto.evalUi.check.fileScope")}</p>}
    {checks.map((check, index) => {
    const result = results?.find(c => c.id === check.id)
    const kind = checkKind(check)
    return <details className="eval-result-standard" key={check.id}>
      <summary><span className="eval-result-number">{index + 1}</span><div className="eval-result-check-content">
        <div className="eval-result-check-heading"><span className="eval-result-check-kind"><CheckTypeIcon kind={kind} />{checkTypeNames(t)[kind]}</span>{kind !== "natural" && <span>{checkMethod(check)}</span>}</div>
        {kind === "keyword" ? <div className="eval-result-keywords">{check.text.split("\n").map(v => v.trim()).filter(Boolean).map((v, i) => <span className="eval-keyword" key={i}>{v}</span>)}</div> : <div className={kind === "regex" || kind === "file" ? "eval-check-literal" : undefined}>{kind === "natural" ? checkDescription(check) : check.text}</div>}
      </div><span className="eval-status" data-status={result?.verdict}>{result ? verdictText(t, result.verdict) : t("proto.evalUi.verdict.noResult")}</span></summary>
      <dl className="eval-result-evidence"><dt>{t("proto.evalUi.check.actual")}</dt><dd>{result?.actual || t("proto.evalUi.check.noActual")}</dd><dt>{t("proto.eval.evidence")}</dt><dd>{result?.evidence || t("proto.evalUi.check.noEvidence")}</dd>{kind === "file" && result?.fileEvidence && <><dt>{t("proto.evalUi.check.filePath")}</dt><dd>{result.fileEvidence.path}</dd><dt>{t("proto.evalUi.check.checkedAt")}</dt><dd>{fileCheckTime(result.fileEvidence)}</dd></>}</dl>
    </details>
  })}</section>
}
function checkMethod(check: EvalCheck) {
  const kind = checkKind(check)
  return kind === "natural" ? tSync("proto.evalUi.check.byDescription") : checkOperators[check.operator || (kind === "file" ? "exists" : kind === "regex" ? "regex" : "all")]
}
function checkText(checks: EvalCheck[], results?: CheckResult[]): string {
  const t = tSync
  return checks.map((c, index) => { const r = results?.find(x => x.id === c.id); return `${t("proto.evalUi.check.numbered", { index: index + 1 })}\n${t("proto.evalUi.check.type")}${checkTypeNames(t)[checkKind(c)]}\n${t("proto.evalUi.check.method")}${checkMethod(c)}\n${t("proto.evalUi.check.content")}${checkKind(c) === "natural" ? checkDescription(c) : c.text}\n${t("proto.evalUi.check.verdict")}${r ? verdictText(t, r.verdict) : t("proto.evalUi.verdict.noResult")}\n${t("proto.evalUi.check.actual")}${r?.actual || t("proto.evalUi.check.noActual")}\n${t("proto.eval.evidence")}${r?.evidence || t("proto.evalUi.check.noEvidence")}` }).join("\n\n")
}

function ruleText(rule: EvalTurn["rules"][number], index: number) {
  return `澄清回复配置 ${index + 1}\n预期追问：${rule.match}\n自动回复：${clarificationResponses(rule.responses)}`
}
export function turnState(turn: ReturnType<typeof resultRounds>[number]) {
  if (["pending", "running", "cancelled", "skipped"].includes(turn.status)) return turn.status
  if (turn.status === "blocked") return "unknown"
  const results = "checkResults" in turn ? turn.checkResults as CheckResult[] | undefined : undefined
  if (results?.length) return aggregateChecks(results)
  return checksOf(turn).length ? "noResult" : "done"
}
function turnText(turn: ReturnType<typeof resultRounds>[number], t: Translate) {
  const state = turnState(turn)
  return ["pending", "running", "cancelled", "skipped"].includes(state)
    ? t(`proto.eval.${state}`)
    : state === "done" ? t("proto.eval.completed") : t(`proto.evalUi.verdict.${state}`)
}
export function RoundResults({ result }: { result: EvalResult }) {
  const t = useT()
  const rounds = resultRounds(result)
  const [expanded, setExpanded] = useState<Record<string, { status: string; open: boolean }>>({})
  const isOpen = (turn: typeof rounds[number]) => expanded[turn.id]?.status === turn.status ? expanded[turn.id].open : ["running", "failed", "blocked"].includes(turn.status) || ("checkResults" in turn && !!(turn.checkResults as CheckResult[] | undefined)?.some(c => ["failed", "unknown"].includes(c.verdict)))
  const allExpanded = rounds.every(isOpen)
  const setAll = (open: boolean) => setExpanded(Object.fromEntries(rounds.map(turn => [turn.id, { status: turn.status, open }])))
  return <div className="eval-conversation">
    <Files files={result.attachments || []} label="会话附件" />
    <div className="eval-toolbar"><h3>{t("proto.evalUi.turn.roundsTitle", { count: rounds.length })}</h3><div className="eval-actions">{rounds.length > 1 && <Button variant="ghost" onClick={() => setAll(!allExpanded)}>{allExpanded ? t("proto.evalUi.collapseAll") : t("proto.evalUi.expandAll")}</Button>}</div></div>
    {rounds.map((turn, i) => <TurnCard key={turn.id} turnId={turn.id} number={i + 1} input={turn.input}
      meta={isOpen(turn) ? "" : [turn.attachments.length && t("proto.evalUi.turn.metaAttachments", { count: turn.attachments.length }), turn.rules.length && t("proto.evalUi.turn.metaRules", { count: turn.rules.length }), checksOf(turn).length && t("proto.evalUi.turn.metaChecks", { count: checksOf(turn).length })].filter(Boolean).join(" · ")}
      status={<span className="eval-status" data-status={["passed", "failed", "unknown"].includes(turnState(turn)) ? turnState(turn) : undefined}>{turnText(turn, t)}</span>}
      open={isOpen(turn)} toggle={() => setExpanded(prev => ({ ...prev, [turn.id]: { status: turn.status, open: !isOpen(turn) } }))}>

      <div className="eval-input-group"><div className="eval-message eval-report-text-field"><strong>{t("proto.eval.input")}</strong><p>{turn.input}</p></div>
      <Files files={turn.attachments} label="附件" /></div>
      {!!turn.rules.length && <details className="eval-result-rules"><summary className="eval-section-title">{t("proto.evalUi.clarification.title")} <span className="eval-section-count">{t("proto.evalUi.countParen", { count: turn.rules.length })}</span></summary>
        <ClarificationReplies rules={turn.rules} />
      </details>}
      <details className="eval-message" open><summary>{t("proto.evalUi.clarification.process")}</summary><p>{clarificationText(turn)}</p></details>
      {"issue" in turn && turn.issue && <div className="eval-message"><strong>{t("proto.evalUi.execution.issue")}</strong><dl className="eval-result-evidence"><dt>{t("proto.evalUi.execution.stage")}</dt><dd>{executionIssues[turn.issue].stage}</dd><dt>{t("proto.evalUi.execution.reason")}</dt><dd>{executionIssues[turn.issue].reason}</dd><dt>{t("proto.evalUi.execution.action")}</dt><dd>{executionIssues[turn.issue].action}</dd></dl></div>}
      <div className="eval-message eval-report-text-field"><strong>{t("proto.evalUi.execution.actualReply")}</strong><p>{responseText(turn, text => t(text))}</p></div>
      <CheckResults label={t("proto.eval.expected")} checks={checksOf(turn)} results={"checkResults" in turn ? turn.checkResults as CheckResult[] : undefined} />
      {!("checkResults" in turn && (turn.checkResults as CheckResult[] | undefined)?.length) && <div className="eval-message"><strong>{t("proto.eval.evidence")}</strong><p>{turn.evidence ? t(turn.evidence) : turn.status === "skipped" ? t("proto.evalUi.execution.skippedTurn") : turn.status === "cancelled" ? t("proto.evalUi.execution.stoppedTurn") : t("proto.eval.waiting")}</p></div>}
    </TurnCard>)}
  </div>
}
export function reportBody(result: EvalResult, t: (key: string) => string) {
  const translate = t as Translate
  return `${result.name}\n用例编号：${result.id}\n执行：${executionLabel(result)} · 结论：${verdictLabel(result)}\n会话附件：${(result.attachments || []).map(f => f.name).join("、") || "无"}\n` + resultRounds(result).map((turn, i) => `第 ${i + 1} 轮：${turnText(turn, translate)}\n用户输入：${turn.input}\n附件：${turn.attachments.map(f => f.name).join("、") || "无"}\n澄清回复配置：${turn.rules.map(ruleText).join("\n\n") || "无"}\n本次澄清过程：${clarificationText(turn)}\n工具返回：${turn.toolResult || "未记录"}\n回复：${responseText(turn, translate)}\n评测标准：\n${checkText(checksOf(turn), "checkResults" in turn ? turn.checkResults as CheckResult[] : undefined)}\n依据：${turn.evidence ? translate(turn.evidence) : turn.status === "skipped" ? "本轮未执行。" : turn.status === "cancelled" ? "本轮已停止，未生成判定依据。" : translate("proto.eval.waiting")}`).join("\n\n")
}