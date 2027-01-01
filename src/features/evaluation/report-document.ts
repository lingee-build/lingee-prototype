import { badgeSubState, type EvalRun, type EvalCheck, type EvalResult, type EvalTurnResult, checksOf, turnsOf, isActiveRun, resultIssueSummary, executionIssues, caseConclusion, conclusionScopeDetails, runPhase, abortReason, runPhaseLabels, runSubState, useEvaluation, zeroScoredFailure } from '@/services/evaluation'
import { qualityOf } from '@/services/evaluation-quality'
import { runPoints, casePoints, pointsComplete } from '@/services/evaluation-points'
import { evaluationModelText } from '@/services/evaluation-models'
import { evaluationReportPreviewHtml, type ReportHtmlData } from '@/vendor/build-evaluation/report-html'
import { rubric, type Quality } from '@/vendor/build-evaluation/quality-report'

const criterion = (c: EvalCheck) => ({ id: c.id, kind: "semantic" as const, description: c.text })

const objectRuns = (run: EvalRun) => Object.values(useEvaluation.getState().runs).find(list => list.some(item => item.id === run.id))

/** 原型的澄清文本里，这些写法表示本轮没有发生澄清。 */
const noClarification = /^(无需追问|本轮未发生澄清|未记录实际澄清过程|本轮未执行|本轮执行中)/
const clarificationHappened = (text?: string) => !!text?.trim() && !noClarification.test(text.trim())

/** 实际发生的澄清：实际追问、匹配到的自动回复规则和回复；没有匹配时不写空回复。 */
function clarificationValue(turn: EvalTurnResult) {
  const text = turn.clarification
  const asked = [...text.matchAll(/实际追问[：:]\s*(.+)/g)].map(match => match[1].trim())
  const questions = asked.length ? asked : [text.split("\n")[0].trim()]
  const replies = [...text.matchAll(/自动回复[：:]\s*(.+)/g)].map(match => match[1].trim())
  const unmatched = /未找到匹配/.test(text)
  const fallback = turn.clarificationFallbackReason
  const rules = questions.map((question, index) => unmatched || fallback ? undefined
    : turn.rules.find(rule => rule.match === question) ?? (turn.rules.length === 1 ? turn.rules[0] : turn.rules[index]))
  return {
    questions: questions.map((question, index) => ({ question, rule: rules[index]?.match })),
    answers: questions.map((_, index) => replies[index] ? [replies[index]] : rules[index]?.responses.flat() ?? []),
    fallbackReason: fallback,
    note: unmatched ? '没有匹配的自动回复规则' : undefined,
  }
}

/** 执行证据附件只放本轮其他位置没有展示过的内容（回复、澄清、执行原因、产物文件不再重复）。 */
function attachmentText(turn: EvalTurnResult, overall: NonNullable<EvalResult['checkResults']>, artifact?: string) {
  const shown = [turn.response, turn.placeholderError, turn.issue ? executionIssues[turn.issue].reason : undefined,
    ...turn.clarification.split("\n"), ...(artifact ?? '').split("\n")].map(line => line?.trim() ?? '').filter(line => line.length >= 2)
  const lines = [turn.toolResult, turn.evidence, ...(turn.checkResults || []).flatMap(c => [c.actual, c.evidence]), ...overall.map(c => c.evidence)]
    .flatMap(text => (text ?? '').split("\n")).map(line => line.trim())
    .filter(line => line && !shown.some(text => line === text || (text.length >= 6 && line.includes(text)))
      && !/^(最终回复|示例回复)[：:]/.test(line) && !/本轮未执行|^未取得(可核验的执行证据|完整判定证据|回复)|^本轮没有回复/.test(line))
  return [...new Set(lines.map(line => line.replace(/判定/g, '评分')))].join("\n")
}

function caseQuality(r: EvalResult): Quality | undefined {
  const q = qualityOf(r)
  const conclusion = caseConclusion(r)
  if (q.total !== undefined && q.scores) {
    const blocked = q.state === '环境阻塞'
    return {
      status:'complete', version:'Lingee-eval v1.0', score:q.total, grade:q.grade!, blocked,
      // 得分说明：扣分的维度写问题，其他维度写「本维度未扣分」；同一问题只写一次，问题清单合成一张卡片。
      dimensions:rubric.map(([id,,max],j)=>{
        const deducted = !blocked && q.scores![j] < max
        const problem = q.issue || '本维度未达满分'
        return {id, score:q.scores![j], reason:blocked ? '环境问题' : deducted ? problem : '本维度未扣分',
          deductions:deducted && !r.reviewTrace?.noDeductions ? [{points:max-q.scores![j], problem, cause:'原型模拟评分，依据本次执行记录。', suggestion:'对照预期结果修改被测对象。', severity:'low', evidenceRefs:[]}] : []}
      }),
    }
  }
  if (zeroScoredFailure(r)) return {
    status:'complete', version:'Lingee-eval v1.0', score:0, grade:'D', blocked:false, zeroed:true,
    dimensions:rubric.map(([id])=>({id, score:0, reason:conclusion.reason ?? '未通过', deductions:[]})),
  }
  if (conclusion.kind === 'active') return {status:'pending', reason:q.state}
  // 只有评分失败才是「评分未完成」；其他执行失败、未执行和没有评分的通过都没有评分结果。
  if (conclusion.kind === 'error' && conclusion.reason === '评分失败') return {status:'incomplete', reason:'timeout'}
  return undefined
}

// 报告头部的状态：状态 + 子状态（正在停止只显示在按钮上）。
const reportSubState = (run: EvalRun) => badgeSubState(run) || undefined
export function buildReportData(run: EvalRun): ReportHtmlData {
  if (run.buildReport) return { ...run.buildReport, phaseLabel:runPhaseLabels[runPhase(run)], subStateLabel:reportSubState(run), caseSetLabel:`${run.results.length} 条`, conclusionScopes:conclusionScopeDetails, rerunOf:run.sourceRunId?objectRuns(run)?.find(item=>item.id===run.sourceRunId)?.code:undefined }
  const points = runPoints(run)
  const complete = pointsComplete(points)
  return {
    code:run.code || run.id, state:run.awaitingContinueAt?'awaiting_continue':run.status==='stop_unconfirmed'?'verifying':isActiveRun(run)?run.status:'ended',
    revision:1, sourceRunId:run.sourceRunId, mode:run.recovery?'rejudge':'execution',
    datasetName:'本次选定用例（原型模拟）', sourceAppVersion:'原型模拟', targetKind:run.objectType || 'skill',
    generatedAt:run.ended || run.started, startedAt:run.started, endedAt:run.ended ?? run.awaitingContinueAt, pausedMs:run.pausedDuration, abort:['aborted','abnormal'].includes(runPhase(run))&&abortReason(run).message?{...abortReason(run),phase:runPhaseLabels[runPhase(run)]}:undefined, phaseLabel:runPhaseLabels[runPhase(run)], subStateLabel:reportSubState(run), caseSetLabel:`${run.results.length} 条`, conclusionScopes:conclusionScopeDetails, rerunOf:run.sourceRunId?objectRuns(run)?.find(item=>item.id===run.sourceRunId)?.code:undefined, concurrency:run.concurrency||1,
    executionModel:{name:evaluationModelText(run.models?.execution)}, judgeModel:{name:evaluationModelText(run.models?.judging)},
    lastActivityAt: run.ended ?? run.started, intervals:[], billing:{knownTotal:points.recorded?points.execution+points.judging:null,complete,breakdown:complete?{execution:points.execution,judgment:points.judging}:undefined,knownBreakdown:points.recorded?{execution:points.execution,judgment:points.judging}:undefined},
    attachmentNames:Object.fromEntries(run.results.flatMap(r=>[...(r.attachments||[]),...turnsOf(r).flatMap(t=>t.attachments)].map(a=>[a.id,a.name]))),
    cases:run.results.map((r,i)=>{
      const credits=casePoints(r)
      const rounds=r.roundResults||[]
      const turns=turnsOf(r)
      const last=rounds.length-1
      const elapsed=r.timing?.started!==undefined&&r.timing.ended!==undefined?r.timing.ended-r.timing.started:undefined
      return {code:r.code || `EC-${i+1}`,conclusion:caseConclusion(r),retries:r.interruptedRetries,sessionId:rounds.some(t=>t.responseRecorded)?`prototype:${run.id}:${r.id}`:undefined,
        state:r.judging?'judging':['running','pending'].includes(r.status)?r.status:'ended',quality:caseQuality(r),reason:resultIssueSummary(r) || undefined,
        startedAt:r.timing?.started,endedAt:r.timing?.ended,executionElapsedMs:elapsed!==undefined&&elapsed>=0?elapsed:undefined,executionCredits:credits.recorded?credits.execution:undefined,
        content:{name:r.name,externalCaseId:r.businessId,attachments:(r.attachments||[]).map(a=>a.id),criteria:(r.checks||[]).map(criterion),
          // 整体标准属于最后一轮。
          turns:turns.map((t,index)=>({input:t.input,attachments:t.attachments.map(a=>a.id),criteria:[...checksOf(t), ...(index === turns.length-1 ? r.checks ?? [] : [])].map(criterion),clarifications:t.rules.map(rule=>({question:rule.match,answers:rule.responses})),component:t.component}))},
        evidence:rounds.flatMap((t,j)=>{
          if (!(t.responseRecorded || t.response || t.toolResult || t.clarification || t.placeholderError || t.checkResults?.length)) return []
          const notExecuted = ['skipped','pending','cancelled'].includes(t.status)
          const artifact = j===last ? r.reviewTrace?.artifact : undefined
          const text = notExecuted ? '' : attachmentText(t, j===last ? r.checkResults ?? [] : [], artifact)
          return [{id:`evidence-${i}-${j}`,turn:j,complete:!!t.responseRecorded,reply:t.responseRecorded!==false && t.response ? t.response : null,
            endReason:t.placeholderError?'placeholder_error':notExecuted?'not_executed':t.issue?'error':undefined,
            error:t.placeholderError ?? (t.issue?executionIssues[t.issue].reason:undefined),
            componentTrace:t.componentTrace,
            artifacts:[...(artifact?[{path:'outputs/库存.csv',text:artifact}]:[]),
              ...(text?[{path:'执行证据（原型模拟）',text}]:[])],
            records:t.placeholderError ? [] : [{id:`input-${i}-${j}`,kind:'input',value:t.input},
              ...(clarificationHappened(t.clarification)?[{id:`clarification-${i}-${j}`,kind:'clarification',value:clarificationValue(t)}]:[]),
              ...(t.tool?[{id:`tool-${i}-${j}`,kind:'tool',value:{tool:t.tool,state:{output:t.toolResult}}}]:[]),
              ...(notExecuted?[]:[{id:`reply-${i}-${j}`,kind:'reply',value:t.response}])]}]
        }),
      }
    }),
  }
}
/** 与 Build 同源：预览、下载和复核资料使用同一报告渲染器。 */
export function buildReportDocument(run: EvalRun, translate:(key:string)=>string=key=>key, _now=Date.now(), placement:'standalone'|'embedded'='standalone', focusSession?:string) {
  return evaluationReportPreviewHtml(buildReportData(run),run.name,translate,placement,"zh-CN",focusSession)
}
