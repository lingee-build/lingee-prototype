import { useLayoutEffect, useState, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import { useT, type Translate } from "@/i18n"
import { publicUrl } from "@/lib/public-url"

type Purpose = "business" | "dev" | "devTeam"
const KEY = "guide:agent-moved:v2"
/** 原型模拟：当前租户是否在开发智能体灰度名单（灰度租户原来有「协作开发」菜单）。演示非灰度：localStorage.setItem("proto:gray-tenant", "0") */
const isGrayTenant = () => localStorage.getItem("proto:gray-tenant") !== "0"

const TABS: Array<{ value: Purpose; labelKey: string }> = [
  { value: "business", labelKey: "proto.devAgentUi.purpose.business" },
  { value: "dev", labelKey: "proto.devAgentUi.purpose.dev" },
  { value: "devTeam", labelKey: "proto.devAgentUi.purpose.devTeam" },
]
/** 气泡中的类型说明：开发智能体与团队合并为一条 */
const TIPS = [
  { key: "business", textKey: "proto.devAgentUi.guide.tip.business" },
  { key: "dev", textKey: "proto.devAgentUi.guide.tip.dev" },
]

const BORDER = "#C3C8FF"
const CSS = `
@keyframes lg-guide-in { from { opacity: 0; transform: translateY(-6px) } to { opacity: 1; transform: none } }
@keyframes lg-guide-fly { 0%,100% { transform: translate(0,0) rotate(0) } 50% { transform: translate(-4px,-6px) rotate(-3deg) } }
@keyframes lg-guide-shadow { 0%,100% { transform: scale(1); opacity: .35 } 50% { transform: scale(.8); opacity: .2 } }
`
const S: Record<string, CSSProperties> = {
  wrap: { position: "fixed", zIndex: 50, width: 384, animation: "lg-guide-in .3s ease-out" },
  mascot: { position: "absolute", zIndex: 2, left: 0, top: 0, width: 82, pointerEvents: "none", animation: "lg-guide-fly 2.2s ease-in-out infinite", filter: "drop-shadow(0 8px 10px rgba(73,93,255,0.22))" },
  card: { position: "relative", borderRadius: 16, border: `1px solid ${BORDER}`, padding: "14px 16px", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 0, textAlign: "left",
    background: "radial-gradient(120% 90% at 50% 100%, #EEF0FF 0%, rgba(255,255,255,0) 60%), #FBFBFF", boxShadow: "0 8px 24px rgba(73,93,255,0.12)" },
  arrow: { position: "absolute", top: -7, width: 12, height: 12, transform: "translateX(-50%) rotate(45deg)", background: "#FBFBFF", borderLeft: `1px solid ${BORDER}`, borderTop: `1px solid ${BORDER}`, borderTopLeftRadius: 3 },
  title: { fontSize: 16, fontWeight: 600, lineHeight: "24px", color: "var(--text-strong, #1D2129)" },
  desc: { marginTop: 4, fontSize: 13, lineHeight: "21px", color: "#4E5969" },
  btn: { alignSelf: "flex-end", marginTop: "auto", padding: "4px 14px", border: "none", borderRadius: 6, background: "#495DFF", color: "#fff", fontSize: 12, cursor: "pointer" },
}

/** 仅灰度租户：首次打开「开发资产 → 智能体」时，在三个类型页签下方弹一次灵基引导气泡（不遮挡页签），点「知道了」后不再出现 */
export function AgentGuideBubble() {
  const t = useT()
  const [open, setOpen] = useState(() => {
    // 演示用：地址带 ?guide=reset 时重新显示气泡
    if (new URLSearchParams(location.search).get("guide") === "reset") localStorage.removeItem(KEY)
    return isGrayTenant() && localStorage.getItem(KEY) !== "seen"
  })
    const [pos, setPos] = useState<{ left: number; top: number; arrow: number; mascot: number; minHeight?: number }>()
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = document.querySelector(".dev-page-layout [data-component=segmented-control]")?.getBoundingClientRect()
      if (!r) return
      // 气泡底边落在第一行卡片与第二行之间的空隙里，避免切到卡片内容
      const tile = document.querySelector(".dev-page-layout .dev-page-tile")?.getBoundingClientRect()
      const top = r.bottom + 10
      setPos({ left: r.left, top, arrow: r.width / 2, mascot: r.width + 2, minHeight: tile ? tile.bottom + 8 - top : undefined })
    }
    place()
    // 卡片列表异步加载：出现后再量一次高度
    const timer = setInterval(place, 300)
    const stop = setTimeout(() => clearInterval(timer), 3000)
    window.addEventListener("resize", place)
    return () => { clearInterval(timer); clearTimeout(stop); window.removeEventListener("resize", place) }
  }, [open])
  if (!open) return null
  const close = () => { localStorage.setItem(KEY, "seen"); setOpen(false) }
  return <>{pos && createPortal(
    <div data-testid="agent-guide-bubble" style={{ ...S.wrap, left: pos.left, top: pos.top }}>
      <style>{CSS}</style>
      <img src={publicUrl("/lingee-mascot-point.png")} alt="" style={{ ...S.mascot, left: pos.mascot, top: -60 }} />
      <div style={{ ...S.card, minHeight: pos.minHeight }}>
        <span style={{ ...S.arrow, left: pos.arrow }} />
        <div style={S.title}>{t("proto.devAgentUi.guide.title")}</div>
        <div style={S.desc}>{t("proto.devAgentUi.guide.desc")}</div>
        <ul style={{ ...S.desc, marginTop: 6, marginBottom: 10, paddingLeft: 18, listStyle: "disc" }}>
          {TIPS.map((tip) => <li key={tip.key} style={{ listStyle: "disc" }}>{t(tip.textKey)}</li>)}
        </ul>
        <button type="button" onClick={close} style={S.btn}>{t("proto.devAgentUi.guide.ok")}</button>
      </div>
    </div>, document.body)}</>
}

/** 智能体页内的类型页签 */
export const agentTabs = (t: Translate) => TABS.map((tab) => ({ value: tab.value, label: t(tab.labelKey) }))
