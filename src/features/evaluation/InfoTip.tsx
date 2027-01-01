import { Fragment, useState, type ReactNode } from "react"
import { Tooltip as Radix } from "radix-ui"
import { Icon } from "@/ui"

/**
 * 说明性提示：主文字后放一个 ⓘ，悬浮或聚焦时显示说明。影响下一步操作的提示不要放这里，直接写在正文。
 * 在原生 <dialog> 或全屏区域里时，提示挂到最近的 dialog / 指定容器，避免被顶层遮住。
 */
export function InfoTip(props: { text: ReactNode; label?: string; container?: HTMLElement | null; children?: ReactNode; className?: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const anchor = (node: HTMLElement | null) => setHost(node?.closest<HTMLElement>("dialog, [role=dialog]") ?? null)
  return (
    <Radix.Root delayDuration={150}>
      <Radix.Trigger asChild>
        {props.children
          // 文字本身作为悬浮对象（如报告卡片上的结论计数），不另放图标。
          ? <span ref={anchor} tabIndex={0} className={`eval-info-text ${props.className ?? ""}`} aria-label={props.label}>{props.children}</span>
          : <button type="button" ref={anchor} className="eval-info-tip" aria-label={props.label ?? "说明"}
            onClick={event => { event.preventDefault(); event.stopPropagation() }}><Icon name="info" size="small" /></button>}
      </Radix.Trigger>
      <Radix.Portal container={props.container ?? host ?? undefined}>
        <Radix.Content className="eval-action-help" side="top" sideOffset={6} collisionPadding={8}>{props.text}</Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  )
}

/** 结论计数的说明：一句话加分类列表。 */
export function ConclusionScopeTip({ scope }: { scope: { summary: string; items: [string, string][] } }) {
  return <div className="eval-scope-tip">
    <p>{scope.summary}</p>
    {!!scope.items.length && <dl>{scope.items.map(([label, text]) => <Fragment key={label}><dt>{label}</dt><dd>{text}</dd></Fragment>)}</dl>}
  </div>
}
