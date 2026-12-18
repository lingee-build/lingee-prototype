import type { Locale } from "@/i18n"
import type { Skill } from "@/mock/fixtures/dev"
import { skills } from "@/mock/fixtures/dev"
import { BUILD_RULES, DIMENSION_ORDER, dimensionLabelOf } from "./build-rules"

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
  sourceSnippet: string | null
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
          ruleName: "技能名长度",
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
          sourceSnippet: 'PASSWORD = "<示例密码>"',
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
  report?: "pass" | "passWarn" | "fail" | "incomplete" | "dupRule"
}

export const INSPECTION_SCENARIOS: Record<string, ScenarioDef> = {
  // 全通过
  sk_delivery: { state: "pass" },
  sk_credit: { state: "pass" },
  sk_sales_order_query: { state: "passWarn", report: "pass" },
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
  // 通过，但有提示项：运行依赖被放在规范外目录（如 config/），提交检测前置提示，不阻断
  sk_roll_dice: { state: "passWarn", report: "pass" },
  // 平台对同一检测项报了多条（两个文件各一处）；按「一个检测项一条 issue」界面只该合成一行
  sk_supplier: { state: "fail", report: "dupRule" },
}

/** 平台把同一检测项报成多条（不同文件各一处）：走查问题 6 的复现数据 */
export const DUP_RULE_REPORT: PlatformReport = {
  ok: true,
  data: {
    status: "done",
    passed: false,
    reportId: "rpt-20261215-dup07",
    report: {
      reportId: "rpt-20261215-dup07",
      artifactType: "skill",
      artifactName: "supplier-onboarding-check",
      artifactVersion: "1.0.0",
      layer: 1,
      verdict: "BLOCK",
      score: 62.0,
      grade: "C",
      dimensionScores: { STRUCTURE: 10.0, METADATA: 8.0, SECURITY: 4.0 },
      p0Count: 2,
      p1Count: 0,
      p2Count: 0,
      timestamp: "2026-12-18T09:41:23.005Z",
      issues: [
        {
          ruleId: "SKL-ALLOWED-TOOLS-FORMAT",
          ruleName: "允许工具格式",
          severity: "P0",
          dimension: "METADATA",
          message: "allowed-tools 写法不规范（类型或列表项非法）。",
          location: "SKILL.md:6",
          suggestion: "改成字符串列表或逗号分隔字符串。",
          specRef: "phase=metadata",
          sourceFile: "SKILL.md",
          sourceSnippet: "allowed-tools: [mcp_scm_query, , mcp_scm_submit]",
          source: "local",
        },
        {
          ruleId: "SKL-ALLOWED-TOOLS-FORMAT",
          ruleName: "允许工具格式",
          severity: "P0",
          dimension: "METADATA",
          message: "allowed-tools 写法不规范（类型或列表项非法）。",
          location: "references/fields.md:18",
          suggestion: "改成字符串列表或逗号分隔字符串。",
          specRef: "phase=metadata",
          sourceFile: "references/fields.md",
          sourceSnippet: "allowed-tools: [mcp_scm_query, mcp_scm_submit]",
          source: "local",
        },
      ],
    },
  },
}

export function scenarioOf(skill: Skill): InspectionScenario {
  return INSPECTION_SCENARIOS[skill.id]?.state ?? "none"
}

const SCENARIO_REPORTS: Record<NonNullable<ScenarioDef["report"]>, PlatformReport> = {
  pass: PASS_REPORT,
  passWarn: WARN_REPORT,
  fail: MOCK_REPORT,
  incomplete: INCOMPLETE_REPORT,
  dupRule: DUP_RULE_REPORT,
}

/**
 * Build 未通过项按平台 issue 结构追加进报告（10：结构相同、source 记 build 以区分）。
 * 资源存在性只在提交动作产出，检测动作的报告不含该组。
 */
function buildIssuesOf(skill: Skill, locale: Locale, scope: InspectionScope): PlatformIssue[] {
  const outcomes = presetBuildOutcomes[skill.id] ?? {}
  // 资源存在性只在提交动作产出，检测动作的报告不含该组
  const rules = BUILD_RULES.filter((rule) => scope === "submit" || rule.dimension !== "RESOURCE")
  const issues: PlatformIssue[] = []
  for (const rule of rules) {
    const outcome = outcomes[rule.id]
    if (!outcome) continue
    issues.push({
      ruleId: rule.id,
      ruleName: rule.name[locale],
      // Build 项只有两级：本地规则定为阻断的记 P0，提示的记 P1
      severity: rule.level === "block" ? "P0" : "P1",
      dimension: rule.dimension,
      message: outcome.msg ?? rule.failMsg[locale],
      location: outcome.location ?? "",
      suggestion: outcome.fix ?? rule.fix[locale],
      specRef: "phase=build",
      sourceFile: outcome.location ? outcome.location.replace(/:\d+$/, "") : "",
      sourceSnippet: outcome.snippet ?? null,
      source: "build",
    })
  }
  return issues
}

/** 平台报告 ＋ Build 项合成：任一阻断项即不通过，verdict 按 issues 重算（R1、10.1） */
function withBuildIssues(report: PlatformReport, skill: Skill, locale: Locale, scope: InspectionScope): PlatformReport {
  const issues = [...report.data.report.issues, ...buildIssuesOf(skill, locale, scope)]
  const count = (severity: string) => issues.filter((issue) => issue.severity === severity).length
  const p0Count = count("P0")
  return {
    ...report,
    data: {
      ...report.data,
      passed: p0Count === 0,
      report: {
        ...report.data.report,
        issues,
        p0Count,
        p1Count: count("P1"),
        p2Count: count("P2"),
        verdict: p0Count > 0 ? "BLOCK" : "PASS",
      },
    },
  }
}

/** 报告只由场景决定；未检测的技能也给全通过样例（界面靠 scenarioOf 判「未检测」，不展示报告） */
export function reportFor(skill: Skill, locale: Locale = "zh", scope: InspectionScope = "submit"): PlatformReport {
  const def = INSPECTION_SCENARIOS[skill.id]
  const base = def ? SCENARIO_REPORTS[def.report ?? def.state] : PASS_REPORT
  if (base === INCOMPLETE_REPORT) return base
  return withBuildIssues(
    {
      ...base,
      data: { ...base.data, report: { ...base.data.report, artifactName: skill.name, reportId: `rpt-20261215-${skill.id.slice(3, 9)}` } },
    },
    skill,
    locale,
    scope,
  )
}

/** Build 本地判定 mock：技能 id → 本地规则 id → 结果。没列出的规则一律通过 */
export interface BuildOutcome {
  status: "fail" | "warn"
  /** 不通过现象（R4 展示） */
  msg?: string
  /** 修复做法（Build 补充的做法，R5） */
  fix?: string
  /** 命中位置（文件名:行号），报告 location 用；不给则为空 */
  location?: string
  /** 命中的代码片段，报告 sourceSnippet 用；不给则为 null */
  snippet?: string
}

export const presetBuildOutcomes: Record<string, Record<string, BuildOutcome>> = {
  // 采购订单下推入库：正文超行（阻断）＋脚本交互式输入（提示），平台侧另报出 3 条阻断
  // 没列出的规则即通过，不出现在列表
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
    // 一个检测项一条 issue：同时命中硬编码凭据与危险删除命令（验收 20），两处写在同一份报告里
    "Static security scan": {
      status: "fail",
      msg: "scripts/ocr_client.py 硬编码 API Key 字面量；scripts/cleanup.sh 含无条件删除数据库的命令",
      fix: "API Key 改为从环境变量读取（如 KINGDEE_OCR_KEY）；删库命令改为只读查询，先备份并要求用户确认",
      location: "scripts/ocr_client.py:5、scripts/cleanup.sh:12",
      snippet: 'API_KEY = "kd_ocr_9f2c…"；mysql -e "DROP DATABASE invoice;"',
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
  // 掷骰子：平台侧全通过，只有 Build 本地判定报提示（运行依赖放在规范外目录 config/）
  sk_roll_dice: {
    "Standard directory check": {
      status: "warn",
      msg: "技能主目录包含规范外目录 config/，该目录不进提交包",
      fix: "把运行依赖的配置移到 references/ 并同步正文引用；config/ 会留在原位置，不随包导出",
    },
  },
  // 供应商准入核查：平台对同一检测项报两条（走查问题 6 复现用），不含提示项，避免与问题 1 混淆
  sk_supplier: {},
  // 销售订单查询：平台全通过，只有提交时的资源归属提示（走查问题 1 复现用）
  // 归属是提示级、不阻断：期望「通过，有提示」且可提交；当前实现只弹一段提示语、不进报告
  sk_sales_order_query: {
    "tool-attribution": {
      status: "warn",
      msg: "工具 realtime_stock_query 在「供应链库存 MCP」与「灵基MCP（平台）」两个服务下同名，实际调用到哪一个不确定",
      fix: "在声明里写明工具所属服务（如 scm_inventory_mcp.realtime_stock_query），或改用不重名的工具",
      location: "SKILL.md:12",
      snippet: "allowed-tools: realtime_stock_query, sales_order_progress",
    },
  },
}

/** 展示用条目：全部取自报告 issue（平台项与 Build 追加项同一结构），界面不再查本地清单 */
export interface InspectionItem {
  /** 报告 ruleId，内部定位用（界面不展示） */
  id: string
  /** 检测项名称：报告 ruleName */
  name: string
  /** 必检（报告 P0 或本地阻断规则）/ 提示（P1、P2），界面只有这两级 */
  level: "block" | "warn"
  status: "fail" | "warn"
  /** 未通过现象：报告 message */
  msg?: string
  /** 报告命中信息：位置、代码片段、建议都从这里取 */
  issue?: PlatformIssue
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

/** 用户只感知挡不挡提交：报告 severity P0 即必检，P1、P2 为提示 */
export function itemLevelOf(item: InspectionItem): "block" | "warn" {
  return item.level
}

/** check＝检测类入口（平台 scan ＋ Build scan）；submit＝提交入口（另加工具资源存在性，见 10 报告按动作组装） */
export type InspectionScope = "check" | "submit"

/** 生成检测页签视图：报告 issues 是唯一来源，按 dimension 分组；一个检测项一条 issue，一项一行 */
export function inspectionOf(report: PlatformReport, locale: Locale): InspectionView {
  // 同一维度同一条规则只算一项：报告本来就一项一条 issue，这里兜底防止重复占行
  const seen = new Set<string>()
  const issues = report.data.report.issues.filter((issue) => {
    const key = `${issue.dimension}:${issue.ruleId}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  // 没见过的维度排在十维之后，不因为清单缺一项就丢掉报告里的问题
  const codes = [...DIMENSION_ORDER]
  for (const issue of issues) if (!codes.includes(issue.dimension)) codes.push(issue.dimension)
  const groups: InspectionGroup[] = codes
    .map((code) => ({
      id: code,
      code,
      label: dimensionLabelOf(code, locale),
      items: issues
        .filter((issue) => issue.dimension === code)
        .map(
          (issue): InspectionItem => ({
            id: issue.ruleId,
            name: issue.ruleName,
            level: issue.severity === "P0" ? "block" : "warn",
            status: issue.severity === "P0" ? "fail" : "warn",
            msg: issue.message,
            issue,
          }),
        ),
    }))
    .filter((group) => group.items.length > 0)
  const items = groups.flatMap((g) => g.items)
  const counts = {
    fail: items.filter((x) => x.status === "fail").length,
    warn: items.filter((x) => x.status === "warn").length,
    blockFail: items.filter((x) => x.level === "block").length,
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
export function verdictOf(skill: Skill, locale: Locale, opts: { scope?: InspectionScope } = {}): InspectionVerdict {
  const view = inspectionOf(reportFor(skill, locale, opts.scope), locale)
  const failed: VerdictItem[] = []
  const groups: VerdictGroup[] = view.groups.map((g) => {
    const scoped: typeof g.items = g.items.filter((it) => it.status === "fail" || it.status === "warn")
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
          fix: it.issue?.suggestion ?? "",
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

export function conclusionOf(skill: Skill, locale: Locale, opts: { scope?: InspectionScope } = {}): Conclusion {
  if (scenarioOf(skill) === "none") {
    return { state: "none", blockFail: 0, warnFail: 0, failed: [], groups: [], incomplete: false, view: inspectionOf(reportFor(skill, locale, opts.scope), locale) }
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
 * 全部取报告 issue：message / suggestion / location / sourceSnippet，报告没给就不给，不从本地清单补。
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
  /** 修复做法：报告建议，缺失时不给 */
  suggestion?: string
  /** 文件与行号（平台给） */
  location?: string
  /** 相关代码片段（平台给） */
  snippet?: string
}

export function fixBriefOf(item: InspectionItem): FixBrief {
  const level = itemLevelOf(item)
  const issue = item.issue
  if (!issue) return { ruleId: item.id, name: item.name, origin: "本地判定", level, problem: item.msg ?? "" }
  return {
    ruleId: item.id,
    name: item.name,
    origin: issue.source === "build" ? "本地判定" : issue.source === "AIG_SCAN" ? "AIG 安全扫描" : "平台检测",
    level,
    problem: issue.message,
    suggestion: issue.suggestion || undefined,
    location: issue.location || undefined,
    snippet: issue.sourceSnippet ?? undefined,
  }
}
