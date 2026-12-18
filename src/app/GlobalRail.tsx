import type { ReactNode } from "react"
import { useLocation, useNavigate } from "react-router"
import { showToast } from "@/ui"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import { useT } from "@/i18n"

const svg = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
const ICONS = {
  home: svg(<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />),
  auto: svg(<><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v4h-4" /><path d="M12 8v4l3 2" /></>),
  msg: svg(<><path d="M4 12a8 8 0 1 1 3.2 6.4L4 20l1-3.4A7.96 7.96 0 0 1 4 12z" /><path d="M9 13.5c1.5 1.4 4.5 1.4 6 0" /></>),
  todo: svg(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8 10 1.5 1.5L12 9M8 15.5l1.5 1.5L12 14.5M14 10.5h3M14 16h3" /></>),
  cal: svg(<><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>),
  cube: svg(<><path d="M12 3.5 19.5 7.5v9L12 20.5 4.5 16.5v-9z" /><path d="M4.5 7.5 12 11.5l7.5-4M12 11.5v9" /></>),
  discover: svg(<><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>),
}
const ITEMS: Array<{ id: keyof typeof ICONS; labelKey: string; to?: string }> = [
  { id: "home", labelKey: "proto.rail.home", to: "/" },
  { id: "auto", labelKey: "proto.rail.automation" },
  { id: "msg", labelKey: "proto.rail.messages" },
  { id: "todo", labelKey: "proto.rail.todo" },
  { id: "cal", labelKey: "proto.rail.calendar" },
  { id: "cube", labelKey: "proto.rail.artifacts" },
  { id: "discover", labelKey: "proto.rail.discover", to: "/discover" },
]

/** 灵基公共侧边栏：主页承载工作 / 开发；发现汇集市场资源（原插件中心并入）。其余入口本原型未演示 */
export function GlobalRail() {
  const t = useT()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = pathname.startsWith("/discover") ? "discover" : "home"
  return (
    <nav aria-label={t("proto.rail.nav")} className="flex w-[64px] shrink-0 flex-col items-center gap-1 bg-[var(--neutral-50,#f3f3f5)] pt-3" data-testid="global-rail">
      <img src={publicUrl("/favicon-96x96-v3.png")} alt="Lingee" className="mb-3 size-9 rounded-full" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() =>
            item.to
              ? navigate(item.to)
              : showToast({ variant: "default", title: t("proto.rail.notDemoed", { label: t(item.labelKey) }) })
          }
          className={cx(
            "flex w-[52px] cursor-pointer flex-col items-center gap-0.5 rounded-[14px] border-none py-1.5 text-[11px] transition-colors",
            active === item.id ? "bg-[var(--neutral-100,#e8e8ec)] text-[var(--neutral-900)]" : "bg-transparent text-[var(--neutral-600)] hover:bg-[var(--neutral-100,#e8e8ec)]",
          )}
        >
          {ICONS[item.id]}
          <span>{t(item.labelKey)}</span>
        </button>
      ))}
    </nav>
  )
}
