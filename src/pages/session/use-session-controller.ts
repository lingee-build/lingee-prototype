import { usePrompt } from "@/stores/prompt"
import { tSync } from "@/i18n"
import { useNavigate } from "react-router"
import { sessionService } from "@/services"
import { useLayout } from "@/stores/layout"
import { useSync } from "@/stores/sync"
import { showToast } from "@/ui"
import { useDevAgents, type SessionAgent } from "@/stores/dev-agents"
import { lookupAgentSync, resolvePicked } from "@/features/dev-agent/use-dev-agent"
import { parseSlash } from "@/features/prompt-input/skill-entries"

/** 会话页的发送 / 停止逻辑。新任务页发送时先建会话再跳转，随后由事件流驱动界面 */
export function useSessionController(projectId: string, sessionId?: string) {
  const navigate = useNavigate()
  const apply = useSync((s) => s.apply)

  return {
    async submit(text: string) {
      if (sessionId) return sessionService.prompt(sessionId, text, apply, usePrompt.getState().modelId)
      const title = parseSlash(text).body.slice(0, 24) || text.slice(0, 24)
      // 选中了开发智能体：开启会话前再次校验可用性，并记录所选智能体与发布版本
      const resolved = resolvePicked()
      if (!resolved.ok) {
        useDevAgents.getState().pick(undefined)
        return void showToast({ variant: "error", title: tSync("proto.shell.agentUnavailable"), description: tSync("proto.shell.agentUnavailableDesc") })
      }
      const session = await sessionService.create(projectId, title)
      if (resolved.hit) {
        const info = lookupAgentSync(resolved.hit.agentId)
        const s = useDevAgents.getState()
        s.bindSession(session.id, { agentId: resolved.hit.agentId, name: info?.name ?? resolved.hit.agentId, version: resolved.hit.version, source: resolved.hit.source as SessionAgent["source"], spaceId: s.space })
        s.pick(undefined)
      }
      apply({ type: "session.updated", session })
      useSync.setState((s) => ({ messages: { ...s.messages, [session.id]: [] } }))
      useLayout.getState().expandGroup(projectId)
      navigate(`/p/${projectId}/session/${session.id}`)
      sessionService.prompt(session.id, text, apply, usePrompt.getState().modelId)
    },
    abort() {
      if (sessionId) sessionService.abort(sessionId)
    },
  }
}
