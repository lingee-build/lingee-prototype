import { DropdownMenu, Icon } from "@/ui"
import { cx } from "@/lib/cx"

/** 工具栏右侧的下拉筛选（如状态），不单独占一行 */
export function FilterSelect(props: { value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }>; ariaLabel: string }) {
  const OPTIONS = props.options
  const current = OPTIONS.find((x) => x.value === props.value) ?? OPTIONS[0]
  return (
    <DropdownMenu placement="bottom-end">
      <DropdownMenu.Trigger
        aria-label={props.ariaLabel}
        className={cx(
          "group flex h-8 min-w-[112px] cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-3 text-[13px] transition-colors data-[state=open]:border-[#495DFF]",
          props.value === OPTIONS[0].value ? "border-[var(--border-weak-base)] text-text-base hover:border-[var(--border-base,#c9cdd4)]" : "border-[rgba(73,93,255,0.4)] bg-[rgba(73,93,255,0.04)] text-[#495DFF]",
        )}
        style={{ background: props.value === OPTIONS[0].value ? "color-mix(in srgb, var(--surface-raised-stronger-non-alpha) 64%, transparent)" : undefined }}
      >
        <span className="truncate">{current.label}</span>
        <Icon name="chevron-down" size="small" className="opacity-60 transition-transform group-data-[state=open]:rotate-180" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content style={{ minWidth: 140 }}>
          {OPTIONS.map((o) => (
            <DropdownMenu.Item key={o.value} className="flex items-center gap-2 cursor-pointer" onSelect={() => props.onChange(o.value)}>
              <span className="flex-1">{o.label}</span>
              {props.value === o.value && <Icon name="check-small" size="small" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  )
}
