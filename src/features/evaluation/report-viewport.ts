// The report's fixed controls must stay inside the visible part of its iframe,
// including clipping by the workspace's own scroll container.
export function observeReportViewport(frame: HTMLIFrameElement) {
  let pending = 0
  const update = () => {
    pending = 0
    const rect = frame.getBoundingClientRect()
    let top = Math.max(0, rect.top)
    let bottom = Math.min(window.innerHeight, rect.bottom)
    for (let parent = frame.parentElement; parent; parent = parent.parentElement) {
      if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowY)) continue
      const bounds = parent.getBoundingClientRect()
      top = Math.max(top, bounds.top + parent.clientTop)
      bottom = Math.min(bottom, bounds.top + parent.clientTop + parent.clientHeight)
    }
    if (bottom <= top) return
    frame.contentWindow?.postMessage({
      type: "evaluation-viewport",
      top: Math.max(0, top - rect.top),
      bottom: Math.min(rect.height, bottom - rect.top),
    }, "*")
  }
  const schedule = () => {
    if (!pending) pending = window.requestAnimationFrame(update)
  }
  const observer = new ResizeObserver(schedule)
  for (let element: HTMLElement | null = frame; element; element = element.parentElement) observer.observe(element)
  window.addEventListener("scroll", schedule, true)
  window.addEventListener("resize", schedule)
  frame.addEventListener("load", schedule)
  schedule()
  return () => {
    observer.disconnect()
    window.cancelAnimationFrame(pending)
    window.removeEventListener("scroll", schedule, true)
    window.removeEventListener("resize", schedule)
    frame.removeEventListener("load", schedule)
  }
}
