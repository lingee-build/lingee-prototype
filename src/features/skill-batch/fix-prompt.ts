import type { Skill } from "@/mock/fixtures/dev"
import type { FixBrief } from "@/mock/fixtures/inspection-report"

/**
 * 一条去修复项：问题与做法分开给。检测页签把 fixBriefOf 的结果摊平进来（name / origin / suggestion / location / snippet），
 * 向导只给 checkId + reason + detail；status 标记 warn 时为提示项（不阻断提交，指令里单独标注）。
 */
export interface SkillFixItem {
  checkId: string
  reason?: string
  detail?: string
  status?: "fail" | "warn"
  /** 检测项名：有名字才按「问题 / 位置 / 建议」分项写，没有时退回一行式 */
  name?: string
  /** 判定来源：平台检测 / AIG 安全扫描 / 本地判定 */
  origin?: string
  suggestion?: string
  location?: string
  snippet?: string
}

/** 一个技能的去修复条目：技能 + 失败的检测项。checkId 弹性：向导传检测项 key（N1/N3…），技能详情「检测」页签传规则名 */
export interface SkillFixEntry {
  skill: Skill
  items: SkillFixItem[]
}

/** 检测页签单条「去修复」→ 提示词条目（与整单去修复同结构） */
export const fixItemOf = (brief: FixBrief): SkillFixItem => ({
  checkId: brief.ruleId,
  reason: brief.problem,
  status: brief.level === "block" ? "fail" : "warn",
  name: brief.name,
  origin: brief.origin,
  suggestion: brief.suggestion,
  location: brief.location,
  snippet: brief.snippet,
})

/** N3 资源失败的三档（按 reason 判）：工具不存在 / 个人源工具（企业环境不可达）/ 引用组件未发布 */
export type N3Kind = "missing" | "personal" | "unpublished"
export const n3KindOf = (item: { reason?: string; detail?: string }): N3Kind => {
  if (/个人源/.test(item.reason ?? "")) return "personal"
  if (/组件/.test(item.reason ?? "")) return "unpublished"
  return "missing"
}
/** 从 N3 指引里抠工具 / 组件名，抠不出用指引原文兜底 */
export const n3NameOf = (item: { reason?: string; detail?: string }) => {
  const detail = item.detail ?? ""
  return (
    detail.match(/未找到\s*(?:MCP\s*)?工具\s*(.+)$/)?.[1]?.trim() ??
    detail.match(/MCP\s*工具\s*(\S+?)\s*来自/)?.[1]?.trim() ??
    detail.match(/业务组件\s*'([^']+)'/)?.[1]?.trim() ??
    detail ??
    item.reason ??
    "资源"
  )
}

/**
 * 一条修复项渲染成「检测项（来源）」加「问题 / 位置 / 相关代码 / 建议」四类行，编号在段内连续；
 * 没有检测项名（向导向导校验的 N1 等）时退回一行式。
 */
function itemLines(items: SkillFixItem[], from: number): string[] {
  const lines: string[] = []
  items.forEach((item, i) => {
    const index = from + i
    if (!item.name) {
      lines.push(`${index}. [${item.checkId}] ${item.reason ?? ""}${item.detail ? `（${item.detail}）` : ""}`)
      return
    }
    lines.push(`${index}. ${item.name}${item.origin ? `（${item.origin}）` : ""}`)
    if (item.reason) lines.push(`   问题：${item.reason}`)
    if (item.location) lines.push(`   位置：${item.location}`)
    if (item.snippet) lines.push(`   相关代码：${item.snippet}`)
    if (item.suggestion) lines.push(`   建议：${item.suggestion}`)
  })
  return lines
}

/**
 * 去修复指令（分层）：规范 / 安全类失败按「必检项 N 条 / 提示项 M 条」分段编号，每条带检测项名、判定来源、问题、位置、建议——
 * 平台项的做法取报告 suggestion，本地项取目录 fix，两边都不缺做法时不再让助手自己猜；
 * 资源失败（N3）不进修复列表，在指令末尾分三档逐条点名（工具不存在 / 个人源 / 组件未发布），由助手在会话里分档处理；
 * 提示项（status=warn，不阻断提交）与必修分开成段并明示「可一并处理或提交后再改」，避免被当成必修项。
 * 三档统一「先补齐依赖、后改技能」：提交校验是保障技能可用，不是让技能为过校验牺牲完整性——
 * 缺失优先排查环境（迁移未同步 / 连接器未装 / 名称不符），移除仅在用户明确不再需要时兜底。
 */
export function buildBatchFixPrompt(entries: SkillFixEntry[]) {
  const fixGroups = entries
    .map((entry) => ({
      name: entry.skill.displayName,
      items: entry.items.filter((x) => x.checkId !== "N3" && x.reason && x.status !== "warn"),
    }))
    .filter((g) => g.items.length > 0)
  const warnGroups = entries
    .map((entry) => ({
      name: entry.skill.displayName,
      items: entry.items.filter((x) => x.checkId !== "N3" && x.reason && x.status === "warn"),
    }))
    .filter((g) => g.items.length > 0)
  const resEntries = entries.filter((entry) => entry.items.some((x) => x.checkId === "N3"))
  const resGroups = resEntries.flatMap((entry) =>
    entry.items.filter((x) => x.checkId === "N3").map((item) => ({ name: entry.skill.displayName, kind: n3KindOf(item), res: n3NameOf(item) })),
  )

  const single = entries.length === 1
  const failCount = fixGroups.reduce((n, g) => n + g.items.length, 0)
  const warnCount = warnGroups.reduce((n, g) => n + g.items.length, 0)
  const lines: string[] = []
  let seq = 1

  if (failCount > 0 || warnCount > 0) {
    const names = [...new Set([...fixGroups, ...warnGroups].map((g) => g.name))]
    lines.push(failCount > 0 ? `技能「${names.join("、")}」检测未通过，请帮我修复：` : `技能「${names.join("、")}」检测通过，有提示项建议处理：`)
  }
  if (failCount > 0) {
    lines.push("")
    lines.push(`必检项 ${failCount} 条（阻断提交，需全部修好）`)
    fixGroups.forEach((group) => {
      if (!single) lines.push(`【${group.name}】`)
      lines.push(...itemLines(group.items, seq))
      seq += group.items.length
    })
  }
  if (warnCount > 0) {
    lines.push("")
    lines.push(`${failCount > 0 ? "另有提示项" : "提示项"} ${warnCount} 条（不阻断提交，可一并处理或提交后再改）`)
    warnGroups.forEach((group) => {
      if (!single) lines.push(`【${group.name}】`)
      lines.push(...itemLines(group.items, seq))
      seq += group.items.length
    })
  }
  if (resGroups.length > 0) {
    lines.push("")
    lines.push("有引用资源检测问题，请向用户澄清并确认处理方式：")
    resGroups.forEach((group) => {
      if (group.kind === "unpublished")
        lines.push(`• 技能「${group.name}」引用的组件「${group.res}」在本地未发布——需先发布组件（指引：业务组件开发页），或确认移除`)
      else if (group.kind === "personal")
        lines.push(`• 技能「${group.name}」引用的工具「${group.res}」来自个人源（企业环境无法访问）——先引导把该连接器配置到企业环境，或更换等价企业工具；用户明确不再需要才移除`)
      else lines.push(`• 技能「${group.name}」引用的工具「${group.res}」不存在——先排查原因（跨租户迁移未同步/连接器未安装/名称不符）并补齐依赖，或更换等价工具；用户明确不再需要才移除`)
    })
  }
  if (failCount > 0 || warnCount > 0) {
    lines.push("")
    lines.push("改完请重新执行「检测」，确认这些项通过；改动只针对上面列出的条目，不动其它内容。")
  }
  return { prompt: lines.join("\n"), resEntries }
}
