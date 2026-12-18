import { useEffect, useRef, useState } from "react"
import { BrandButton, Dialog, Icon, Input, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import type { Agent } from "@/mock/fixtures/dev"
import { useDevAgents } from "@/stores/dev-agents"
import { devToolName, spaceName } from "./catalog"
import { MockNote } from "./parts"

const STEPS: Array<{ tool: string; text: string }> = [
  { tool: "erp-ontology", text: "查询业务本体：采购订单（PUR_ORDER）字段 32 个、业务规则 6 条" },
  { tool: "skill-create", text: "按标准技能目录初始化 purchase-order-anomaly/" },
  { tool: "file-rw", text: "写入 SKILL.md、scripts/detect_anomaly.py、references/rules.md" },
  { tool: "script-exec", text: "沙箱执行 detect_anomaly.py，样例数据 120 条，识别异常 7 条" },
  { tool: "spec-check", text: "技能规范检测：12 项全部通过" },
  { tool: "test-run", text: "执行测试用例 3 个，通过 3 个" },
]
const FILES: Record<string, string> = {
  "SKILL.md": "---\nname: purchase-order-anomaly\ndescription: 检测采购订单中的价格、数量与交期异常\n---\n\n# 采购订单异常检测\n\n1. 读取采购订单明细\n2. 按 references/rules.md 逐条校验\n3. 输出异常清单与处理建议",
  "scripts/detect_anomaly.py": "import json, sys\n\nRULES = json.load(open('references/rules.json'))\n\ndef detect(order):\n    issues = []\n    if order['price'] > order['ref_price'] * 1.2:\n        issues.append('单价高于参考价 20%')\n    return issues",
  "references/rules.md": "# 异常规则\n\n| 规则 | 阈值 |\n| --- | --- |\n| 单价偏离参考价 | > 20% |\n| 交期早于下单日期 | 任意 |\n| 数量超过合同剩余量 | 任意 |",
}

/** 开发智能体调试（草稿）：展示调试环境、工具调用过程与开发产物。全部为模拟执行 */
export function DevDebugDialog(props: { agent: Agent }) {
  const t = useT()
  const dialog = useDialog()
  const space = useDevAgents((s) => s.space)
  const tools = props.agent.devTools ?? []
  const [prompt, setPrompt] = useState("生成采购订单异常检测技能")
  const [shown, setShown] = useState(-1)
  const [file, setFile] = useState("SKILL.md")
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const running = shown >= 0 && shown < STEPS.length
  const done = shown >= STEPS.length
  const run = () => {
    timers.current.forEach(clearTimeout)
    setShown(0)
    timers.current = STEPS.map((_, i) => setTimeout(() => setShown(i + 1), 450 * (i + 1)))
  }
  const wroteFiles = tools.includes("file-rw") || tools.includes("skill-create")
  return (
    <Dialog title={t("proto.devAgentUi.debug.title", { name: props.agent.name })} fit className="w-[860px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
      <div className="flex flex-col gap-3 px-5 pb-5" data-testid="dev-debug-dialog">
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-text-weak">
          <span>{t("proto.devAgentUi.debug.version", { version: t("proto.devAgentUi.version.draft") })}</span>
          <span>{t("proto.devAgentUi.debug.space", { space: spaceName(space) })}</span>
          <span>{t("proto.devAgentUi.debug.workdir", { path: "/workspace/erp-skills" })}</span>
          <span>{t("proto.devAgentUi.debug.permission")}</span>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1"><Input label={t("proto.devAgentUi.debug.task")} value={prompt} onChange={setPrompt} /></div>
          <BrandButton variant="primary" size="normal" disabled={running || !prompt.trim()} onClick={run}>{done ? t("proto.devAgentUi.debug.rerun") : running ? t("proto.devAgentUi.debug.running") : t("proto.devAgentUi.debug.run")}</BrandButton>
        </div>
        <div className="grid grid-cols-[1fr_1.1fr] gap-3" style={{ minHeight: 320 }}>
          <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--border-weak-base)] p-3">
            <span className="text-[13px] font-medium text-text-strong">{t("proto.devAgentUi.debug.calls")}</span>
            {shown < 0 && <span className="text-[12px] text-text-weak">{t("proto.devAgentUi.debug.noResult")}</span>}
            {STEPS.slice(0, Math.max(shown, 0)).map((s) => {
              const enabled = tools.includes(s.tool)
              return (
                <div key={s.tool} className="flex items-start gap-2 text-[12px] leading-[18px]">
                  <Icon name={enabled ? "action-success" : "circle-ban-sign"} size="small" className="mt-0.5 shrink-0" />
                  <span>
                    <span className="font-medium text-text-strong">{devToolName(s.tool)}</span>
                    <span className="ml-1 text-text-weak">{enabled ? s.text : t("proto.devAgentUi.debug.skipped")}</span>
                  </span>
                </div>
              )
            })}
            {running && <div className="flex items-center gap-2 text-[12px] text-text-weak"><Icon name="action-in-progress" size="small" />{t("proto.devAgentUi.debug.executing")}</div>}
          </div>
          <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--border-weak-base)] p-3 min-w-0">
            <span className="text-[13px] font-medium text-text-strong">{t("proto.devAgentUi.debug.artifacts")}</span>
            {done && wroteFiles ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(FILES).map((name) => (
                    <button key={name} type="button" onClick={() => setFile(name)}
                      className={cx("cursor-pointer rounded-[8px] border px-2 py-1 text-[12px] bg-transparent", file === name ? "border-[#495DFF] text-[#495DFF]" : "border-[var(--border-weak-base)] text-text-base")}>
                      {name}
                    </button>
                  ))}
                </div>
                <pre className="flex-1 overflow-auto rounded-[8px] bg-[var(--neutral-50)] p-3 text-[12px] leading-[18px] whitespace-pre-wrap">{FILES[file]}</pre>
              </>
            ) : (
              <span className="text-[12px] text-text-weak">{done ? t("proto.devAgentUi.debug.artifactsNoTools") : t("proto.devAgentUi.debug.artifactsHint")}</span>
            )}
          </div>
        </div>
        <div className="flex justify-end"><BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("common.close")}</BrandButton></div>
      </div>
    </Dialog>
  )
}
