import { useEvaluation, occupiesSlot, replaceEvaluationReports } from "./evaluation"
import { useEvaluationRepairs } from "./evaluation-repair"
import { useEvaluationConversations } from "./evaluation-conversations"

export function removeEvaluationReport(objectId: string, runId: string) {
  const state = useEvaluation.getState()
  const report = state.runs[objectId]?.find(run => run.id === runId)
  if (!report || occupiesSlot(report)) throw new Error("评测进行中，无法删除报告。请先停止评测。")
  if (report.status === "stop_unconfirmed") throw new Error("无法确认用例是否已停止执行。请先点「重新确认」，再删除。")
  const reports = state.runs[objectId].filter(run => run.sourceRunId === runId)
  const repairs = Object.values(useEvaluationRepairs.getState().items).filter(item => item.runIds?.includes(runId))
  const messages = Object.values(useEvaluationConversations.getState().items).filter(item =>
    // 只在用户真的在对话里问过这份报告时才算引用；打开报告时自动记录的上下文不算。
    item.reportTurns?.some(turn => turn.reportIds.includes(runId)))
  if (reports.length || repairs.length || messages.length) {
    throw new Error([
      reports.length && `请先删除引用此报告的重跑报告：${reports.map(run => run.code).join("、")}`,
      repairs.length && "请先删除关联的修复会话。",
      messages.length && "请先删除引用此报告的评测会话。",
    ].filter(Boolean).join("\n"))
  }
  if (!replaceEvaluationReports(objectId, state.runs[objectId].filter(run => run.id !== runId))) {
    throw new Error("报告删除失败，请恢复浏览器存储后重试。")
  }
}
