export const evaluationWorkbookFormats = {
  zh: {
    caseSheet: "评测用例总表",
    guideSheet: "填写说明",
    headers: ["用例ID", "对话脚本（逐轮）", "每轮关键验证点（标准答案）", "澄清规则", "附件"],
    noTurnCriteria: "本轮无单独验证点。",
  },
  zht: {
    caseSheet: "評測案例總表",
    guideSheet: "填寫說明",
    headers: ["案例 ID", "對話腳本（逐輪）", "每輪關鍵驗證點（標準答案）", "釐清規則", "附件"],
    noTurnCriteria: "本輪無獨立驗證點。",
  },
  en: {
    caseSheet: "Evaluation Cases",
    guideSheet: "Instructions",
    headers: ["Case ID", "Conversation Script (by Turn)", "Key Checks per Turn (Expected Answer)", "Clarification Rules", "Attachments"],
    noTurnCriteria: "No separate checks for this turn.",
  },
} as const

export type EvaluationWorkbookLocale = keyof typeof evaluationWorkbookFormats

export function evaluationWorkbookLocale(locale?: string): EvaluationWorkbookLocale {
  if (!locale || locale === "zh") return "zh"
  return locale === "zht" ? "zht" : "en"
}

export const evaluationWorkbookCaseSheets = [
  evaluationWorkbookFormats.zh.caseSheet,
  "问题集",
  evaluationWorkbookFormats.zht.caseSheet,
  "問題集",
  evaluationWorkbookFormats.en.caseSheet,
]

const canonicalHeaders = new Map<string, string>([
  ...Object.values(evaluationWorkbookFormats).flatMap(format =>
    format.headers.map((header, index) => [header, evaluationWorkbookFormats.zh.headers[index]] as const),
  ),
  ["turn附件", "附件"],
])

export function evaluationWorkbookHeader(header: string) {
  const value = header.trim()
  return canonicalHeaders.get(value) ?? value
}

export function evaluationWorkbookHasNoTurnCriteria(value: string) {
  return Object.values(evaluationWorkbookFormats).some(format => format.noTurnCriteria === value)
}
