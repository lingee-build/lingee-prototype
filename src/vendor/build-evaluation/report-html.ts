import { Marked } from "marked"
import chartLibrary from "./foundation-chart-library.json"
import { reportRuntime, runtimeIntegrity } from "./foundation-report-runtime"
import { foundationReportStyle } from "./foundation-report-style"
import {exportText} from "./export-text"
import {qualitySections,type Quality,type Observation} from "./quality-report"
import { averageQuality, caseOutcome, outcomeLabels, scoringLabels, scoringStatus } from "./outcome"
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
  /** 未完成、异常时的原因（只写原因）。 */
  abort?: { title: string; message: string; phase?: string }
  /** 评测状态（进行中 / 已完成 / 未完成 / 异常）、用例集版本、重跑来源。 */
  phaseLabel?: string
  /** 子状态，例如系统中断、正在确认执行状态；只用于头部状态展示。 */
  subStateLabel?: string
  caseSetLabel?: string
  rerunOf?: string
  /** 未通过、执行失败、未执行三个计数的悬浮提示；与页面共用一份文字。 */
  conclusionScopes?: Record<"fail" | "error" | "skipped", { summary: string; items: [string, string][] }>
  lastActivityAt?: number
  executionModel: { name: string }
  judgeModel: { name: string }
  intervals: { kind: string; start: number; end?: number; startEstimated?: boolean }[]
  billing: EvaluationReportData["billing"]
  attachmentNames?: Record<string, string>
  cases: {
    code: string
    /** 用例结论：通过 / 未通过 / 执行失败 / 未执行，带原因；提示只写原因，执行失败以来源开头。 */
    conclusion?: { kind: string; label: string; reason?: string; hint?: string; source?: string }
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
        component?: { name: string; actions: string[]; checks: string[] }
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
      componentTrace?: { step: string; expected: string; actual: string; ok: boolean | null }[]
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
  pending: "未执行",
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
  const stage = (item: ReportHtmlData["cases"][number]) =>
    item.state === "judging" && item.quality?.status === "pending" ? "评分中" : labels[item.state] ?? item.state
  const t = (value: string) => escape(translate(value))
  const tip = (text: string) => `<span class="info-tip" tabindex="0" role="note" aria-label="${t(text)}">ⓘ<span class="tip-body" hidden>${t(text)}</span></span>`
  const outcomeTag = (item: ReportHtmlData["cases"][number]) => {
    if (item.conclusion && item.conclusion.kind !== "active") {
      const css = ({pass:"pass",fail:"fail",error:"env",skipped:"neutral"} as Record<string,string>)[item.conclusion.kind] ?? "neutral"
      return `<span class="case-status case-status-${css}">${t(item.conclusion.label)}</span>${item.conclusion.reason ? `<small class="case-reason">${t(item.conclusion.reason)}</small>` : ""}`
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
  // 用例原因只出现两次：标题里的小字和用例开头的提示框。
  // 没有分数的用例：原因和"未进入评分"合成一句，按「因为……所以……」写，放在对话记录上方；不写分数。
  const hintBox = (item: ReportHtmlData["cases"][number]) => {
    const c = item.conclusion
    if (!c?.hint || c.kind === "active") return ""
    const cause = (c.source && c.hint.startsWith(c.source + "：") ? c.hint.slice(c.source.length + 1) : c.hint).replace(/。$/, "")
    const unscoredFail = c.kind === "fail" && item.quality?.status === "complete" && item.quality.zeroed
    const text = unscoredFail ? `${t("因为")}${cause}，${t("所以判为未通过，未进入评分。")}`
      : c.kind === "error" ? `${t("因为")}${cause}${c.source ? `（${t(c.source)}）` : ""}，${t(c.reason === "评分失败" ? "所以未完成评分。" : "所以执行失败，未进入评分。")}`
      : t(c.hint)
    return `<div class="case-hint" role="status">${escape(text)}</div>`
  }
  /** 标题里的分数：有真实得分，或没有分数、按 0 分计入的未通过；执行失败和未执行不显示。 */
  const headerScore = (item: ReportHtmlData["cases"][number]) =>
    item.quality?.status === "complete" && !item.quality.blocked && item.conclusion?.kind !== "error"
      ? `<span class="case-score-num">${item.quality.score}</span><span class="grade grade-${escape(item.quality.grade)}">${escape(item.quality.grade)}</span>` : ""
  const attachments = (ids: string[], label: string) =>
    ids.length
      ? `<p class="muted">${t(label)} · ${ids.map((id, index) => escape(run.attachmentNames?.[id] ?? `${translate("附件")} ${index + 1}`)).join("、")}</p>`
      : ""
  const phase = run.phaseLabel ?? (live ? "进行中" : "")
  const quality = qualitySections(run.cases,t,escape,translate,language,{phaseLabel:run.phaseLabel,scopes:run.conclusionScopes})
  const tocLink = (id: string, label: string) =>
    `<a class="toc-link" href="#${id}" title="${label}">${label}</a>`
  const tocItem = (id: string, label: string, children = "") =>
    `<li>${tocLink(id, label)}${children ? `<ul class="toc-sub">${children}</ul>` : ""}</li>`
  const tocSection = (id: string, label: string, children: string[]) =>
    `<details open><summary>${tocLink(id, t(label))}</summary><ul class="toc-sub">${children.join("")}</ul></details>`
  const toc = [
    tocSection("conclusion", "一、评测结论", [
      tocItem("issues", t("1.1 问题清单")),
      tocItem("dimensions", t("1.2 各维度平均得分")),
    ]),
    tocSection("details", "二、逐条用例执行结果", run.cases.map((item, index) =>
      tocItem(`case-${index}`, escape(`${evaluationCaseCode(item)} ${item.content.name}`)),
    )),
    tocSection("appendix", "附录", [tocItem("metrics", t("附录 A 执行性能")), tocItem("rules", t("附录 B 评分标准"))]),
  ].join("")
  const ticking = live && run.endedAt === undefined && placement === "embedded"
  const end = run.endedAt ?? (ticking ? Date.now() : run.lastActivityAt)
  const elapsed = end !== undefined && end >= run.startedAt ? Math.max(0, end - run.startedAt - (run.pausedMs ?? 0)) : undefined
  const duration = (value?: number) => escape(evaluationDuration(value, language))
  const totalDuration = ticking
    ? `<span data-elapsed-since="${escape(run.startedAt + (run.pausedMs ?? 0))}">${duration(elapsed ?? 0)}</span>`
    : duration(elapsed)
  const pointsPending = run.billing.knownTotal === null || !run.billing.complete
  const settling = run.endedAt === undefined
  const missing = settling ? t("统计中") : t("未记录")
  const credits = (value?: number | null) => value === undefined || value === null ? missing : value.toFixed(2)
  const field = (label: string, value: string | number) =>
    `<div><dt>${t(label)}</dt><dd>${value}</dd></div>`
  const totalCreditsValue = pointsPending ? (run.billing.knownTotal !== null ? `${run.billing.knownTotal.toFixed(2)}${settling ? ` <small>${t("统计中")}</small>` : tip("部分用例的点数未记录")}` : missing) : credits(run.billing.knownTotal)
  // 报告头部：运行设置、运行情况、点数各一行，每行前面是分类标签，最多三行。
  const item = (label: string, value: string | number) => `<span class="context-item">${t(label)} ${value}</span>`
  const contextLine = (label: string, items: string[]) => `<p class="context-line"><span class="context-label">${t(label)}：</span>${items.filter(Boolean).join('<span class="context-sep">、</span>')}</p>`
  const targetType = run.targetKind ? t(run.targetKind === "skill" ? "技能" : "智能体") : ""
  const generatedAt = escape(evaluationTime(run.generatedAt ?? Date.now()))
  const headScore = averageQuality(run.cases)
  const headPass = run.cases.filter(item => item.conclusion ? item.conclusion.kind === "pass" : caseOutcome(item.quality) === "pass").length
  // 综合得分、等级、通过数和状态只在这里出现；计分规则写在综合得分的 ⓘ 里。
  // 不展示「剔除环境问题后均分」，计分逻辑不变。
  const scoreTip = tip("综合得分是除未执行和执行失败（环境问题除外）外，所有用例得分的平均值；环境问题和没有分数的未通过按 0 分计入。")
  // 状态在页面标题行用徽章显示；下载的报告没有标题行，徽章放在头部开头。还没有分数时不显示等级和综合得分。
  const phaseKey = ({"进行中":"active","已完成":"completed","未完成":"aborted","异常":"abnormal","状态待确认":"abnormal"} as Record<string,string>)[run.phaseLabel ?? ""] ?? "completed"
  const phaseBadge = placement !== "embedded" && run.phaseLabel ? `<span class="phase-badge" data-phase="${phaseKey}">${escape(run.phaseLabel)}${run.subStateLabel ? `<span class="phase-sub"> · ${escape(run.subStateLabel)}</span>` : ""}</span>` : ""
  const hasScore = headScore.score !== null && headScore.score !== undefined
  // 还没有分数时保留等级和综合得分的位置，显示「—」：进行中写「评分后显示」，已结束写「没有可统计的评分」。四个计数始终显示，进行中按实时值更新。
  const emptyNote = run.phaseLabel === "进行中" ? "评分后显示" : "没有可统计的评分"
  const headline = `<div class="report-headline"><span class="grade grade-lg ${hasScore && headScore.grade ? "grade-" + headScore.grade : "grade-none"}">${escape(hasScore ? headScore.grade ?? "—" : "—")}</span><div><div class="report-headline-main">${phaseBadge}${t("综合得分")} ${hasScore ? headScore.score : "—"}${scoreTip}${hasScore ? "" : `<span class="headline-empty-note">${t(emptyNote)}</span>`}</div><div class="report-headline-counts">${quality.countsLine}</div>${run.rerunOf && placement !== "embedded" ? `<div class="report-headline-sub">${t("由")} ${escape(run.rerunOf)} ${t("重跑生成")}</div>` : ""}</div></div>`
  const metadata = `${placement === "embedded" ? "" : `<div class="subtitle">${t("报告编号")}：${escape(run.code)}</div>`}${headline}
<div class="report-context">
  ${contextLine("运行设置", [
    item("执行模型", escape(run.executionModel.name)),
    item("评分模型", escape(run.judgeModel.name)),
    item("评分标准", t("系统默认")),
    item("并发数", run.concurrency ?? 1),
    targetType ? item("类型", targetType) : "",
  ])}
  ${contextLine("运行情况", [
    run.caseSetLabel ? item("用例", escape(run.caseSetLabel)) : "",
    item("开始时间", escape(evaluationTime(run.startedAt))),
    item("生成时间", generatedAt),
    `<span class="context-item">${t("总耗时")} ${totalDuration}${tip("只统计实际执行的时间，不含中止和等待")}</span>`,
  ])}
  ${contextLine("点数", [
    `<span class="context-item">${t("总点数")} ${totalCreditsValue}</span>`,
    item("执行点数", credits(run.billing.breakdown?.execution ?? run.billing.knownBreakdown?.execution)),
    item("评分点数", credits(run.billing.breakdown?.judgment ?? run.billing.knownBreakdown?.judgment)),
  ])}
</div>
${run.abort && placement !== "embedded" ? `<div class="env-block-banner report-abort-block" role="status"><div class="env-block-banner-title">${escape(run.abort.phase ?? t("未完成"))}：${escape(run.abort.title)}。${escape(run.abort.message)}</div></div>` : ""}`
  // 「评测进行中」只在状态为进行中时出现；有执行问题时不写「本次未发现问题」。
  const issueList = quality.issues
    ? `${phase === "进行中" ? `<p class="muted" role="status">${t("评测进行中，问题清单持续更新")}</p>` : ""}${quality.issues}`
    : `<p class="card muted">${t(phase === "进行中" ? "评测进行中，问题清单持续更新"
      : !run.cases.some(item => item.quality?.status === "complete") ? "暂无可用于分析的评分"
      : run.cases.some(item => item.conclusion?.kind === "fail") ? "没有可归并的扣分问题，未通过的原因见逐条用例执行结果" : "本次未发现问题")}</p>`
  // 逐例标题栏：执行耗时和执行点数，没有记录时不显示。
  const caseMetricsText = (index: number) => {
    const m = quality.caseMetrics(index)
    return [m.elapsed && m.elapsed !== "—" ? `${t("耗时")} ${m.elapsed}` : "", m.credits ? `${t("执行点数")} ${m.credits}` : ""].filter(Boolean).join(" · ")
  }
  const reportHeading = [name.trim(), translate("评测报告")].filter(Boolean).join(" ")
  const title = `${reportHeading} ${run.code}`
  return `<!doctype html><html lang="${escape(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src ${evaluationReportScriptHashes}"><title>${escape(title)}</title><style>
${foundationReportStyle}
.main,.grid-2>* {min-width:0}
.main h1 {overflow-wrap:anywhere}
body.embedded .sidebar {display:none !important}
body.embedded .main {margin-left:0}
.report-context {margin-bottom:24px;display:grid;gap:4px}
.phase-badge {display:inline-flex;align-items:center;height:22px;margin-right:8px;padding:0 10px;border-radius:11px;font-size:13px;font-weight:500;vertical-align:middle}
.phase-badge[data-phase="active"] {color:#3341d6;background:#eef0ff}
.phase-badge[data-phase="completed"] {color:#1f7a4d;background:#e8f6ee}
.phase-badge[data-phase="aborted"] {color:#b25b00;background:#fff3e3}
.phase-badge[data-phase="abnormal"] {color:#c0262d;background:#fdecec}
.phase-sub {font-weight:400}
.priority-badge.priority-fail {color:#c0262d;background:#fdecec}
.report-headline-counts {display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:6px;font-size:14px;color:var(--text)}
.report-headline-counts > span {display:inline-flex;align-items:center;gap:2px;white-space:nowrap}
.case-losses > summary {list-style:none;cursor:pointer;display:flex;align-items:center;gap:6px}
.case-losses > summary::-webkit-details-marker {display:none}
.case-losses > summary::after {content:"收起";font-size:12px;color:var(--primary,#5558ff)}
.case-losses:not([open]) > summary::after {content:"展开"}
.case-losses > summary h4 {margin:12px 0 8px}
.case-analysis {margin:4px 0 10px}
.priority-badge {white-space:nowrap;flex:none}
.component-trace {margin-top:10px}
.component-trace table {width:100%;border-collapse:collapse;margin-top:6px;font-size:13px}
.component-trace th,.component-trace td {padding:6px 8px;border:1px solid var(--border);text-align:left;vertical-align:top}
.component-trace tr[data-ok="false"] .trace-verdict {color:#c0262d}
.component-trace tr[data-ok="true"] .trace-verdict {color:#1f7a4d}
.trace-tech {margin-top:6px;font-size:12px}
.trace-tech pre {white-space:pre-wrap}
.context-line {margin:0;font-size:13px;line-height:22px;color:var(--text-secondary,#555)}
.context-label {color:var(--text);font-weight:500}
.context-sep {margin:0 2px}
.case-metrics {color:var(--text-secondary);font-size:12px}
.case-actions {display:inline-flex;gap:6px;flex:none}
.turn-label-row {display:flex;align-items:center;gap:8px;margin-bottom:6px}
.turn-label-row > .io-label {margin-bottom:0}
.evidence-inline {margin-top:8px}
.evidence-text {margin:4px 0 0;padding:8px 10px;border-radius:6px;background:var(--surface-muted,#f7f8fa);font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word;max-height:320px;overflow:auto}
.evidence-button {display:inline-flex;align-items:center;height:22px;padding:0 8px;border:1px solid var(--border);border-radius:4px;font-size:12px;cursor:pointer;color:var(--primary);background:#fff}
.evidence-body {display:none;margin:8px 0 0;padding:8px 10px;border-radius:6px;background:var(--surface,#f7f8fa);white-space:pre-wrap;font-size:12px}
${[1,2,3,4,5].map(n => `.evidence-toggle:nth-of-type(${n}):checked ~ .evidence-body:nth-of-type(${n}) {display:block}`).join("\n")}
.turn-actual:has(.evidence-toggle:checked) .evidence-button {background:var(--primary-bg,#eef2ff)}
.turn-block {margin:10px 0;padding:10px 12px;border:1px solid var(--border);border-radius:8px}
.turn-block > .io-label {display:block;margin-bottom:6px}
.turn-tools {font-size:12px;color:var(--text-secondary);margin:0 0 6px}
.turn-losses {margin:8px 0 0;font-size:13px}
.turn-config {margin:6px 0 12px;font-size:13px}
.turn-config > summary {cursor:pointer;color:var(--text-secondary)}
.io-long > summary {cursor:pointer;color:var(--text);list-style:none}
.io-long-more,.io-long-less {color:var(--primary)}
.io-long-less,.io-long[open] > summary :is(.io-long-preview,.io-long-more) {display:none}
.io-long[open] > summary .io-long-less {display:inline}
.case-reason {margin-inline-start:6px;font-size:12px;color:var(--text-secondary)}
.case-hint {margin:0 0 12px;padding:8px 12px;border-radius:6px;background:var(--bg);color:var(--text);font-size:13px;line-height:1.6}
.issue-group-title {margin:16px 0 4px;font-size:13px;color:var(--text-secondary)}
.priority-exec,.chip-exec {background:transparent;color:var(--text-secondary)}
.execution-issue-cases {margin:0;padding-left:18px}
.report-headline {display:flex;align-items:center;gap:14px;margin:4px 0 14px}
.headline-empty-note {margin-inline-start:8px;font-size:13px;font-weight:400;color:var(--text-secondary)}
.report-headline-main {font-size:18px;font-weight:600;color:var(--text)}
.report-headline-sub {font-size:13px;color:var(--text-secondary);margin-top:2px}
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
.info-tip {display:inline-flex;align-items:center;justify-content:center;margin-inline-start:4px;font-size:12px;font-weight:400;color:var(--text-secondary);cursor:help;vertical-align:baseline}
.info-tip:is(:hover,:focus-visible) {color:var(--primary);outline:none}
/* 所有 ⓘ 说明：浅色卡片浮层，和应用里的说明一致；浮层挂在页面上，不会被表格或折叠区裁掉 */
.info-pop {position:fixed;z-index:1000;box-sizing:border-box;width:max-content;max-width:min(320px,calc(100vw - 16px));padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--card-bg);box-shadow:0 8px 24px color-mix(in srgb, var(--text) 14%, transparent);color:var(--text);font-size:12px;line-height:18px;font-weight:400;text-align:left;white-space:normal;pointer-events:none}
.scope-pop-summary {display:block}
.scope-pop-list {display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 12px;margin-top:8px}
.scope-pop-list b {font-weight:600;white-space:nowrap}
.stage-credits {margin-bottom:12px}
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
.case-session-link {display:inline-flex;align-items:center;box-sizing:border-box;height:28px;padding-block:0}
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
.view-tabs{display:inline-flex;gap:2px;margin:0 0 12px;padding:2px;border:1px solid var(--border);border-radius:6px}.view-tabs button{padding:3px 12px;border:0;border-radius:4px;background:none;color:var(--text-secondary);font:inherit;font-size:12px;cursor:pointer}.view-tabs button[aria-selected="true"]{background:var(--card-bg);color:var(--text);font-weight:600;box-shadow:0 0 0 1px var(--border)}.chart-card h4{margin:0 0 8px;font-size:13px}.chart-card{min-width:0}@media print{.view-tabs{display:none}.view-panel[hidden]{display:block!important}}.result-item{margin:0}.result-item+.result-item{margin-top:12px;padding-top:10px;border-top:1px dashed var(--border)}.result-item>.io-subtitle,.report-standard>strong{display:block;margin:0 0 6px;font-size:12px;font-weight:600;color:var(--text-secondary)}.result-item .turn-tools{margin:0;color:var(--text)}.result-item .evidence-text{margin-top:0}.component-trace.result-item{margin-top:0}</style></head><body class="${placement === "archive" ? "standalone" : placement} report-grade-theme"${placement === "embedded" && focusSession ? ` data-report-focus-session="${escape(focusSession)}"` : ""}><nav class="sidebar" aria-label="${t("报告目录")}"><div class="sidebar-title">${t("报告目录")}</div><button class="report-toc-fab" type="button" aria-expanded="false" aria-controls="report-toc-sections"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 4h7M6 8h7M6 12h7M3 4h.1M3 8h.1M3 12h.1"/></svg>${t("目录")}</button><div class="toc-sections" id="report-toc-sections">${toc}</div></nav><main class="main">${placement === "standalone" ? `<h1>${escape(reportHeading)}</h1>` : ""}${metadata}<section id="conclusion"><h2>${t("一、评测结论")}</h2></section><section id="issues"><h3>${t("1.1 问题清单")}</h3>${issueList}</section>${quality.qualityOverview}</section><section id="details"><h2>${t("二、逐条用例执行结果")}</h2>${run.cases
    .map(
      (item, i) => {
        const stopped = item.evidence.find(evidence => evidence.endReason === "unexpected_clarification")
        const stopNote = stopped && (
          item.content.turns.length === 1
            ? t("第 1 轮，模型发起追问。本用例仅评测首轮。")
            : t(stopped.turn + 1 < item.content.turns.length
              ? "第 {round} 轮，模型发起追问。用例未配置应答，后续轮次未执行。"
              : "第 {round} 轮，模型发起追问。用例未配置应答，本轮对话停在追问。"
            ).replace("{round}", String(stopped.turn + 1))
        )
        const conclusion = item.conclusion
        // 没有证据的轮次：用例未执行、执行中断，或在停止轮之后，写「本轮未执行」。
        const caseNotExecuted = conclusion?.kind === "skipped" || (conclusion?.kind === "error" && conclusion.reason === "执行中断")
        const stopTurn = item.evidence.find(evidence => ["unexpected_clarification", "error"].includes(evidence.endReason ?? ""))?.turn
        const turnCount = item.content.turns.length
        const turnLabel = turnCount === 1 ? t("1 轮对话") : t("{count} 轮对话").replace("{count}", String(turnCount))
        const caseButtons = placement === "embedded" ? `<span class="case-actions">${item.sessionId ? `<button type="button" class="case-session case-session-link" data-eval-session="${escape(item.sessionId)}" title="${escape(item.sessionId)}">${t("查看会话")}</button>` : ""}<button type="button" class="case-session case-session-link" data-eval-case="${i}">${t("查看用例")}</button></span>` : ""
        return `<details class="case-card" id="case-${i}"><summary class="case-header"><span class="case-id">${escape(evaluationCaseCode(item))}</span><span class="case-category">${turnLabel}</span><span class="case-query case-metrics">${caseMetricsText(i)}</span><span class="case-score-area">${outcomeTag(item)}${headerScore(item)}</span>${caseButtons}</summary><div class="case-body">${hintBox(item)}${quality.detail(i)}<h4>${t("对话记录")}（${turnLabel}）${item.retries ? ` · ${t("含")} ${item.retries} ${t("次中断重试")}` : ""}</h4>${stopNote ? `<p>${stopNote}</p>` : !conclusion && item.reason && (!item.reason.startsWith("Error: EVALUATION_EXECUTION_FAILED") || item.evidence.length >= item.content.turns.length) ? `<p>${escape(evaluationExecutionReason(item.reason, translate))}</p>` : ""}${attachments(item.content.attachments, "会话附件")}${item.content.turns
          .map((turn, index) => {
            const evidence = item.evidence.find((e) => e.turn === index)
            const question = unexpectedClarificationText(evidence)
            // 只展示实际发生的澄清：实际追问、匹配的自动回复规则和自动回复；不写空的自动回复。
            const clarification = evidence?.records.map((record, recordIndex) => {
              if (record.kind !== "clarification") return ""
              const value = record.value as { questions?: { rule?: string }[]; note?: string } | undefined
              const anchor = `record-${i}-${index}-${recordIndex}`
              let asked = -1
              const fields = evidenceFields(record.kind, record.value).flatMap(field => {
                if (field.label === "实际追问") { asked++; return [field] }
                if (field.label !== "自动回复") return [field]
                if (!field.text.trim()) return []
                const rule = value?.questions?.[asked]?.rule
                return rule ? [{ label: "匹配规则", text: rule }, field] : [field]
              })
              if (value?.note) fields.push({ label: "匹配规则", text: value.note })
              if (!fields.length) return `<span id="${anchor}"></span>`
              return `<dl class="io-clarification" id="${anchor}">${fields.map(
                (field) => `<dt>${t(field.label)}</dt><dd>${escape(field.text)}</dd>`,
              ).join("")}</dl>`
            }).join("") ?? ""
            // 执行证据等附带材料：直接显示在「产物的表现」里，不另设按钮。
            const artifactList = evidence?.artifacts ?? []
            const artifactToggles = ""
            const artifactButtons = ""
            const artifacts = artifactList.map((a,n)=>`<div class="result-item evidence-inline" id="artifact-${i}-${index}-${n}"><strong class="io-subtitle">${escape(a.path.replace(/（原型模拟）$/, ""))}</strong><pre class="evidence-text">${escape(a.text ?? a.reason)}</pre></div>`).join("")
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
              ? escape(translate("本轮未执行") + (evidence.error ? " · " + evidence.error : ""))
              : executionFailure
              ? escape(executionFailure)
              : question && !reply?.trim()
                ? ""
                : reportMarkdown.parse(exportText(reply?.trim() ? reply : translate(
                    caseNotExecuted || evidence?.endReason === "not_executed" || (stopTurn !== undefined && index > stopTurn) ? "本轮未执行"
                      : conclusion?.kind === "active" && !evidence ? "等待执行"
                      : evidence?.reply == null ? "回复未记录" : "（空回复）",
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
            // 每一轮固定三块：发送 → 产物的表现 → 对照；本轮的用例配置收进折叠区。
            const inputIndex = evidence?.records.findIndex(r=>r.kind==="input") ?? -1
            const inputId = inputIndex >= 0 ? `record-${i}-${index}-${inputIndex}` : `input-${i}-${index}`
            const replyId = evidence?.records.some(r=>r.kind==="reply") ? ` id="record-${i}-${index}-${evidence.records.findIndex(r=>r.kind==="reply")}"` : ""
            const tools = [...new Set((evidence?.records ?? []).filter(r => r.kind === "tool").map(r => (r.value as { tool?: string } | undefined)?.tool).filter(Boolean))]
            const toolLine = tools.length ? `<div class="result-item"><strong class="io-subtitle">${t("调用的工具")}</strong><p class="turn-tools">${tools.map(name => `<code>${escape(name)}</code>`).join("、")}</p></div>` : ""
            // 业务组件轨迹：默认只显示步骤、期望和实际、结论；原始记录收进「技术详情」。
            const trace = evidence?.componentTrace ?? []
            const componentTrace = trace.length ? `<div class="result-item component-trace"><strong class="io-subtitle">${t("业务组件轨迹")}${turn.component ? ` · ${escape(turn.component.name)}` : ""}</strong><table><thead><tr><th>${t("步骤")}</th><th>${t("期望")}</th><th>${t("实际")}</th><th>${t("结论")}</th></tr></thead><tbody>${trace.map(row => `<tr data-ok="${row.ok}"><td>${escape(row.step)}</td><td>${escape(row.expected)}</td><td>${escape(row.actual)}</td><td class="trace-verdict">${row.ok === null ? "— " + t("未执行") : row.ok ? "✓ " + t("符合") : "✗ " + t("不符合")}</td></tr>`).join("")}</tbody></table><details class="trace-tech"><summary>${t("技术详情")}</summary><pre>${escape(JSON.stringify(trace, null, 2))}</pre></details></div>` : ""
            const plain = exportText(reply ?? "").trim()
            const shown = plain.length > 600
              ? `<details class="io-long"><summary><span class="io-long-preview">${escape(plain.slice(0, 280))}… </span><span class="io-long-more">${t("展开全文")}</span><span class="io-long-less">${t("收起")}</span></summary><div class="io-text md-rendered">${actual}</div></details>`
              : `<div class="io-text md-rendered">${actual}</div>`
            const turnEvidenceIds = new Set([evidence?.id, ...(evidence?.records.map(r => r.id) ?? []), ...(evidence?.artifacts?.map(a => a.id) ?? [])].filter(Boolean))
            const losses = item.quality?.status === "complete" ? item.quality.dimensions.flatMap(d => d.deductions) : []
            const turnLosses = losses.filter(loss => loss.evidenceRefs.some(ref => turnEvidenceIds.has(ref))).length
            const unlinked = losses.filter(loss => !loss.evidenceRefs.length).length
            // 只给跳转链接，不写扣分数和分数；没有扣分时不显示。
            const lossLine = turnLosses || (index === item.content.turns.length - 1 && unlinked)
              ? `<p class="turn-losses"><a href="#case-${i}-losses">${t("查看本轮扣分项")}</a></p>` : ""
            const componentExpected = turn.component ? `<div class="report-standard"><strong>${t("业务组件交互")}</strong><div class="io-text">${escape(t("组件"))}：${escape(turn.component.name)}\n${escape(t("模拟用户操作"))}：${turn.component.actions.map(escape).join("；")}\n${escape(t("验收条件"))}：${turn.component.checks.map(escape).join("；")}</div></div>` : ""
            const replyExpected = expected.length
              ? `<div class="report-standard">${turn.component ? `<strong>${t("被测对象表现")}</strong>` : ""}<div class="io-text">${expected.join("\n")}</div></div>` : ""
            const expectedBlock = replyExpected || componentExpected ? replyExpected + componentExpected : `<p class="muted">${t("本轮没有填写预期结果")}</p>`
            const config = rules || materials.length
              ? `<details class="turn-config"><summary>${t("本轮用例配置")}</summary>${rules}${materials.length ? `<div class="report-standard"><strong>${t("参考材料")}${tip("评分时会参考")}</strong><div class="io-text">${materials.join("\n")}</div></div>` : ""}</details>` : ""
            const body = `<div class="round-title">${escape(evaluationRoundTitle(index + 1, language))}</div>`
              + `<div class="turn-block"><strong class="io-label" id="${inputId}">① ${t("用户输入")}</strong><div class="io-text">${escape(evidence?.input ?? turn.input)}</div>${attachments(turn.attachments, "附件")}</div>`
              + `<div class="turn-block turn-actual">${artifactToggles}<div class="turn-label-row"><strong class="io-label actual"${replyId}>② ${t("运行结果")}</strong>${artifactButtons}</div>${toolLine}${hasClarification ? `<div class="result-item">${shown}</div>` : `<div class="result-item"><strong class="io-subtitle">${t("回复")}</strong>${shown}</div>`}${componentTrace}${artifacts}</div>`
              + `<div class="turn-block"><strong class="io-label">③ ${t("预期结果")}</strong>${expectedBlock}${lossLine}</div>`
              + config
            return `<div class="case-round" id="turn-${i}-${index}">${body}</div>`
          })
          .join("")}</div></details>`
      },
    )
    .join(
      "",
    )}</section>${placement === "embedded" ? "" : `<section id="appendix"><h2>${t("附录")}</h2><details class="rule-section"><summary id="metrics-title">${t("附录 A 执行性能")}${tip("口径沿用 Foundation，只记录，不参与评分")}</summary>${quality.performance}</details><details class="rule-section"><summary id="rules">${t("附录 B 评分标准")}</summary>${quality.rules}</details></section>`}</main><footer class="report-source"><span>${t("本报告由")}</span><strong>灵基 Build${typeof run.sourceAppVersion === "string" && run.sourceAppVersion.trim() ? ` V${escape(run.sourceAppVersion.trim().replace(/^[vV]/, ""))}` : ""}</strong><span>${t("生成")}</span></footer><script type="text/javascript">${chartLibrary.source}</script><script type="text/javascript">${reportRuntime}</script></body></html>`
}
