import type { Scenario } from "./types"
import type { Skill } from "../fixtures/dev"

/**
 * 会话内编辑现有技能（PRD《会话方式发起-技能》v1.4：编辑是一等动作，但不走确认卡——
 * 非危险操作、只改本地工程文件，与提交 / 删除等运维动作不同）。
 * 编辑承接后本会话进入编辑态（stream-engine 的编辑态标记），后续修改轮次由 pickScenario 路由到这里，
 * 每轮按用户说的内容构造：修改落到对应文件（演示口径：说明 / 提示词进 SKILL.md，字段 / 规则进 references，脚本 / 工具进 scripts）；
 * 明确说了其他动作（检测 / 提交…）时不接，动作剧本照常接管——改完直接说「提交」即可出卡。
 */

/** 说的内容落到哪个文件：关键词粗映射（演示口径） */
function targetFileOf(skill: Skill, body: string): string {
  if (/脚本|工具|python|\.py|接口/.test(body)) return `scripts/${skill.name}.py`
  if (/字段|规则|校验|超收|审批|权限|说明/.test(body)) return `references/${skill.name}.md`
  return "SKILL.md"
}

export function skillEditScenario(skill: Skill, prompt: string): Scenario {
  const body = prompt.replace(/^\/\S+\s*/, "").trim()
  const target = targetFileOf(skill, body)
  return {
    todos: ["理解要改什么", "修改并保存", "汇报"],
    steps: [
      { todo: 0, reasoning: `用户要改「${skill.displayName}」：${body}。判断该落到哪个文件：${target}。` },
      { todo: 2, text: `已修改 ${target}：${body}。变更已保存到工程文件。还有要改的继续说；改完了可以说「检测」或「提交」，我会在会话里出卡。` },
    ],
  }
}
