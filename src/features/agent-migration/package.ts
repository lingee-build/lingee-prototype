import JSZip from "jszip"
import { tSync } from "@/i18n"
import type { Agent, AgentSkill, Skill, McpApp } from "@/mock/fixtures/dev"
import { skillDetailOf } from "@/mock/fixtures/skill-detail"

export type SkillIssue = { skillId: string; checkId: string; reason: string; detail?: string; status: "fail" | "warn"; blocking?: boolean }
export type Bundle = { agent: Agent; skills: Skill[]; components: McpApp[]; missing: string[]; issues?: SkillIssue[] }
const text = (v: unknown) => typeof v === "string" ? v : ""
const folder = (v: string) => v.replace(/[\\/\x00-\x1f]/g, "_") || "asset"
const field = (content: string, key: string) => {
  const front = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(content)?.[1] ?? ""
  const value = new RegExp(`^${key}:\\s*(.*)$`, "m").exec(front)?.[1]?.trim() ?? ""
  return value.replace(/^['"]|['"]$/g, "")
}

/** 读取 manifest.yaml 顶层标量字段（原型只需 name / displayName / description 等简单键值） */
const yamlField = (content: string, key: string) => (new RegExp(`^${key}:\\s*(.*)$`, "m").exec(content)?.[1]?.trim() ?? "").replace(/^['"]|['"]$/g, "")

/** 原型只保存解析后的展示数据，ZIP 内实际文件不会写入本地项目。 */
export async function readMigrationPackage(file: File, projectId: string): Promise<Bundle> {
  if (!file.name.toLowerCase().endsWith(".zip") || file.size > 10 * 1024 * 1024) throw new Error(tSync("proto.agentMigration.err.tooLarge"))
  let zip: JSZip
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  const sig = String.fromCharCode(...head)
  if (!sig.startsWith("PK")) {
    const kind = sig.startsWith("Rar!") ? "RAR" : sig.startsWith("7z") ? "7z" : head[0] === 0x1f && head[1] === 0x8b ? "gzip" : sig.startsWith("<") ? tSync("proto.agentMigration.kind.web") : tSync("proto.agentMigration.kind.notZip")
    throw new Error(tSync("proto.agentMigration.err.wrongFormat", { kind }))
  }
  try { zip = await JSZip.loadAsync(file) } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error("[迁移包] JSZip 解析失败", e)
    if (/encrypt/i.test(msg)) throw new Error(tSync("proto.agentMigration.err.encrypted"))
    throw new Error(tSync("proto.agentMigration.err.read", { msg }))
  }
  const entries = Object.values(zip.files).filter(f => !f.dir)
  if (entries.some(f => f.unsafeOriginalName && f.unsafeOriginalName !== f.name)) throw new Error(tSync("proto.agentMigration.err.unsafePath"))
  const configs = entries.filter(f => /^agents\/[^/]+\/assistant\.json$/.test(f.name))
  if (configs.length !== 1) throw new Error(tSync("proto.agentMigration.err.assistantCount"))
  const agentDir = configs[0].name.split("/")[1]
  let cfg: Record<string, unknown>
  try { const parsed: unknown = JSON.parse(await configs[0].async("string")); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error(); cfg = parsed as Record<string, unknown> } catch { throw new Error(tSync("proto.agentMigration.err.assistantParse")) }
  const skillDirs = [...new Set(entries.map(f => /^skills\/([^/]+)\//.exec(f.name)?.[1]).filter((x): x is string => !!x))]
  const skills: Skill[] = []
  const issues: SkillIssue[] = []
  for (const dir of skillDirs) {
    const manifestFile = zip.file(`skills/${dir}/manifest.yaml`)
    if (!manifestFile) throw new Error(tSync("proto.agentMigration.err.manifestMissing", { dir }))
    const manifest = await manifestFile.async("string")
    const md = zip.file(`skills/${dir}/SKILL.md`)
    const skillMd = md ? await md.async("string") : ""
    const get = (key: string) => yamlField(manifest, key) || field(skillMd, key)
    let meta: Partial<Skill> = {}
    const metaFile = zip.file(`skills/${dir}/prototype.json`)
    if (metaFile) { try { meta = JSON.parse(await metaFile.async("string")) as Partial<Skill> } catch { /* 可选的原型数据 */ } }
    const name = get("name") || text(meta.name) || dir
    const id = text(meta.id) || name
    if (!get("name")) issues.push({ skillId: id, checkId: "yaml", reason: tSync("proto.agentMigration.issue.nameReason"), detail: tSync("proto.agentMigration.issue.nameDetail"), status: "fail" })
    if (!get("description")) issues.push({ skillId: id, checkId: "yaml", reason: tSync("proto.agentMigration.issue.descReason"), detail: tSync("proto.agentMigration.issue.descDetail"), status: "fail" })
    skills.push({ id, name, displayName: text(meta.displayName) || get("displayName") || name, desc: text(meta.desc) || get("description"), category: text(meta.category), projectId, personalInstalled: false, enterpriseStatus: "saved", componentRef: text(meta.componentRef) || undefined })
  }
  const componentDirs = [...new Set(entries.map(f => /^mcpapps\/([^/]+)\//.exec(f.name)?.[1]).filter((x): x is string => !!x))]
  const components: McpApp[] = []
  const componentWarnings: string[] = []
  for (const dir of componentDirs) {
    const infoFile = zip.file(`mcpapps/${dir}/info.json`)
    if (!infoFile) throw new Error(tSync("proto.agentMigration.err.infoMissing", { dir }))
    let info: Record<string, unknown> = {}
    { try { info = JSON.parse(await infoFile.async("string")) as Record<string, unknown> } catch { throw new Error(tSync("proto.agentMigration.err.infoParse", { dir })) } }
    const code = text(info.appCode) || dir
    if (text(info.appCode) && info.appCode !== dir) throw new Error(tSync("proto.agentMigration.err.appCodeMismatch", { dir }))
    const hasSource = entries.some(f => f.name.startsWith(`mcpapps/${dir}/`) && !f.name.startsWith(`mcpapps/${dir}/dist/`) && !f.name.endsWith("info.json"))
    const hasDist = entries.some(f => f.name.startsWith(`mcpapps/${dir}/dist/`))
    if (!hasSource && !hasDist) componentWarnings.push(tSync("proto.agentMigration.missing.componentNoSource", { code }))
    components.push({ appCode: code, appName: text(info.appName) || code, appDescription: text(info.description), projectId, mcpStatus: "", buildStatus: null, tested: false, packageKind: hasSource ? "source" : hasDist ? "dist" : null, version: text(info.version) || "", artifacts: [], info })
  }
  const refs: AgentSkill[] = Array.isArray(cfg.skills) ? cfg.skills.flatMap((item): AgentSkill[] => {
    const ref = typeof item === "string" ? { skillName: item } : item && typeof item === "object" ? item as Record<string, unknown> : {}
    const name = text(ref.skillName) || text(ref.name)
    if (!name) return []
    const skill = skills.find(s => s.name === name || s.id === text(ref.id))
    return [{ id: skill?.id || name, name: skill?.displayName || text(ref.displayName) || name, skillName: name, desc: skill?.desc || text(ref.desc), builtin: ref.builtin === true, source: ref.source === "marketplace" || ref.source === "cloud" || !!ref.skillId ? "marketplace" : "local" }]
  }) : []
  const missing: string[] = [...componentWarnings]

  skills.forEach(s => { if (s.componentRef && !components.some(c => c.appCode === s.componentRef)) missing.push(tSync("proto.agentMigration.missing.skillComponentNotFound", { skill: s.displayName, component: s.componentRef })) })
  if (Array.isArray(cfg.knowledge) && cfg.knowledge.length) missing.push(tSync("proto.agentMigration.missing.knowledgeRefs", { count: cfg.knowledge.length }))
  if (!zip.file(`agents/${agentDir}/agent.yaml`)) missing.push(tSync("proto.agentMigration.missing.agentYaml"))
  if (!zip.file(`agents/${agentDir}/agent.md`)) missing.push(tSync("proto.agentMigration.missing.agentMd"))

  const md = zip.file(`agents/${agentDir}/agent.md`)
  const agent: Agent = { id: agentDir, projectId, name: text(cfg.displayName) || text(cfg.name) || agentDir, desc: text(cfg.description) || text(cfg.desc), avatar: "/avatar-agent-1.png", status: "saved", domain: text(cfg.domain), createdAt: new Date().toISOString(), purpose: "business", role: text(cfg.role) || (md ? await md.async("string") : ""), skills: refs, knowledge: [], changelog: { pending: [], versions: [] } }
  return { agent, skills, components, missing, issues }
}

export async function writeMigrationPackage(bundle: Bundle): Promise<Blob> {
  const zip = new JSZip(), agentDir = folder(bundle.agent.id)
  zip.file(`agents/${agentDir}/assistant.json`, JSON.stringify(bundle.agent, null, 2))
  zip.file(`agents/${agentDir}/agent.md`, bundle.agent.role || "")
  zip.file(`agents/${agentDir}/agent.yaml`, `name: ${JSON.stringify(bundle.agent.id)}\ndisplayName: ${JSON.stringify(bundle.agent.name)}\ndescription: ${JSON.stringify(bundle.agent.desc)}\n`)
  zip.file(`agents/${agentDir}/yaml-i18n/zh-CN.txt`, "# 原型演示数据\n")
  for (const skill of bundle.skills) {
    const dir = folder(skill.name)
    const content = skillDetailOf(skill).content
    zip.file(`skills/${dir}/SKILL.md`, content.startsWith("---") ? content : `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.desc)}\n---\n${content}`)
    zip.file(`skills/${dir}/manifest.yaml`, `name: ${JSON.stringify(skill.name)}\ndisplayName: ${JSON.stringify(skill.displayName)}\ndescription: ${JSON.stringify(skill.desc)}\n`)
    zip.file(`skills/${dir}/prototype.json`, JSON.stringify(skill, null, 2))
  }
  for (const app of bundle.components) zip.file(`mcpapps/${folder(app.appCode)}/info.json`, JSON.stringify({ ...app.info, appCode: app.appCode, appName: app.appName, description: app.appDescription, version: app.version }, null, 2))
  zip.file("README.txt", "Build 原型演示数据，不包含真实源码、附件或凭据，不能用于生产迁移。")
  return zip.generateAsync({ type: "blob" })
}
