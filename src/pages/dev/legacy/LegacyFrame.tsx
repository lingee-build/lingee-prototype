import { useEffect, useState } from "react"
import { icons } from "@/ui/icon/icons.gen"

/**
 * 旧版 Lingee 原型（应用开发原型/lingee）的静态嵌入页。
 * 源工程构建产物是单个自包含 index.html，放在 public/legacy/ 下，
 * 通过 ?view=apps|collab 指定初始视图（应用开发 / 协作开发）。
 * 同源 iframe 共享 sessionStorage，这里预置登录态以跳过原型的登录页。
 * 更新内容：执行 npm run sync:legacy 重新构建并拷贝产物。
 */
export function LegacyFrame(props: { view: "apps" | "collab"; title: string; onSpaceSettings?: (spaceName: string) => void }) {
  const [src] = useState(() => {
    try {
      if (!sessionStorage.getItem("lingee_auth_session")) {
        sessionStorage.setItem("lingee_auth_session", "吴晓锋")
      }
      // 默认收起原型的内侧侧栏（原型自身支持 collapsed 持久化），避免与本工程侧栏叠加；
      // 用户在原型内手动展开后（值为 "0"）不再干预
      if (localStorage.getItem("sidebarCollapsed") === null) {
        localStorage.setItem("sidebarCollapsed", "1")
      }
    } catch {
      /* storage 不可用时让原型自己走登录页 */
    }
    return `${import.meta.env.BASE_URL}legacy/index.html?view=${props.view}`
  })
  // 旧原型在 load 前会先画一帧半成品（只有页签、没有工具栏），load 后再补样式补丁，
  // 直接显示会闪一下。先隐藏，补丁打完后的下一帧再显示；3 秒兜底防止一直白屏
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 3000)
    return () => clearTimeout(timer)
  }, [])
  return (
    <iframe
      src={src}
      title={props.title}
      className="block size-full border-0 bg-background-page"
      style={{ visibility: ready ? "visible" : "hidden" }}
      onLoad={(e) => {
        // 原型内层侧栏收起后会在左上角浮出「展开侧边栏」按钮，与本工程侧栏的开关重叠，直接隐藏
        try {
          const doc = e.currentTarget.contentDocument
          if (doc && !doc.getElementById("legacy-frame-patch")) {
          const style = doc.createElement("style")
          style.id = "legacy-frame-patch"
          style.textContent =
            ".expand-sidebar{display:none!important}" +
            // 应用开发放进「产物」页签后：去掉原型自带的「应用开发」标题，内容区宽度和左右边距对齐其它产物页（1200 / 24px / 40px）
            "#view-apps .apps-head{display:none!important}" +
            "#view-apps{max-width:1200px;margin:0 auto;padding:0 40px 56px 24px!important}" +
            "#view-apps .apps-toolbar{margin-bottom:16px}" +
            // 工具栏顺序与其它产物页一致：搜索 ｜ 刷新（白底圆角图标按钮） ｜ 新建
            "#view-apps .apps-head-right{gap:12px}" +
            "#view-apps .apps-search{order:1}#view-apps .apps-refresh{order:2}#view-apps .apps-new-wrap{order:3}" +
            "#view-apps .apps-refresh{width:36px;height:36px;border-radius:10px;border:1px solid var(--border-weak-base,#e6e8ee);background:#fff;color:#4b5161}" +
            "#view-apps .apps-refresh:hover{background:#f5f6f8}#view-apps .apps-refresh .ic{width:16px;height:16px}" +
            // 应用页背景透明，透出 iframe 的 bg-background-page，和其它产物页签同色（协作页不动）
            (props.view === "apps" ? "html,body,.main,#view-apps{background:transparent!important}" : "")
          doc.head.appendChild(style)
          // 刷新图标换成主应用同一个 refresh 图标，与其它产物页保持一致
          const refreshBtn = doc.querySelector("#view-apps .apps-refresh")
          if (refreshBtn) refreshBtn.innerHTML = `<svg class="ic" viewBox="0 0 16 16" fill="none" aria-hidden="true">${icons.refresh}</svg>`
          }
          // 协作开发：去掉「智能体」「智能体团队」页签（开发智能体改在新任务「+ → 开发智能体团队 → 开发能力管理」中管理）
          if (doc && props.view === "collab") {
            const hideTabs = () =>
              doc.querySelectorAll<HTMLElement>("#cvTabNav button").forEach((b) => {
                if (["智能体", "智能体团队"].includes(b.textContent?.trim() ?? "")) b.style.display = "none"
              })
            hideTabs()
            new MutationObserver(hideTabs).observe(doc.body, { childList: true, subtree: true })
          }
          // 协作开发 → 设置 → 空间卡片上的「设置」：进入本工程的空间设置页（含「智能体」管理）
          const onSpace = props.onSpaceSettings
          if (doc && onSpace && !(doc as Document & { __spaceHook?: boolean }).__spaceHook) {
            ;(doc as Document & { __spaceHook?: boolean }).__spaceHook = true
            doc.addEventListener("click", (ev) => {
              const btn = (ev.target as Element | null)?.closest?.("button")
              if (!btn || btn.textContent?.trim() !== "设置") return
              // 顶部「设置」页签：直接进入空间设置
              if (btn.closest("#cvTabNav")) { ev.preventDefault(); ev.stopPropagation(); onSpace(""); return }
              let card: Element | null = btn.parentElement
              while (card && !/GIT 账号/i.test(card.textContent ?? "")) card = card.parentElement
              const name = (card as HTMLElement | null)?.innerText.split("\n")[0]?.trim()
              if (!name) return
              ev.preventDefault()
              ev.stopPropagation()
              onSpace(name)
            }, true)
          }
        } catch {
          /* 文档未就绪时忽略 */
        }
        // load 之后原型还会异步渲染一轮列表（约 100ms），等内容连续 150ms 不再变化再显示，最多等 1.5 秒
        const doc = e.currentTarget.contentDocument
        let last = -1
        let stable = 0
        const started = Date.now()
        const check = () => {
          const len = doc?.body?.innerText.length ?? 0
          stable = len === last ? stable + 1 : 0
          last = len
          if (stable >= 3 || Date.now() - started > 1500) setReady(true)
          else setTimeout(check, 50)
        }
        check()
      }}
    />
  )
}
