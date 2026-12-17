import { create } from "zustand"

/**
 * 智能体构建（方案一原型）：一个「智能体构建助手」按阶段输出中间产物。
 * 一次开发会话对应一份「构建成果」，只在内存里，刷新清空；智能体、技能本身仍写进 devStore。
 */
export type ProjectStage = "understand" | "design" | "build" | "eval" | "done"
export type ProjectPath = "fast" | "full"
export type DocStatus = "none" | "drafting" | "pending" | "confirmed" | "auto"

export interface ProjectArtifact {
  type: "agent" | "skill" | "component"
  /** devStore 里的 id；构建前为空，组件原型不落库 */
  id?: string
  name: string
  desc: string
  /** new：本次新建；reuse：引用已有，只读不提交 */
  source: "new" | "reuse"
  status: "planned" | "building" | "built" | "submitted"
}

export interface ProjectEval {
  name: string
  input: string
  expect: string
  result?: "pass" | "fail"
}

export interface AgentProject {
  id: string
  sessionId?: string
  name: string
  /** fast：简单需求，需求与设计合并确认一次；full：需求、设计各确认一次 */
  path: ProjectPath
  stage: ProjectStage
  requirement: { status: DocStatus; text: string }
  design: { status: DocStatus; text: string }
  /** 已确认的业务口径 */
  decisions: { question: string; answer?: string }[]
  artifacts: ProjectArtifact[]
  evals: ProjectEval[]
  submitted?: boolean
  /** 需求设计文档中嵌入的架构图（encodeArch 后的字符串）与核心流程 */
  arch?: string
  /** 需求与设计文档在产物目录中的路径 */
  docPath?: string
  /** 评测引导：offered 已询问 → cases 已生成用例 → done 已出报告 */
  evalStage?: "offered" | "cases" | "done"
  agentId?: string
  evalRunId?: string
  flow?: string[]
}

interface State {
  items: Record<string, AgentProject>
  put: (project: AgentProject) => void
  patch: (id: string, change: Partial<AgentProject>) => void
}

export const useAgentProjects = create<State>((set) => ({
  items: {},
  put: (project) => set((s) => ({ items: { ...s.items, [project.id]: structuredClone(project) } })),
  patch: (id, change) => set((s) => (s.items[id] ? { items: { ...s.items, [id]: { ...s.items[id], ...structuredClone(change) } } } : s)),
}))

export const agentProjects = {
  bySession: (sessionId: string) => Object.values(useAgentProjects.getState().items).find((p) => p.sessionId === sessionId),
  get: (id: string) => useAgentProjects.getState().items[id],
  put: (project: AgentProject) => useAgentProjects.getState().put(project),
  patch: (id: string, change: Partial<AgentProject>) => useAgentProjects.getState().patch(id, change),
}
