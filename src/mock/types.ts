/** 数据形状参照 @opencode-ai/sdk/v2，只保留原型用得到的字段 */

export interface Project {
  id: string
  worktree: string
  name: string
  git: boolean
  branch?: string
}

export type SessionStatus = "idle" | "running" | "clarification" | "error"

export interface Session {
  localTest?: { objectId: string }
  /** 会话正在开发的产物（从开发页点「编辑」进来时带上）；会话里说「这个技能 / 它」时程序按它定位对象 */
  context?: { kind: "skill" | "mcpapp" | "agent"; id: string }
  id: string
  projectId: string
  title: string
  time: { created: number; updated: number; archived?: number }
  status: SessionStatus
  unread?: boolean
}

export interface TextPart {
  id: string
  type: "text"
  text: string
}

export interface ReasoningPart {
  id: string
  type: "reasoning"
  text: string
  time: { start: number; end?: number }
  display?: "scroll"
}

export interface ToolPart {
  id: string
  type: "tool"
  tool: "mcp" | "read" | "edit" | "write" | "bash" | "grep" | "skill" | "websearch" | "question"
  title: string
  detail?: string
  /** 展开后看到的输出内容 */
  output?: string
  stageGroup?: boolean
  questionAnswers?: Array<{ question: string; answers: string[] }>
  state: "running" | "completed" | "error"
  /**
   * 会话发起的动作还没出结果（会话已让出、不阻塞）：
   * confirm = 确认界面开着，等用户操作；execute = 不弹确认界面，程序在后台执行（如上传到测试环境）。
   * 只是显示上的标记：这一步还没完，但不是在生成、也不是出错。
   */
  awaiting?: "confirm" | "execute"
}

/**
 * 这张工具卡是不是在「等人」：确认界面开着等用户操作、程序在后台执行，或是澄清提问等用户回答。
 * 会话在这几种状态下都不是 running，但这一步并没有出错——页面据此不把它标成失败。
 */
export function toolPartWaiting(part: ToolPart): boolean {
  return part.awaiting !== undefined || (part.tool === "question" && part.state === "running")
}

/** 这张工具卡是不是在等用户操作确认界面（awaiting = confirm） */
export function toolPartAwaitingConfirm(part: ToolPart): boolean {
  return part.awaiting === "confirm"
}

export interface ExecutionPlanPart {
  id: string
  type: "execution-plan"
  stages: Array<Array<{ title: string; detail: string }>>
}

/**
 * 会话内确认卡 / 结果卡（PRD《会话方式发起-技能》v0.8 §5）：程序经票据推入发起动作的那一轮消息，
 * 不是模型文本、不走 render 指令。卡上的按钮经 devCardAction 分发回程序侧（services/dev-action-trigger）。
 * data 必须是纯 JSON：message.part.updated 事件走 structuredClone 深拷贝。
 */
export type DevCardAction = "check" | "install" | "submit" | "export" | "withdraw" | "delete" | "cloudTest"
export type DevCardState = "pending" | "executing" | "done" | "cancelled" | "failed" | "expired"

/** 各动作在卡上需要的字段，全部可选；由程序侧按动作读写 */
export interface DevActionCardData {
  /** 提交卡的步骤：选路径 → 选范围（仅企业首次）→ 检查 → 确认 → 提交中 */
  step?: "route" | "scope" | "checking" | "confirm" | "submitting"
  route?: "enterprise" | "personal"
  /** 首次提交（从未发布过）：企业通道要先选发布范围 */
  first?: boolean
  scope?: { mall: boolean; build: boolean }
  /** 导出：已选目录（对话里说的路径只作预填，不直接写入） */
  dir?: string
  /** 安装 / 导出：同名冲突，需要勾选确认才能继续 */
  conflict?: boolean
  /** 冲突时用户已勾选「确认覆盖」；删除时用户已勾选「我确认删除本地工程文件」 */
  confirmed?: boolean
  /** 业务组件提交：产物与上次上传的线上版本一致（卡上「仍然上传」提醒） */
  unchanged?: boolean
  /** 业务组件提交：审核状态（mcpStatus）——提交确认文案按它选线上 key */
  appStatus?: string
  /** 业务组件导出：打包后代码有改动，导出的可能是旧产物（勾选「我了解」后才能继续） */
  stale?: boolean
  /** 业务组件导出：已勾选「我了解导出的可能是旧产物」 */
  staleConfirmed?: boolean
  /** 智能体提交：企业分发不可用时的原因（按钮置灰说明）；个人自用始终可选 */
  enterpriseDisabled?: string
  /** 智能体提交 / 撤回：一并提交（或一并撤回）的下级成员——引用的技能与业务组件 */
  members?: Array<{ kind: "skill" | "component"; id: string; name: string }>
  /** 检查 / 提交的检查进度（0–100） */
  progress?: number
  pass?: number
  fail?: number
  reasons?: string[]
  /** 「去修复」的明细：与技能修复会话的条目同形状 */
  fixEntries?: Array<{ checkId: string; reason?: string; detail?: string; status?: "fail" | "warn" }>
  /** 结束态的补充说明（完成 / 取消 / 失效原因等，程序写好的完整句子） */
  note?: string
}

export interface DevActionCardPart {
  id: string
  type: "dev-action-card"
  action: DevCardAction
  state: DevCardState
  /** 对象类型：业务组件的提交 / 导出 / 删除 / 云端测试卡与技能同名动作的形态不同（缺省 = 技能） */
  kind?: "skill" | "mcpapp" | "agent"
  /** 对象显示名（卡标题用） */
  name: string
  /** 技能目录名：标题与说明里补充定位信息 */
  code?: string
  data: DevActionCardData
}
export type Part = TextPart | ReasoningPart | ToolPart | ExecutionPlanPart | DevActionCardPart

export interface Message {
  id: string
  sessionId: string
  role: "user" | "assistant"
  time: { created: number; completed?: number; /** 等待用户回复的时长，不计入处理耗时 */ waited?: number }
  parts: Part[]
  agent?: string
  model?: string
}

export interface Todo {
  id: string
  content: string
  status: "pending" | "in_progress" | "completed" | "cancelled"
}

export interface QuestionOption {
  label: string
  description?: string
  recommended?: boolean
  /** 点选该选项后在其下展开的补充输入框 placeholder（如「更换工具」填新工具名）；提交时拼在该题答案末尾 */
  followUp?: string
}

export interface QuestionInfo {
  required?: boolean
  question: string
  options: QuestionOption[]
  multiple?: boolean
  /** 是否允许自己输入答案，默认允许 */
  custom?: boolean
}

export interface QuestionRequest {
  id: string
  sessionId: string
  questions: QuestionInfo[]
}

export interface PermissionRequest {
  id: string
  sessionId: string
  permission: string
  patterns: string[]
  /** 带 command 的是危险操作（如执行 shell），不提供「始终允许」 */
  command?: string
}

export type PermissionReply = "once" | "always" | "reject"

export interface Model {
  id: string
  name: string
  provider: string
  version?: string
  modelLevel?: "fast" | "deep" | "expert"
  consumptionCoefficient?: string
}

export interface User {
  userId: string
  displayName: string
  tenantName: string
}

/** 流式回放时推送的事件，命名对齐原工程 event-reducer */
export type SyncEvent =
  | { type: "session.updated"; session: Session }
  | { type: "session.status"; sessionId: string; status: SessionStatus }
  | { type: "message.updated"; message: Message }
  | { type: "message.part.updated"; sessionId: string; messageId: string; part: Part }
  | { type: "todo.updated"; sessionId: string; todos: Todo[] }
  | { type: "question.asked"; request: QuestionRequest }
  | { type: "question.replied"; sessionId: string }
  | { type: "permission.asked"; request: PermissionRequest }
  | { type: "permission.replied"; sessionId: string }
