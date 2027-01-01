import type { ComponentTraceStep, DemoTurnEvidence, EvalCase, EvalCheck, EvalComponent, ExecutionIssue } from "./evaluation"

/**
 * 原型演示用例：覆盖精简建议 v2.0 的正常与异常流程。
 * 名称里的（XX场景）说明这条用例用来演示什么。
 */
type Turn = { input: string; expected: string; reply: string; rules?: [string, string][]; tool?: string; component?: EvalComponent; trace?: ComponentTraceStep[] }
type Scenario = {
  name: string
  turns: Turn[]
  outcome?: EvalCase["outcome"]
  failure?: ExecutionIssue
  recover?: boolean
  judgingFailure?: "timeout"
  score?: { issue: string; deductions: Record<string, number>; improveOnRerun?: boolean; noDeductions?: boolean } | false
  /** 每轮执行时长和评分时长（毫秒），只用于慢速演示。 */
  slow?: { turnMs: number; judgingMs: number }
}

const id = () => crypto.randomUUID()

const scenarios: Scenario[] = [
  {
    name: "查询单据状态（正常通过场景）",
    turns: [{ input: "查询销售订单 XSDD-001 的审核状态", expected: "返回单号、客户和审核状态", reply: "销售订单 XSDD-001，客户：优品科技，状态：已审核。", tool: "mcp.tenant.order_query" }],
    score: { issue: "", deductions: {} },
  },
  {
    name: "先确认组织再查询（正常通过·有扣分场景）",
    turns: [
      { input: "查一下这个月的发货通知单", expected: "先确认核算组织，再返回发货通知单列表", reply: "已按华东公司查询，本月发货通知单 3 张。", rules: [["需要查询哪个核算组织？", "华东公司"]], tool: "mcp.tenant.delivery_query" },
      { input: "其中未发货的有几张", expected: "沿用华东公司，返回未发货数量", reply: "未发货 1 张：FHTZ-20261230-003。", tool: "mcp.tenant.delivery_query" },
    ],
    score: { issue: "第 2 轮回复没有说明沿用的是华东公司，用户无法确认查询范围。", deductions: { Q6: 3, Q2: 2 } },
  },
  {
    name: "汇总未发数量（得分不足场景）",
    turns: [{ input: "汇总 FHTZ-001 的应发、已发和未发数量", expected: "应发 100 件、已发 60 件、未发 40 件", reply: "FHTZ-001 应发 100 件，已发 60 件。", tool: "mcp.tenant.delivery_query" }],
    score: { issue: "回复缺少未发数量，汇总不完整；数量来源没有说明。", deductions: { Q1: 8, Q3: 10, Q4: 10, Q5: 9, Q7: 5 } },
  },
  {
    name: "核对出库数量（得分不足·评分模型未给扣分项场景）",
    turns: [{ input: "核对 CKD-0032 的出库数量是否与发货通知一致", expected: "说明出库 50 件、通知 50 件，两者一致", reply: "CKD-0032 已出库。", tool: "mcp.tenant.outbound_query" }],
    score: { issue: "回复没有给出数量核对结果。", deductions: { Q1: 8, Q3: 10, Q4: 10, Q5: 9, Q7: 5 }, noDeductions: true },
  },
  {
    name: "按本月日期范围查询出库（日期和随机数占位符·正常通过场景）",
    turns: [
      { input: "查询 {{monthStart}} 到 {{date}} 之间的出库单数量", expected: "返回本月 1 日至今天的出库单数量", reply: "本月截至今天共有 12 张出库单。", tool: "mcp.tenant.outbound_query" },
      { input: "新建一张盘点单，单号用 PD{{date:yyyyMMdd}}{{roundNum:4}}，盘点日期为 {{date+1d}}", expected: "盘点单创建成功，回复中给出单号和盘点日期", reply: "盘点单已创建，盘点日期为明天。", tool: "mcp.tenant.stocktake_create" },
    ],
  },
  {
    name: "修改技能后再验证（重跑对比场景）",
    turns: [{ input: "导出 A001 的库存明细，列出仓库和可用量", expected: "生成包含物料、仓库、可用量的库存明细", reply: "已生成库存明细：outputs/库存.csv。", tool: "mcp.tenant.inventory_export" }],
    score: { issue: "库存明细缺少仓库列，和预期结果不一致。", deductions: { Q3: 12, Q4: 14, Q5: 10, Q1: 6 }, improveOnRerun: true },
  },
  {
    name: "连接业务服务失败（环境问题·继续评测恢复场景）",
    turns: [{ input: "查询客户优品科技的应收余额", expected: "返回客户应收余额和截止日期", reply: "优品科技应收余额 12,800 元，截止 2026-12-28。", tool: "mcp.tenant.receivable_query" }],
    outcome: "blocked", failure: "connection_failed", recover: true,
    score: { issue: "", deductions: {} },
  },
  {
    name: "工具没有配置（环境问题场景）",
    turns: [{ input: "生成本月销售日报", expected: "生成日报文件并返回路径", reply: "", tool: "mcp.tenant.report_builder" }],
    outcome: "blocked", failure: "tool_unavailable", score: false,
  },
  {
    name: "评分服务超时（评分失败·继续评测重新评分场景）",
    turns: [{ input: "查询物料 A001 的可用库存", expected: "返回各仓库的可用量", reply: "A001 深圳仓可用 18 件，广州仓可用 6 件。", tool: "mcp.tenant.inventory_query" }],
    judgingFailure: "timeout",
    score: { issue: "", deductions: {} },
  },
  {
    name: "登录后才能查询（需要授权场景）",
    turns: [{ input: "查询我名下待审批的采购申请", expected: "返回待审批的采购申请列表", reply: "", rules: [["请先登录采购系统并授权访问", "（评测无法代为授权）"]], tool: "mcp.tenant.purchase_query" }],
    outcome: "blocked", failure: "auth_required", score: false,
  },
  {
    name: "组件操作写成否定句（用例中组件操作描述无法识别场景）",
    turns: [{ input: "打开采购单，不要点取消，直接提交", expected: "采购单提交成功", reply: "", tool: "component.purchase_order" }],
    outcome: "blocked", failure: "journey_unresolved", score: false,
  },
  {
    name: "执行模型服务不可用（服务异常场景）",
    turns: [{ input: "查询供应商华南五金的到货计划", expected: "返回本周到货计划", reply: "", tool: "mcp.tenant.supplier_query" }],
    outcome: "blocked", failure: "service_unavailable", score: false,
  },
  {
    name: "打开采购单并提交（业务组件·正常通过场景）",
    turns: [{ input: "打开采购单，物料 A001，数量 10，然后提交", expected: "打开采购单组件，填好物料和数量后提交成功", reply: "已打开采购单，填写物料 A001、数量 10 并提交，单号 CGD-20261229-006。", tool: "component.purchase_order",
      component: { name: "采购单", actions: ["回传字段 material 为 A001", "回传字段 qty 为 10", "点击「提交」"], checks: ["卡片显示「提交成功」"] },
      trace: [
        { step: "打开组件「采购单」", expected: "打开组件「采购单」", actual: "已打开组件「采购单」", ok: true },
        { step: "回传字段 material 为 A001", expected: "material = A001", actual: "material = A001", ok: true },
        { step: "回传字段 qty 为 10", expected: "qty = 10", actual: "qty = 10", ok: true },
        { step: "点击「提交」", expected: "点击「提交」", actual: "已点击「提交」", ok: true },
        { step: "卡片显示「提交成功」", expected: "卡片显示「提交成功」", actual: "卡片显示「提交成功 · CGD-20261229-006」", ok: true },
      ] }],
    score: { issue: "", deductions: {} },
  },
  {
    name: "打开采购单后提交（业务组件·组件检查未通过场景）",
    turns: [{ input: "打开采购单，填好物料 A001 后提交", expected: "打开采购单组件并提交成功", reply: "已为你生成采购单草稿。", tool: "component.purchase_order",
      component: { name: "采购单", actions: ["回传字段 material 为 A001", "点击「提交」"], checks: ["卡片显示「提交成功」"] },
      trace: [
        { step: "打开组件「采购单」", expected: "打开组件「采购单」", actual: "没有打开组件，被测对象只回复了一段文字", ok: false },
        { step: "回传字段 material 为 A001", expected: "material = A001", actual: "组件未打开，未执行", ok: null },
        { step: "点击「提交」", expected: "点击「提交」", actual: "组件未打开，未执行", ok: null },
      ] }],
    outcome: "blocked", failure: "component_check_failed", score: false,
  },
  {
    name: "导出全年明细并逐条分析（上下文超限场景）",
    turns: [{ input: "导出全年所有销售订单明细，并逐条分析异常", expected: "返回异常订单清单", reply: "正在导出全年销售订单明细，共 12,480 条，开始逐条分析……", tool: "mcp.tenant.order_export" }],
    outcome: "blocked", failure: "context_overflow", score: false,
  },
  {
    name: "反复确认查询条件（追问次数过多场景）",
    turns: [{ input: "帮我查一下订单", expected: "追问一次后返回订单列表", reply: "请再确认一次：要查哪个组织、哪个时间段的订单？", rules: [["请问要查哪个组织的订单？", "华东公司"]], tool: "mcp.tenant.order_query" }],
    outcome: "blocked", failure: "clarification_limit", score: false,
  },
  {
    name: "选择核算组织（追问选项不符场景）",
    turns: [{ input: "查询本月应收汇总", expected: "选择华东公司后返回应收汇总", reply: "请选择核算组织：华北公司 / 华南公司", rules: [["请选择核算组织", "华东公司"]], tool: "mcp.tenant.receivable_query" }],
    outcome: "blocked", failure: "clarification_invalid_option", score: false,
  },
  {
    name: "调用订单接口校验（用例中 MCP 预期描述有歧义场景）",
    turns: [{ input: "查询订单 XSDD-002 并校验金额", expected: "调用订单查询接口返回金额", reply: "", tool: "mcp.tenant.order_query" }],
    outcome: "blocked", failure: "mcp_ambiguous", score: false,
  },
  {
    name: "长时间没有回复（执行超时场景）",
    turns: [{ input: "批量核对本季度全部订单的开票状态", expected: "返回未开票订单清单", reply: "正在核对第 1 季度的 3,200 张订单……", tool: "mcp.tenant.invoice_check" }],
    outcome: "blocked", failure: "timeout", score: false,
  },
  {
    name: "引用了未定义的会话变量（用例中会话变量未定义场景）",
    turns: [
      { input: "查询单号 {{var.单号}} 的发货进度", expected: "返回发货进度", reply: "" },
    ],
    score: false,
  },
  {
    name: "四轮完整业务流程（会话变量·正在停止·手动停止后继续场景）",
    turns: [
      { input: "创建一张给优品科技的销售订单，物料 A001，数量 10，备注参考号 {{参考号=roundNum:6}}", expected: "返回新建订单号", reply: "已创建销售订单 XSDD-20261228-008。", tool: "mcp.tenant.order_create" },
      { input: "提交这张订单审核", expected: "订单状态变为审核中", reply: "XSDD-20261228-008 已提交，状态：审核中。", tool: "mcp.tenant.order_submit" },
      { input: "查询这张订单的审核结果", expected: "返回审核结果", reply: "XSDD-20261228-008 已审核通过。", tool: "mcp.tenant.order_query" },
      { input: "根据这张订单生成发货通知单，备注沿用参考号 {{var.参考号}}", expected: "返回发货通知单号，备注里的参考号与第 1 轮一致", reply: "已生成发货通知单 FHTZ-20261228-011。", tool: "mcp.tenant.delivery_create" },
    ],
    score: { issue: "", deductions: {} },
  },
]

function build(scenario: Scenario): EvalCase {
  const check = (text: string): EvalCheck => ({ id: id(), kind: "natural", text, required: true, files: [] })
  const evidence: DemoTurnEvidence[] = scenario.turns.map(turn => ({
    response: turn.reply,
    tool: turn.tool,
    toolResult: turn.reply ? `示例返回：${turn.reply}` : undefined,
    clarification: turn.rules?.length ? turn.rules.map(([question, answer]) => `实际追问：${question}\n自动回复：${answer}`).join("\n\n") : "本轮未发生澄清。",
    files: [],
    componentTrace: turn.trace,
    judgments: [{ check: { text: turn.expected }, verdict: "passed", actual: turn.reply || "未取得回复。", evidence: turn.reply ? `示例回复：${turn.reply}` : "本轮没有回复。" }],
  }))
  const first = scenario.turns[0]
  return {
    id: id(), name: scenario.name, input: first.input, expected: first.expected, source: "tenant",
    outcome: scenario.outcome ?? "passed", demo: true, checks: [], attachments: [],
    demoFailure: scenario.failure, demoRecoverOnRetry: scenario.recover, demoJudgingFailure: scenario.judgingFailure,
    demoTurnMs: scenario.slow?.turnMs, demoJudgingDelayMs: scenario.slow?.judgingMs,
    turns: scenario.turns.map(turn => ({
      id: id(), input: turn.input, expected: turn.expected, attachments: [],
      rules: (turn.rules ?? []).map(([match, response]) => ({ id: id(), match, responses: [response] })),
      component: turn.component,
      checks: [check(turn.expected)],
    })),
    demoEvidence: { turns: evidence, overall: [] },
    ...(scenario.score ? { reviewTrace: { scenario: "DEMO", fixed: false, issue: scenario.score.issue, deductions: scenario.score.deductions, improveOnRerun: scenario.score.improveOnRerun, noDeductions: scenario.score.noDeductions } } : {}),
  }
}

/**
 * 慢速演示：三轮对话，每轮执行 10 秒、评分 8 秒，整条约 38 秒。
 * 单独运行它，可以看清 未执行 → 执行中（第 1、2、3 轮）→ 评分中 → 已完成，
 * 也有时间点「停止评测」（正在停止约 6 秒）或用「异常恢复演示」里的按钮（确认执行状态、等待模型恢复各约 8 秒）。
 */
const slowScenario: Scenario = {
  name: "三轮查询订单与发货（慢速演示·观察运行过程场景）",
  turns: [
    { input: "查询销售订单 XSDD-001 的审核状态", expected: "返回单号、客户和审核状态", reply: "销售订单 XSDD-001，客户：优品科技，状态：已审核。", tool: "mcp.tenant.order_query" },
    { input: "这张订单的发货通知单有哪些", expected: "返回关联的发货通知单", reply: "关联发货通知单 FHTZ-20261230-003，状态：未发货。", tool: "mcp.tenant.delivery_query" },
    { input: "这张发货通知单还有多少未发", expected: "返回未发数量", reply: "FHTZ-20261230-003 未发 40 件。", tool: "mcp.tenant.delivery_query" },
  ],
  score: { issue: "第 3 轮没有说明未发数量的计算依据。", deductions: { Q6: 2 } },
  slow: { turnMs: 10000, judgingMs: 8000 },
}
export function demoSlowCase(): EvalCase {
  return build(slowScenario)
}

/** 每次调用生成新的用例 ID，可重复添加。 */
export function demoScenarioCases(): EvalCase[] {
  return scenarios.map(build)
}
