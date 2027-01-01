/** Local time, shared by the report UI and downloaded report. */
export function evaluationTime(value: number) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return "—"
  const pad = (part: number) => String(part).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function evaluationCaseExportFilename(brand: string, name: string, code: string, extension: "xlsx" | "zip", time = Date.now()) {
  const clean = (value: string) => value.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
  const timestamp = evaluationTime(time).replace(/[^0-9]/g, "")
  return `${clean(brand)}-${clean(name)}（${clean(code)}）-${timestamp}.${extension}`
}

const durationUnits = new Map<string, Intl.NumberFormat>()
const englishDurationSuffix = {
  millisecond: " ms",
  second: "s",
  minute: "m",
  hour: "h",
  day: "d",
}

/** Format recorded milliseconds consistently in lists, reports and live progress. */
export function evaluationDuration(value: number | undefined, locale = "zh-CN") {
  if (value === undefined || !Number.isFinite(value) || value < 0) return "—"
  const english = /^en(?:-|$)/i.test(locale)
  const format = (amount: number, unit: keyof typeof englishDurationSuffix) => {
    if (english) return `${Number(amount.toFixed(2))}${englishDurationSuffix[unit]}`
    const key = `${locale}:${unit}`
    let formatter = durationUnits.get(key)
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 2 })
      durationUnits.set(key, formatter)
    }
    // 中文、繁体中文：数字和单位之间加空格，例如「37.9 秒」（惯例第 8 节「标点和格式」）。
    return formatter.formatToParts(amount).map(part => part.type === "unit" && /^zh/i.test(locale) ? ` ${part.value}` : part.value).join("").replace(/\s{2,}/g, " ")
  }
  const milliseconds = Math.round(value)
  if (milliseconds > 0 && milliseconds < 1000) return format(milliseconds, "millisecond")
  if (milliseconds < 59_995) return format(milliseconds / 1000, "second")

  const seconds = Math.round(milliseconds / 1000)
  const parts = [
    { unit: "day", amount: Math.floor(seconds / 86400) },
    { unit: "hour", amount: Math.floor(seconds / 3600) % 24 },
    { unit: "minute", amount: Math.floor(seconds / 60) % 60 },
    { unit: "second", amount: seconds % 60 },
  ] as const
  return parts.filter(part => part.amount > 0).slice(0, 2).map(part => format(part.amount, part.unit)).join(" ")
}

/** Prefer the imported ID, including for cases saved before import reused it as the code. */
export function evaluationCaseCode(item: { code: string; content?: { externalCaseId?: string } }) {
  return item.content?.externalCaseId?.trim() || item.code
}

/** Generated names sometimes already contain their assigned EC code. */
export function evaluationCaseTitle(code: string, name: string) {
  const title = name.trim()
  if (title === code || (title.startsWith(code) && /^[\s:：·-]/.test(title.slice(code.length)))) return title
  return `${code} ${title}`.trim()
}

/** Hide only known tracing identifiers in narrative text; keep business IDs and frozen evidence intact. */
export function evaluationNarrative(
  text: string,
  evidence: { id: string; records: { id: string; kind: string; value: unknown }[] }[],
  translate: (text: string) => string = (text) => text,
) {
  const ids = new Map<string, string>()
  for (const item of evidence) {
    ids.set(item.id, "证据记录")
    for (const record of item.records) {
      ids.set(record.id, record.kind === "tool" ? "工具调用" : "证据记录")
      if (record.kind !== "tool" || !record.value || typeof record.value !== "object") continue
      const tool = record.value as Record<string, unknown>
      for (const key of ["callID", "sessionID", "messageID"])
        if (typeof tool[key] === "string" && tool[key]) ids.set(tool[key], "工具调用")
    }
  }
  if (!ids.size) return text
  const pattern = [...ids.keys()].filter(Boolean).sort((a, b) => b.length - a.length)
    .map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
  if (!pattern) return text
  return text
    .replace(new RegExp(`(?:（(?:${pattern})）|\\((?:${pattern})\\))`, "g"), "")
    .replace(new RegExp(`(?<![\\w:-])(?:${pattern})(?![\\w:-])`, "g"), (id) => translate(ids.get(id)!))
}

export function isEvaluationClarificationAuthBlocked(reason?: string) {
  return reason?.replace(/^Error:\s*/, "").trim() === "EVALUATION_CLARIFICATION_AUTH_FORBIDDEN"
}

/** Translate known execution blockers without changing stored evidence or outcomes. */
export function evaluationExecutionReason(reason: string, translate: (value: string) => string = value => value) {
  const code = reason.replace(/^Error:\s*/, "").trim()
  if (code === "EVALUATION_INPUT_AUDIT_TIMEOUT")
    return translate("输入审核超时，本轮未执行。")
  if (code === "EVALUATION_CONTEXT_OVERFLOW")
    return translate("执行上下文超限，本用例未完成。已保留执行记录。")
  if (code === "EVALUATION_CASE_SESSION_NOT_FOUND")
    return translate("找不到该用例的执行会话，无法回看现场。")
  if (code === "EVALUATION_WRITE_RESULT_UNKNOWN")
    return translate("业务写入结果未确认，请核对业务数据后再重新运行。")
  if (code === "EVALUATION_STOP_REQUESTED")
    return translate("本地评测已停止；远端请求及点数以调用记录为准。")
  if (code === "EVALUATION_MAAS_RECOVERY_PAUSED")
    return translate("模型服务仍不可用，评测已暂停。请稍后继续；结果不明的请求不会自动重跑。")
  if (code === "EVALUATION_CLARIFICATION_INVALID_OPTION")
    return translate("预设澄清答案不在实际问题的可选项中，或为单选题配置了多个答案。请查看执行会话，调整用例澄清规则后重新运行。")
  if (code === "EVALUATION_CLARIFICATION_MATCH_FAILED")
    return translate("暂时无法匹配预设澄清答案，本轮未提交追问应答。")
  if (isEvaluationClarificationAuthBlocked(reason))
    return translate("澄清请求触发授权拦截，执行中止，未进入评分。")
  return reason
}
