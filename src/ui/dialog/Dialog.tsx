import type { CSSProperties, ReactNode } from "react"
import { Dialog as Radix } from "radix-ui"
import { cx } from "@/lib/cx"
import { useKobalteState } from "@/lib/kobalte-state"
import { IconButton } from "../button/Button"
import { useDialogStore } from "./dialog-store"

export interface DialogProps {
  title?: ReactNode
  description?: ReactNode
  /** 内容区自带 Radix.Title 和 Radix.Description，保留调用方的布局。 */
  customHeader?: boolean
  action?: ReactNode
  status?: ReactNode
  size?: "normal" | "large" | "x-large"
  className?: string
  rootClass?: string
  style?: CSSProperties
  fit?: boolean
  transition?: boolean
  verticalAlign?: "center" | "top"
  width?: string
  closeLabel?: string
  onClose?: () => void
  onEscapeKeyDown?: (event: KeyboardEvent) => void
  children?: ReactNode
}

export function Dialog(props: DialogProps) {
  const ref = useKobalteState<HTMLDivElement>()
  const close = useDialogStore((s) => s.close)
  // 当前这个弹窗是不是非模态的（会话发起的确认窗口）：点 / 聚焦到窗口外面都不算关闭
  const nonModal = useDialogStore((s) => s.active?.modal === false)
  const keepOpen = useDialogStore((s) => s.active?.closeOnOverlayClick === false)
  const hasHeader = !!props.title || !!props.action
  return (
    <div
      data-component="dialog"
      className={props.rootClass}
      data-fit={props.fit ? true : undefined}
      data-size={props.size || "normal"}
      data-transition={props.transition ? true : undefined}
      data-vertical-align={props.verticalAlign ?? "center"}
    >
      <div data-slot="dialog-container" style={{ "--dialog-width": props.width } as CSSProperties}>
        <Radix.Content
          ref={ref}
          {...(!props.description && !props.customHeader ? { "aria-describedby": undefined } : {})}
          data-slot="dialog-content"
          data-no-header={hasHeader ? undefined : ""}
          className={cx("relative", props.className)}
          style={props.style}
          onEscapeKeyDown={props.onEscapeKeyDown}
          onInteractOutside={(event) => { if (keepOpen) event.preventDefault() }}
          onFocusOutside={(event) => { if (nonModal) event.preventDefault() }}
          onOpenAutoFocus={(e) => {
            const target = e.currentTarget as HTMLElement
            const autofocus = target.querySelector<HTMLElement>("[autofocus], [data-autofocus]")
            e.preventDefault()
            if (autofocus) return autofocus.focus()
            const body = target.querySelector<HTMLElement>("[data-slot='dialog-body']")
            if (!body) return
            if (!body.hasAttribute("tabindex")) body.setAttribute("tabindex", "-1")
            body.focus()
          }}
        >
          {hasHeader ? (
            <div data-slot="dialog-header">
              {props.title && (
                <div data-slot="dialog-title-row">
                  <Radix.Title data-slot="dialog-title">{props.title}</Radix.Title>
                  {props.status && <div data-slot="dialog-status">{props.status}</div>}
                </div>
              )}
              {props.action ?? (
                <IconButton
                  data-slot="dialog-close-button"
                  icon="remove-dialog"
                  variant="ghost"
                  aria-label={props.closeLabel ?? "Close"}
                  onClick={() => (props.onClose ? props.onClose() : close())}
                />
              )}
            </div>
          ) : !props.customHeader ? (
            <Radix.Title className="sr-only">dialog</Radix.Title>
          ) : null}
          {props.description && (
            <Radix.Description data-slot="dialog-description" style={{ marginLeft: -4 }}>
              {props.description}
            </Radix.Description>
          )}
          <div data-slot="dialog-body">{props.children}</div>
        </Radix.Content>
      </div>
    </div>
  )
}

/** 挂在应用根部，渲染当前激活的全局弹窗（对应原工程的 DialogProvider） */
export function DialogHost() {
  const active = useDialogStore((s) => s.active)
  const close = useDialogStore((s) => s.close)
  const modal = active?.modal !== false
  return (
    <div data-component="dialog-stack">
      {active && (
        <Radix.Root key={active.id} open modal={modal} onOpenChange={(open) => !open && close()}>
          <Radix.Portal>
            {/* 非模态不渲染遮罩：页面其余部分照常可点（会话发起的确认窗口不挡住会话） */}
            {modal && (
              <Radix.Overlay
                data-component="dialog-overlay"
                onClick={active.closeOnOverlayClick === false ? undefined : close}
              />
            )}
            {active.render()}
          </Radix.Portal>
        </Radix.Root>
      )}
    </div>
  )
}
