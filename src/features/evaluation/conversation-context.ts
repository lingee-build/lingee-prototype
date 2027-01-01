import { qualityOf, qualitySummary } from "@/services/evaluation-quality"
import { unsuccessfulRunResults, runPhase, runPhaseLabels, runSubState, conclusionCounts, abortReason, type EvalRun } from '@/services/evaluation'

export function evaluationIntent(raw: string) {
  const text = raw.replace(/^\/(?:evaluation-builder|evaluation-assistant|evaluation-case-designer)\s*/, "").trim()
  // 否定或咨询不触发写操作。
  if (/不要|不用|先别|暂不|如何|怎么(?:运行|停止|修复)/.test(text)) return 'help'
  if (/修到哪|修复进度|改了什么|修改了什么|修复结果/.test(text)) return 'repairStatus'
  if (/确认修复|确认修改|按.*方案.*(?:修复|修改)|继续修复/.test(text)) return 'confirmRepair'
  if (/修复|优先解决|先解决/.test(text)) return 'repair'
  if (/继续(?:评测|运行|执行|跑)|接着(?:跑|评测|执行)|补完|恢复评测/.test(text)) return 'continue'
  if (/停止|终止|取消.*(?:运行|评测)/.test(text)) return 'stop'
  if (/再跑|重跑|重新(?:运行|评测)|只跑/.test(text)) return 'rerun'
  if (!/生成|新增|设计/.test(text) && /质量分|扣分|八维|评分覆盖|未评分|总结.*报告/.test(text)) return "report"
  if (/哪些.*(?:没通过|未通过|不通过|失败|无法判定)|(?:没通过|未通过|不通过|失败|无法判定).*(?:哪些|用例|原因)|通过率|评测结果/.test(text)) return 'report'
  if (/分析.*报告|报告.*分析|查看.*报告|打开.*报告|看看.*(?:结果|用例)|评测报告|报告.*(结论|结果|怎么样)|进度|跑到哪|还有.*条|为什么.*久|异常|第\s*[一二三四五六七八九十\d]+\s*条.*结果/.test(text)) return 'report'
  if (/^(?:请|帮我)?(?:开始|发起|运行|执行)(评测|运行|执行|全部|选中|用例|测试|这|这些|当前|\s|$)/.test(text)) return 'run'
  return 'cases'
}

export function reportConversationText(run?: EvalRun) {
  if (!run) return '请从右侧评测报告列表选择一份报告，再查看对应进度、结论与证据。如需生成或修改用例，请切换到评测用例。'
  const phase = runPhase(run)
  const c = conclusionCounts(run)
  const scope = `${run.name}，${runPhaseLabels[phase]}${runSubState(run) ? ` · ${runSubState(run)}` : ''}。`
  if (phase === 'active') return `${scope}可继续查询进度、打开报告或停止评测。`
  const qs=qualitySummary(run.results)
  const counts = `通过 ${c.pass} 条，未通过 ${c.fail} 条，执行失败 ${c.error} 条，未执行 ${c.skipped} 条`
  const finding=run.results.find(r=>qualityOf(r).issue)
  // 建议与界面一致：未完成先继续评测；异常先重新确认，不建议重跑；已完成有未通过时可修复或重跑。
  const next = phase === 'abnormal' ? '请先在右侧报告顶部点「重新确认」，确认用例已停止后报告转为未完成，再继续评测。'
    : phase === 'aborted' ? '没有结论的用例可以在右侧报告顶部点「继续评测」处理；也可以说“修复这次评测的问题”。'
    : c.fail ? '可以继续说“修复这次评测的问题”或“重跑未通过的用例”。' : ''
  return `${scope}${abortReason(run).message}${counts}。综合得分 ${qs.mean ?? "—"}，基于 ${qs.count}/${run.results.length} 条计入综合得分的用例。${finding ? (finding.code || finding.name)+"："+qualityOf(finding).issue : ""}\n\n本地原型按已记录结果展示摘要，详细结论与证据请查看右侧报告。${next}`
}

export function reportRerunPrompt(run: EvalRun, unsuccessful: boolean) {
  const results = unsuccessful ? unsuccessfulRunResults(run) : run.results
  return `请重跑「${run.name}」评测报告 ${run.code || run.id} 中的${unsuccessful ? '未通过、执行失败和未执行的用例' : '本次全部用例'}，共 ${results.length} 条。使用该报告保存的用例和最新的被测对象，生成新的评测报告。`
}
/** 重跑范围与界面一致：未通过、执行失败、未执行（unsuccessfulRunResults），不按分数挑选。 */
export function reportRerunIds(run: EvalRun, text: string) {
  if (!/未通过|不通过|失败|未执行|无法判定|未评分/.test(text)) return undefined
  return unsuccessfulRunResults(run).map(c => c.id)
}
