import * as agentSkill from "./agent-skill"
import * as agentExtension from "./agent-extension"
import * as devAgent from "./dev-agent"
import * as evaluation from "./evaluation"
import * as rail from "./rail"
import * as settings from "./settings"
import * as shell from "./shell"
import * as workflow from "./workflow"

const modules = { rail, shell, evaluation, devAgent, workflow, settings, agentSkill, agentExtension }

export const protoZh: Record<string, string> = Object.assign({}, ...Object.values(modules).map((m) => m.zh))
export const protoEn: Record<string, string> = Object.assign({}, ...Object.values(modules).map((m) => m.en))
