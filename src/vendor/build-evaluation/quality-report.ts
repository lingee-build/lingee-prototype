import { exportText } from "./export-text"
import { evidenceFields, unexpectedClarificationText } from "./evidence-fields"
import { averageQuality, caseOutcome, qualityGrade, scoringFailureReason, scoringLabels } from "./outcome"
import { evaluationCaseCode, evaluationDuration } from "./presentation"
import { renderFoundationQualityScale } from "./foundation-quality-scale"
import { evaluationRoundTitle } from "./report-text"
export const rubric = [
  ["Q1","Skill 遵循度",16], ["Q2","意图识别与技能路由",14], ["Q3","流程准确与完整性",16],
  ["Q4","产物质量与规范性",16], ["Q5","数据准确与一致性",14], ["Q6","交互与表达规范性",10],
  ["Q7","幻觉检测与事实约束",8], ["Q8","错误与异常处理",6],
] as const
export type Quality = {status:"complete";zeroed?:boolean;analysis?:{conclusion:string;evidenceRefs:string[]};version:string;score:number;grade:string;blocked:boolean;dimensions:{
  id:string;score:number;reason:string;deductions:{groupRef?:string|null;points:number;problem:string;cause:string;suggestion:string;severity:string;evidenceRefs:string[]}[]
}[]} | {status:"pending"|"incomplete";reason:string}
export function canRestoreQuality(item: {
  quality?: { status: string }
  content: { turns: readonly unknown[] }
  evidence: readonly { complete: boolean; endReason?: string; records?: { kind: string; value: unknown }[] }[]
}) {
  return item.quality?.status !== "complete" && item.content.turns.length > 0
    && item.evidence.length === item.content.turns.length
    && item.evidence.every(turn => turn.complete || (
      item.content.turns.length === 1 && turn.records && unexpectedClarificationText({ endReason: turn.endReason, records: turn.records })
    ))
}
export type Observation = {start:number;end:number;errors?:number;recovered?:number;networkMs?:number;rounds?:number;input?:number;output?:number;cacheRead?:number;llmMs?:number;firstTokenMs?:number;calls:number;tools:number;toolSuccess:number;toolMs?:number}
export const metricLabels = ["E2E 耗时(ms)","TTFT(ms)","LLM 耗时(ms)","网络耗时(ms)","turn 耗时(ms)","上下文 Token","输出 Token","总 Token","点数消耗","缓存率(%)","LLM 次数","工具次数","工具成功率(%)","平均工具耗时(ms)","工具总耗时(ms)","round 数","turn 数","错误恢复率(%)"]
export const metricDefinitions = [
  "从本次用例首轮开始到末轮结束的时间。",
  "各轮首个有效首 Token 耗时的平均值。",
  "本用例业务模型请求的耗时之和。",
  "已观测的业务模型和远程 MCP 请求耗时之和。",
  "各业务轮次执行耗时之和。",
  "输入 Token，计入缓存读取与写入。",
  "执行模型记录的输出 Token。",
  "上下文 Token 与输出 Token 之和。",
  "本用例业务执行的已结算点数。",
  "缓存读取 Token 占上下文 Token 的百分比。",
  "业务模型实际发起的请求次数。",
  "已记录的工具调用次数。",
  "成功工具调用占全部工具调用的百分比，无调用时按指标说明记 100%。",
  "工具总耗时除以工具调用次数，无调用时记 0。",
  "各次工具调用耗时之和。",
  "各业务轮次中模型交互 round 数之和。",
  "本次用例实际执行的业务轮次。",
  "错误后成功恢复的 round 占错误 round 的百分比，无错误时记 100%。",
]

export function executionElapsed(evidence: readonly {observation?: Pick<Observation, "start" | "end">}[]) {
  if (!evidence.length || evidence.some(turn => !turn.observation)) return undefined
  const elapsed = evidence.at(-1)!.observation!.end - evidence[0].observation!.start
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : undefined
}

export function metrics(evidence: {observation?: Observation}[], credits?: number): (number | undefined)[] {
  const observations = evidence.flatMap(turn => turn.observation ? [turn.observation] : [])
  if (!observations.length || observations.length !== evidence.length)
    return metricLabels.map((_, i) => i === 8 ? credits : undefined)

  function sum(key: keyof Observation) {
    if (observations.some(turn => turn[key] === undefined)) return undefined
    return observations.reduce((total, turn) => total + turn[key]!, 0)
  }
  const input = sum("input"), output = sum("output"), cache = sum("cacheRead")
  const toolCount = sum("tools")!, toolMs = sum("toolMs"), succeeded = sum("toolSuccess")
  const errors = sum("errors"), recovered = sum("recovered")
  const firstTokens = observations.flatMap(turn => turn.firstTokenMs && turn.firstTokenMs > 0 ? [turn.firstTokenMs] : [])
  return [
    observations.at(-1)!.end - observations[0].start,
    firstTokens.length ? firstTokens.reduce((a,b) => a+b) / firstTokens.length : undefined,
    sum("llmMs"), sum("networkMs"),
    observations.reduce((total,turn) => total + turn.end - turn.start, 0),
    input, output, input !== undefined && output !== undefined ? input + output : undefined, credits,
    cache === undefined || input === undefined ? undefined : input > 0 ? 100 * cache / input : 0,
    sum("calls"), toolCount,
    toolCount === 0 ? 100 : succeeded === undefined ? undefined : Number((100 * succeeded / toolCount).toFixed(1)),
    toolCount === 0 ? 0 : toolMs === undefined ? undefined : toolMs / toolCount,
    toolMs, sum("rounds"), observations.length,
    errors === undefined || recovered === undefined ? undefined : errors ? 100 * recovered / errors : 100,
  ]
}

export function reportExecutionElapsed(item: { executionElapsedMs?: number; evidence: readonly { observation?: Pick<Observation, "start" | "end"> }[] }) {
  const elapsed = item.executionElapsedMs
  return elapsed !== undefined && Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : executionElapsed(item.evidence)
}

const reportMetrics = [
  { label: "执行耗时", definition: metricDefinitions[0] },
  { label: "执行点数", definition: metricDefinitions[8] },
]

export type QualitySectionOptions = {
  /** 评测状态：进行中 / 已完成 / 未完成 / 异常。 */
  phaseLabel?: string
  /** 未通过、执行失败、未执行三个计数的悬浮提示（与页面同源）。 */
  scopes?: Record<"fail" | "error" | "skipped", { summary: string; items: [string, string][] }>
}
export function qualitySections(items:{code:string;state?:string;conclusion?:{kind:string;label:string;reason?:string;hint?:string;source?:string};content?:{externalCaseId?:string};executionElapsedMs?:number;executionCredits?:number;quality?:Quality;evidence:{id:string;turn:number;reply?:string|null;records:{id:string;kind?:string;value?:unknown}[];artifacts?:{id?:string;path:string;text?:string}[];observation?:Pick<Observation,"start"|"end">}[]}[], t:(text:string)=>string, escape:(text:unknown)=>string, translate:(text:string)=>string = text => text, locale = "zh-CN", options: QualitySectionOptions = {}) {
  const tip = (text:string) => `<span class="info-tip" tabindex="0" role="note" aria-label="${t(text)}">ⓘ<span class="tip-body" hidden>${t(text)}</span></span>`
  const scored = items.flatMap(item=>item.quality?.status==="complete"?[item.quality]:[])
  const elapsed = items.map(reportExecutionElapsed)
  const metricValues = (index: number) => [
    escape(evaluationDuration(elapsed[index], locale)),
    items[index].executionCredits === undefined ? "—" : String(Number(items[index].executionCredits.toFixed(4))),
  ]
  const citationNumbers = new Map<string, number>()
  const excerpt = (text: string, limit: number) => {
    const normalized = exportText(text).replace(/\s+/g, " ").trim()
    return normalized.length > limit ? normalized.slice(0, limit) + "…" : normalized
  }
  const link = (index: number, ref: string) => {
    const item = items[index]
    const caseCode = evaluationCaseCode(item)
    const evidence = item.evidence.find(turn =>
      turn.id === ref || turn.records.some(record => record.id === ref) || turn.artifacts?.some(file => file.id === ref),
    )
    if (!evidence) return `<a href="#case-${index}">${escape(caseCode)}</a>`

    const recordIndex = evidence.records.findIndex(record => record.id === ref)
    const artifactIndex = evidence.artifacts?.findIndex(file => file.id === ref) ?? -1
    const record = evidence.records[recordIndex]
    const artifact = evidence.artifacts?.[artifactIndex]
    const visibleRecord = ["input", "reply", "clarification"].includes(record?.kind ?? "")
    const turnAnchor = `turn-${index}-${evidence.turn}`
    const anchor = artifact ? `artifact-${index}-${evidence.turn}-${artifactIndex}`
      : visibleRecord ? `record-${index}-${evidence.turn}-${recordIndex}` : turnAnchor

    const fields = record ? evidenceFields(record.kind ?? "", record.value) : []
    const tool = fields.find(field => field.label === "工具调用")?.text
    const detail = artifact?.text
      ?? (typeof record?.value === "string" ? record.value : undefined)
      ?? fields.find(field => field.label === "错误信息")?.text
      ?? fields.find(field => field.label === "工具返回")?.text
      ?? (record?.kind === "clarification" ? fields.map(field => `${translate(field.label)} ${field.text}`).join(" · ") : undefined)
      ?? (record?.kind === "reply" || !record ? evidence.reply : undefined)
      ?? ""
    const kind = artifact ? artifact.path
      : record?.kind === "input" ? translate("用户输入")
      : record?.kind === "tool" ? tool ?? translate("工具调用")
      : record?.kind === "clarification" ? translate("本次澄清过程")
      : translate("实际回复")
    const label = `${caseCode} · ${evaluationRoundTitle(evidence.turn + 1, locale)} · ${excerpt(kind, 100)}`
    const preview = excerpt(detail, 120)
    const description = [label, excerpt(detail, 320)].filter(Boolean).join(" · ")
    const key = JSON.stringify([index, ref])
    const number = citationNumbers.get(key) ?? citationNumbers.size + 1
    citationNumbers.set(key, number)
    return `${escape(label)}${preview ? ` 「${escape(preview)}」` : ""}<sup class="evidence-citation"><a href="#${anchor}" title="${escape(description)}" aria-label="${escape(description)}">[${number}]</a></sup>`
  }
  const findings = new Map<string, {
    problem: string; causes: Set<string>; suggestions: Set<string>; severity: string
    cases: Set<number>; links: Set<string>; dimensions: Set<string>; points: number
  }>()
  function addFinding(key: string, severity: string, problem: string, dimension: string, indices: number[],
    evidence: string[], cause: string, suggestion: string, points = 0) {
    const group = findings.get(key) ?? {
      problem, severity, causes: new Set<string>(), suggestions: new Set<string>(),
      cases: new Set<number>(), links: new Set<string>(), dimensions: new Set<string>(), points: 0,
    }
    if (cause) group.causes.add(cause)
    if (suggestion) group.suggestions.add(suggestion)
    if (dimension) group.dimensions.add(dimension)
    for (const i of indices) group.cases.add(i)
    for (const entry of evidence) group.links.add(entry)
    group.points += points
    findings.set(key, group)
  }
  const scoredCases = items.flatMap((item, index) => item.quality?.status === "complete" ? [{ index, quality: item.quality }] : [])
  // 能力统计和问题归并只看真实得分：剔除环境问题和没有分数、按 0 分计入的未通过。
  const abilityCases = scoredCases.filter(({quality}) => !quality.blocked && !quality.zeroed)
  for (const {index, quality} of abilityCases) {
    for (const dimension of quality.dimensions) for (const loss of dimension.deductions) {
      // 同一问题合成一张卡片：有 groupRef 按 groupRef，否则按优先级 + 问题描述；卡片列出涉及的全部维度和用例。
      const key = loss.groupRef ? JSON.stringify(["ref", loss.groupRef]) : JSON.stringify([loss.severity, loss.problem.trim()])
      addFinding(key, loss.severity, loss.problem, dimension.id,
        [index], loss.evidenceRefs.map(ref => link(index, ref)), loss.cause, loss.suggestion, loss.points)
    }
  }
  // 执行问题：执行失败的用例按来源各一张卡片，列出用例和原因。环境问题按 Foundation 单列为 P0。
  const causeOnly = (hint = "", source = "") => hint.startsWith(source + "：") ? hint.slice(source.length + 1) : hint
  const errorCases = items.flatMap((item, index) => item.conclusion?.kind === "error" ? [{ index, item, conclusion: item.conclusion }] : [])
  const environmentCases = errorCases.filter(entry => entry.conclusion.reason === "环境问题" || (entry.item.quality?.status === "complete" && entry.item.quality.blocked))
  // 卡片标题按修改建议汇总：「建议：原因、原因」，原因取提示的第一句，用顿号连接。
  const shortCause = (conclusion: {hint?: string; source?: string; reason?: string}) =>
    (causeOnly(conclusion.hint, conclusion.source) || conclusion.reason || "").replace(/。$/, "").split("，")[0]
  // 原因超过两个时，标题只写前两个加「等 N 类原因」，全部原因见展开后的具体证据（RV-16，2027-01-01 产品确认）。
  const causeList = (entries: {conclusion: {hint?: string; source?: string; reason?: string}}[]) => {
    const causes = [...new Set(entries.map(entry => shortCause(entry.conclusion)).filter(Boolean))]
    return causes.length > 2 ? `${causes.slice(0, 2).join("、")}等 ${causes.length} 类原因` : causes.join("、")
  }
  const environmentCard = environmentCases.length ? {
    problem: causeList(environmentCases),
    cases: environmentCases.map(entry => entry.index),
    evidence: environmentCases.map(({index, conclusion}) => `<li>${link(index, "")} · ${escape(causeOnly(conclusion.hint, conclusion.source) || translate("环境问题"))}</li>`),
  } : undefined
  // 手动中止时正在执行的用例被放弃，不进问题清单；评测被系统中断的进入。
  const executionGroups = new Map<string, number[]>()
  for (const entry of errorCases) {
    if (environmentCases.includes(entry) || entry.conclusion.source === "手动中止执行") continue
    const source = entry.conclusion.source ?? translate("执行失败")
    executionGroups.set(source, [...executionGroups.get(source) ?? [], entry.index])
  }
  const detail=(i:number)=>{
    const item=items[i]
    const q=item.quality
    const label = (id:string) => `${escape(id)} ${t(rubric.find(([key])=>key===id)?.[1] ?? "")}`
    const kind = item.conclusion?.kind
    // 进行中的用例还没有评分结果。
    if (kind === "active" || (!item.conclusion && (q?.status === "pending" || ["running", "pending", "judging"].includes(item.state ?? "")))) return ""
    const result = (html: string) => `<h4>${t("评分结果")}</h4><p>${html}</p>`
    if(q?.status!=="complete") {
      // 没有分数的用例：原因已写在用例标题和提示框里，这里只写计分口径。
      if (kind === "pass") return result(t("本条没有评分。"))
      if (q?.status === "incomplete") {
        if (item.conclusion) return ""
        const reason = scoringFailureReason(q.reason, translate)
        return `<h4>${t("评分结果")}</h4><div class="quality-warning" role="status"><strong>${t(scoringLabels.scoring_failed)}</strong>${reason ? `<p>${escape(reason)}</p>` : ""}<p>${t("不计入综合得分。")}</p></div>`
      }
      return ""
    }
    // 没有分数的未通过、环境问题：原因和"未进入评分"已合成一句放在对话记录上方，这里不再重复。
    if (q.zeroed || q.blocked) return ""
    const rows = q.dimensions.map(dim => {
      const descriptor = rubric.find(([id])=>id===dim.id)
      const max = descriptor?.[2] ?? 0
      const pct = max ? dim.score/max*100 : 0
      return `<tr><td style="text-align:left;font-weight:600">${escape(dim.id)} ${t(descriptor?.[1] ?? "")}</td><td>${max}</td><td>${dim.score}</td><td>${pct.toFixed(1)}%</td><td><span class="grade grade-${grade(pct)}">${grade(pct)}</span></td><td class="explanation">${t(dim.reason)}</td></tr>`
    }).join("")
    // 扣分项：只列有扣分的维度；同一扣分只出现一次。
    const losses = q.dimensions.flatMap(dim=>dim.deductions.map(loss=>({dim,loss}))).map(({dim,loss})=>{
      const priority = ({high:"P0",medium:"P1",low:"P2"} as Record<string,string>)[loss.severity] ?? escape(loss.severity)
      return `<div class="case-issue ${priority.toLowerCase()}"><div class="case-issue-title"><span class="priority-badge priority-${priority}">${priority}</span> ${label(dim.id)} · <span class="deduct-badge">${t("扣 {points} 分").replace("{points}", loss.points.toFixed(1))}</span> ${t(loss.problem)}</div><div><b>${t("证据")}：</b>${loss.evidenceRefs.map(ref=>link(i,ref)).join("、") || "—"}</div><div><b>${t("根因分析")}：</b>${t(loss.cause)}</div><div><b>${t("修改建议")}：</b>${t(loss.suggestion)}</div></div>`}).join("")
    const clean = q.dimensions.filter(dim=>!dim.deductions.length)
    const cleanLine = clean.length ? `<p class="muted">${t("没有扣分的维度")}：${clean.map(dim=>escape(dim.id)).join("、")}</p>` : ""
    const analysis = q.analysis?.conclusion ? `<p class="case-analysis">${t(q.analysis.conclusion)}</p>` : ""
    return `<h4>${t("评分结果")}${tip("8 个维度，满分 100 分")}</h4>${analysis}<div class="table-wrap"><table class="dim-detail-table"><thead><tr>${["评测维度","满分","得分","得分率","等级","得分说明"].map(text=>`<th>${t(text)}</th>`).join("")}</tr></thead><tbody>${rows}${totalRow(q.score.toFixed(1),q.grade)}</tbody></table></div><details class="case-losses" id="case-${i}-losses" open><summary><h4>${t("扣分项")}</h4></summary>${losses || `<p class="muted">${t("没有扣分项")}</p>`}${cleanLine}</details>`
  }
  const averages = rubric.map(([id, label, max]) => {
    const scores = scored.flatMap(q => q.dimensions.filter(d => d.id === id).map(d => d.score))
    const avg = scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null
    return {id, label:label.replace("Skill ", "Skill"), max, value:avg?.toFixed(1) ?? "—",
      pct:avg === null ? null : Number((100 * avg / max).toFixed(1)),
      count:scores.length, strong:scores.filter(score => score >= max * 0.9).length}
  })
  const abilityDimensions = rubric.flatMap(([id, label, max]) => {
    const cases = abilityCases.flatMap(entry => {
      const dimension = entry.quality.dimensions.find(d => d.id === id)
      return dimension ? [{...entry, score: dimension.score}] : []
    })
    if (!cases.length) return []
    const average = cases.reduce((total, entry) => total + entry.score, 0) / cases.length
    return [{id, label, max, average, rate: average / max, cases}]
  })
  const grade = qualityGrade
  const qualityAverage = averageQuality(items)
  const average = qualityAverage.score?.toFixed(1) ?? "—"
  const rank = qualityAverage.grade ?? "—"
  const gradeClass = (value:string) => value === "—" ? "grade-none" : "grade-" + value
  function totalRow(score:string, rank:string) {
    return `<tr class="total-row"><td style="text-align:left">${t("综合得分")}</td><td colspan="3"></td><td><span class="grade ${gradeClass(rank)}">${escape(rank)}</span></td><td style="text-align:left;font-size:12px">${score}/100${tip("耗时、点数等执行性能不参与评分")}</td></tr>`
  }
  const canvas = (id:string, config:object) => `<canvas role="img" aria-label="${t(id==="radarQualityChart"?"八维得分率，明细见各维度平均得分表":"逐用例综合得分，明细见逐例结果")}" id="${id}" data-chart="${escape(JSON.stringify(config))}"></canvas>`
  // 维度名带编号，和表格一致；长名字在「与」后换行。
  const radarLabel = (id: string, label: string) => {
    const join = label.indexOf("与")
    return label.length > 6 && join > 0 ? [`${id} ${label.slice(0, join + 1)}`, label.slice(join + 1)] : `${id} ${label}`
  }
  const referenceRing = (label: string, value: number, color: string) => ({
    label, data: averages.map(() => value), fill: false, borderColor: color, borderDash: [4, 4], borderWidth: 1, pointRadius: 0, pointHitRadius: 0,
  })
  // 及格线 60%、达标线 90% 画成两圈虚线；悬停只显示得分率那一组，内容由下面的 tooltips 给出。
  const radar = canvas("radarQualityChart", {
    type:"radar", data:{labels:averages.map(d=>radarLabel(d.id, translate(d.label))), datasets:[{
      label:translate("得分率"), data:averages.map(d=>d.pct),
      backgroundColor:"rgba(49,103,234,0.12)",borderColor:"#3167ea",pointBackgroundColor:"#3167ea",borderWidth:2
    }, referenceRing(translate("达标线 90%"), 90, "#008966"), referenceRing(translate("60%"), 60, "#d24b72")]},
    options:{responsive:true,maintainAspectRatio:true,layout:{padding:8},scales:{r:{
      beginAtZero:true,max:100,ticks:{stepSize:20,showLabelBackdrop:false,z:1,textStrokeWidth:2,font:{size:11}},pointLabels:{font:{size:11},padding:6}
    }},plugins:{legend:{display:true,position:"bottom",labels:{boxWidth:12,font:{size:11}}}}},
    custom:{tooltips:averages.map(d=>`${d.id} ${translate(d.label)} ${d.pct===null?"—":d.pct.toFixed(1)+"%"} · ${d.pct===null?"—":grade(d.pct)} · ${t("达标")} ${d.count?`${d.strong}/${d.count}`:"—"}`)},
  })
  const colors:Record<string,string> = {S:"#008966",A:"#3167ea",B:"#00869d",C:"#b87908",D:"#d24b72"}
  // 每条用例一行：有分数的画实际得分；按 0 分计入的画 0 并写原因；其他执行失败、未执行写"不计入"。
  const barValue = (item: typeof items[number]) => item.quality?.status === "complete" ? item.quality.score : null
  const barLabel = (item: typeof items[number]) => {
    const quality = item.quality
    if (quality?.status === "complete" && quality.blocked) return `0 · ${t("环境问题")}`
    if (quality?.status === "complete" && quality.zeroed) return `0 · ${t(item.conclusion?.reason ?? "未通过")}`
    if (quality?.status === "complete") return `${quality.score} · ${quality.grade}`
    if (item.conclusion?.kind === "pass" || item.conclusion?.kind === "fail") return "—"
    return `${t(item.conclusion?.label ?? "未执行")} · ${t("不计分")}`
  }
  const bars = canvas("caseBarChart", {type:"bar", data:{labels:items.map(evaluationCaseCode), datasets:[{
    label:translate("综合得分"),data:items.map(barValue),
    backgroundColor:items.map(item=>item.quality?.status==="complete"?colors[item.quality.grade] ?? colors.D:"#999"),borderRadius:4,barThickness:14
  }]},options:{indexAxis:"y",maintainAspectRatio:false,layout:{padding:{right:120,top:16}},
    scales:{x:{beginAtZero:true,max:100,ticks:{stepSize:20}},y:{ticks:{autoSkip:false,font:{size:11}}}},plugins:{legend:{display:false},tooltip:{enabled:false}}},
    custom:{barLabels:items.map(barLabel),passLine:60,passLabel:t("通过 60")}})
  const chartHeight = Math.max(160, items.length * 26 + 48)
  const dimensionTitle = `<h3 style="margin-top:0">1.2 ${t("各维度平均得分")}${tip("每个维度取各用例得分的平均值：通过和有分数的未通过按实际得分计入；环境问题和没有分数的未通过按 0 分计入；其他执行失败和未执行的用例不计入。")}</h3>`
  const viewTabs = `<div class="view-tabs" role="tablist" aria-label="${t("展示方式")}"><button type="button" role="tab" aria-selected="true" data-view-tab="table">${t("表格")}</button><button type="button" role="tab" aria-selected="false" data-view-tab="chart">${t("图示")}</button></div>`
  const chartPanel = `<div class="view-panel" data-view-panel="chart" role="tabpanel" hidden><div class="grid-2"><div class="chart-card"><h4>${t("八维得分率")}</h4>${radar}</div><div class="chart-card"><h4>${t("逐用例得分")}</h4><div class="chart-scroll-container" style="height:${chartHeight}px">${bars}</div></div></div></div>`
  const qualityOverview = !scored.length ? `<div class="card" id="dimensions">${dimensionTitle}<p class="muted" role="status">${t("没有可统计的评分")}</p></div>` : `<div class="card" id="dimensions">${dimensionTitle}${viewTabs}<div class="view-panel" data-view-panel="table" role="tabpanel"><div class="table-wrap"><table>
    <thead><tr><th style="text-align:left">${t("评测维度")}</th><th>${t("均分")}</th><th>${t("满分")}</th><th>${t("得分率")}</th><th>${t("等级")}</th><th style="text-align:left">${t("概要说明")}${tip("达标 x/y：y 条有分数的用例中，x 条本维度得分率达到 90% 或以上。")}</th></tr></thead><tbody>
    ${averages.map(d=>`<tr><td style="text-align:left">${d.id} ${t(d.label)}</td><td>${d.value}</td><td>${d.max}</td><td>${d.pct?.toFixed(1) ?? "—"}${d.pct===null?"":"%"}</td><td>${d.pct===null?"—":`<span class="grade grade-${grade(d.pct)}">${grade(d.pct)}</span>`}</td><td style="text-align:left;font-size:12px;color:var(--text-secondary)">${d.count?`${t("达标")} ${d.strong}/${d.count}`:"—"}</td></tr>`).join("")}
    ${totalRow(average,rank)}</tbody></table></div></div>${chartPanel}</div>`
  const blocked = scored.filter(q=>q.blocked).length
  // 平台亮点按八维顺序挑选，剔除环境问题和按 0 分计入的未通过；阈值判断使用未舍入均值。
  const strengthCases = abilityCases.map(entry => ({...entry, item: items[entry.index]}))
  const strengthDimensions = abilityDimensions.filter(d => d.rate >= 0.9).map(d => ({
    id: d.id, label: d.label.replace("Skill ", "Skill"), max: d.max,
    value: Number(d.average.toFixed(2)), pct: d.rate * 100, count: d.cases.length,
    cases: d.cases.filter(entry => entry.score >= d.max * 0.9).map(entry => ({...entry, item: items[entry.index]})),
  }))
  const strengthLink = (entry: {item:typeof items[number]; index:number}) => `<a href="#case-${entry.index}">${escape(evaluationCaseCode(entry.item))}</a>`
  const strengthNote = blocked ? ` · ${t("亮点统计已剔除环境问题用例")} ${blocked}` : ""
  const strengthCards = strengthDimensions.map(d => `<div class="strength-card">
    <div class="strength-card-title">${escape(d.id)} ${t(d.label)}：${t("平均分")} ${d.value}/${d.max}，${t("得分率")} ${d.pct.toFixed(1)}%，${t("表现稳定优秀")}</div>
    <div class="strength-card-evidence">${t("达标")} ${d.cases.length}/${d.count}${strengthNote}${d.count < strengthCases.length ? ` · ${t("有效维度评分")} ${d.count}/${strengthCases.length}` : ""}
    ${d.cases.length ? `<br>${t("关联用例")}：${d.cases.slice(0,5).map(strengthLink).join("、")}${d.cases.length > 5 ? ` · ${t("更多用例见逐例结果")}` : ""}` : ""}</div></div>`)
  const benchmarks = strengthCases.filter(entry => entry.quality.score >= 90)
  if (benchmarks.length) strengthCards.push(`<div class="strength-card"><div class="strength-card-title">${t("S级标杆用例")}${tip("综合得分≥90")}：${benchmarks.length}</div><div class="strength-card-evidence">${benchmarks.map(entry => `${strengthLink(entry)}（${entry.quality.score}/100）`).join("、")}${strengthNote}</div></div>`)
  const strengths = `${strengthCards.slice(0,3).join("") || `<p class="card muted">${t("暂未识别到显著优势。")}${strengthNote}</p>`}`
  const priorities = ["high", "medium", "low"] as const
  const priorityLabel = {high:"P0",medium:"P1",low:"P2"} as const
  // 同一级里，涉及用例多的在前；用例数相同时，扣分多的在前。
  const productGroups = (severity: typeof priorities[number]) => [...findings.values()].filter(g => g.severity === severity)
    .sort((a, b) => b.cases.size - a.cases.size || b.points - a.points)
  const executionCount = executionGroups.size
  // 没有分数的未通过（组件检查未通过、上下文超限等）：归入产物问题，每个原因一张卡，标签「未通过」，不分 P 级。
  const unscoredGroups = new Map<string, number[]>()
  items.forEach((item, index) => {
    if (item.quality?.status === "complete" && item.quality.zeroed && item.conclusion?.kind === "fail") {
      const reason = item.conclusion.reason ?? "未通过"
      unscoredGroups.set(reason, [...unscoredGroups.get(reason) ?? [], index])
    }
  })
  // 兜底：有分数、低于 60 分，但评分模型没有给出扣分项的用例，不会出现在扣分卡里，单独出一张「得分不足」卡。
  abilityCases.forEach(({index, quality}) => {
    if (quality.score < 60 && !quality.dimensions.some(d => d.deductions.length))
      unscoredGroups.set("得分不足", [...unscoredGroups.get("得分不足") ?? [], index])
  })
  const unscoredCount = unscoredGroups.size
  // 与页面计数一致：评测进行中还在排队的用例算未执行。
  const kinds = items.map(item => item.state === "pending" ? "skipped" : item.conclusion?.kind ?? ({pass:"pass",fail:"fail",blocked:"error",unscored:item.quality ? "error" : "skipped"} as Record<string,string>)[caseOutcome(item.quality)])
  const four = {pass:kinds.filter(k=>k==="pass").length, fail:kinds.filter(k=>k==="fail").length, error:kinds.filter(k=>k==="error").length, skipped:kinds.filter(k=>k==="skipped").length}
  const phase = options.phaseLabel ?? (kinds.includes("active") ? "进行中" : four.error + four.skipped ? "未完成" : "已完成")
  const scopes = options.scopes
  // 结论计数的说明：浅色浮层，一句话加分类列表；读屏读纯文本。
  const scopeTip = (key: keyof NonNullable<typeof scopes>) => {
    const scope = scopes?.[key]
    if (!scope) return ""
    const plain = [scope.summary, ...scope.items.map(([label, text]) => `${label}：${text}。`)].join("")
    const list = scope.items.length ? `<span class="scope-pop-list">${scope.items.map(([label, text]) => `<b>${escape(translate(label))}</b><span>${escape(translate(text))}</span>`).join("")}</span>` : ""
    return `<span class="info-tip" tabindex="0" role="note" aria-label="${escape(translate(plain))}">ⓘ<span class="tip-body" hidden><span class="scope-pop-summary">${escape(translate(scope.summary))}</span>${list}</span></span>`
  }
  // 1.1 只写结论计数；综合得分、等级、通过数和状态只在报告头部出现一次；问题数见紧随其后的 1.2。
  // 四个结论计数并入报告头部；1.1 不再单列。单条用例的评分结论放在这条用例的评分结果里。
  const countsLine = `<span>${t("通过")} ${four.pass}/${items.length}</span><span>${t("未通过")} ${four.fail}${scopeTip("fail")}</span><span>${t("执行失败")} ${four.error}${scopeTip("error")}</span><span>${t("未执行")} ${four.skipped}${scopeTip("skipped")}</span>`
  const summary = ""
  const performanceTitle = `${t("附录 A 执行性能")}`
  const performance = `<div class="card" id="metrics" style="scroll-margin-top:16px;">
<div class="table-wrap">
<table class="raw-data-table">
<thead><tr><th>${t("用例ID")}</th><th>${t("等级")}</th>${reportMetrics.map(metric => `<th>${t(metric.label)}</th>`).join("")}</tr></thead>
<tbody>${items.map((item,i)=>`<tr><td style="text-align:left;font-weight:600"><a class="raw-table-link" href="#case-${i}">${escape(evaluationCaseCode(item))}</a></td><td>${item.quality?.status==="complete" && !item.quality.blocked?`<span class="grade grade-${escape(item.quality.grade)}">${escape(item.quality.grade)}</span>`:"—"}</td>${metricValues(i).map(value=>`<td>${value}</td>`).join("")}</tr>`).join("")}</tbody>
</table>
</div>
</div>`
  const caseCodes = (indices: Iterable<number>) => {
    const list = [...indices]
    return list.map((i, index) => `<span class="issue-card-case-code">${escape(evaluationCaseCode(items[i]))}${index < list.length - 1 ? "、" : ""}</span>`).join("")
  }
  // 卡片标签只表示处理优先级（P0 / P1 / P2）；分组（产物问题、执行问题）用于筛选。执行问题除环境问题外不带标签。
  const card = (group: "product" | "exec", priority: string, title: string, cases: Iterable<number>, body: string) =>
    `<details class="issue-card" data-issue-group="${group}"><summary class="issue-card-header"><span class="priority-badge${priority ? ` priority-${priority}` : ""}">${priority}</span>
    <span><b class="issue-card-title">${title}</b><span class="issue-card-cases">${caseCodes(cases)}</span></span></summary>
    <div class="report-issue-body">${body}</div></details>`
  const productCard = (severity: typeof priorities[number]) => productGroups(severity).map(group => card("product", priorityLabel[severity], `${t(group.problem).replace(/[。.]\s*$/, "")}（${[...group.cases].length} ${t("条用例")}）`, group.cases,
    `<div><b>${t("涉及维度")}：</b>${[...group.dimensions].map(id => `${escape(id)} ${t(rubric.find(d => d[0] === id)?.[1] ?? "")}`).join(" / ") || "—"}</div>
    <div><b>${t("具体证据")}：</b>${[...group.links].join("、") || [...group.cases].map(i => link(i, "")).join("、")}</div>
    <div><b>${t("根因分析")}：</b>${[...group.causes].map(t).join(" / ") || "—"}</div>
    <div><b>${t("修改建议")}：</b>${[...group.suggestions].map(t).join(" / ") || "—"}</div>`))
  // 没有分数的未通过：每个原因一张卡，涉及用例多的在前。
  // 展开后的格式和有分数的卡一致：具体证据、修改建议；涉及维度、根因分析来自评分模型，这里没有。
  const unscoredSuggestion: Record<string, string> = {
    "组件检查未通过": "检查被测对象打开和操作业务组件的步骤",
    "执行超时": "检查被测对象是否卡在某一步，或减少一次执行的步骤",
    "上下文超限": "减少被测对象一次读取或返回的内容",
    "追问次数过多": "让被测对象在信息足够时直接执行，减少追问",
    "追问选项不符": "检查被测对象给出的选项是否包含业务上的正确答案",
    "组件调用方式不符": "让组件通过平台提供的工具通道调用工具",
    "重复打开组件": "检查被测对象为什么重复打开同一个组件",
    "打开组件过多": "检查被测对象为什么一轮里连续打开多个组件",
    "得分不足": "查看逐条用例的评分结果，按薄弱维度修改被测对象",
  }
  const evidenceList = (rows: string[]) => `<div><b>${t("具体证据")}：</b></div><ul class="execution-issue-cases">${rows.join("")}</ul>`
  const suggestionLine = (text: string) => `<div><b>${t("修改建议")}：</b>${escape(translate(text))}</div>`
  // 没有分数的未通过按 0 分计入，定为 P0（Foundation 没有规定，Build 补充）。
  const unscoredCards = [...unscoredGroups].map(([reason, indices]) => ({ size: indices.length, html: card("product", "P0",
    `${escape(translate(reason))}（${indices.length} ${t("条用例")}）`, indices,
    evidenceList(indices.map(i => { const q = items[i].quality; return `<li>${link(i, "")} · ${reason === "得分不足" && q?.status === "complete" ? `${q.score} ${t("分")}，${t("评分模型没有给出扣分项")}` : escape(translate(items[i].conclusion?.hint ?? reason))}</li>` }))
    + suggestionLine(unscoredSuggestion[reason] ?? "查看逐条用例执行结果，按原因修改被测对象")) }))
  // 产物问题的顺序：P0 → P1 → P2；同一级里涉及用例多的在前，相同时扣分多的在前。
  const highCards = productCard("high")
  const scoredHigh = productGroups("high").map((group, index) => ({ size: group.cases.size, points: group.points, html: highCards[index] }))
  const p0 = [...scoredHigh, ...unscoredCards.map(item => ({ ...item, points: 0 }))].sort((a, b) => b.size - a.size || b.points - a.points).map(item => item.html).join("")
  const productCards = p0 + productCard("medium").join("") + productCard("low").join("")
  const environmentHtml = environmentCard ? card("exec", "P0", `${escape(environmentCard.problem)}（${environmentCard.cases.length} ${t("条用例")}）`, environmentCard.cases,
    evidenceList(environmentCard.evidence) + suggestionLine("恢复评测环境后继续评测")) : ""
  // 执行问题的顺序：环境问题 → 用例或运行参数有问题 → 执行过程未授权 → 评测环境或服务出错 → 评测被系统中断。用户要先动手处理的排前面。
  const sourceOrder = ["用例或运行参数有问题", "执行过程未授权", "评测环境或服务出错", "评测被系统中断"]
  const sourceSuggestion: Record<string, string> = {
    "用例或运行参数有问题": "修改用例或运行参数", "执行过程未授权": "确认被测对象的授权要求",
    "评测环境或服务出错": "稍后继续评测", "评测被系统中断": "继续评测",
  }
  const executionHtml = [...executionGroups].sort((a, b) => (sourceOrder.indexOf(a[0]) + 1 || 99) - (sourceOrder.indexOf(b[0]) + 1 || 99) || b[1].length - a[1].length)
    .map(([source, indices]) => card("exec", "",
      `${escape(causeList(indices.map(i => ({conclusion: items[i].conclusion ?? {}}))))}（${indices.length} ${t("条用例")}）`, indices,
      evidenceList(indices.map(i => `<li>${link(i, "")} · ${escape(translate(causeOnly(items[i].conclusion?.hint, items[i].conclusion?.source) || items[i].conclusion?.reason || ""))}</li>`))
      + suggestionLine(sourceSuggestion[source] ?? source))).join("")
  const totalCards = findings.size + unscoredCount + (environmentCard ? 1 : 0) + executionCount
  // 筛选只按分组；卡片已按优先级排好。
  const productCount = findings.size + unscoredCount
  const execCardCount = (environmentCard ? 1 : 0) + executionCount
  const issueStats = productCount && execCardCount ? [
    `<button type="button" class="issue-stat-chip" data-issue-filter="product" aria-pressed="false">${t("被测对象问题")} × ${productCount}</button>`,
    `<button type="button" class="issue-stat-chip" data-issue-filter="exec" aria-pressed="false">${t("执行问题")} × ${execCardCount}</button>`,
  ].join("") : ""
  const executionSection = environmentHtml || executionHtml
    ? `<h4 class="issue-group-title">${t("执行问题")}</h4>${environmentHtml}${executionHtml}` : ""
  const productSection = productCards && executionSection ? `<h4 class="issue-group-title">${t("被测对象问题")}</h4>${productCards}` : productCards
  // 逐例标题栏显示的执行耗时和执行点数（原附录 A 的内容）。
  const caseMetrics = (index: number) => ({ elapsed: elapsed[index] === undefined ? undefined : escape(evaluationDuration(elapsed[index], locale)), credits: items[index].executionCredits === undefined ? undefined : String(Number(items[index].executionCredits.toFixed(4))) })
  return {detail,qualityOverview,performance,performanceTitle,summary,countsLine,caseMetrics,
    issues: totalCards ? `<div class="issue-stats"><button type="button" class="issue-stat-chip" data-issue-filter="all" aria-pressed="true">${t("全部问题")} × ${totalCards}</button>${issueStats}</div>${productSection}${executionSection}` : "",
    hasExecutionIssues: !!executionSection,
    strengths,
    rules:renderFoundationQualityScale(locale)+`<details class="rule-section"><summary id="performance-rules">${t("耗时与点数统计口径")}</summary><div class="card"><table><thead><tr><th>${t("指标")}</th><th>${t("统计口径")}</th></tr></thead><tbody>${reportMetrics.map(metric=>`<tr><td>${t(metric.label)}</td><td>${t(metric.definition)}</td></tr>`).join("")}</tbody></table></div></details>`}
}
