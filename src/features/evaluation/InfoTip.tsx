import { useState, type ReactNode } from "react"
import { Tooltip as Radix } from "radix-ui"
import { Icon } from "@/ui"

/**
 * 说明性提示：主文字后放一个 ⓘ，悬浮或聚焦时显示说明。影响下一步操作的提示不要放这里，直接写在正文。
 * 在原生 <dialog> 或全屏区域里时，提示挂到最近的 dialog / 指定容器，避免被顶层遮住。
 */
export function InfoTip(props: { text: ReactNode; label?: string; container?: HTMLElement | null }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  return (
    <Radix.Root delayDuration={150}>
      <Radix.Trigger asChild>
        <button type="button" ref={node => setHost(node?.closest<HTMLElement>("dialog, [role=dialog]") ?? null)} className="eval-info-tip" aria-label={props.label ?? "说明"}
          onClick={event => { event.preventDefault(); event.stopPropagation() }}><Icon name="info" size="small" /></button>
      </Radix.Trigger>
      <Radix.Portal container={props.container ?? host ?? undefined}>
        <Radix.Content className="eval-action-help" side="top" sideOffset={6} collisionPadding={8}>{props.text}</Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}
