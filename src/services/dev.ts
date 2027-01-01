import { evaluationObjectUnavailable } from "./evaluation"
import { currentDisplayName } from "@/stores/auth"
import { devStore as store } from "@/mock/dev-store"
import type { Agent, AgentChangeRecord, McpApp, Skill } from "@/mock/fixtures/dev"
import { knowledgeDocs, knowledgeTree } from "@/mock/fixtures/knowledge"
import { latency } from "@/mock/latency"
import { useDevAgents } from "@/stores/dev-agents"
import { tSync } from "@/i18n"
import { STANDARD_AGENT_SOURCES } from "@/mock/fixtures/agent-extension"
import { mcpAppInfo } from "@/mock/fixtures/dev"

/** 技能声明关联的本机业务组件；联合提交与资源检测都按 componentRef 找同一份数据。 */
export const jointComponentOf = (skill: Pick<Skill, "componentRef">) =>
  skill.componentRef ? store.mcpApps.find((app) => app.appCode === skill.componentRef) : undefined

/** 技能可关联多个本机组件；componentRef 兼容存量单组件数据，componentRefs 承载完整清单。 */
export const skillComponentRefs = (skill: Pick<Skill, "componentRef" | "componentRefs">) =>
  Array.from(new Set([...(skill.componentRefs ?? []), ...(skill.componentRef ? [skill.componentRef] : [])]))

/** 三个开发页的数据服务（mock）。增删改都落在内存里，刷新页面恢复初始数据 */
export const skillService = {
  list: () => latency(store.skills.filter(x => !evaluationObjectUnavailable(`skill:${x.id}`)), 350),
  get: (idOrName: string) => latency(store.skills.find((x) => (x.id === idOrName || x.name === idOrName) && !evaluationObjectUnavailable(`skill:${x.id}`)), 150),
  async remove(ids: string[]) {
    const { deleteObjectEvaluations } = await import("./evaluation-deletion")
    await deleteObjectEvaluations(ids.map(id => `skill:${id}`))
    store.skills = store.skills.filter((x) => !ids.includes(x.id))
    return latency(true)
  },
  patch(id: string, patch: Partial<Skill>) {
    store.skills = store.skills.map((x) => (x.id === id ? { ...x, ...patch } : x))
    return latency(true)
  },
}

export const agentService = {
  list: () => latency(store.agents.filter(x => !evaluationObjectUnavailable(`agent:${x.id}`)), 350),
  get: (id: string) => latency(store.agents.find((x) => x.id === id && !evaluationObjectUnavailable(`agent:${x.id}`)), 150),
  async remove(id: string) {
    const { deleteObjectEvaluations } = await import("./evaluation-deletion")
    await deleteObjectEvaluations([`agent:${id}`])
    store.agents = store.agents.filter((x) => x.id !== id)
    // 复制自官方的智能体：一起复制的技能与业务组件只属于它，一并删除
    store.skills = store.skills.filter((x) => x.origin?.agentId !== id)
    store.mcpApps = store.mcpApps.filter((x) => x.origin?.agentId !== id)
    return latency(true)
  },
  patch(id: string, patch: Partial<Agent>) {
    store.agents = store.agents.map((x) => (x.id === id ? { ...x, ...patch } : x))
    if (store.agents.find((x) => x.id === id)?.purpose === "dev") useDevAgents.getState().bumpDraft(id)
    return latency(true)
  },
  /** 新建智能体草稿（开发智能体走表单创建；业务智能体仍走自然语言会话创建） */
  create(input: Pick<Agent, "name" | "desc" | "purpose" | "role"> & Partial<Agent>) {
    const agent: Agent = {
      id: `agent-${Date.now().toString(36)}`, projectId: "workspace", avatar: "/avatar-agent-1.png", status: "saved", domain: "dev",
      createdAt: new Date().toISOString(), skills: [], knowledge: [],
      changelog: { pending: [{ createdAt: new Date().toISOString(), operator: currentDisplayName(), summary: "创建智能体" }], versions: [] },
      ...input,
    }
    store.agents = [agent, ...store.agents]
    return latency(agent, 300)
  },
  /** 将已安装资产的当前配置转为独立草稿，编码和更新记录属于新资产。 */
  customize(sourceId: string, input: Pick<Agent, "name" | "desc" | "purpose" | "role"> & Partial<Agent>) {
    const id = `agent-${crypto.randomUUID()}`
    const summary = `基于已添加的智能体（编码：${sourceId}）进行个性化定制，转为自主维护的开发智能体（编码：${id}）。`
    return this.create({ ...structuredClone(input), id, changelog: { pending: [{ createdAt: new Date().toISOString(), operator: currentDisplayName(), summary }], versions: [] } })
  },
  /**
   * 复制官方智能体到本机：读取完整定义、下载官方技能包与组件包，按用户确认的编码改名后写入。
   * 智能体、技能、业务组件都是普通本机资产（各自列表里能看到），每项记下官方来源。
   * codes：官方编码 → 新编码（技能、业务组件）；技能里对组件的引用一并改成新编码。
   */
  downloadStandard(input: { sourceId: string; projectId: string; code: string; name: string; codes: Record<string, string> }) {
    const source = STANDARD_AGENT_SOURCES.find((item) => item.id === input.sourceId)
    if (!source) return latency(undefined, 200)
    const now = new Date().toISOString()
    const rename = (code: string) => input.codes[code] ?? code
    const origin = (sourceCode: string) => ({ standardId: source.id, standardName: source.name, version: source.version, sourceCode, agentId: input.code })
    const apps: McpApp[] = source.components.map((c) => {
      const appCode = rename(c.code)
      return {
        appCode,
        appName: c.name,
        appDescription: c.desc,
        projectId: input.projectId,
        mcpStatus: "",
        buildStatus: "success",
        tested: true,
        // 随智能体复制的组件包带前端源码，可改界面后重新构建
        packageKind: "source",
        version: "1.0.0",
        artifacts: [{ version: "1.0.0", createdAt: now, changeDesc: tSync("proto.agentExtension.record.component", { name: source.name, version: source.version }) }],
        info: mcpAppInfo(appCode, c.name, c.desc, { domain: "fin" }),
        origin: origin(c.code),
      }
    })
    const skills: Skill[] = source.skills.map((x) => ({
      id: `sk_${rename(x.code)}`,
      name: rename(x.code),
      displayName: x.name,
      desc: x.desc,
      category: x.category,
      projectId: input.projectId,
      personalInstalled: false,
      enterpriseStatus: "saved",
      inspect: "pass",
      location: `skills/${rename(x.code)}`,
      ...(x.componentRef ? { componentRef: rename(x.componentRef) } : {}),
      ...(x.connectorType ? { connectorType: x.connectorType } : {}),
      origin: origin(x.code),
    }))
    store.mcpApps = [...apps, ...store.mcpApps]
    store.skills = [...skills, ...store.skills]
    const agent: Agent = {
      id: input.code,
      projectId: input.projectId,
      name: input.name,
      desc: source.description,
      avatar: source.avatar,
      status: "saved",
      domain: source.domain,
      createdAt: now,
      role: source.role,
      allowModelSwitch: source.allowModelSwitch,
      defaultModelLevel: source.defaultModelLevel,
      skills: [
        ...skills.map((x) => ({ id: x.name, name: x.displayName, skillName: x.name, desc: x.desc, source: "local" as const, publishStatus: "unpublished" as const })),
        ...source.builtinSkills.map((x) => ({ id: x.code, name: x.name, skillName: x.code, desc: x.desc, builtin: true })),
      ],
      knowledge: source.knowledge.map((k) => ({ id: k.id, name: k.name, path: k.path, kind: "catalog" as const, scope: "enterprise" as const, updatedAt: now, locked: true })),
      changelog: { pending: [{ createdAt: now, operator: currentDisplayName(), summary: tSync("proto.agentExtension.record.agent", { name: source.name, version: source.version }) }], versions: [] },
      purpose: "business",
      origin: origin(source.id),
      connectorType: source.connectorType,
    }
    store.agents = [agent, ...store.agents]
    return latency(agent, 300)
  },
  /** 与智能体一起复制的技能和业务组件（删除智能体时一并删除） */
  packageOf(agentId: string) {
    return { skills: store.skills.filter((x) => x.origin?.agentId === agentId), apps: store.mcpApps.filter((x) => x.origin?.agentId === agentId) }
  },
  /** 保存配置面板的改动：本地标成「已编辑未提交」，并把改动摘要记进待发布列表 */
  save(id: string, patch: Partial<Agent>, changes: string[]) {
    const now = new Date().toISOString()
    if (store.agents.find((x) => x.id === id)?.purpose === "dev") useDevAgents.getState().bumpDraft(id)
    const records: AgentChangeRecord[] = changes.map((summary) => ({ createdAt: now, operator: currentDisplayName(), summary }))
    store.agents = store.agents.map((x) =>
      x.id === id
        ? { ...x, ...patch, status: "saved", isChanged: !!x.backendStatus, changelog: { ...x.changelog, pending: [...x.changelog.pending, ...records] } }
        : x,
    )
    return latency(store.agents.find((x) => x.id === id), 300)
  },
  /** 提交审核：待发布的改动归到一个新版本里 */
  submit(id: string) {
    store.agents = store.agents.map((x) => {
      if (x.id !== id) return x
      const last = x.changelog.versions[x.changelog.versions.length - 1]?.version
      const [major = 1, minor = 0, fix = 0] = (last ?? "0.0.0").split(".").map(Number)
      const version = last ? `${major}.${minor}.${fix + 1}` : "1.0.0"
      return {
        ...x,
        status: "submitted",
        backendStatus: "submitted",
        isChanged: false,
        rejectionRemark: undefined,
        changelog: {
          pending: [],
          versions: [...x.changelog.versions, { version, releasedAt: new Date().toISOString(), operator: currentDisplayName(), lines: x.changelog.pending.map((r) => r.summary).filter((s) => s !== "创建智能体") }],
        },
      }
    })
    return latency(true, 900)
  },
  /** 撤回：回到提交前——最后一个版本作废，改动退回待发布 */
  withdraw(id: string) {
    store.agents = store.agents.map((x) => {
      if (x.id !== id) return x
      const last = x.changelog.versions[x.changelog.versions.length - 1]
      const restored: AgentChangeRecord[] = (last?.lines ?? []).map((summary) => ({ createdAt: last.releasedAt, operator: last.operator, summary }))
      return {
        ...x,
        status: "saved",
        backendStatus: undefined,
        isChanged: false,
        changelog: { pending: [...restored, ...x.changelog.pending], versions: x.changelog.versions.slice(0, -1) },
      }
    })
    return latency(true, 700)
  },
}

export const mcpAppService = {
  list: () => latency(store.mcpApps, 350),
  get: (appCode: string) => latency(store.mcpApps.find((x) => x.appCode === appCode), 150),
  remove(appCode: string) {
    store.mcpApps = store.mcpApps.filter((x) => x.appCode !== appCode)
    return latency(true)
  },
  patch(appCode: string, patch: Partial<McpApp>) {
    store.mcpApps = store.mcpApps.map((x) => (x.appCode === appCode ? { ...x, ...patch } : x))
    return latency(store.mcpApps.find((x) => x.appCode === appCode))
  },
  create(app: McpApp) {
    store.mcpApps = [...store.mcpApps.filter((x) => x.appCode !== app.appCode), app]
    return latency(app, 600)
  },
  /** 构建打包：补丁版本号 +1，追加一条产物记录 */
  package(appCode: string, changeDesc: string) {
    const app = store.mcpApps.find((x) => x.appCode === appCode)
    if (!app) return latency(undefined)
    const [major = 1, minor = 0, fix = 0] = app.version.split(".").map(Number)
    const version = app.artifacts.length ? `${major}.${minor}.${fix + 1}` : app.version
    const next: McpApp = {
      ...app,
      version,
      buildStatus: "success",
      artifacts: [...app.artifacts, { version, createdAt: new Date().toISOString(), changeDesc }],
      // 打包只回写版本号；info.json 里缺的必填项不会被自动补上（要靠「修复」让模型补）
      info: app.info ? { ...app.info, version } : app.info,
    }
    store.mcpApps = store.mcpApps.map((x) => (x.appCode === appCode ? next : x))
    return latency(next, 1800)
  },
}

/** 企业知识库（mock）：目录树一次给全，文档按目录或关键字取 */
export const knowledgeService = {
  tree: () => latency(knowledgeTree, 400),
  docs: (categoryIds: string[]) => latency(knowledgeDocs.filter((x) => categoryIds.includes(x.categoryId)), 300),
  search(keyword: string) {
    const q = keyword.trim().toLowerCase()
    return latency(knowledgeDocs.filter((x) => x.name.toLowerCase().includes(q) || (x.creatorName ?? "").toLowerCase().includes(q)), 300)
  },
}
