import { useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BrandButton, ConfirmDialog, DropdownMenu, Icon, showToast, Tooltip, useDialog } from "@/ui"
import { useT } from "@/i18n"
import type { Agent } from "@/mock/fixtures/dev"
import { agentService } from "@/services"
import { canWithdraw, useAgentActions } from "@/features/agent-actions/use-agent-actions"
import { testBlockOf, useEnvScenario } from "@/features/env-source/env-scenario"
import { AgentConfigPanel, type AgentConfigHandle } from "@/features/agent-config/AgentConfigPanel"
import { CodeTags, DevStatusTag } from "@/features/dev-agent/parts"
import { useDevAgentActions } from "@/features/dev-agent/actions"
import { TeamConfigView } from "@/features/dev-agent/TeamDialogs"
import { AgentStatusTag } from "@/features/agent-config/AgentStatusTag"

/** 抽屉页签行的图标按钮：与侧栏顶部图标同款（透明底、28px、悬停浅灰、图标色 --icon-fill） */
const DRAWER_TOOL = "session-preview-header-icon p-0 border-none bg-transparent cursor-pointer inline-flex items-center justify-center outline-none text-[var(--icon-fill)] transition-colors"
const Spinner = () => (
  <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 1s linear infinite" }} />
)

/**
 * 智能体配置抽屉：点会话里的智能体卡片、或从开发页点「编辑」时打开，可直接改四个页签的内容。
 * 头部对齐线上 session.tsx 的 AgentConfigContent：名称 + 状态标签、编码；右侧 撤回（审核中才有）/ 保存 / 测试 ▾ / 提交。
 * working：会话里模型还在输出时不允许保存 / 提交，输出结束后自动重新读取（模型可能改了配置）。
 */
export function AgentDrawer(props: { id: string; working: boolean }) {
  const t = useT()
  const dialog = useDialog()
  const client = useQueryClient()
  const panel = useRef<AgentConfigHandle>(null)
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const query = useQuery({ queryKey: ["agent", props.id, props.working], queryFn: () => agentService.get(props.id), staleTime: 0, placeholderData: (prev) => prev })
  const actions = useAgentActions(() => void query.refetch())
  const devActions = useDevAgentActions(() => void query.refetch())
  const agent = query.data
  if (!agent) return null
  // 开发智能体 / 团队：编辑会话里配置只读，只能通过左侧对话修改；标题右侧放「发布」与「…」
  if (agent.purpose === "dev" || agent.purpose === "devTeam") {
    // 页签行右侧的低频工具：刷新 / 打开文件（打开文件在前，刷新在后），只放图标，悬停显示名称
    const devTools = (
      <span className="flex items-center gap-1.5">
        <Tooltip value={t("proto.shell.openFiles")} placement="top" gutter={4}>
          <button type="button" aria-label={t("proto.shell.openFiles")} data-testid="open-local-files" className={DRAWER_TOOL} onClick={() => devActions.openFiles(agent)}>
            <Icon name="folder-16" size="small" />
          </button>
        </Tooltip>
        <Tooltip value={t("session.files.refresh")} placement="top" gutter={4}>
          <button type="button" aria-label={t("session.files.refresh")} className={DRAWER_TOOL} onClick={() => { void query.refetch(); setRefreshKey((v) => v + 1) }}>
            <Icon name="refresh" size="small" />
          </button>
        </Tooltip>
      </span>
    )
    return (
    <div className="agent-config-drawer size-full h-full flex flex-col bg-background-page" data-testid="locked-config">
      <div className="shrink-0 px-5 pt-3 flex items-center gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-2"><span className="text-[16px] leading-6 font-semibold text-text-strong truncate">{agent.name}</span><DevStatusTag id={agent.id} withVersion /></span>
          <CodeTags code={agent.id} tags={agent.tags} />
        </span>
        <span className="ml-auto flex items-center gap-2">
          <BrandButton variant="primary" size="normal" icon="submit-upload" disabled={props.working} onClick={() => void devActions.publish(agent.id)}>{t("proto.shell.submit")}</BrandButton>
        </span>
      </div>
      <div className="relative flex-1 min-h-0 overflow-y-auto p-5">
        {agent.purpose === "devTeam" ? <TeamConfigView key={refreshKey} agent={agent} head={devTools} /> : <AgentConfigPanel key={refreshKey} agent={agent} readonly action={devTools} />}
      </div>
    </div>
  )
  }
  const locked = props.working || saving || !!actions.busy

  const save = async () => {
    setSaving(true)
    const next = await panel.current?.save()
    setSaving(false)
    if (!next) return undefined
    client.setQueryData<Agent[]>(["agents"], agents => agents?.map(item => item.id === next.id ? next : item))
    showToast({ variant: "success", title: t("kcode.agentConfig.saveSuccess") })
    await query.refetch()
    return next
  }
  /** 测试环境门禁（US-2026-043955 功能点 4）：无测试环境 / 无身份 / 凭据过期时本地与云端测试统一拦截 */
  const guardTestEnv = (): boolean => {
    const block = testBlockOf(useEnvScenario.getState())
    if (block) showToast({ variant: "error", title: block })
    return !!block
  }
  /** 测试 / 提交前先把没保存的改动落盘，保证推上去的是界面上看到的内容 */
  const withSaved = async (run: (agent: Agent) => void) => {
    if (guardTestEnv()) return
    const latest = panel.current?.dirty() ? await save() : agent
    if (latest) run(latest)
  }

  const refresh = () => {
    if (locked) return
    const reload = async () => {
      await query.refetch()
      setRefreshKey((value) => value + 1)
    }
    if (!panel.current?.dirty()) return void reload()
    dialog.show(() => (
      <ConfirmDialog
        title={t("kcode.agentConfig.refreshConfirmTitle")}
        description={t("kcode.agentConfig.refreshConfirmDesc")}
        confirmText={t("kcode.agentConfig.refreshConfirmOk")}
        cancelText={t("kcode.agentConfig.refreshConfirmCancel")}
        onConfirm={() => void reload()}
      />
    ))
  }

  return (
    <div className="agent-config-drawer size-full h-full flex flex-col bg-background-page">
      <div className="agent-config-header shrink-0 px-5 pt-2">
        <div className="agent-config-header-identity">
          <div className="agent-config-header-name flex items-center gap-2 min-w-0">
            {/* 标题跟着「基础信息」里的名称输入框实时变 */}
            <span className="text-[16px] leading-6 font-semibold text-text-strong truncate" title={name || agent.name}>
              {name || agent.name}
            </span>
            <AgentStatusTag agent={agent} />
          </div>
          <span className="agent-config-header-code text-[12px] leading-[16px] text-[var(--text-tile-desc)] font-medium truncate" title={agent.id}>
            {agent.id}
          </span>
        </div>
        <div className="agent-config-header-actions">
          {canWithdraw(agent) && (
            <BrandButton variant="secondary" size="normal" icon={actions.busy === "withdraw" ? undefined : "undo"} disabled={locked} onClick={() => actions.withdraw(agent)}>
              {actions.busy === "withdraw" && <Spinner />}
              {t("kcode.agentConfig.withdraw")}
            </BrandButton>
          )}
          <BrandButton variant="secondary" size="normal" icon={saving ? undefined : "save-doc"} disabled={locked} onClick={() => void save()}>
            {saving && <Spinner />}
            {t("kcode.agentConfig.save")}
          </BrandButton>
          <DropdownMenu placement="bottom-end" gutter={4}>
              <DropdownMenu.Trigger className="agent-config-test-action" disabled={locked} data-component="brand-button" data-variant="secondary" data-size="normal">
                {(actions.busy === "test" || actions.busy === "localTest") ? <Spinner /> : <Icon name="test-flask" size="small" />}
                {t("kcode.agentConfig.testDropdown")}
                <Icon name="chevron-down-16" size="small" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content className="test-dropdown-menu">
                  <DropdownMenu.Item className="flex items-center gap-2 cursor-pointer" onSelect={() => void withSaved((x) => void actions.localTest(x))}>
                    <Icon name="monitor" size="small" />
                    <DropdownMenu.ItemLabel>{t("kcode.agentConfig.localTest")}</DropdownMenu.ItemLabel>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className="flex items-center gap-2 cursor-pointer" onSelect={() => void withSaved((x) => actions.cloudTest(x))}>
                    <Icon name="cloud-test" size="small" />
                    <DropdownMenu.ItemLabel>{t("kcode.agentConfig.test")}</DropdownMenu.ItemLabel>
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu>
          <BrandButton
              className="agent-config-submit-action"
              variant="primary"
              size="normal"
              icon={actions.busy === "submit" ? undefined : "submit-upload"}
              disabled={locked || (agent.status !== "saved" && agent.status !== "rejected")}
              onClick={() => void withSaved((x) => actions.submit(x))}
            >
              {actions.busy === "submit" && <Spinner />}
              {t("kcode.agentConfig.submit")}
            </BrandButton>
          <DropdownMenu placement="bottom-end" gutter={4}>
            <DropdownMenu.Trigger className="agent-config-overflow-action h-8 w-8 items-center justify-center rounded-lg text-text-strong hover:bg-surface-base-hover" disabled={locked} aria-label={t("proto.agentConfig.moreActions")}>
              <span aria-hidden="true">•••</span>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="test-dropdown-menu">
                <DropdownMenu.Item disabled={locked} onSelect={() => void withSaved((x) => void actions.localTest(x))}>
                  <Icon name="monitor" size="small" />
                  <DropdownMenu.ItemLabel>{t("kcode.agentConfig.localTest")}</DropdownMenu.ItemLabel>
                </DropdownMenu.Item>
                <DropdownMenu.Item disabled={locked} onSelect={() => void withSaved((x) => actions.cloudTest(x))}>
                  <Icon name="cloud-test" size="small" />
                  <DropdownMenu.ItemLabel>{t("kcode.agentConfig.test")}</DropdownMenu.ItemLabel>
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item disabled={locked || (agent.status !== "saved" && agent.status !== "rejected")} onSelect={() => void withSaved((x) => actions.submit(x))}>
                  <Icon name="submit-upload" size="small" />
                  <DropdownMenu.ItemLabel>{t("kcode.agentConfig.submit")}</DropdownMenu.ItemLabel>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu>
        </div>
      </div>
      <div className="relative flex-1 min-h-0 h-full p-5">
        <AgentConfigPanel
          key={refreshKey}
          ref={panel}
          agent={agent}
          onNameChange={setName}
          onRefresh={refresh}
        />
      </div>
    </div>
  )
}
