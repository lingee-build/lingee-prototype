import { tSync } from "@/i18n"
import { devStore } from "@/mock/dev-store"
import type { Agent, AgentSkill, McpApp, Skill } from "@/mock/fixtures/dev"
import { CHECK_ORDER, presetCheckResults, type CheckItemKey } from "@/mock/fixtures/skill-check"
import { sleep } from "@/mock/latency"

export type CloudTestTarget = { kind: "skill"; skill: Skill } | { kind: "agent"; agent: Agent }
export type CloudTestPlatform = "desktop" | "web"
export type CloudTestScenario = "actual" | "pass" | "checkFail" | "checkError" | "componentError" | "skillError" | "credentialError" | "popupBlocked"

export interface CloudTestPlan {
  kind: CloudTestTarget["kind"]
  name: string
  skills: Skill[]
  components: McpApp[]
  cloudSkills: AgentSkill[]
  missingSkills: string[]
  missingComponents: Array<{ skillName: string; code: string }>
}

export interface CloudTestIssue {
  skillId: string
  skillName: string
  checkId: CheckItemKey
  status: "fail" | "warn"
  reason: string
  detail?: string
}

export interface CloudTestCheckResult {
  issues: CloudTestIssue[]
  serviceError?: string
}

/** 云端测试的统一范围：本机组件与本地非内置技能始终全量收集，云端技能只保留校验上下文。 */
export function buildCloudTestPlan(target: CloudTestTarget): CloudTestPlan {
  const skills: Skill[] = []
  const cloudSkills: AgentSkill[] = []
  const missingSkills: string[] = []
  if (target.kind === "skill") skills.push(target.skill)
  else {
    for (const ref of target.agent.skills) {
      const local = !ref.builtin && ref.source !== "marketplace"
        ? devStore.skills.find((skill) => skill.id === ref.id || skill.name === ref.skillName)
        : undefined
      if (local) {
        if (!skills.some((skill) => skill.id === local.id)) skills.push(local)
      } else if (!ref.builtin && ref.source !== "marketplace") missingSkills.push(ref.name)
      else cloudSkills.push(ref)
    }
  }
  const components: McpApp[] = []
  const missingComponents: CloudTestPlan["missingComponents"] = []
  for (const skill of skills) {
    if (!skill.componentRef) continue
    const component = devStore.mcpApps.find((app) => app.appCode === skill.componentRef)
    if (component) {
      if (!components.some((app) => app.appCode === component.appCode)) components.push(component)
    } else missingComponents.push({ skillName: skill.displayName, code: skill.componentRef })
  }
  return {
    kind: target.kind,
    name: target.kind === "skill" ? target.skill.displayName : target.agent.name,
    skills,
    components,
    cloudSkills,
    missingSkills,
    missingComponents,
  }
}

/** 本地规范与安全检测：提示项不阻断，任一不通过或检测服务失败都不进入上传。 */
export async function runCloudTestCheck(plan: CloudTestPlan, scenario: CloudTestScenario, recovered = false): Promise<CloudTestCheckResult> {
  await sleep(520)
  if (scenario === "checkError" && !recovered) return { issues: [], serviceError: tSync("proto.cloudTest.check.serviceError") }
  const issues: CloudTestIssue[] = []
  if (scenario !== "pass") {
    for (const name of plan.missingSkills) {
      issues.push({ skillId: `missing-${name}`, skillName: name, checkId: "dir", status: "fail", reason: tSync("proto.cloudTest.check.missingSkill", { name }) })
    }
    for (const missing of plan.missingComponents) {
      issues.push({ skillId: `missing-${missing.code}`, skillName: missing.skillName, checkId: "dir", status: "fail", reason: tSync("proto.cloudTest.check.missingComponent", { code: missing.code }) })
    }
  }
  if (scenario === "checkFail" && plan.skills[0]) {
    const skill = plan.skills[0]
    issues.push({
      skillId: skill.id,
      skillName: skill.displayName,
      checkId: "security",
      status: "fail",
      reason: tSync("proto.cloudTest.check.forcedReason"),
      detail: tSync("proto.cloudTest.check.forcedDetail"),
    })
  } else if (scenario === "actual") {
    for (const skill of plan.skills) {
      for (const checkId of CHECK_ORDER) {
        const result = presetCheckResults[skill.id]?.[checkId]
        if (result?.status !== "fail" && result?.status !== "warn") continue
        issues.push({ skillId: skill.id, skillName: skill.displayName, checkId, status: result.status, reason: result.reason ?? tSync("proto.cloudTest.check.forcedReason"), detail: result.detail })
      }
    }
  }
  return { issues }
}

/** 原型中的失败点固定在最后一个资源，便于同时展示“前面已上传”和“失败后停止”。 */
export function cloudTestFailureIndex(total: number, scenario: CloudTestScenario, expected: "componentError" | "skillError", recovered: boolean): number {
  return !recovered && scenario === expected && total > 0 ? total - 1 : -1
}
