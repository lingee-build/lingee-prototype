import type { EvalResult } from './evaluation'
import { caseScore } from './evaluation'
import { issueText } from '../mock/evaluation/review'
import { qualityGrade, qualityPassScore, qualityRubric } from './lingee-quality-rubric'

export type Quality = {
  state: string
  total?: number
  grade?: string
  scores?: number[]
  issue?: string
  evidence: string
}

function summarizeScores(scores: number[], blocked: boolean, evidence: string, issue?: string): Quality {
  const total = scores.reduce((sum, value) => sum + value, 0)
  return {
    state: blocked ? '环境阻塞' : total >= qualityPassScore ? '质量通过' : '质量未通过',
    total, grade: qualityGrade(total), scores, issue, evidence,
  }
}

export function qualityOf(result: EvalResult): Quality {
  const incomplete = (state: string): Quality => ({ state, evidence: '' })
  if (result.quality) {
    const saved = result.quality
    if (!saved.scores && saved.total == null) {
      return ['质量通过', '质量未通过', '环境阻塞'].includes(saved.state) ? incomplete('评分未完成') : saved
    }
    const blocked = saved.state === '环境阻塞'
    const valid = saved.scores?.length === qualityRubric.length && saved.scores.every((score, index) =>
      Number.isInteger(score) && score >= 0 && score <= qualityRubric[index].max && (!blocked || score === 0))
    if (!valid) return incomplete('评分未完成')
    return summarizeScores(saved.scores!, blocked, saved.evidence, saved.issue)
  }
  if (result.judging || ['running', 'pending'].includes(result.status)) return incomplete('待评分')
  if (['cancelled', 'skipped'].includes(result.status)) return incomplete('未完成执行')
  const failure = result.roundResults?.find(turn => turn.issue)?.issue || result.demoFailure
  const blocked = result.status === 'blocked' && ['connection_failed', 'tool_unavailable'].includes(failure || '')
  if (blocked) return summarizeScores(qualityRubric.map(() => 0), true, result.evidence)
  if (result.demoQualityFailure || result.demoJudgingFailure) return incomplete('评分未完成')
  // 服务异常、需要授权、用例问题等执行失败没有进入评分，不是「评分未完成」。
  if (result.status === 'blocked') return incomplete('未完成执行')
  const trace = result.reviewTrace
  if (!trace) return incomplete('暂无质量评价')
  const evidence = trace.artifact || result.roundResults?.filter(turn => turn.responseRecorded)
    .map((turn, index) => [
      `第 ${index + 1} 轮`, turn.clarification, turn.toolResult, `最终回复：${turn.response}`,
    ].filter(Boolean).join('\n')).join('\n\n') || ''
  if (!result.responseRecorded || !evidence) return incomplete('评分未完成')
  const issue = trace.fixed ? '' : trace.issue ?? issueText(trace.scenario)
  const deductions: Record<string, number> = trace.deductions ?? (trace.scenario === 'SCM-001' ? { Q4: 6 } : { Q2: 2, Q6: 1 })
  const scores = qualityRubric.map(({id, max}) => Math.max(0, max - (issue ? deductions[id] || 0 : 0)))
  return summarizeScores(scores, false, evidence, issue)
}

/**
 * 平均分：有分数的用例按实际得分；环境问题和没有分数的未通过按 0 分计入；
 * 其他执行失败和未执行不计入。「剔除环境问题后均分」只剔除环境问题（Foundation）。
 * state 里的「环境阻塞」是内部取值，界面统一称环境问题。
 */
export function qualitySummary(results: EvalResult[]) {
  const entries = results.flatMap(result => {
    const score = caseScore(result)
    return score === undefined ? [] : [{ score, blocked: qualityOf(result).state === '环境阻塞', zeroed: qualityOf(result).total === undefined }]
  })
  const mean = (list: typeof entries) => list.length ? Number((list.reduce((sum, item) => sum + item.score, 0) / list.length).toFixed(1)) : undefined
  const nonblocked = entries.filter(item => !item.blocked)
  const total = entries.reduce((sum, item) => sum + item.score, 0)
  return {
    count: entries.length, passed: entries.filter(item => item.score >= qualityPassScore).length,
    mean: mean(entries), grade: entries.length ? qualityGrade(total / entries.length) : undefined,
    blocked: entries.length - nonblocked.length, zeroed: entries.filter(item => item.zeroed).length, nonblockedMean: mean(nonblocked),
  }
}
