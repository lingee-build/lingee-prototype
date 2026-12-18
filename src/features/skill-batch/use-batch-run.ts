import { showToast } from "@/ui"
import { useRef, useState } from "react"
import { tSync, useLocaleStore } from "@/i18n"
import type { Skill } from "@/mock/fixtures/dev"
import { verdictOf, type VerdictItem } from "@/mock/fixtures/inspection-report"
import { sleep } from "@/mock/latency"

export type BatchMode = "submit" | "check" | "delete"
export type BatchRoute = "enterprise" | "personal"
export type Phase = "select" | "deleteConfirm" | "checking" | "decision" | "uploading" | "summary"

/** 检测阶段：与流水线一致的三段，只有这三段有真实起点终点；不按检测分组逐项拆 */
export type CheckStageKey = "spec" | "security" | "resource"

export interface BatchItem {
  skill: Skill
  selected: boolean
  status: "pending" | "running" | "pass" | "fail" | "incomplete"
  /** 仅在 running 时有值：当前跑到的阶段，界面只在检测中那一行显示 */
  stage?: CheckStageKey
  expanded: boolean
  /** 判定明细（与检测页签同一份）：未通过项与提示项 */
  failed: VerdictItem[]
  /** 汇总后的不通过原因（只收阻断项）；空数组表示可提交 */
  reasons: string[]
  message?: string
}

export const BATCH_MAX = 20
/** 同时进行的检测数：一个技能一个任务，多出来的排队，「第 N 位」才有意义 */
export const CHECK_CONCURRENCY = 2
const CHECK_MS = 2000
const CHECK_JITTER_MS = 1600
/** 装饰性阶段词的轮播间隔：只负责「在动」，不对应真实阶段边界 */
const STAGE_CYCLE_MS = 1100

/**
 * 批量操作向导的状态机：选择 → 检测 → 决策 → 提交 → 汇总（删除走 确认 → 汇总）。
 * 检测是一个技能一个任务、最多 CHECK_CONCURRENCY 个同时跑，其余排队；界面只反映排队 / 检测中 / 完成。
 * 不按检测分组逐项打勾：分组是分类，不是执行顺序，逐项打勾会暗示一个并不存在的先后。
 * 「在查什么」只取真实的三段阶段（规范 / 安全 / 资源），段内推进不编造，标题行保持稳定，只有检测中那一行换阶段字。
 * 判定统一来自 verdictOf（与检测页签、卡片检测、提交同一份），报告回来即写结论。
 */
export function useBatchRun(options: { mode: BatchMode; route: BatchRoute; skills: Skill[]; skipSelect: boolean }) {
  const { mode, route } = options
  const locale = useLocaleStore((s) => s.locale)
  // 独立检测只跑规范 + 安全；提交流程多一段资源存在性（与流水线 CHECK_STAGES 同口径）
  const stages: CheckStageKey[] = mode === "submit" ? ["spec", "security", "resource"] : ["spec", "security"]
  const [phase, setPhase] = useState<Phase>(mode === "delete" ? "deleteConfirm" : "select")
  const [progress, setProgress] = useState(0)
  const [items, setItems] = useState<BatchItem[]>(() =>
    options.skills.map((skill) => ({ skill, selected: true, status: "pending", expanded: true, failed: [], reasons: [] })),
  )
  /** 确认页（decision）的逐技能勾选；null = 未动过，默认通过项全选 */
  const [confirmSel, setConfirmSel] = useState<Set<string> | null>(null)
  const cancelled = useRef(false)
  const patch = (id: string, change: Partial<BatchItem> | ((item: BatchItem) => Partial<BatchItem>)) =>
    setItems((all) => all.map((x) => (x.skill.id === id ? { ...x, ...(typeof change === "function" ? change(x) : change) } : x)))

  const scoped = items.filter((x) => x.selected)
  // 检测失败的技能按未检测处理：不算不通过、不进通过项、不能提交（PRD：检测失败不是结论）
  const passItems = scoped.filter((x) => x.status === "pass")
  const failedItems = scoped.filter((x) => x.status === "fail")
  const uncheckedItems = scoped.filter((x) => x.status === "incomplete")
  /** 不能提交的项（不通过 + 未检测），只用于计数 */
  const failItems = [...failedItems, ...uncheckedItems]
  const confirmSet = confirmSel ?? new Set(passItems.map((x) => x.skill.id))

  const runCheck = async () => {
    cancelled.current = false
    setPhase("checking")
    setProgress(0)
    const targets = items.filter((x) => x.selected)
    const total = targets.length
    let done = 0
    const queue = [...targets]
    const worker = async (): Promise<void> => {
      for (;;) {
        const target = queue.shift()
        if (!target || cancelled.current) return
        const id = target.skill.id
        patch(id, { status: "running", stage: stages[0], failed: [], reasons: [] })
        // 阶段词是装饰性的：平台 Scan 一次调用同时出规范与安全结论，前端拿不到真实分段边界，
        // 所以按固定节奏循环轮播，不做伪进度，也不宣称与实际阶段同步。
        let cursor = 0
        const timer = setInterval(() => {
          cursor = (cursor + 1) % stages.length
          patch(id, { stage: stages[cursor] })
        }, STAGE_CYCLE_MS)
        try {
          await sleep(CHECK_MS + Math.random() * CHECK_JITTER_MS)
        } finally {
          clearInterval(timer)
        }
        if (cancelled.current) return
        // 报告回执：判定只有一份，不通过项决定能不能提交，提示项不影响
        const verdict = verdictOf(target.skill, locale, { scope: mode === "check" ? "check" : "submit" })
        const blocked = verdict.failed.filter((x) => x.level === "block")
        patch(id, {
          status: verdict.incomplete ? "incomplete" : blocked.length > 0 ? "fail" : "pass",
          stage: undefined,
          reasons: blocked.map((x) => `${x.groupLabel}：${x.name}`),
          failed: verdict.failed,
          expanded: false,
        })
        done += 1
        setProgress(Math.round((done / total) * 100))
      }
    }
    await Promise.all(Array.from({ length: Math.min(CHECK_CONCURRENCY, total) }, () => worker()))
    if (cancelled.current) return
    await sleep(260)
    if (cancelled.current) return
    setPhase("decision")
  }

  const runUpload = async (onDone: (succeeded: Skill[]) => void) => {
    cancelled.current = false
    setPhase("uploading")
    setProgress(0)
    // 只提交确认页勾选且没有阻断项的技能
    const targets = items.filter((x) => x.selected && x.status === "pass" && x.reasons.length === 0 && confirmSet.has(x.skill.id))
    setItems((all) => all.map((x) => (targets.includes(x) ? { ...x, status: "pending" } : x)))
    for (const [index, target] of targets.entries()) {
      if (cancelled.current) return
      patch(target.skill.id, { status: "running" })
      await sleep(600 + Math.random() * 400)
      patch(target.skill.id, { status: "pass" })
      setProgress(Math.round(((index + 1) / targets.length) * 100))
    }
    onDone(targets.map((x) => x.skill))
    setPhase("summary")
  }

  const runDelete = async (onDone: (deleted: Skill[]) => void | Promise<void>) => {
    const targets = items.filter((x) => x.selected)
    setPhase("uploading")
    setProgress(0)
    try {
      await onDone(targets.map(x => x.skill))
      targets.forEach(target => patch(target.skill.id, { status: "pass" }))
      setProgress(100)
      setPhase("summary")
    } catch (error) {
      setPhase("deleteConfirm")
      showToast({ variant: "error", title: tSync("proto.common.deleteFailed"), description: error instanceof Error ? error.message : tSync("proto.common.restoreStorageRetry") })
    }
  }

  return {
    phase,
    progress,
    items,
    scoped,
    passItems,
    /** 真正不通过的项：给去修复用 */
    failedItems,
    /** 检测失败、停在未检测的项：不能提交，不给去修复 */
    uncheckedItems,
    failItems,
    selectedCount: items.filter((x) => x.selected).length,
    /** 确认页当前勾选集合（默认通过项全选） */
    confirmSet,
    confirmCount: passItems.filter((x) => confirmSet.has(x.skill.id)).length,
    toggleConfirm: (id: string) => {
      const next = new Set(confirmSet)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      setConfirmSel(next)
    },
    running: scoped.find((x) => x.status === "running"),
    toggleSelect: (id: string, selected: boolean) => patch(id, { selected }),
    toggleExpanded: (id: string) => patch(id, (x) => ({ expanded: !x.expanded })),
    runCheck,
    runUpload,
    runDelete,
    /** 取消进行中的检测 / 提交，回到选择步 */
    cancel() {
      cancelled.current = true
      setConfirmSel(null)
      setItems((all) => all.map((x) => ({ ...x, status: "pending", stage: undefined, reasons: [], failed: [] })))
      setPhase("select")
    },
  }
}

export type BatchRun = ReturnType<typeof useBatchRun>
