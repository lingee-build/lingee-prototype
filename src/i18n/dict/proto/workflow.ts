/**
 * 原型专属文案：工作流（workflow）设计器与运行面板中尚未接入线上字典的部分。
 * 中英文必须成对出现；key 统一 `proto.workflowUi.*`。
 *
 * 说明：本文件覆盖「设计器骨架」新增文案（节点类型名、画布操作说明、校验提示、DSL 导入报错、
 * 试运行模拟输出、配置面板默认名称）。工作流列表、头部、提交清单等既有文案仍在
 * `src/i18n/local.ts` 的 `proto.wf.*` / `proto.wfn.*` 下，未在本文件重复。
 */
export const zh: Record<string, string> = {
  /* ---------- 节点类型 ---------- */
  "proto.workflowUi.node.start": "开始",
  "proto.workflowUi.node.end": "结束",
  "proto.workflowUi.node.agent": "智能体",
  "proto.workflowUi.node.tool": "MCP 工具",
  "proto.workflowUi.node.code": "代码",
  "proto.workflowUi.node.condition": "条件",
  "proto.workflowUi.node.parallel": "并行",
  "proto.workflowUi.node.join": "并行汇入",
  "proto.workflowUi.node.loop": "循环",
  "proto.workflowUi.node.human": "人工输入",
  "proto.workflowUi.node.next": "下一步",
  "proto.workflowUi.node.candidate": "候选 {{index}}",
  "proto.workflowUi.node.newTool": "调用工具",

  /* ---------- 节点库说明 ---------- */
  "proto.workflowUi.nodeDesc.agent": "调用智能体或单次模型处理任务",
  "proto.workflowUi.nodeDesc.tool": "调用 MCP 服务提供的工具",
  "proto.workflowUi.nodeDesc.code": "运行一段 Python 函数",
  "proto.workflowUi.nodeDesc.condition": "按条件选择分支，首个命中生效",
  "proto.workflowUi.nodeDesc.parallel": "多条分支同时执行",
  "proto.workflowUi.nodeDesc.join": "等待并行分支全部完成后继续",
  "proto.workflowUi.nodeDesc.human": "交给办理人填写表单并选择动作",
  "proto.workflowUi.nodeDesc.loop": "按集合逐项或按条件重复执行",

  /* ---------- 连线 ---------- */
  "proto.workflowUi.edge.default": "默认",
  "proto.workflowUi.edge.defaultOutlet": "默认出口",

  /* ---------- 节点卡片副标题 ---------- */
  "proto.workflowUi.summary.inputs": "{{count}} 项业务输入",
  "proto.workflowUi.summary.outputs": "{{count}} 项最终输出",
  "proto.workflowUi.summary.singleModel": "单次模型 · 不绑定智能体",
  "proto.workflowUi.summary.fullAgent": "{{name}} · 完整智能体",
  "proto.workflowUi.summary.noAgent": "未绑定智能体",
  "proto.workflowUi.summary.noTool": "未选择 MCP 工具",
  "proto.workflowUi.summary.code": "{{language}} · 超时 {{seconds}} 秒",
  "proto.workflowUi.summary.condition": "首个匹配生效 · {{count}} 个条件 + 默认出口",
  "proto.workflowUi.summary.parallel": "{{count}} 条分支同时执行",
  "proto.workflowUi.summary.parallelNoJoin": "{{count}} 条分支同时执行 · 缺少汇入",
  "proto.workflowUi.summary.join": "全部分支成功后继续",
  "proto.workflowUi.summary.joinUnlinked": "未关联并行节点",
  "proto.workflowUi.summary.loopCondition": "按条件 · 最多 {{rounds}} 轮 · {{count}} 步",
  "proto.workflowUi.summary.loopCollection": "集合 · {{mode}} · {{count}} 步",
  "proto.workflowUi.summary.loopParallel": "并行",
  "proto.workflowUi.summary.loopSequential": "顺序",
  "proto.workflowUi.summary.human": "办理人：{{assignee}} · {{count}} 个动作",
  "proto.workflowUi.summary.humanUnlimited": "办理人：{{assignee}} · {{count}} 个动作 · 不限处理时长",

  /* ---------- 画布修改说明（记入「画布有 N 处修改」） ---------- */
  "proto.workflowUi.change.connect": "连接「{{from}}」→「{{to}}」",
  "proto.workflowUi.change.addNode": "新增节点「{{title}}」",
  "proto.workflowUi.change.removeNode": "删除节点「{{title}}」",
  "proto.workflowUi.change.removeEdge": "删除连线「{{from}}」→「{{to}}」",
  "proto.workflowUi.change.tidy": "整理布局",
  "proto.workflowUi.change.editNode": "修改「{{title}}」的{{what}}",
  "proto.workflowUi.change.renameNode": "修改「{{title}}」的名称",
  "proto.workflowUi.change.restoreSave": "恢复为第 {{seq}} 次保存",

  /* ---------- 校验问题 ---------- */
  "proto.workflowUi.issue.noTitle": "有一个{{type}}节点没有名称",
  "proto.workflowUi.issue.agentNotBound": "「{{title}}」未绑定智能体",
  "proto.workflowUi.issue.toolNotChosen": "「{{title}}」未选择 MCP 服务或工具",
  "proto.workflowUi.issue.needStep": "至少需要一个步骤",
  "proto.workflowUi.issue.notOnStartPath": "「{{title}}」未连接到开始路径",
  "proto.workflowUi.issue.outletUnconnected": "「{{title}}」的出口「{{outlet}}」未连接",
  "proto.workflowUi.issue.noNext": "「{{title}}」缺少后续连接",
  "proto.workflowUi.issue.paramNoDesc": "必填入参「{{name}}」缺少参数说明",
  "proto.workflowUi.issue.inputRefInvalid": "「{{title}}」的输入「{{name}}」引用已失效",
  "proto.workflowUi.issue.branchIncomplete": "「{{title}}」的分支「{{branch}}」条件不完整",
  "proto.workflowUi.issue.noCandidates": "「{{title}}」没有候选出口",
  "proto.workflowUi.issue.needTwoBranches": "「{{title}}」至少需要两条分支",
  "proto.workflowUi.issue.noJoin": "「{{title}}」没有对应的并行汇入",
  "proto.workflowUi.issue.noFields": "「{{title}}」没有表单字段",
  "proto.workflowUi.issue.noActions": "「{{title}}」没有动作",
  "proto.workflowUi.issue.noCollection": "「{{title}}」未选择集合输入",
  "proto.workflowUi.issue.noExitCondition": "「{{title}}」未设置退出条件",
  "proto.workflowUi.issue.noBody": "「{{title}}」内部流程没有步骤",

  /* ---------- 引用与条件 ---------- */
  "proto.workflowUi.ref.invalid": "{{ref}}（已失效）",
  "proto.workflowUi.ref.businessInput": "业务输入",
  "proto.workflowUi.rule.unchosen": "未选择",

  /* ---------- 提交清单里的依赖类型 ---------- */
  "proto.workflowUi.dep.agent": "智能体",
  "proto.workflowUi.dep.skill": "技能",
  "proto.workflowUi.dep.tool": "MCP 工具",

  /* ---------- 变更说明初稿 ---------- */
  "proto.workflowUi.diff.first": "首次提交",
  "proto.workflowUi.diff.added": "新增节点「{{title}}」",
  "proto.workflowUi.diff.removed": "删除节点「{{title}}」",
  "proto.workflowUi.diff.params": "调整流程入参",
  "proto.workflowUi.diff.modified": "修改节点「{{title}}」",
  "proto.workflowUi.diff.edges": "调整节点连接或出口",

  /* ---------- DSL 导入报错 ---------- */
  "proto.workflowUi.dsl.invalidJson": "文件不是有效的 JSON",
  "proto.workflowUi.dsl.empty": "文件内容为空",
  "proto.workflowUi.dsl.missingGraph": "缺少 nodes 或 edges",
  "proto.workflowUi.dsl.nodeMissingId": "有节点缺少 id",
  "proto.workflowUi.dsl.nodeIdDuplicated": "节点 id「{{id}}」重复",
  "proto.workflowUi.dsl.nodeTypeUnsupported": "节点「{{title}}」的类型「{{type}}」不支持",
  "proto.workflowUi.dsl.onlyOneStart": "只能有一个开始节点",
  "proto.workflowUi.dsl.missingStart": "缺少开始节点",
  "proto.workflowUi.dsl.missingEnd": "缺少结束节点",
  "proto.workflowUi.dsl.edgeUnknown": "有连线指向不存在的节点",

  /* ---------- 试运行模拟输出 ---------- */
  "proto.workflowUi.trialRun.stopped": "已停止",
  "proto.workflowUi.trialRun.noValue": "（{{ref}} 无值）",
  "proto.workflowUi.trialRun.waiting": "等待 {{handler}} 办理",
  "proto.workflowUi.trialRun.action": "动作「{{action}}」{{detail}}",
  "proto.workflowUi.trialRun.round": "第 {{index}} 轮",
  "proto.workflowUi.trialRun.item": "第 {{index}} 项",
  "proto.workflowUi.trialRun.stepDone": "{{title}} 完成",
  "proto.workflowUi.trialRun.done": "完成",
  "proto.workflowUi.trialRun.inProgress": "进行中 {{index}}/{{total}}",
  "proto.workflowUi.trialRun.loopBlocked": "第 {{index}} 项失败，循环受阻，等待处理",
  "proto.workflowUi.trialRun.keptNull": "（{{count}} 项失败，结果保留为空值）",
  "proto.workflowUi.trialRun.excluded": "（{{count}} 项失败，已排除）",
  "proto.workflowUi.trialRun.loopDone": "循环完成",
  "proto.workflowUi.trialRun.noWritePermission": "MCP 工具「{{tool}}」所选账号没有写入权限",
  "proto.workflowUi.trialRun.conditionHit": "命中「{{branch}}」",
  "proto.workflowUi.trialRun.processed": "已处理",
  "proto.workflowUi.trialRun.intentChosen": "依据处理意图选择「{{label}}」",
  "proto.workflowUi.trialRun.parallelBranches": "{{count}} 条分支同时执行",
  "proto.workflowUi.trialRun.joinDone": "全部分支成功，继续",
  "proto.workflowUi.trialRun.resultLine": "{{key}}：{{value}}",
  "proto.workflowUi.trialRun.flowEnded": "流程结束",
  "proto.workflowUi.trialRun.generatedValue": "{{title}}的{{name}}",
  "proto.workflowUi.trialRun.withNote": "{{text}}；{{note}}",

  /* ---------- 试运行面板：运行绑定选项与汇总 ---------- */
  "proto.workflowUi.trial.accountSandbox": "沙箱账套（读写）",
  "proto.workflowUi.trial.accountSandboxDesc": "沙箱租户数据，写入不影响生产",
  "proto.workflowUi.trial.accountReadonly": "华东区账套（只读）",
  "proto.workflowUi.trial.accountReadonlyDesc": "只能读取，写操作会失败",
  "proto.workflowUi.trial.agentOnline": "线上版本",
  "proto.workflowUi.trial.agentOnlineDesc": "已发布的稳定版本",
  "proto.workflowUi.trial.agentDraft": "最新草稿",
  "proto.workflowUi.trial.agentDraftDesc": "包含尚未发布的修改",
  "proto.workflowUi.trial.bindingTool": "用于「{{title}}」",
  "proto.workflowUi.trial.bindingToolWrite": "写操作 · 用于「{{title}}」",
  "proto.workflowUi.trial.bindingAgent": "智能体版本",
  "proto.workflowUi.trial.bindingHandler": "办理人 · {{name}}",
  "proto.workflowUi.trial.summary": "**试运行完成** · 沙箱环境 · 用时 {{time}} · 执行 {{steps}} 个步骤 · 消耗 {{tokens}} Token",
  "proto.workflowUi.trial.summaryFiles": "\n\n运行产物：{{files}}",

  /* ---------- 配置面板里的默认名称 ---------- */
  "proto.workflowUi.default.paramName": "字段{{index}}",
  "proto.workflowUi.default.branchName": "分支 {{index}}",
  "proto.workflowUi.default.fieldLabel": "字段 {{index}}",
  "proto.workflowUi.default.actionName": "动作 {{index}}",
  "proto.workflowUi.default.childLabel": "子字段 {{index}}",
  "proto.workflowUi.default.stepTitle": "步骤 {{index}}",
  "proto.workflowUi.default.inputName": "输入{{index}}",

  /* ---------- 配置面板：办理人 ---------- */
  "proto.workflowUi.human.initiator": "发起人",
  "proto.workflowUi.human.initiatorDefault": "发起人（默认）",
  "proto.workflowUi.human.position": "岗位",

  /* ---------- 配置面板：其余提示 ---------- */
  "proto.workflowUi.agent.published": "已发布智能体",
  "proto.workflowUi.form.readonlyHint": "只读",
  "proto.workflowUi.form.fromUpstream": "来自上游",
  "proto.workflowUi.form.choose": "请选择",
  "proto.workflowUi.form.tableEditable": "办理时可增删明细行",
  "proto.workflowUi.form.tableReadonly": "明细来自上游，只读展示",

  /* ---------- 通用 ---------- */
  "proto.workflowUi.duration.seconds": "{{value}} 秒",
  "proto.workflowUi.list.separator": "、",
  "proto.workflowUi.list.commaSeparator": "，",
  "proto.workflowUi.list.semicolon": "；",
  "proto.workflowUi.select.empty": "没有可选项",
  "proto.workflowUi.field.blank": "{{label}}不能为空",
  "proto.workflowUi.canvas.nodeAria": "{{type}}：{{title}}",
  "proto.workflowUi.session.editTitle": "编辑工作流：{{name}}",
}

export const en: Record<string, string> = {
  /* ---------- Node types ---------- */
  "proto.workflowUi.node.start": "Start",
  "proto.workflowUi.node.end": "End",
  "proto.workflowUi.node.agent": "Agent",
  "proto.workflowUi.node.tool": "MCP tool",
  "proto.workflowUi.node.code": "Code",
  "proto.workflowUi.node.condition": "Condition",
  "proto.workflowUi.node.parallel": "Parallel",
  "proto.workflowUi.node.join": "Join",
  "proto.workflowUi.node.loop": "Loop",
  "proto.workflowUi.node.human": "Human input",
  "proto.workflowUi.node.next": "Next step",
  "proto.workflowUi.node.candidate": "Candidate {{index}}",
  "proto.workflowUi.node.newTool": "Run tool",

  /* ---------- Node library descriptions ---------- */
  "proto.workflowUi.nodeDesc.agent": "Run an agent or a single model to handle the task",
  "proto.workflowUi.nodeDesc.tool": "Call a tool provided by an MCP server",
  "proto.workflowUi.nodeDesc.code": "Run a Python function",
  "proto.workflowUi.nodeDesc.condition": "Pick a branch by condition; the first match wins",
  "proto.workflowUi.nodeDesc.parallel": "Run several branches at the same time",
  "proto.workflowUi.nodeDesc.join": "Wait for all parallel branches to finish",
  "proto.workflowUi.nodeDesc.human": "Let the handler fill in a form and pick an action",
  "proto.workflowUi.nodeDesc.loop": "Repeat per collection item or while a condition holds",

  /* ---------- Edges ---------- */
  "proto.workflowUi.edge.default": "Default",
  "proto.workflowUi.edge.defaultOutlet": "Default outlet",

  /* ---------- Node card subtitles ---------- */
  "proto.workflowUi.summary.inputs": "{{count}} inputs",
  "proto.workflowUi.summary.outputs": "{{count}} final outputs",
  "proto.workflowUi.summary.singleModel": "Single model · No agent bound",
  "proto.workflowUi.summary.fullAgent": "{{name}} · Full agent",
  "proto.workflowUi.summary.noAgent": "No agent bound",
  "proto.workflowUi.summary.noTool": "No MCP tool selected",
  "proto.workflowUi.summary.code": "{{language}} · Timeout {{seconds}}s",
  "proto.workflowUi.summary.condition": "First match wins · {{count}} conditions + default outlet",
  "proto.workflowUi.summary.parallel": "{{count}} branches run in parallel",
  "proto.workflowUi.summary.parallelNoJoin": "{{count}} branches run in parallel · Missing join",
  "proto.workflowUi.summary.join": "Continue after all branches succeed",
  "proto.workflowUi.summary.joinUnlinked": "No parallel node linked",
  "proto.workflowUi.summary.loopCondition": "By condition · Up to {{rounds}} rounds · {{count}} steps",
  "proto.workflowUi.summary.loopCollection": "Collection · {{mode}} · {{count}} steps",
  "proto.workflowUi.summary.loopParallel": "Parallel",
  "proto.workflowUi.summary.loopSequential": "Sequential",
  "proto.workflowUi.summary.human": "Handler: {{assignee}} · {{count}} actions",
  "proto.workflowUi.summary.humanUnlimited": "Handler: {{assignee}} · {{count}} actions · No time limit",

  /* ---------- Canvas change notes (shown as "N changes") ---------- */
  "proto.workflowUi.change.connect": "Connect \"{{from}}\" → \"{{to}}\"",
  "proto.workflowUi.change.addNode": "Add node \"{{title}}\"",
  "proto.workflowUi.change.removeNode": "Delete node \"{{title}}\"",
  "proto.workflowUi.change.removeEdge": "Delete connection \"{{from}}\" → \"{{to}}\"",
  "proto.workflowUi.change.tidy": "Tidy layout",
  "proto.workflowUi.change.editNode": "Update {{what}} of \"{{title}}\"",
  "proto.workflowUi.change.renameNode": "Rename \"{{title}}\"",
  "proto.workflowUi.change.restoreSave": "Restore save #{{seq}}",

  /* ---------- Validation issues ---------- */
  "proto.workflowUi.issue.noTitle": "A node of type {{type}} has no name",
  "proto.workflowUi.issue.agentNotBound": "\"{{title}}\" has no agent bound",
  "proto.workflowUi.issue.toolNotChosen": "\"{{title}}\" has no MCP server or tool selected",
  "proto.workflowUi.issue.needStep": "Add at least one step",
  "proto.workflowUi.issue.notOnStartPath": "\"{{title}}\" is not connected to the start path",
  "proto.workflowUi.issue.outletUnconnected": "Outlet \"{{outlet}}\" of \"{{title}}\" is not connected",
  "proto.workflowUi.issue.noNext": "\"{{title}}\" has no outgoing connection",
  "proto.workflowUi.issue.paramNoDesc": "Required input \"{{name}}\" has no description",
  "proto.workflowUi.issue.inputRefInvalid": "Input \"{{name}}\" of \"{{title}}\" references a missing field",
  "proto.workflowUi.issue.branchIncomplete": "Condition in branch \"{{branch}}\" of \"{{title}}\" is incomplete",
  "proto.workflowUi.issue.noCandidates": "\"{{title}}\" has no candidate outlet",
  "proto.workflowUi.issue.needTwoBranches": "\"{{title}}\" needs at least two branches",
  "proto.workflowUi.issue.noJoin": "\"{{title}}\" has no matching join",
  "proto.workflowUi.issue.noFields": "\"{{title}}\" has no form fields",
  "proto.workflowUi.issue.noActions": "\"{{title}}\" has no actions",
  "proto.workflowUi.issue.noCollection": "\"{{title}}\" has no collection input",
  "proto.workflowUi.issue.noExitCondition": "\"{{title}}\" has no exit condition",
  "proto.workflowUi.issue.noBody": "\"{{title}}\" has no steps inside the loop",

  /* ---------- References and conditions ---------- */
  "proto.workflowUi.ref.invalid": "{{ref}} (invalid)",
  "proto.workflowUi.ref.businessInput": "Business input",
  "proto.workflowUi.rule.unchosen": "Not selected",

  /* ---------- Dependency kinds in the submit checklist ---------- */
  "proto.workflowUi.dep.agent": "Agent",
  "proto.workflowUi.dep.skill": "Skill",
  "proto.workflowUi.dep.tool": "MCP tool",

  /* ---------- Change note draft ---------- */
  "proto.workflowUi.diff.first": "First submission",
  "proto.workflowUi.diff.added": "Add node \"{{title}}\"",
  "proto.workflowUi.diff.removed": "Delete node \"{{title}}\"",
  "proto.workflowUi.diff.params": "Adjust workflow inputs",
  "proto.workflowUi.diff.modified": "Update node \"{{title}}\"",
  "proto.workflowUi.diff.edges": "Adjust node connections or outlets",

  /* ---------- DSL import errors ---------- */
  "proto.workflowUi.dsl.invalidJson": "The file is not valid JSON",
  "proto.workflowUi.dsl.empty": "The file is empty",
  "proto.workflowUi.dsl.missingGraph": "Missing nodes or edges",
  "proto.workflowUi.dsl.nodeMissingId": "A node is missing its id",
  "proto.workflowUi.dsl.nodeIdDuplicated": "Duplicate node id \"{{id}}\"",
  "proto.workflowUi.dsl.nodeTypeUnsupported": "Node type \"{{type}}\" of \"{{title}}\" is not supported",
  "proto.workflowUi.dsl.onlyOneStart": "A workflow can only have one start node",
  "proto.workflowUi.dsl.missingStart": "The start node is missing",
  "proto.workflowUi.dsl.missingEnd": "The end node is missing",
  "proto.workflowUi.dsl.edgeUnknown": "A connection points to a node that does not exist",

  /* ---------- Trial run simulated output ---------- */
  "proto.workflowUi.trialRun.stopped": "Stopped",
  "proto.workflowUi.trialRun.noValue": "({{ref}} has no value)",
  "proto.workflowUi.trialRun.waiting": "Waiting for {{handler}}",
  "proto.workflowUi.trialRun.action": "Action \"{{action}}\"{{detail}}",
  "proto.workflowUi.trialRun.round": "Round {{index}}",
  "proto.workflowUi.trialRun.item": "Item {{index}}",
  "proto.workflowUi.trialRun.stepDone": "{{title}} done",
  "proto.workflowUi.trialRun.done": "Done",
  "proto.workflowUi.trialRun.inProgress": "In progress {{index}}/{{total}}",
  "proto.workflowUi.trialRun.loopBlocked": "Item {{index}} failed; loop blocked and waiting",
  "proto.workflowUi.trialRun.keptNull": "({{count}} items failed; results kept as null)",
  "proto.workflowUi.trialRun.excluded": "({{count}} items failed and were excluded)",
  "proto.workflowUi.trialRun.loopDone": "Loop finished",
  "proto.workflowUi.trialRun.noWritePermission": "The account selected for MCP tool \"{{tool}}\" has no write permission",
  "proto.workflowUi.trialRun.conditionHit": "Matched \"{{branch}}\"",
  "proto.workflowUi.trialRun.processed": "Processed",
  "proto.workflowUi.trialRun.intentChosen": "Picked \"{{label}}\" by intent",
  "proto.workflowUi.trialRun.parallelBranches": "{{count}} branches run in parallel",
  "proto.workflowUi.trialRun.joinDone": "All branches succeeded; continue",
  "proto.workflowUi.trialRun.resultLine": "{{key}}: {{value}}",
  "proto.workflowUi.trialRun.flowEnded": "Workflow finished",
  "proto.workflowUi.trialRun.generatedValue": "{{title}} {{name}}",
  "proto.workflowUi.trialRun.withNote": "{{text}}; {{note}}",

  /* ---------- Trial run panel: bindings and summary ---------- */
  "proto.workflowUi.trial.accountSandbox": "Sandbox account (read-write)",
  "proto.workflowUi.trial.accountSandboxDesc": "Sandbox tenant data; writes do not affect production",
  "proto.workflowUi.trial.accountReadonly": "East China account (read-only)",
  "proto.workflowUi.trial.accountReadonlyDesc": "Read-only; write operations fail",
  "proto.workflowUi.trial.agentOnline": "Online version",
  "proto.workflowUi.trial.agentOnlineDesc": "Published stable version",
  "proto.workflowUi.trial.agentDraft": "Latest draft",
  "proto.workflowUi.trial.agentDraftDesc": "Includes unpublished changes",
  "proto.workflowUi.trial.bindingTool": "Used by \"{{title}}\"",
  "proto.workflowUi.trial.bindingToolWrite": "Write · Used by \"{{title}}\"",
  "proto.workflowUi.trial.bindingAgent": "Agent version",
  "proto.workflowUi.trial.bindingHandler": "Handler · {{name}}",
  "proto.workflowUi.trial.summary": "**Trial run finished** · Sandbox · Took {{time}} · Ran {{steps}} steps · Used {{tokens}} tokens",
  "proto.workflowUi.trial.summaryFiles": "\n\nArtifacts: {{files}}",

  /* ---------- Default names in configuration panels ---------- */
  "proto.workflowUi.default.paramName": "Field {{index}}",
  "proto.workflowUi.default.branchName": "Branch {{index}}",
  "proto.workflowUi.default.fieldLabel": "Field {{index}}",
  "proto.workflowUi.default.actionName": "Action {{index}}",
  "proto.workflowUi.default.childLabel": "Subfield {{index}}",
  "proto.workflowUi.default.stepTitle": "Step {{index}}",
  "proto.workflowUi.default.inputName": "Input {{index}}",

  /* ---------- Configuration panel: handler ---------- */
  "proto.workflowUi.human.initiator": "Initiator",
  "proto.workflowUi.human.initiatorDefault": "Initiator (default)",
  "proto.workflowUi.human.position": "Position",

  /* ---------- Configuration panel: other hints ---------- */
  "proto.workflowUi.agent.published": "Published agent",
  "proto.workflowUi.form.readonlyHint": "Read-only",
  "proto.workflowUi.form.fromUpstream": "From upstream",
  "proto.workflowUi.form.choose": "Select",
  "proto.workflowUi.form.tableEditable": "Rows can be added or removed during handling",
  "proto.workflowUi.form.tableReadonly": "Rows come from upstream and are read-only",

  /* ---------- Shared ---------- */
  "proto.workflowUi.duration.seconds": "{{value}}s",
  "proto.workflowUi.list.separator": ", ",
  "proto.workflowUi.list.commaSeparator": ", ",
  "proto.workflowUi.list.semicolon": "; ",
  "proto.workflowUi.select.empty": "No options",
  "proto.workflowUi.field.blank": "{{label}} is required",
  "proto.workflowUi.canvas.nodeAria": "{{type}}: {{title}}",
  "proto.workflowUi.session.editTitle": "Edit workflow: {{name}}",
}