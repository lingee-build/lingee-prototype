import { Marked } from "marked"
import chartLibrary from "./foundation-chart-library.json"
import { reportRuntime, runtimeIntegrity } from "./foundation-report-runtime"
import { foundationReportStyle } from "./foundation-report-style"
import {exportText} from "./export-text"
import {qualitySections,type Quality,type Observation} from "./quality-report"
import { caseOutcome, outcomeLabels, scoringLabels, scoringStatus } from "./outcome"
import { evaluationDuration, evaluationTime, evaluationCaseTitle, evaluationCaseCode, evaluationExecutionReason, isEvaluationClarificationAuthBlocked } from "./presentation"
import { evidenceFields, unexpectedClarificationText } from "./evidence-fields"
import type { Criterion, EvaluationReportData } from "./contracts"
import { evaluationReportText, evaluationRoundTitle } from "./report-text"

export const evaluationReportScriptHashes = [chartLibrary.integrity, runtimeIntegrity].map(hash => `'${hash}'`).join(" ")

export type ReportHtmlData = {
  concurrency?: number
  code: string
  sourceAppVersion?: string
  datasetName?: string
  targetKind?: "skill" | "agent"
  generatedAt?: number
  mode?: string
  sourceRunId?: string
  state: string
  revision: number
  scoringPolicy?: {version:string}
  startedAt: number
  endedAt?: number
  /** 中止和等待的时长，总耗时不计入。 */
  pausedMs?: number
  /** 已中止时的原因与提示。 */
  abort?: { title: string; message: string }
  lastActivityAt?: number
  executionModel: { name: string }
  judgeModel: { name: string }
  intervals: { kind: string; start: number; end?: number; startEstimated?: boolean }[]
  billing: EvaluationReportData["billing"]
  attachmentNames?: Record<string, string>
  cases: {
    code: string
    /** 用例结论：通过 / 未通过 / 执行失败 / 未执行，带原因和"源头 + 操作"提示。 */
    conclusion?: { kind: string; label: string; reason?: string; hint?: string }
    retries?: number
    sessionId?: string
    state: string
    reason?: string
    checkingInput?: boolean
    executionElapsedMs?:number
    executionCredits?:number
    qualityElapsedMs?:number
    quality?:Quality
    clarificationDiagnostics?: unknown[]
    startedAt?: number
    endedAt?: number
    content: {
      name: string
      externalCaseId?: string
      attachments: string[]
      turns: {
        input: string
        sourceFields?: Record<string, string>
        attachments: string[]
        criteria: Criterion[]
        clarifications: { question: string; answers: (string | string[])[] }[]
      }[]
    }
    evidence: {
      id: string
      turn: number
      artifacts?:{id?:string;path:string;text?:string;reason?:string}[]
      observation?:Observation
      reply: string | null
      complete: boolean
      endReason?: string
      error?: string
      input?: string
      records: { id: string; kind: string; value: unknown }[]
    }[]
  }[]
}
const escape = (value: unknown) =>
  exportText(String(value ?? "")).replace(
    /[&<>"']/g,
    (value) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[value]!,
  )
const reportMarkdown = new Marked({
  renderer: {
    html(token) { return escape(token.text) },
    link(token) { return this.parser.parseInline(token.tokens) },
    image(token) { return escape(token.text) },
  },
})
const labels: Record<string, string> = {
  ended: "已处理",
  pending: "排队中",
  running: "执行中",
  judging: "评分中",
}
export function evaluationReportHtml(
  run: ReportHtmlData,
  name = "",
  translate?: (value: string) => string,
  language = "zh-CN",
) {
  if (run.state !== "ended") throw new Error("EVALUATION_REPORT_NOT_FINAL")
  return evaluationReportPreviewHtml(run, name, translate, "standalone", language)
}

export function evaluationReportPreviewHtml(
  run: ReportHtmlData,
  name = "",
  translator: ((value: string) => string) | undefined = undefined,
  placement: "standalone" | "embedded" | "archive" = "standalone",
  language = "zh-CN",
  focusSession?: string,
) {
  const translate = translator ?? evaluationReportText(language)
  const live = run.state !== "ended"
  const completed = run.cases.filter(item => item.state === "ended").length
  const stage = (item: ReportHtmlData["cases"][number]) =>
    item.state === "judging" && item.quality?.status === "pending" ? "评分中" : labels[item.state] ?? item.state
  const t = (value: string) => escape(translate(value))
  const outcomeTag = (item: ReportHtmlData["cases"][number]) => {
    if (item.conclusion && item.conclusion.kind !== "active") {
      const css = ({pass:"pass",fail:"fail",error:"env",skipped:"neutral"} as Record<string,string>)[item.conclusion.kind] ?? "neutral"
      return `<span class="case-status case-status-${css}" title="${escape(item.conclusion.hint ?? "")}">${t(item.conclusion.label)}${item.conclusion.reason ? " · " + t(item.conclusion.reason) : ""}</span>`
    }
    const outcome = caseOutcome(item.quality)
    if (outcome === "unscored") {
      const status = scoringStatus(item)
      const active = live && item.state !== "ended" && status !== "scoring_failed"
      const label = status ? scoringLabels[status] : active ? stage(item) : scoringLabels.not_scored
      const authBlocked = label === scoringLabels.not_scored && isEvaluationClarificationAuthBlocked(item.reason)
      const statusText = authBlocked ? `${t(label)} · ${t("澄清环节中止")}` : t(label)
      return `<span class="case-status ${status === "scoring_failed" ? "case-status-fail" : active ? "case-status-active" : "case-status-neutral"}">${statusText}</span>`
    }
    return `<span class="case-status case-status-${outcome === "blocked" ? "env" : outcome}">${t(outcomeLabels[outcome])}</span>`
  }
  const blockBanner = (item: ReportHtmlData["cases"][number]) => {
    if (item.quality?.status !== "complete" || !item.quality.blocked) return ""
    return `<div class="env-block-banner"><div class="env-block-banner-title">${t("执行失败 · 环境问题")}</div><div class="env-block-reason">${t(
      item.quality.dimensions[0]?.reason ?? "",
    )}</div><div class="env-block-hint">${t("评测环境异常，本条按 0 分计入，不代表技能有问题。修复后点「继续评测」，用真实得分替换 0 分。")}</div></div>`
  }
  const attachments = (ids: string[], label: string) =>
    ids.length
      ? `<p class="muted">${t(label)} · ${ids.map((id, index) => escape(run.attachmentNames?.[id] ?? `${translate("附件")} ${index + 1}`)).join("、")}</p>`
      : ""
  const quality = qualitySections(run.cases,t,escape,translate,language)
  const tocLink = (id: string, label: string) =>
    `<a class="toc-link" href="#${id}" title="${label}">${label}</a>`
  const tocItem = (id: string, label: string, children = "") =>
    `<li>${tocLink(id, label)}${children ? `<ul class="toc-sub">${children}</ul>` : ""}</li>`
  const tocSection = (id: string, label: string, children: string[]) =>
    `<details open><summary>${tocLink(id, t(label))}</summary><ul class="toc-sub">${children.join("")}</ul></details>`
  const toc = [
    tocSection("conclusion", "一、评测结论", [
      tocItem("assessment", t("1.1 结论")),
      tocItem("issues", t("1.2 问题清单")),
      tocItem("dimensions", t("1.3 各维度得分")),
    ]),
    tocSection("details", "二、逐例结果", run.cases.map((item, index) =>
      tocItem(`case-${index}`, escape(`${evaluationCaseCode(item)} ${item.content.name}`)),
    )),
    tocSection("appendix", "附录", [
      tocItem("metrics", quality.performanceTitle),
      ...(placement === "embedded" ? [] : [tocItem("rules", t("附录 B 评分标准（Foundation M2R1）"))]),
    ]),
  ].join("")
  const ticking = live && run.endedAt === undefined && placement === "embedded"
  const end = run.endedAt ?? (ticking ? Date.now() : run.lastActivityAt)
  const elapsed = end !== undefined && end >= run.startedAt ? Math.max(0, end - run.startedAt - (run.pausedMs ?? 0)) : undefined
  const duration = (value?: number) => escape(evaluationDuration(value, language))
  const totalDuration = ticking
    ? `<span data-elapsed-since="${escape(run.startedAt + (run.pausedMs ?? 0))}">${duration(elapsed ?? 0)}</span>`
    : duration(elapsed)
  const credits = (value?: number | null) => value?.toFixed(2) ?? t("未记录或未结算")
  const incomplete = `<small>${t("统计未完整")}</small>`
  const stageCredits = (stage: "execution" | "judgment") => {
    const settled = run.billing.breakdown?.[stage]
    const known = run.billing.knownBreakdown?.[stage]
    return settled === undefined && known !== undefined ? credits(known) + incomplete : credits(settled)
  }
  const field = (label: string, value: string | number) =>
    `<div><dt>${t(label)}</dt><dd>${value}</dd></div>`
  const totalTime = `<div title="${t("只统计实际执行的时间，不含中止和等待")}"><dt>${t("总耗时")}</dt><dd>${totalDuration}</dd></div>`
  const partialTotal = run.billing.knownTotal !== null && !run.billing.complete
  const totalCredits = field(partialTotal ? "已统计点数" : "总点数", credits(run.billing.knownTotal) + (partialTotal ? incomplete : ""))
  const executionCredits = field("执行点数", stageCredits("execution"))
  const judgmentCredits = field("判定点数", stageCredits("judgment"))
  const targetType = run.targetKind ? t(run.targetKind === "skill" ? "技能" : "智能体") : ""
  const generatedAt = escape(evaluationTime(run.generatedAt ?? Date.now()))
  const metadata = `<div class="subtitle">${t("报告编号")}：${escape(run.code)} ｜ ${t("生成时间")}：${generatedAt} ｜ ${t("场景业务质量100分制（通用执行性能仅记录不评分）")}</div>
<div class="report-context">
  <dl class="report-fields">
    ${field("类型", targetType || "—")}
    ${field("并发数", run.concurrency ?? 1)}
    ${field("执行模型", escape(run.executionModel.name))}
    ${field("评分模型", escape(run.judgeModel.name))}
    ${totalTime}${totalCredits}
    ${field("评分标准", "Foundation M2R1")}
  </dl>
  <details class="rule-section report-cost-detail"><summary>${t("耗时与点数明细")}</summary><dl class="report-fields">${executionCredits}${judgmentCredits}</dl></details>
</div>
${run.abort && placement !== "embedded" ? `<div class="env-block-banner report-abort-block" role="status"><div class="env-block-banner-title">${t("已中止")} · ${escape(run.abort.title)}</div><div class="env-block-reason">${escape(run.abort.message)}</div><div class="env-block-hint">${t("没有结论的用例")} ${run.cases.filter(item => ["error","skipped"].includes(item.conclusion?.kind ?? "")).length} ${t("条")}</div></div>` : ""}`
  const reportHeading = [name.trim(), translate("评测报告")].filter(Boolean).join(" ")
  const title = `${reportHeading} ${run.code}`
  return `<!doctype html><html lang="${escape(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src ${evaluationReportScriptHashes}"><title>${escape(title)}</title><style>
${foundationReportStyle}
.main,.grid-2>* {min-width:0}
.main h1 {overflow-wrap:anywhere}
.report-context {margin-bottom:24px}
.report-fields {display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0}
.report-fields > div {
  display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;box-sizing:border-box;max-width:100%;min-width:0;
  padding:4px 10px;border-radius:6px;background:var(--primary-tint)
}
.report-fields dt {margin:0;color:var(--text-secondary);font-size:12px}
.report-fields dd {margin:0;color:var(--text);font-size:13px;font-weight:400;min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.report-fields dd small {margin-inline-start:6px;font-size:12px;color:var(--text-secondary)}
.rule-section {margin:12px 0}
.rule-section > summary {display:flex;align-items:center;gap:10px;min-height:44px;list-style:none;cursor:pointer;font-size:15px;font-weight:600;padding:8px 0;scroll-margin-top:16px}
.rule-section[open] > summary {margin-bottom:8px}
.grade-rules-table {max-width:400px}
.grade-rules-table :is(th,td):first-child {text-align:start}
.summary-heading {display:flex;align-items:center;gap:20px;margin-bottom:14px}
.summary-content {flex:1;min-width:0}
.summary-metrics {display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:6px;color:var(--text-secondary);font-size:13px}
.summary-metrics b {color:var(--primary);font-weight:500}
.summary-metrics .summary-performance b {color:inherit;font-weight:400}
.summary-metrics .summary-pass {color:var(--success)}
.summary-note {font-size:12px;color:var(--text-secondary)}
.summary-status {color:var(--text-secondary);font-size:13px}
.summary-pending {color:var(--text);font-weight:600}
.summary-findings {padding-left:20px}
.summary-findings li {margin:4px 0}
.report-issue-body {padding:0 14px 14px 46px;overflow-wrap:anywhere}
.report-issue-body div + div {margin-top:6px}
.strength-card-title,.strength-card-evidence {overflow-wrap:anywhere}
.strength-card-evidence a {color:var(--primary);text-decoration:underline}
@media(max-width:600px){.summary-heading{align-items:flex-start;gap:12px}.summary-metrics{gap:8px 14px}}
.io-label {display:block}
.dim-detail-table th:first-child,.dim-detail-table th:last-child{text-align:left}
.dim-detail-table th:first-child{min-width:110px}
.dim-detail-table th:nth-child(2),.dim-detail-table th:nth-child(3){min-width:45px}
.dim-detail-table th:nth-child(4){min-width:55px}
.dim-detail-table th:nth-child(5){min-width:40px}
.sidebar-title {padding:4px 16px 10px;color:var(--text);font-size:13px;font-weight:600}
.sidebar details + details {margin-top:4px}
.sidebar summary {display:flex;align-items:center;cursor:pointer;list-style:none;padding-inline:10px 6px}
.sidebar summary::-webkit-details-marker,.rule-section > summary::-webkit-details-marker,.case-header::-webkit-details-marker {display:none}
.sidebar summary::before,.rule-section > summary::before,.case-header::before {content:"";width:6px;height:6px;margin:0 5px;border:solid var(--text-secondary);border-width:0 1.5px 1.5px 0;transform:rotate(-45deg);flex:none}
.sidebar details[open]>summary::before,.rule-section[open]>summary::before,.case-card[open]>.case-header::before {transform:rotate(45deg)}
.sidebar summary > .toc-link {flex:1;min-width:0;margin:0;padding-inline:6px 8px;color:var(--text);font-weight:500}
.sidebar .toc-sub {padding-left:0}
.toc-tooltip {position:fixed;z-index:1000;box-sizing:border-box;width:max-content;max-width:min(440px,calc(100vw - 16px));padding:8px 12px;border:1px solid var(--border);border-radius:8px;background:var(--card-bg);color:var(--text);box-shadow:0 4px 16px #0002;font-size:13px;line-height:1.5;overflow-wrap:anywhere;pointer-events:none}
.sidebar a[aria-current="location"] {background:var(--primary-tint);color:var(--primary)}
.missing-quality-cases {margin-block-start:8px;color:var(--text-secondary);font-size:13px}
.missing-quality-cases > summary {padding:4px 0;cursor:pointer;overflow-wrap:anywhere}
.missing-quality-cases > ul {display:flex;flex-wrap:wrap;gap:4px 12px;list-style:none;margin:4px 0 0;padding:4px;max-block-size:9rem;overflow:auto}
.missing-quality-cases li {min-width:0;overflow-wrap:anywhere}
.table-wrap {overflow:auto}
#rules .card {overflow-x:auto}
.quality-scale-table {table-layout:fixed}
.quality-scale-dimension-col {width:24%}
.quality-scale-band-col {width:5rem}
.quality-scale-table :is(th,td) {text-align:start;vertical-align:top;overflow-wrap:anywhere}
.quality-scale-table tbody th {background:transparent}
.quality-scale-band {font-weight:500}
@media(max-width:900px){.case-header{flex-wrap:wrap}.case-session{max-width:100%;overflow-wrap:anywhere}.case-query{min-width:8em}.io-grid{grid-template-columns:1fr}.io-grid>*{min-width:0}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important}}
.case-card>summary {cursor:pointer;list-style:none}
.case-session-link:hover {text-decoration:underline}
.case-session-link:focus-visible {outline:2px solid var(--primary);outline-offset:2px}
.case-card[open]>.case-body {display:block}
.case-body dl,.meta {display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 16px}
.case-body :is(dd,pre),.case-body .standard p {white-space:pre-wrap;overflow-wrap:anywhere}
.standard,.field {padding:10px 14px;margin:8px 0;background:var(--bg);border-radius:6px}
.case-meta,.muted,.meta {color:var(--text-secondary);font-size:13px}
.case-meta {margin-inline-start:auto}.status {margin-inline-start:8px}
.fail{color:var(--danger)}.unknown{color:var(--warning)}
a {color:var(--primary)}
a:focus-visible,summary:focus-visible {outline:2px solid var(--primary)}
.report-source {position:fixed;bottom:0;left:0;right:0;z-index:10;height:36px;display:flex;align-items:center;justify-content:center;gap:4px;background:var(--card-bg);border-top:1px solid var(--border);color:var(--text-secondary);font-size:12px}
.report-source strong {color:var(--primary);font-weight:500}
body {padding-bottom:36px}
.sidebar {height:calc(100vh - 36px)}
@media(max-width:900px){.sidebar{height:auto;max-height:50vh}}
.report-toc-fab {display:none}
@media(max-width:900px){
  .sidebar {
    position:fixed;inset:var(--report-toc-top,50%) 4px auto auto;transform:translateY(-50%);
    width:auto;height:auto;max-height:none;display:block;padding:0;
    background:none;border:0;overflow:visible;
  }
  .sidebar-title {display:none}
  .report-toc-fab {
    display:flex;align-items:center;gap:7px;margin-inline-start:auto;min-height:44px;
    padding:8px 14px;border:1px solid color-mix(in srgb,var(--primary) 24%,var(--card-bg));
    border-radius:999px;background:var(--primary-tint);
    background:color-mix(in srgb,var(--primary-tint) 92%,transparent);
    color:var(--primary);backdrop-filter:blur(8px);
    cursor:pointer;font:inherit;font-weight:600;
  }
  .report-toc-fab:hover,.report-toc-fab[aria-expanded="true"] {
    background:color-mix(in srgb,var(--primary) 12%,var(--card-bg));
  }
  .report-toc-fab:focus-visible {outline:2px solid var(--primary);outline-offset:2px}
  .toc-sections {
    position:absolute;inset:auto 0 calc(100% + 8px) auto;
    width:min(320px,calc(100vw - 32px));max-height:var(--report-toc-height,min(65vh,calc(100vh - 88px)));
    overflow:auto;padding:8px;background:var(--card-bg);border:1px solid var(--border);
    border-radius:12px;box-shadow:0 6px 24px #0002;
  }
  .report-toc-fab[aria-expanded="false"] + .toc-sections {display:none}
}
@media print{.report-source{position:static;margin-top:24px}body{padding-bottom:0}.sidebar{display:none}.main{margin-left:0}}
</style></head><body class="${placement === "archive" ? "standalone" : placement} report-grade-theme"${placement === "embedded" && focusSession ? ` data-report-focus-session="${escape(focusSession)}"` : ""}><nav class="sidebar" aria-label="${t("报告目录")}"><div class="sidebar-title">${t("报告目录")}</div><button class="report-toc-fab" type="button" aria-expanded="false" aria-controls="report-toc-sections"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 4h7M6 8h7M6 12h7M3 4h.1M3 8h.1M3 12h.1"/></svg>${t("目录")}</button><div class="toc-sections" id="report-toc-sections">${toc}</div></nav><main class="main">${placement === "standalone" ? `<h1>${escape(reportHeading)}</h1>` : ""}${metadata}<section id="conclusion"><h2>${t("一、评测结论")}</h2><h3 id="assessment">${t("1.1 结论")}</h3>${live ? `<p role="status">${t("已完成")} ${completed} / ${run.cases.length}${run.cases.filter(item => ["running", "judging"].includes(item.state)).map(item => ` · ${escape(evaluationCaseCode(item))} ${t(stage(item))}`).join("")}</p>` : ""}${quality.summary}</section><section id="issues"><h3>${t("1.2 问题清单")}</h3>${quality.issues || `<p class="card muted">${t(live ? "评测进行中，问题清单持续更新" : run.cases.some(item => item.quality?.status === "complete") ? "本次未发现问题" : "暂无可用于分析的质量评分")}</p>`}</section>${quality.qualityOverview}</section><section id="details"><h2>${t("二、逐例结果")}</h2>${run.cases
    .map(
      (item, i) => {
        const stopped = item.evidence.find(evidence => evidence.endReason === "unexpected_clarification")
        const stopNote = stopped && (
          item.content.turns.length === 1
            ? item.quality?.status === "complete" && !item.quality.blocked
              ? t("第 1 轮，模型发起追问。本用例仅评测首轮，已根据追问内容和工具记录完成评分。")
              : t("第 1 轮，模型发起追问。本用例仅评测首轮。")
            : t(stopped.turn + 1 < item.content.turns.length
              ? "第 {round} 轮，模型发起追问。用例未配置应答，后续轮次未执行。补充应答后可重跑该用例。"
              : "第 {round} 轮，模型发起追问。用例未配置应答，本轮对话停在追问。补充应答后可重跑该用例。"
            ).replace("{round}", String(stopped.turn + 1))
        )
        const turnCount = item.content.turns.length
        const turnLabel = turnCount === 1 ? t("1 轮对话") : t("{count} 轮对话").replace("{count}", String(turnCount))
        return `<details class="case-card" id="case-${i}"><summary class="case-header"><span class="case-id">${escape(evaluationCaseCode(item))}</span>${item.sessionId && placement === "embedded" ? `<button type="button" class="case-session case-session-link" data-eval-session="${escape(item.sessionId)}" title="${escape(item.sessionId)}">${t("查看会话")}</button>` : ""}<span class="case-category">${turnLabel}</span><span class="case-query">${escape(item.evidence.find(evidence => evidence.turn === 0)?.input ?? item.content.turns[0]?.input ?? item.content.name)}</span><span class="case-score-area">${outcomeTag(item)}${item.quality?.status === "complete" ? `<span class="case-score-num">${item.quality.score}</span><span class="grade grade-${escape(item.quality.grade)}">${escape(item.quality.grade)}</span>` : ""}</span></summary><div class="case-body">${blockBanner(item)}<h4>① ${t("对话记录")}（${turnLabel}）${item.retries ? ` · ${t("含")} ${item.retries} ${t("次中断重试")}` : ""}</h4>${stopNote ? `<p>${stopNote}</p>` : item.reason && (!item.reason.startsWith("Error: EVALUATION_EXECUTION_FAILED") || item.evidence.length >= item.content.turns.length) ? `<p>${escape(evaluationExecutionReason(item.reason, translate))}</p>` : ""}${attachments(item.content.attachments, "会话附件")}${item.content.turns
          .map((turn, index) => {
            const evidence = item.evidence.find((e) => e.turn === index)
            const question = unexpectedClarificationText(evidence)
            const clarification = evidence?.records.map((record, recordIndex) => {
              if (record.kind !== "clarification") return ""
              const fields = evidenceFields(record.kind, record.value)
              const anchor = `record-${i}-${index}-${recordIndex}`
              if (!fields.length) return `<span id="${anchor}"></span>`
              return `<dl class="io-clarification" id="${anchor}">${fields.map(
                (field) => `<dt>${t(field.label)}</dt><dd>${escape(field.text || translate("（空回复）"))}</dd>`,
              ).join("")}</dl>`
            }).join("") ?? ""
            const artifacts = evidence?.artifacts?.map((a,n)=>`<details id="artifact-${i}-${index}-${n}"><summary>${escape(a.path)}</summary><pre>${escape(a.text ?? a.reason)}</pre></details>`).join("") ?? ""
            const executionFailure = index === item.evidence.length && item.reason?.startsWith("Error: EVALUATION_EXECUTION_FAILED")
              ? item.reason.slice("Error: ".length)
              : undefined
            const reply = evidence?.reply
            const turnError = evidence?.error ?? (index === item.evidence.length ? item.reason : undefined)
            const auditTimedOut = turnError?.replace(/^Error:\s*/, "") === "EVALUATION_INPUT_AUDIT_TIMEOUT"
            const output = item.state === "running" && item.checkingInput && index === item.evidence.length
              ? escape(translate("正在审核本轮输入…"))
              : auditTimedOut
              ? escape(evaluationExecutionReason("EVALUATION_INPUT_AUDIT_TIMEOUT", translate))
              : evidence?.endReason === "placeholder_error"
              ? escape(translate("本轮未执行") + " · " + evidence.error)
              : executionFailure
              ? escape(executionFailure)
              : question && !reply?.trim()
                ? ""
                : reportMarkdown.parse(exportText(reply?.trim() ? reply : translate(
                    stopped && index > stopped.turn ? "本轮未执行" : evidence?.reply == null ? "回复未记录" : "（空回复）",
                  )), { async: false })
            const hasClarification = clarification.includes('<dl class="io-clarification"')
            const actual = hasClarification
              ? `<div class="io-clarification-group"><strong class="io-subtitle">${t("澄清过程")}</strong>${clarification}</div>${output ? `<div class="io-final-reply"><strong class="io-subtitle">${t("最终回复")}</strong>${output}</div>` : ""}`
              : clarification + output
            const expected = turn.criteria
              .map(c => c.description)
              .filter(text => text?.trim()).map(escape)
            const configuredRules = (turn.clarifications ?? []).map(rule => {
              const answers = rule.answers.map(answer =>
                escape(Array.isArray(answer) ? answer.join(" & ") : answer),
              )
              const responses = answers.length > 1
                ? `<ol class="io-configured-answers">${answers.map(answer => `<li>${answer}</li>`).join("")}</ol>`
                : answers[0] ?? ""
              return `<dl class="io-clarification"><dt>${t("预期追问")}</dt><dd>${escape(rule.question)}</dd><dt>${t("答案")}</dt><dd>${responses}</dd></dl>`
            }).join("")
            const rules = configuredRules
              ? `<div class="report-standard"><strong>${t("追问自动回复")}</strong><div class="io-text md-rendered">${configuredRules}</div></div>`
              : ""
            const materials = Object.entries(turn.sourceFields ?? {})
              .filter(([key]) => /^(session|turn):/.test(key))
              .map(([key, value]) => escape(key + " · " + value))
            const body = `<div class="round-title">${escape(evaluationRoundTitle(index + 1, language))}</div><div class="io-grid"><div class="io-block full-width"><strong class="io-label" id="record-${i}-${index}-${evidence?.records.findIndex(r=>r.kind==="input") ?? "input"}">${t("用户输入（对话脚本）")}</strong><div class="io-text">${escape(evidence?.input ?? turn.input)}</div></div>${expected.length ? `<div class="report-standard"><strong>${t("预期结果")}</strong><div class="io-text">${expected.join("\n")}</div></div>` : ""}${rules}${materials.length ? `<div class="io-block full-width"><strong class="io-label">${t("预期材料")}</strong><div class="io-text">${materials.join("\n")}</div></div>` : ""}${attachments(turn.attachments, "本轮附件")}<div class="io-block full-width"><strong class="io-label actual"${evidence?.records.some(r=>r.kind==="reply") ? ` id="record-${i}-${index}-${evidence.records.findIndex(r=>r.kind==="reply")}"` : ""}>${t("灵基实际输出")}（${escape(evaluationRoundTitle(index + 1, language))}）</strong><div class="io-text md-rendered">${actual}</div></div></div>${artifacts}`
            return `<div class="case-round" id="turn-${i}-${index}">${body}</div>`
          })
          .join("")}${quality.detail(i)}</div></details>`
      },
    )
    .join(
      "",
    )}</section><section id="appendix"><h2>${t("附录")}</h2><details class="rule-section" id="metrics"><summary>${quality.performanceTitle}</summary>${quality.performance}</details>${placement === "embedded" ? "" : `<details class="rule-section"><summary id="rules">${t("附录 B 评分标准（Foundation M2R1）")}</summary>${quality.rules}</details>`}</section></main><footer class="report-source"><span>${t("本报告由")}</span><strong>灵基Build${typeof run.sourceAppVersion === "string" && run.sourceAppVersion.trim() ? ` V${escape(run.sourceAppVersion.trim().replace(/^[vV]/, ""))}` : ""}</strong><span>${t("生成")}</span></footer><script type="text/javascript">${chartLibrary.source}</script><script type="text/javascript">${reportRuntime}</script></body></html>`
}
