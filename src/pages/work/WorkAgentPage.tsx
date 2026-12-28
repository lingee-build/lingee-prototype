import { useMemo, useState, type ReactNode } from "react"
import { Dialog as Radix } from "radix-ui"
import { useNavigate, useSearchParams } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { ConfirmDialog, Dialog, DropdownMenu, Empty, Icon, Tile, Tooltip, showToast, useDialog, type IconName } from "@/ui"
import { publicUrl } from "@/lib/public-url"
import { agentService } from "@/services"
import { DEV_GRID, DOT_BUTTON, DevPageLayout } from "@/features/dev-page/DevPageLayout"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { useAuth } from "@/stores/auth"
import { ADDED_AGENTS, useEnterpriseWork, useWorkAgents, visibleDeveloped, type DevelopedAgent } from "@/stores/work-agents"
import { useT } from "@/i18n"

type WorkTab = "added" | "developed"
const TAB_KEYS: Array<{ value: WorkTab; labelKey: string }> = [
  { value: "added", labelKey: "proto.settingsUi.workAgent.tab.added" },
  { value: "developed", labelKey: "proto.settingsUi.workAgent.tab.developed" },
]

/** 统一展示模型：「我添加的」与「我开发的」共用卡片与详情 */
interface CardModel {
  id: string
  name: string
  desc: string
  avatar: string
  footer: string
  /** 来源原始名称（数据，如「市场」「企业资源」） */
  source?: string
  skills: Array<{ displayName: string; desc: string }>
  refs: string[]
  developed?: DevelopedAgent
}

/**
 * Work「智能体」页：我添加的（市场、企业资源）/ 我开发的（Build 个人安装）。
 * 页面壳与卡片沿用开发页（DevPageLayout + Tile），不展示安装状态标签。
 * 「我开发的」操作：使用 / 查看详情 / 前往 Build 编辑 / 卸载；不支持修改配置和更新。
 */
export function Component() {
  const t = useT()
  const dialog = useDialog()
  const navigate = useNavigate()
  const editSession = useEditSession()
  const [params, setParams] = useSearchParams()
  const tab: WorkTab = params.get("tab") === "developed" ? "developed" : "added"
  const [query, setQuery] = useState("")
  const account = useAuth((s) => s.account)
  const developed = useWorkAgents((s) => s.developed)
  const uninstall = useWorkAgents((s) => s.uninstall)
  const enterprise = useEnterpriseWork((s) => s.items)
  // Build 源智能体是否还在：决定「前往 Build 编辑」是否可用
  const buildAgents = useQuery({ queryKey: ["agents"], queryFn: agentService.list, staleTime: 0 })
  const sourceExists = (id: string) => (buildAgents.data ?? []).some((x) => x.id === id)

  const cards: CardModel[] = useMemo(() => {
    const list: CardModel[] =
      tab === "added"
        ? [...enterprise, ...ADDED_AGENTS].map((x) => ({ id: x.id, name: x.name, desc: x.desc, avatar: x.avatar, footer: t("proto.settingsUi.workAgent.footer.from", { source: x.source }), source: x.source, skills: x.skills, refs: [] }))
        : visibleDeveloped(developed, account).map((x) => ({
            id: x.key,
            name: x.name,
            desc: x.desc,
            avatar: x.avatar,
            footer: t("proto.settingsUi.workAgent.footer.fromBuild", { time: x.installedAt }),
            skills: x.skills,
            refs: [...x.mcpRefs, ...x.knowledgeRefs],
            developed: x,
          }))
    const keyword = query.trim().toLowerCase()
    return keyword ? list.filter((x) => `${x.name} ${x.desc}`.toLowerCase().includes(keyword)) : list
  }, [tab, developed, enterprise, account, query, t])

  const use = (card: CardModel) => navigate(`/work/agent/chat?id=${encodeURIComponent(card.id)}`)
  const goEdit = (item: DevelopedAgent) =>
    void editSession({
      title: t("proto.settingsUi.workAgent.edit.title", { name: item.name }),
      draft: `/ai-partner-creator 编辑【${item.name}】：`,
      projectId: item.sourceProjectId,
      target: { agent: item.sourceAgentId },
    })
  const askUninstall = (item: DevelopedAgent) =>
    dialog.show(() => (
      <ConfirmDialog
        title={t("proto.settingsUi.workAgent.uninstall.title")}
        description={t("proto.settingsUi.workAgent.uninstall.description", { name: item.name })}
        cancelText={t("common.cancel")}
        confirmText={t("expert.digitalEmployee.uninstall")}
        variant="danger"
        onConfirm={() => {
          uninstall(item.key)
          showToast({ variant: "success", title: t("expert.digitalEmployee.uninstallSuccess") })
        }}
      />
    ))
  const showDetail = (card: CardModel) =>
    dialog.show(() => (
      <AgentDetail
        card={card}
        canEdit={!!card.developed && sourceExists(card.developed.sourceAgentId)}
        onUse={() => use(card)}
        onEdit={card.developed ? () => goEdit(card.developed!) : undefined}
        onUninstall={card.developed ? () => askUninstall(card.developed!) : undefined}
      />
    ))

  return (
    <div className="flex-1 min-h-0 w-full bg-background-page">
      <DevPageLayout
        title={t("proto.settingsUi.workAgent.title")}
        searchWrapperStyle={{ background: "color-mix(in srgb, var(--surface-raised-stronger-non-alpha) 64%, transparent)" }}
        tabs={TAB_KEYS.map((x) => ({ value: x.value, label: t(x.labelKey) }))}
        tab={tab}
        onTabChange={(value) => setParams(value === "developed" ? { tab: "developed" } : {}, { replace: true })}
        searchValue={query}
        onSearchChange={setQuery}
        onRefresh={() => buildAgents.refetch()}
        searchPlaceholder={t("proto.settingsUi.workAgent.searchPlaceholder")}
      >
        {cards.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-2">
            <Empty description={query ? t("proto.settingsUi.workAgent.empty.noMatch") : tab === "developed" ? t("proto.settingsUi.workAgent.empty.developed") : undefined} />
          </div>
        ) : (
          <div className={DEV_GRID}>
            {cards.map((card) => {
              const dev = card.developed
              const editable = !!dev && sourceExists(dev.sourceAgentId)
              return (
                <Tile
                  key={card.id}
                  className="dev-page-tile tile-filled tile-icon-40 group cursor-pointer"
                  onClick={() => showDetail(card)}
                  icon={<img src={publicUrl(card.avatar)} alt="" className="shrink-0 h-[40px] w-[40px]" />}
                  name={card.name}
                  desc={card.desc}
                  footer={<span className="text-12-regular text-text-weak">{card.footer}</span>}
                  action={
                    <CardMenu>
                      <MenuItem icon="chat" label={t("proto.settingsUi.workAgent.menu.use")} onSelect={() => use(card)} />
                      <MenuItem icon="bullet-list" label={t("proto.settingsUi.workAgent.menu.detail")} onSelect={() => showDetail(card)} />
                      {dev && (
                        <MenuItem
                          icon="square-arrow-top-right"
                          label={t("proto.settingsUi.workAgent.menu.editInBuild")}
                          disabled={!editable}
                          tip={editable ? undefined : t("proto.settingsUi.workAgent.detail.sourceDeletedShort")}
                          onSelect={() => goEdit(dev)}
                        />
                      )}
                      {dev && (
                        <DropdownMenu.Item onSelect={() => askUninstall(dev)} className="group/delete flex items-center cursor-pointer gap-1" variant="destructive">
                          <Icon name="trash-16" size="small" className="group-hover/delete:text-[var(--text-on-error-base)]" />
                          <span className="group-hover/delete:text-[var(--text-on-error-base)]">{t("expert.digitalEmployee.uninstall")}</span>
                        </DropdownMenu.Item>
                      )}
                    </CardMenu>
                  }
                />
              )
            })}
          </div>
        )}
      </DevPageLayout>
    </div>
  )
}

/** 卡片右上角「…」菜单：悬停卡片出现，样式与开发页卡片菜单一致 */
function CardMenu(props: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className={
        open
          ? "flex items-center opacity-100"
          : "flex items-center opacity-0 pointer-events-none transition-opacity duration-150 group-hover:opacity-100 group-hover:pointer-events-auto"
      }
      onClick={(e) => e.stopPropagation()}
    >
      <DropdownMenu placement="bottom-start" open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger aria-label="more" className={DOT_BUTTON}>
          <Icon name="dot-grid" size="small" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content style={{ minWidth: 100 }}>{props.children}</DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu>
    </div>
  )
}

function MenuItem(props: { icon: IconName; label: string; onSelect: () => void; disabled?: boolean; tip?: string }) {
  const item = (
    <DropdownMenu.Item disabled={props.disabled} className="flex items-center cursor-pointer gap-1 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50" onSelect={props.onSelect}>
      <Icon name={props.icon} size="small" />
      <span>{props.label}</span>
    </DropdownMenu.Item>
  )
  return props.tip ? (
    <Tooltip value={props.tip} placement="right" gutter={4}>
      <div>{item}</div>
    </Tooltip>
  ) : (
    item
  )
}

/** 查看详情：智能体信息 + 关联技能清单；只读，不支持修改开发配置 */
function AgentDetail(props: { card: CardModel; canEdit: boolean; onUse: () => void; onEdit?: () => void; onUninstall?: () => void }) {
  const t = useT()
  const { close } = useDialog()
  const { card } = props
  const dev = card.developed
  return (
    <Dialog fit customHeader className="w-[520px] !self-center !rounded-[24px] overflow-hidden shadow-[0px_6px_12px_rgba(0,0,0,0.08)]">
      <div className="flex flex-col gap-4 px-5 pt-5 pb-6">
        <div className="flex items-start gap-3">
          <img src={publicUrl(card.avatar)} alt="" className="size-12 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Radix.Title asChild>
              <span className="text-16-medium text-text-strong">{card.name}</span>
            </Radix.Title>
            <Radix.Description asChild>
              <span className="text-13-regular text-text-weak">{card.desc}</span>
            </Radix.Description>
          </div>
          <button type="button" aria-label={t("common.close")} className={DOT_BUTTON} onClick={() => close()}>
            <Icon name="close-small" size="small" />
          </button>
        </div>

        <div className="flex flex-col gap-1 text-13-regular text-text-base">
          <span>{t("proto.settingsUi.workAgent.detail.source", { source: dev ? t("proto.settingsUi.workAgent.detail.sourcePersonalInstall") : card.source ?? "" })}</span>
          {dev && <span>{t("proto.settingsUi.workAgent.detail.installedAt", { time: dev.installedAt })}</span>}
          {dev && !props.canEdit && <span className="text-[var(--warning-700)]">{t("proto.settingsUi.workAgent.detail.sourceDeleted")}</span>}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-14-medium text-text-strong">{t("proto.settingsUi.workAgent.detail.skills", { count: card.skills.length })}</span>
          <ul className="flex flex-col gap-1.5 rounded-[12px] bg-[var(--icon-bg-hover)] px-4 py-3">
            {card.skills.map((s) => (
              <li key={s.displayName} className="flex items-center gap-2 text-13-regular">
                <Icon name="skill-bolt" size="small" className="shrink-0 text-[var(--primary-600)]" />
                <span className="shrink-0 text-text-strong">{s.displayName}</span>
                <span className="truncate text-text-weak">{s.desc}</span>
              </li>
            ))}
          </ul>
        </div>

        {card.refs.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-14-medium text-text-strong">{t("proto.settingsUi.workAgent.detail.refs")}</span>
            <span className="text-13-regular text-text-base">{card.refs.join(t("proto.session.listSeparator"))}</span>
          </div>
        )}

        <div className="mt-2 flex items-center justify-between gap-3">
          <div>
            {props.onUninstall && (
              <button
                type="button"
                className="h-[34px] cursor-pointer rounded-[8px] border-none bg-transparent px-3 text-14-regular text-[#E53535] transition-colors hover:bg-surface-base-hover"
                onClick={() => {
                  close()
                  props.onUninstall!()
                }}
              >
                {t("expert.digitalEmployee.uninstall")}
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            {props.onEdit && (
              <button
                type="button"
                disabled={!props.canEdit}
                title={props.canEdit ? undefined : t("proto.settingsUi.workAgent.detail.sourceDeletedShort")}
                className="h-[34px] cursor-pointer rounded-[8px] border border-[var(--border-weak-base)] bg-transparent px-3 text-14-regular text-text-base transition-colors hover:bg-surface-base-hover disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => {
                  close()
                  props.onEdit!()
                }}
              >
                {t("proto.settingsUi.workAgent.menu.editInBuild")}
              </button>
            )}
            <button
              type="button"
              className="h-[34px] cursor-pointer rounded-[8px] border-none bg-[var(--brand-button-primary-base)] px-4 text-14-regular [color:#fff] transition-opacity hover:opacity-90"
              onClick={() => {
                close()
                props.onUse()
              }}
            >
              {t("proto.settingsUi.workAgent.menu.use")}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
