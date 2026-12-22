import type { Scenario, ScenarioContext } from "./types"

/**
 * 剧本：会话里 / 调用一个已存在的技能（工程技能，或安装到个人技能库的技能）。
 * 演示的是「唤出技能」的完整链路——识别、加载、执行；每个技能的真实输出由真实技能脚本产生，
 * mock 不模拟具体结果，收尾给技能定义与下一步引导。
 */
export const skillRunScenario = (ctx: ScenarioContext, name: string, meta: { displayName: string; desc: string }): Scenario => {
  const body = ctx.prompt.replace(/^\/\S+\s*/, "").trim()
  return {
    todos: ["识别技能与任务", "加载技能定义", "执行并汇总"],
    steps: [
      {
        todo: 0,
        reasoning: `用户以「/${name}」调用技能「${meta.displayName}」${body ? `，要处理的任务是：${body.slice(0, 60)}` : ""}。先确认这个技能在当前会话可用，再按它的定义处理。`,
      },
      {
        todo: 1,
        tools: [{ tool: "skill", title: name, output: `SKILL.md 已加载：${meta.desc}` }],
      },
      {
        todo: 2,
        tools: [{ tool: "bash", title: `scripts · ${name}`, detail: "run", output: "exit 0" }],
        text: body
          ? `已按「${meta.displayName}」处理：${meta.desc}\n\n（原型说明：此处演示「/ 唤出已安装技能」的链路——识别、加载、执行；技能执行的具体输出以真实产品为准。）`
          : `已在本次会话启用「${meta.displayName}」：${meta.desc}\n\n把要处理的内容发给我，我按这个技能的流程处理。`,
      },
    ],
  }
}
