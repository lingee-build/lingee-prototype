import { useState, type ReactNode } from "react"
import { useT } from "@/i18n"
import { BrandButton, Icon } from "@/ui"
import { cx } from "@/lib/cx"
import { publicUrl } from "@/lib/public-url"
import { pickAvatar } from "@/features/agent-config/form"
import { DynamicSkillIcon } from "@/features/dev-page/DynamicSkillIcon"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { KIND_LABEL, type BundleItem } from "./bundle"

/** 成员行左侧图标：智能体用头像，技能用动态技能图标，组件用立方体。会话确认卡与开发页提交向导共用。 */
export function memberIcon(item: BundleItem, size: number) {
  if (item.kind === "agent") return <img src={publicUrl(item.avatar || pickAvatar(item.id))} alt="" style={{ width: size, height: size }} className="shrink-0" />
  if (item.kind === "skill") return <DynamicSkillIcon name={item.name} size={size} />
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[8px] bg-[rgba(73,93,255,0.08)] text-[#495DFF]" style={{ width: size, height: size }}>
      <Icon name="cube" size="small" className="size-4" />
    </span>
  )
}

/** 成员行类型标签：智能体 / 技能 / 组件。 */
export function MemberKindTag(props: { item: BundleItem }) {
  const t = useT()
  return <span className="shrink-0 rounded-[4px] border border-[#E4E6EC] px-1 text-[10px] leading-4 text-[#80848F]">{t(KIND_LABEL[props.item.kind])}</span>
}

interface Node { item: BundleItem; children: Node[] }

/** 智能体随行成员树（智能体 → 技能 → 业务组件）：会话确认卡与开发页「企业分发」提交向导共用同一套渲染与交互——
 *  树形缩进连线、类型标签、角色状态列、逐节点展开收起、阻断项「去处理」入口，一处维护两边一致。
 *  没有智能体根（技能提交卡只列随行组件）时，按 技能 → 组件 平铺为多棵子树。 */
export function MemberTree(props: {
  items: BundleItem[]
  /** 随标品下载的技能 id：显示「仅智能体可见」范围标签 */
  originSkillIds?: string[]
  /** 点「去处理」跳走后关闭宿主界面（弹窗 close；会话卡不传） */
  onAfterHandle?: () => void
  /** 覆盖右侧状态列文案（如撤回卡的「将一并撤回」语义） */
  statusText?: (item: BundleItem) => string
}) {
  const { items } = props
  const t = useT()
  const editSession = useEditSession()
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const LINE = "#E4E6EC"
  const STEP = 28 // 每层缩进；连线落在上一层图标中心（12px）
  const DOT: Record<string, string> = { submit: "#495DFF", cloud: "#B4B8C2", blocked: "#E5484D" }
  const SHORT: Record<string, string> = { submit: "proto.agentBundle.willSubmit", cloud: "proto.agentBundle.short.published" }
  const blockedText = (item: BundleItem) => item.owner ? t("proto.agentBundle.short.reviewing") : item.fix === "build" ? (item.note === t("proto.agentBundle.note.notTested") ? t("proto.agentBundle.short.notTested") : t("proto.agentBundle.short.notBuilt")) : t("proto.agentBundle.short.deleted")
  const status = (item: BundleItem) => props.statusText ? props.statusText(item) : item.role === "blocked" ? blockedText(item) : item.needsBuild ? t("proto.agentBundle.short.willBuild") : item.builtin ? t("proto.agentExtension.submit.builtin") : t(SHORT[item.role])
  const statusColor = (item: BundleItem) => (item.role === "blocked" ? "#D93036" : item.role === "submit" ? "#495DFF" : "#80848F")

  const rootProjectId = props.items.find((x) => x.kind === "agent")?.projectId ?? ""
  /** 下级在本地不存在：在父级的对话里排查 **/
  const handleMissing = (parentItem: BundleItem, child: BundleItem) => {
    props.onAfterHandle?.()
    const p = t(KIND_LABEL[parentItem.kind])
    const draft = t("proto.agentBundle.handleMissingTitle", { parent: parentItem.name, parentKind: p, childKind: t(KIND_LABEL[child.kind]), child: child.name })
    if (parentItem.kind === "agent") return void editSession({ title: draft, draft: `/ai-partner-creator ${draft}`, projectId: parentItem.projectId ?? rootProjectId, target: { agent: parentItem.id } })
    return void editSession({ title: draft, draft: `/kingdee-skill-creator ${draft}`, projectId: parentItem.projectId ?? rootProjectId, target: { kdskill: parentItem.id } })
  }
  /** 去处理：打开对应资源的对话页，预填处理指令 */
  const handle = (item: BundleItem) => {
    props.onAfterHandle?.()
    const draft = t("proto.agentBundle.handleTestDraft", { name: item.name })
    return void editSession({ title: draft, draft: `/mcp-apps-builder ${draft}`, projectId: item.projectId ?? rootProjectId, target: { mcpapp: item.id } })
  }

  const renderNode = (node: Node, guides: boolean[], isLast: boolean, parent?: BundleItem): ReactNode[] => {
    const { item, children } = node
    const depth = guides.length
    const open = !collapsed[item.key]
    const bad = item.role === "blocked"
    // 下级在本地不存在：「去处理」放在父级上
    const missingChild = children.find((c) => c.item.role === "blocked" && c.item.fix === "remove")?.item
    const row = (
      <div key={item.key} className="relative flex min-h-10 items-center pr-2">
        {/* 引用连线：祖先未结束画竖线；当前层非末项 ├，末项圆角 └ */}
        {guides.map((cont, i) => (
          <span key={i} className="relative shrink-0 self-stretch" style={{ width: STEP }}>
            {i < depth - 1 ? (
              cont && <span className="absolute top-0 bottom-0 w-px" style={{ left: 12, background: LINE }} />
            ) : isLast ? (
              <span className="absolute top-0 h-1/2 rounded-bl-[6px] border-b border-l" style={{ left: 12, width: STEP - 14, borderColor: LINE }} />
            ) : (
              <>
                <span className="absolute top-0 bottom-0 w-px" style={{ left: 12, background: LINE }} />
                <span className="absolute top-1/2 h-px" style={{ left: 12, width: STEP - 14, background: LINE }} />
              </>
            )}
          </span>
        ))}
        {/* 展开时从自身图标下方引出竖线，接到子级 */}
        {children.length > 0 && open && <span className="absolute bottom-0 w-px" style={{ left: depth * STEP + 12, top: "calc(50% + 12px)", background: LINE }} />}
            {memberIcon(item, 24)}
        <span className="ml-2 flex min-w-0 flex-1 flex-col py-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={cx("truncate text-text-strong", depth === 0 ? "text-[14px] font-medium" : "text-[13px]")}>{item.name}</span>
            <MemberKindTag item={item} />
            {item.kind === "skill" && props.originSkillIds?.includes(item.id) && <span className="shrink-0 rounded-[4px] bg-[rgba(73,93,255,0.08)] px-1 text-[10px] leading-4 text-[#495DFF]" data-testid="scope-agent-only">{t("proto.agentExtension.submit.scope")}</span>}
            {children.length > 0 && (
              <button type="button" aria-label={open ? t("proto.agentBundle.collapse") : t("proto.agentBundle.expand")} onClick={() => setCollapsed((c) => ({ ...c, [item.key]: open }))} className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded border-none bg-transparent p-0 hover:bg-[var(--surface-base)]">
                <Icon name="chevron-down" size="small" className="size-3 text-[#A0A4AE] transition-transform" style={{ transform: open ? "rotate(180deg)" : "none" }} />
              </button>
            )}
          </span>
        </span>
        {(bad && item.fix === "build") || missingChild ? (
          <BrandButton variant="auxiliary" size="small" className="mr-3 shrink-0" onClick={() => (missingChild ? handleMissing(item, missingChild) : handle(item))}>{t("proto.agentBundle.handle")}</BrandButton>
        ) : null}
        <span className="flex w-[60px] shrink-0 items-center justify-end gap-1.5 text-[12px]" style={{ color: statusColor(item) }}>
          <span className="size-1.5 rounded-full" style={{ background: DOT[item.role] }} />
          {status(item)}
        </span>
      </div>
    )
    if (!open) return [row]
    return [row, ...children.flatMap((child, i) => renderNode(child, [...guides, i < children.length - 1], i === children.length - 1, item))]
  }

  // 按引用关系排成一棵树：智能体 → 技能 → 业务组件（同一组件只挂在第一个引用它的技能下）
  const agentItem = items.find((x) => x.kind === "agent")
  // 已发布且无更新的不显示；已发布技能下若有要提交的组件，保留技能作为上级
  const skillNodes: Node[] = items.filter((x) => x.kind === "skill").map((skill) => ({
    item: skill,
    children: items.filter((x) => x.kind === "component" && x.usedBy?.[0] === skill.name).map((c) => ({ item: c, children: [] })),
  }))
  // 无智能体根（技能提交卡只列随行组件）：技能平铺为根，挂不上技能的组件（members 里没有技能行）独立成根
  const orphanComponents: Node[] = items
    .filter((x) => x.kind === "component" && !skillNodes.some((s) => s.item.name === x.usedBy?.[0]))
    .map((c) => ({ item: c, children: [] }))
  const roots: Node[] = agentItem
    ? [{ item: agentItem, children: skillNodes }]
    : [...skillNodes, ...orphanComponents]

  return (
    <div className="max-h-[360px] overflow-y-auto rounded-[12px] border border-[var(--border-weak-base)] p-2">
      {roots.map((n, i) => renderNode(n, [], i === roots.length - 1, agentItem))}
    </div>
  )
}
