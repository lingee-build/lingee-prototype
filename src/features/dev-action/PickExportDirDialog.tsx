import { useState } from "react"
import { Dialog as Radix } from "radix-ui"
import { BrandButton, Dialog, Icon, type IconName } from "@/ui"
import { tSync } from "@/i18n"
import { cx } from "@/lib/cx"

/** 模拟的「系统选目录」窗口里可选的几个目录（原型无宿主选目录能力，用固定列表代替） */
export const DEMO_DIRS = [
  { path: "~/Downloads", name: "Downloads", icon: "folder-16" as IconName },
  { path: "~/Desktop", name: "Desktop", icon: "folder-16" as IconName },
  { path: "~/Documents/lingee-export", name: "lingee-export", icon: "folder-16" as IconName },
  { path: "~/Desktop/交付/供应链技能包", name: "供应链技能包", icon: "folder-16" as IconName },
]

export interface ExportDirPick {
  path: string
}

/**
 * 导出的「选目录」窗口（原型模拟宿主系统目录选择器）。
 * 用户在对话里说了路径时只作为默认位置（PRD §4 工具清单「导出的目标目录」），不直接写入。
 * 取消＝不导出；选定后才进入后续的同名覆盖 / 旧产物确认。
 */
export function PickExportDirDialog(props: {
  /** 对话里说的路径，仅作为默认位置 */
  defaultPath?: string
  /** 从会话发起：说明里才提「对话里说的路径」；卡片菜单入口没有对话，不提 */
  fromSession?: boolean
  onCancel: () => void
  onPicked: (dir: ExportDirPick) => void
}) {
  const t = tSync
  const [selected, setSelected] = useState(() => {
    if (props.defaultPath) {
      const hit = DEMO_DIRS.find((x) => x.path === props.defaultPath || x.path.endsWith(props.defaultPath!.replace(/^~\//, "")))
      if (hit) return hit.path
    }
    return DEMO_DIRS[0].path
  })
  const [custom, setCustom] = useState(() => (props.defaultPath && !DEMO_DIRS.some((x) => x.path === selected) ? props.defaultPath : ""))

  return (
    <Dialog title={t("proto.export.pickDir.title")} fit className="w-[440px] !rounded-[24px] overflow-hidden shadow-[0px_6px_16px_0px_rgba(0,0,0,0.12)]">
      <div className="flex flex-col gap-3 px-5 pb-5">
        <Radix.Description className="text-[13px] leading-[20px] text-text-weak">{t(props.fromSession ? "proto.export.pickDir.hint" : "proto.export.pickDir.hintPlain")}</Radix.Description>
        <div className="flex flex-col gap-1 rounded-[12px] border border-[var(--border-weak-base)] p-1">
          {DEMO_DIRS.map((dir) => (
            <button
              key={dir.path}
              type="button"
              data-selected={selected === dir.path || undefined}
              className={cx(
                "flex items-center gap-2.5 rounded-[8px] border-none bg-transparent px-3 py-2 text-left cursor-pointer transition-colors hover:bg-[var(--surface-base)]",
                selected === dir.path && "bg-[color-mix(in_srgb,var(--primary-600)_10%,transparent)]",
              )}
              onClick={() => { setSelected(dir.path); setCustom("") }}
            >
              <Icon name={dir.icon} size="small" className="size-4 shrink-0 text-text-weak" />
              <span className="text-[14px] leading-[20px] text-text-strong">{dir.name}</span>
              <span className="ml-auto truncate text-[12px] leading-[18px] text-text-weak">{dir.path}</span>
              {selected === dir.path && <Icon name="check-small" size="small" className="size-4 shrink-0 text-[var(--primary-600)]" />}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.export.pickDir.custom")}</span>
          <input
            type="text"
            value={custom}
            placeholder="~/Documents/我的交付"
            onChange={(e) => { setCustom(e.currentTarget.value); if (e.currentTarget.value) setSelected("") }}
            className="h-9 rounded-[10px] border border-[var(--border-weak-base)] bg-[var(--input-base)] px-3 text-[14px] text-text-strong outline-none transition-colors focus:border-[var(--border-selected)]"
          />
        </label>
        {props.defaultPath && (
          <p className="text-[12px] leading-[18px] text-text-weak">{t("proto.export.pickDir.fromChat", { path: props.defaultPath })}</p>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <BrandButton variant="auxiliary" size="normal" onClick={props.onCancel}>{t("kcode.skillDev.action.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" disabled={!selected && !custom.trim()} onClick={() => props.onPicked({ path: custom.trim() || selected })}>
            {t("proto.export.pickDir.confirm")}
          </BrandButton>
        </div>
      </div>
    </Dialog>
  )
}
