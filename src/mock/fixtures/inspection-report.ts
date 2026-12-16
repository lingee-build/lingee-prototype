import type { Locale } from "@/i18n"
import type { Skill } from "@/mock/fixtures/dev"
import { skills } from "@/mock/fixtures/dev"
import type { CatalogItem, ItemLevel, ItemStatus, Side } from "./inspection-catalog"
import { INSPECTION_CATALOG } from "./inspection-catalog"

/**
 * 平台检测报告 mock（US-2026-106532 附录 10 report.json 结构，一份完整样例）
 * ＋ Build 本地判定 mock ＋ 合成逻辑：目录 57 项 × 报告 issues / 本地结果 → 检测页签视图（R4）。
 * 平台项＝报告未报出即通过；Build 项＝本地判定；不适用单独标注、不算通过、不阻断。
 */

export interface PlatformIssue {
  ruleId: string
  ruleName: string
  severity: "P0" | "P1" | "P2"
  dimension: string
  message: string
  location: string
  suggestion: string
  specRef: string
  sourceFile: string
  sourceSnippet: string
  source: string
}

export interface PlatformReport {
  ok: boolean
  data: {
    status: string
    passed: boolean
    reportId: string
    report: {
      reportId: string
      artifactType: string
      artifactName: string
      artifactVersion: string
      layer: number
      verdict: string
      score: number
      grade: string
      dimensionScores: Record<string, number>
      p0Count: number
      p1Count: number
      p2Count: number
      timestamp: string
      issues: PlatformIssue[]
    }
  }
}

/** 完整的平台报告 mock：采购订单下推入库（sk_purchase），6 条未通过（P0×3 / P1×2 / P2×1） */
export const MOCK_REPORT: PlatformReport = {
  ok: true,
  data: {
    status: "done",
    passed: false,
    reportId: "rpt-20261215-09a7c2",
    report: {
      reportId: "rpt-20261215-09a7c2",
      artifactType: "skill",
      artifactName: "purchase-order-push",
      artifactVersion: "1.2.0",
      layer: 1,
      verdict: "BLOCK",
      score: 87.0,
      grade: "C",
      dimensionScores: {
        STRUCTURE: 12.0,
        METADATA: 6.0,
        TRIGGER: 12.0,
        WORKFLOW: 18.0,
        OUTPUT: 10.0,
        ERROR_HANDLING: 8.0,
        SECURITY: 5.0,
        UX: 7.0,
        MAINTAINABILITY: 4.0,
        AGENT: 5.0,
      },
      p0Count: 3,
      p1Count: 2,
      p2Count: 1,
      timestamp: "2026-12-15T09:41:22.043Z",
      issues: [
        {
          ruleId: "SKL-NAME-LENGTH",
          ruleName: "技能名称长度",
          severity: "P0",
          dimension: "METADATA",
          message: "name 长度为 65，不能超过 64 个字符。",
          location: "SKILL.md:2",
          suggestion: "请将 name 缩减至不超过 64 个字符。",
          specRef: "phase=metadata",
          sourceFile: "SKILL.md",
          sourceSnippet: "name: purchase-order-push-with-multi-org-support-and-mobile-entrance-v2",
          source: "LINGEE_SKILL_CREATOR_JAVA",
        },
        {
          ruleId: "SKL-ALLOWED-TOOLS-FORMAT",
          ruleName: "允许工具格式",
          severity: "P1",
          dimension: "METADATA",
          message: "allowed-tools 写法不规范（类型或列表项非法）。",
          location: "SKILL.md:6",
          suggestion: "改成字符串列表或逗号分隔字符串。",
          specRef: "phase=metadata",
          sourceFile: "SKILL.md",
          sourceSnippet: "allowed-tools: [mcp_cosmic_query,, mcp_cosmic_submit]",
          source: "local",
        },
        {
          ruleId: "secret_leak",
          ruleName: "密钥泄露",
          severity: "P0",
          dimension: "SECURITY",
          message: "SKILL 包含硬编码密码/密钥字面量赋值",
          location: "scripts/api_client.py:5",
          suggestion: "请删除硬编码凭据，改为从环境变量读取。",
          specRef: "phase=regex,confidence=warning",
          sourceFile: "scripts/api_client.py",
          sourceSnippet: 'PASSWORD = "Admin@2026!root"',
          source: "AIG_SCAN",
        },
        {
          ruleId: "command_injection",
          ruleName: "命令注入",
          severity: "P0",
          dimension: "SECURITY",
          message: "脚本将用户输入直接拼接到 shell 命令中执行",
          location: "scripts/shell_helper.py:22",
          suggestion: "使用参数化列表调用 subprocess，禁止拼接 shell 字符串。",
          specRef: "phase=ast,confidence=high",
          sourceFile: "scripts/shell_helper.py",
          sourceSnippet: 'os.system(f"ls {user_path}")',
          source: "AIG_SCAN",
        },
        {
          ruleId: "input_validation",
          ruleName: "输入校验",
          severity: "P1",
          dimension: "SECURITY",
          message: "对订单号输入未做格式校验即用于查询",
          location: "scripts/query_order.py:41",
          suggestion: "对输入做格式与长度校验（如订单号仅允许字母数字与中划线）。",
          specRef: "phase=llm,confidence=medium",
          sourceFile: "scripts/query_order.py",
          sourceSnippet: "order_id = args[1]  # 直接使用，未校验",
          source: "AIG_SCAN",
        },
        {
          ruleId: "hallucination_risk",
          ruleName: "幻觉风险",
          severity: "P2",
          dimension: "SECURITY",
          message: "描述中包含未经数据来源支撑的数值断言",
          location: "SKILL.md:38",
          suggestion: "将数值断言改为从接口结果取值，不写死在文案中。",
          specRef: "phase=llm,confidence=low",
          sourceFile: "SKILL.md",
          sourceSnippet: "支持一次查询最多 5000 单，平均 0.5 秒返回",
          source: "AIG_SCAN",
        },
      ],
    },
  },
}

/** 全部通过的平台报告 mock：检测通过的技能（发货通知单查询等）用 */
export const PASS_REPORT: PlatformReport = {
  ok: true,
  data: {
    status: "done",
    passed: true,
    reportId: "rpt-20261215-pass01",
    report: {
      reportId: "rpt-20261215-pass01",
      artifactType: "skill",
      artifactName: "delivery-notice-query",
      artifactVersion: "1.0.3",
      layer: 1,
      verdict: "PASS",
      score: 96.0,
      grade: "A",
      dimensionScores: {
        STRUCTURE: 15.0,
        METADATA: 8.0,
        TRIGGER: 12.0,
        WORKFLOW: 20.0,
        OUTPUT: 12.0,
        ERROR_HANDLING: 10.0,
        SECURITY: 10.0,
        UX: 8.0,
        MAINTAINABILITY: 5.0,
        AGENT: 6.0,
      },
      p0Count: 0,
      p1Count: 0,
      p2Count: 0,
      timestamp: "2026-12-15T08:12:40.518Z",
      issues: [],
    },
  },
}

/** 提示态 mock：只有提示项（P1/P2）、没有阻断项 → 结论是「通过，有提示」 */
export const WARN_REPORT: PlatformReport = {
  ok: true,
  data: {
    status: "done",
    passed: true,
    reportId: "rpt-20261215-warn01",
    report: {
      reportId: "rpt-20261215-warn01",
      artifactType: "skill",
      artifactName: "sales-data-stats",
      artifactVersion: "1.0.0",
      layer: 1,
      verdict: "PASS",
      score: 96.0,
      grade: "A",
      dimensionScores: {
        STRUCTURE: 15.0,
        METADATA: 7.0,
        TRIGGER: 12.0,
        WORKFLOW: 20.0,
        OUTPUT: 12.0,
        ERROR_HANDLING: 10.0,
        SECURITY: 9.0,
        UX: 8.0,
        MAINTAINABILITY: 5.0,
        AGENT: 6.0,
      },
      p0Count: 0,
      p1Count: 1,
      p2Count: 1,
      timestamp: "2026-12-15T09:20:07.115Z",
      issues: [
        {
          ruleId: "SKL-ALLOWED-TOOLS-FORMAT",
          ruleName: "允许工具格式",
          severity: "P1",
          dimension: "METADATA",
          message: "allowed-tools 写法不规范（类型或列表项非法）。",
          location: "SKILL.md:6",
          suggestion: "改成字符串列表或逗号分隔字符串。",
          specRef: "phase=metadata",
          sourceFile: "SKILL.md",
          sourceSnippet: "allowed-tools: [mcp_cosmic_query, , mcp_cosmic_submit]",
          source: "local",
        },
        {
          ruleId: "hallucination_risk",
          ruleName: "幻觉风险",
          severity: "P2",
          dimension: "SECURITY",
          message: "描述中包含未经数据来源支撑的数值断言",
          location: "SKILL.md:12",
          suggestion: "将数值断言改为从接口结果取值，不写死在文案中。",
          specRef: "phase=llm,confidence=low",
          sourceFile: "SKILL.md",
          sourceSnippet: "平均 0.3 秒返回，支持一次统计 10 万条订单",
          source: "AIG_SCAN",
        },
      ],
    },
  },
}

/** 未完成态 mock（R2：检测服务暂时不可用）：status ≠ done，界面只提示「未能完成检测」并给重试 */
export const INCOMPLETE_REPORT: PlatformReport = {
  ok: true,
  data: {
    status: "error",
    passed: false,
    reportId: "rpt-20261215-err42",
    report: {
      reportId: "rpt-20261215-err42",
      artifactType: "skill",
      artifactName: "contract-smart-review",
      artifactVersion: "0.9.0",
      layer: 1,
      verdict: "BLOCK",
      score: 0,
      grade: "—",
      dimensionScores: {},
      p0Count: 0,
      p1Count: 0,
      p2Count: 0,
      timestamp: "2026-12-15T10:03:11.220Z",
      issues: [],
    },
  },
}

/**
 * 检测场景：mock 里每个技能的检测结论只在这里声明一次，报告与所有界面（技能头部、抽屉、检测页签、批量检测、
 * 提交闸门、安装校验）都从它派生，不各自标记。report 缺省跟随 state；显式写 report: "pass" 表示平台侧全通过、
 * 不通过项只来自 Build 本地判定（包内文件与脚本）。没列出的技能等于没检测过。
 */
export type InspectionScenario = "none" | "pass" | "passWarn" | "fail" | "incomplete"

interface ScenarioDef {
  state: Exclude<InspectionScenario, "none">
  report?: "pass" | "passWarn" | "fail" | "incomplete"
}

export const INSPECTION_SCENARIOS: Record<string, ScenarioDef> = {
  // 全通过
  sk_delivery: { state: "pass" },
  sk_credit: { state: "pass" },
  sk_sales_order_query: { state: "pass" },
  // 通过，但有提示项：一个来自平台 P1／P2，一个来自 Build 本地判定
  sk_sales_stats: { state: "passWarn" },
  sk_expense: { state: "passWarn", report: "pass" },
  // 不通过：平台报出阻断项
  sk_purchase: { state: "fail" },
  sk_leave: { state: "fail" },
  // 不通过：平台通过，阻断项只来自 Build 本地判定（正文超行）
  sk_invoice: { state: "fail", report: "pass" },
  // 检测服务不可用：结论是未完成，不算通过也不算不通过
  sk_contract: { state: "incomplete" },
}

export function scenarioOf(skill: Skill): InspectionScenario {
  return INSPECTION_SCENARIOS[skill.id]?.state ?? "none"
}

const SCENARIO_REPORTS: Record<NonNullable<ScenarioDef["report"]>, PlatformReport> = {
  pass: PASS_REPORT,
  passWarn: WARN_REPORT,
  fail: MOCK_REPORT,
  incomplete: INCOMPLETE_REPORT,
}

/** 报告只由场景决定；未检测的技能也给全通过样例（界面靠 scenarioOf 判「未检测」，不展示报告） */
export function reportFor(skill: Skill): PlatformReport {
  const def = INSPECTION_SCENARIOS[skill.id]
  if (!def) return PASS_REPORT
  const report = SCENARIO_REPORTS[def.report ?? def.state]
  if (report === INCOMPLETE_REPORT) return report
  return {
    ...report,
    data: { ...report.data, report: { ...report.data.report, artifactName: skill.name, reportId: `rpt-20261215-${skill.id.slice(3, 9)}` } },
  }
}

/** Build 本地判定 mock：技能 id → 检测项 id → 结果。没列出的 Build 项一律通过 */
export interface BuildOutcome {
  status: "fail" | "warn" | "na"
  /** 不通过现象（R4 展示） */
  msg?: string
  /** 修复做法（Build 补充的做法，R5） */
  fix?: string
  /** 不适用原因 */
  naReason?: string
}

export const presetBuildOutcomes: Record<string, Record<string, BuildOutcome>> = {
  // 采购订单下推入库：正文超行（阻断）＋脚本交互式输入（提示），平台侧另报出 3 条阻断
  // 引用深度不配结果：正文引用均为一级目录路径，符合要求 → 判定通过，不出现在列表（na 只用于「没有可查对象」，如正文没有任何引用）
  sk_purchase: {
    "Body line count limit": {
      status: "fail",
      msg: "SKILL.md 正文 512 行，超过 500 行上限",
      fix: "把入库单字段说明与超收规则拆到 references/，正文精简到 500 行内",
    },
    "Script valid": {
      status: "warn",
      msg: "scripts/query_order.py 使用 input() 等待用户输入",
      fix: "改成命令行参数传入；补参数说明与 --help 文档",
    },
  },
  // 发票自动识别：平台侧全通过，只有 Build 本地判定报阻断（正文超行）
  sk_invoice: {
    "Body line count limit": {
      status: "fail",
      msg: "SKILL.md 正文 604 行，超过 500 行上限",
      fix: "把字段映射表拆到 references/，正文只留调用流程",
    },
  },
  // 费用报销提交：平台侧全通过，只有 Build 本地判定报提示（脚本交互式输入）
  sk_expense: {
    "Script valid": {
      status: "warn",
      msg: "scripts/collect_receipt.py 使用 input() 等待用户输入",
      fix: "改成命令行参数传入；补参数说明与 --help 文档",
    },
  },
}

/** 展示用条目：目录项 × 本次结果 */
export interface InspectionItem extends Omit<CatalogItem, "name" | "desc" | "failMsg" | "fix"> {
  name: string
  desc: string
  /** 不通过描述（目录原文） */
  failMsg: string
  status: ItemStatus
  /** 未通过现象 / 不适用原因 */
  msg?: string
  /** 平台命中信息（展开详情用） */
  issue?: PlatformIssue
  /** 修复做法：Build 本次的具体做法优先，缺省用目录的修复建议 */
  fix?: string
}

export interface InspectionGroup {
  id: string
  code: string
  label: string
  items: InspectionItem[]
}

export interface InspectionView {
  /** 检测报告原文（平台＋Build 合成，查看报告原文用） */
  report: PlatformReport
  groups: InspectionGroup[]
  counts: {
    fail: number
    warn: number
    blockFail: number
  }
  /** 是否演示未完成态（R2：检测服务不可用） */
  incomplete?: boolean
}

const statusOfIssue = (severity: PlatformIssue["severity"]): ItemStatus => (severity === "P0" ? "fail" : severity === "P1" ? "warn" : "warn")

/** 用户只感知挡不挡提交：目录定死的按目录，bySeverity 的按本次 severity（P0 挡，其余不挡） */
export function itemLevelOf(item: InspectionItem): "block" | "warn" {
  if (item.level === "block") return "block"
  if (item.level === "bySeverity") return item.issue?.severity === "P0" ? "block" : "warn"
  return "warn"
}

/** 生成某技能的检测页签视图：目录全集 × 平台报告 issues ＋ Build 本地判定 */
export function inspectionOf(skill: Skill, locale: Locale, report: PlatformReport = MOCK_REPORT): InspectionView {
  const issues = new Map(report.data.report.issues.map((issue) => [issue.ruleId, issue]))
  const build = presetBuildOutcomes[skill.id] ?? {}
  const groups: InspectionGroup[] = INSPECTION_CATALOG.map((group) => ({
    id: group.id,
    code: group.code,
    label: group.label[locale],
    items: group.items.map((item): InspectionItem => {
      const base = {
        id: item.id,
        level: item.level,
        side: item.side,
        name: item.name[locale],
        desc: item.desc[locale],
        failMsg: item.failMsg[locale],
        fix: item.fix[locale],
      }
      if (item.side === "platform") {
        const issue = issues.get(item.id)
        // R4：平台项＝报告未报出即通过（报告是唯一结论来源）
        return issue ? { ...base, status: statusOfIssue(issue.severity), msg: issue.message, issue } : { ...base, status: "ok" }
      }
      const outcome = build[item.id]
      if (!outcome) return { ...base, status: "ok" }
      if (outcome.status === "na") return { ...base, status: "na", msg: outcome.naReason }
      // 没有本次的具体现象时用目录的不通过描述兜底，做法同理用目录的修复建议
      return { ...base, status: outcome.status, msg: outcome.msg ?? base.failMsg, fix: outcome.fix ?? base.fix }
    }),
  }))
  // R7 兜底：报告里有、目录没收录的规则标识仍要展示成行。平台只回未通过项，漏挂一行就等于把问题算成通过
  const catalogIds = new Set(INSPECTION_CATALOG.flatMap((group) => group.items.map((item) => item.id)))
  const unmapped: InspectionItem[] = []
  for (const issue of report.data.report.issues) {
    if (catalogIds.has(issue.ruleId)) continue
    const item: InspectionItem = {
      id: issue.ruleId,
      level: issue.severity === "P0" ? "block" : "warn",
      side: "platform",
      name: issue.ruleName,
      desc: locale === "zh" ? "目录未收录，待补映射" : "Not in the catalog yet",
      failMsg: locale === "zh" ? "该项检测未通过" : "This check failed",
      status: statusOfIssue(issue.severity),
      msg: issue.message,
      issue,
    }
    // 分类与 issue.dimension 一致；dimension 也对不上时集中成一组，不丢弃
    const group = groups.find((g) => g.code === issue.dimension)
    if (group) group.items.push(item)
    else unmapped.push(item)
  }
  if (unmapped.length) {
    groups.push({ id: "unmapped", code: "—", label: locale === "zh" ? "未收录检测项" : "Unmapped checks", items: unmapped })
  }
  const items = groups.flatMap((g) => g.items)
  const failed = items.filter((x) => x.status === "fail" || x.status === "warn")
  const counts = {
    fail: items.filter((x) => x.status === "fail").length,
    warn: items.filter((x) => x.status === "warn").length,
    blockFail: failed.filter((x) => itemLevelOf(x) === "block").length,
  }
  // R2：status ≠ done 视为未完成（检测服务不可用），界面只给提示与重试，不展示报告
  return { report, groups, counts, incomplete: report.data.status !== "done" }
}

/** 三个入口（检测页签 / 卡片检测 / 提交）共用的唯一判定：未通过项、必检与提示计数、按组汇总 */
export interface VerdictItem {
  id: string
  groupId: string
  groupLabel: string
  name: string
  level: "block" | "warn"
  status: "fail" | "warn"
  msg?: string
  fix: string
}

export interface VerdictGroup {
  id: string
  label: string
  status: "pass" | "fail" | "warn"
  items: VerdictItem[]
}

export interface InspectionVerdict {
  blockFail: number
  warnFail: number
  failed: VerdictItem[]
  groups: VerdictGroup[]
  incomplete: boolean
  /** 合成视图：检测页签直接用这一份，不再重算 */
  view: InspectionView
}

/**
 * 判定只在这里做一次：检测页签、卡片「检测」、提交（个人／企业）都读它，不各自判。
 * 阻断＝必检项未通过（P0 或目录 block），有阻断就不能提交。
 */
export function verdictOf(skill: Skill, locale: Locale, opts: { personalRoute?: boolean } = {}): InspectionVerdict {
  const view = inspectionOf(skill, locale, reportFor(skill))
  const failed: VerdictItem[] = []
  const groups: VerdictGroup[] = view.groups.map((g) => {
    // 个人自用通道的目标环境含个人源：个人源工具直接可用，资源存在性整组不查（需求项 5）
    const scoped: typeof g.items = opts.personalRoute && g.id === "resource" ? [] : g.items.filter((it) => it.status === "fail" || it.status === "warn")
    const items = scoped
      .map(
        (it): VerdictItem => ({
          id: it.id,
          groupId: g.id,
          groupLabel: g.label,
          name: it.name,
          level: itemLevelOf(it),
          status: it.status as "fail" | "warn",
          msg: it.msg,
          fix: it.fix ?? it.failMsg,
        }),
      )
    failed.push(...items)
    const status: VerdictGroup["status"] = items.some((x) => x.level === "block") ? "fail" : items.length > 0 ? "warn" : "pass"
    return { id: g.id, label: g.label, status, items }
  })
  return {
    blockFail: failed.filter((x) => x.level === "block").length,
    warnFail: failed.filter((x) => x.level === "warn").length,
    failed,
    groups,
    incomplete: !!view.incomplete,
    view,
  }
}

/** 界面的检测结论：未检测 / 通过 / 通过（有提示） / 不通过 / 未完成。所有入口只读它，不各自判 */
export interface Conclusion extends InspectionVerdict {
  state: InspectionScenario
}

export function conclusionOf(skill: Skill, locale: Locale, opts: { personalRoute?: boolean } = {}): Conclusion {
  if (scenarioOf(skill) === "none") {
    return { state: "none", blockFail: 0, warnFail: 0, failed: [], groups: [], incomplete: false, view: inspectionOf(skill, locale, reportFor(skill)) }
  }
  const verdict = verdictOf(skill, locale, opts)
  const state: InspectionScenario = verdict.incomplete
    ? "incomplete"
    : verdict.blockFail > 0
      ? "fail"
      : verdict.warnFail > 0
        ? "passWarn"
        : "pass"
  return { ...verdict, state }
}

/**
 * 开发期自检：场景声明与报告算出的结论必须一致。一旦对不上，说明 mock 数据里又出现了两套结论
 * （例如声明不通过、报告里却没有阻断项），任何入口都会因此自相矛盾，直接在控制台报出来。
 */
if (import.meta.env.DEV) {
  for (const skill of skills) {
    const declared = scenarioOf(skill)
    if (declared === "none") continue
    const actual = conclusionOf(skill, "zh").state
    if (declared !== actual) {
      console.error(`[inspection] 场景与报告不一致：${skill.displayName}（${skill.id}）声明 ${declared}，实际算出 ${actual}`)
    }
  }
}

/**
 * 去修复条目（R5）：定位与做法分开给，平台项与本地项同一套结构——
 * 平台项（含 AIG 扫描）取报告里的 message / suggestion / location / sourceSnippet，没给建议时用目录 fix 兜底；
 * 本地项取本地判定出的现象与目录 fix（本次判定的具体做法）。
 */
export interface FixBrief {
  /** 检测项 id（平台 ruleId 或本地规则名），内部定位用，不进提示词正文 */
  ruleId: string
  /** 检测项名 */
  name: string
  /** 判定来源标注：平台检测 / AIG 安全扫描 / 本地判定 */
  origin: string
  /** block＝必检项（阻断提交），warn＝提示项 */
  level: "block" | "warn"
  /** 问题本身，不带位置与建议 */
  problem: string
  /** 修复做法：平台建议优先，缺失时用目录 fix 或本地判定给出的具体做法 */
  suggestion?: string
  /** 文件与行号（平台给） */
  location?: string
  /** 相关代码片段（平台给） */
  snippet?: string
}

export function fixBriefOf(item: InspectionItem): FixBrief {
  const level: "block" | "warn" = item.status === "fail" && item.level !== "warn" ? "block" : "warn"
  if (item.issue) {
    return {
      ruleId: item.id,
      name: item.name,
      origin: item.issue.source === "AIG_SCAN" ? "AIG 安全扫描" : "平台检测",
      level,
      problem: item.issue.message,
      suggestion: item.issue.suggestion || item.fix,
      location: item.issue.location,
      snippet: item.issue.sourceSnippet,
    }
  }
  return { ruleId: item.id, name: item.name, origin: "本地判定", level, problem: item.msg || item.failMsg, suggestion: item.fix }
}
