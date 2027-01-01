import type { Scenario } from "./types"
import type { McpApp } from "../fixtures/dev"

/**
 * 会话内编辑现有业务组件（PRD《会话方式发起-业务组件》v0.9 功能点 5：编辑是一等动作，但不走确认卡——
 * 非危险操作、只改本地工程文件，与提交 / 删除等运维动作不同）。
 * 编辑承接后本会话进入编辑模式（stream-engine 的编辑态标记），后续修改轮次由 pickScenario 路由到这里，
 * 每轮按说的内容构造：修改落到对应文件（演示口径：说明 / 名称 / 版本进 info.json，接口 / 工具进 api.json，其余进 view 脚本）；
 * 明确说了其他动作（测试 / 提交 / 导出 / 删除）时不接，动作剧本照常接管——改完直接说「提交」即可出卡。
 */
function targetFileOf(app: McpApp, body: string): string {
  if (/接口|api|工具|连接器/.test(body)) return "api.json"
  if (/说明|描述|名称|版本/.test(body)) return "info.json"
  return "view/index.js"
}

export function mcpAppEditScenario(app: McpApp, prompt: string): Scenario {
  const body = prompt.replace(/^\/\S+\s*/, "").trim()
  const target = targetFileOf(app, body)
  return {
    todos: ["理解要改什么", "修改并保存", "汇报"],
    steps: [
      { todo: 0, reasoning: `用户要改「${app.appName}」：${body}。判断落到哪个文件：${target}。` },
      { todo: 2, text: `已修改 ${target}：${body}。变更已保存到工程文件（构建状态随之变化，测试 / 提交时按静默打包口径自动打包）。还有要改的继续说；改完了可以说「本地测一下」或「提交」，我会在会话里出卡。` },
    ],
  }
}
