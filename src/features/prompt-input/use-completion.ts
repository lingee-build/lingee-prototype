import { useMemo, useState, type KeyboardEvent } from "react"
import { projectFiles, slashCommands, type SlashCommand } from "@/mock/fixtures/prompt"
import { devStore } from "@/mock/dev-store"
import { usePersonalSkills } from "@/stores/personal-skills"
import type { Trigger } from "./Editor"
import type { PopoverItem } from "./PromptPopover"

/** 补全弹层的状态：按触发词过滤候选、维护高亮项、处理方向键 / 回车 / Tab / Esc */
export function useCompletion(projectId: string, onSelect: (item: PopoverItem) => void) {
  const [trigger, setTriggerState] = useState<Trigger | null>(null)
  const [activeKey, setActiveKey] = useState<string>()
  const personal = usePersonalSkills((s) => s.items)

  // 「/ 唤出」与安装动作打通（PRD《会话方式发起-技能》v0.8 §5）：工程技能与个人技能库动态并入，
  // 安装完当前会话立刻可选、停用即消失；个人库里同名的工程技能不再重复列（工程入口优先）
  const slashList = useMemo<SlashCommand[]>(() => {
    const projectSkills = devStore.skills.filter((s) => s.projectId === projectId)
    const userSkills = personal.filter((p) => p.enabled && !projectSkills.some((s) => s.name === p.name))
    return [
      ...slashCommands,
      ...projectSkills.map((s) => ({ id: s.name, title: `/${s.name}`, description: s.desc, kind: "skill" as const, scope: "project" as const })),
      ...userSkills.map((p) => ({ id: p.name, title: `/${p.name}`, description: p.desc, kind: "skill" as const, scope: "user" as const })),
    ]
  }, [projectId, personal])

  const items = useMemo<PopoverItem[]>(() => {
    if (!trigger) return []
    const query = trigger.query.toLowerCase()
    if (trigger.type === "at")
      return (projectFiles[projectId] ?? [])
        .filter((path) => path.toLowerCase().includes(query))
        .slice(0, 10)
        .map((path) => ({ type: "file", key: path, path }))
    return slashList
      .filter((command) => `${command.title} ${command.id} ${command.description ?? ""}`.toLowerCase().includes(query))
      .map((command) => ({ type: "slash", key: command.id, command }))
  }, [trigger, projectId, slashList])

  const active = items.find((x) => x.key === activeKey) ?? items[0]

  return {
    trigger,
    items,
    activeKey: active?.key,
    setActiveKey,
    setTrigger(next: Trigger | null) {
      setTriggerState(next)
      if (!next) setActiveKey(undefined)
    },
    /** 返回 true 表示按键已被弹层消费，输入框不要再处理 */
    intercept(event: KeyboardEvent) {
      if (!trigger) return false
      if (event.key === "Escape") {
        event.preventDefault()
        setTriggerState(null)
        return true
      }
      if (items.length === 0) return false
      const index = items.findIndex((x) => x.key === active?.key)
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault()
        const step = event.key === "ArrowDown" ? 1 : -1
        setActiveKey(items[(index + step + items.length) % items.length].key)
        return true
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        event.preventDefault()
        if (active) onSelect(active)
        return true
      }
      return false
    },
  }
}
