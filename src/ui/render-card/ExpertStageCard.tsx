import { useAgentProjects, type ProjectStage } from "@/mock/agent-projects"
import { TextShimmer } from "../text-shimmer/TextShimmer"
import { useT } from "@/i18n"

const AVATARS = Object.values(import.meta.glob("@/vendor/kcode-ui/assets/avatars/*.png", { eager: true, import: "default" })) as string[]

/** 与线上 kcode-ui assets/avatars 的 pickAvatar 同算法：同一种子始终取同一张头像 */
function pickAvatar(seed: string) {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return AVATARS[Math.abs(hash) % AVATARS.length]
}

const ORDER: ProjectStage[] = ["understand", "design", "build", "eval", "done"]

/**
 * 专家阶段卡（线上 render-card.tsx 的 kdexpert 分支照搬）：头像 + 角色 + 运行状态 + 阶段标题，不可点击。
 * 原型扩展：config 带 project / stage 时，状态随构建成果的阶段推进实时变为「已完成」。
 */
export function ExpertStageCard(props: { config: Record<string, string> }) {
  const t = useT()
  const { config } = props
  const project = useAgentProjects((s) => (config.project ? s.items[config.project] : undefined))
  const raw = (() => {
    if (!project || !config.stage) return config.status ?? "start"
    const rank = (x: ProjectStage) => (x === "design" ? ORDER.indexOf("understand") : ORDER.indexOf(x))
    const at = rank(project.stage)
    const mine = rank(config.stage as ProjectStage)
    return at > mine ? "complete" : "running"
  })()
  const section = raw === "complete" ? "completed" : raw === "failed" || raw === "error" ? "error" : "running"
  const label = raw === "complete" ? t("proto.shell.statusComplete") : raw === "failed" || raw === "error" ? t("proto.shell.statusFailed") : t("proto.shell.statusRunning")
  const role = config.role ?? ""
  return (
    <div data-component="expert-card">
      <div data-component="expert-card-header">
        <span data-component="expert-card-avatar" data-tool-status={section} aria-hidden="true">
          <img src={pickAvatar(config.avatarSeed || role || config.title || "expert")} alt="" data-component="expert-card-avatar-image" draggable={false} />
        </span>
        <span data-component="expert-card-role" title={role}>{role}</span>
        <span data-component="expert-card-status" data-tool-status={section}>
          <TextShimmer text={label} active={section === "running"} />
        </span>
      </div>
      {config.title && <div data-component="expert-card-title" title={config.title}>{config.title}</div>}
    </div>
  )
}
