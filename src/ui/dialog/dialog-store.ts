import type { ReactNode } from "react"
import { create } from "zustand"

interface DialogEntry {
  id: string
  render: () => ReactNode
  onClose?: () => void
  closeOnOverlayClick?: boolean
  /**
   * 非模态：不渲染遮罩、不锁住页面其余部分。
   * 会话发起的确认界面用它——确认窗口开着时会话仍可继续对话（PRD《会话方式发起》「确认界面打开后的规则」）。
   */
  modal?: boolean
}

interface DialogState {
  active?: DialogEntry
  show: (render: () => ReactNode, onClose?: () => void, options?: { closeOnOverlayClick?: boolean; modal?: boolean }) => void
  close: () => void
}

/** 对应原工程的 useDialog()：命令式地弹出/关闭一个全局弹窗 */
export const useDialogStore = create<DialogState>((set, get) => ({
  show: (render, onClose, options) =>
    set({ active: { id: Math.random().toString(36).slice(2), render, onClose, ...options } }),
  close: () => {
    const onClose = get().active?.onClose
    set({ active: undefined })
    onClose?.()
  },
}))

export const useDialog = () => ({
  show: useDialogStore((s) => s.show),
  close: useDialogStore((s) => s.close),
})
