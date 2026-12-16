import { useState } from "react"
import { BrandButton, ConfirmDialog, Dialog, DropdownMenu, Icon, showToast, Switch, Tag, useDialog } from "@/ui"
import type { Agent, DevAgentDep } from "@/mock/fixtures/dev"
import { agentService } from "@/services"
import { LOG_STATE_LABEL, recordStatus, SCOPE_LABEL, useDevAgents, type PublishLog, type PublishRecord } from "@/stores/dev-agents"
import { DEV_TOOLS, spaceName } from "./catalog"
import { useDevAgentActions } from "./actions"
import { fmtTime, RecordStatusTag } from "./parts"

const Section = (props: { title: string; extra?: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex flex-col gap-2 rounded-[16px] border border-[var(--border-weak-base)] p-4">
    <div className="flex items-center justify-between">
      <span className="text-[14px] font-medium text-text-strong">{props.title}</span>
      {props.extra}
    </div>
    {props.children}
  </div>
)

/** 「开发能力」页签：Build 原生开发工具、依赖、开发上下文与调试入口。修改直接保存为草稿 */
export function DevCapabilityTab(props: { agent: Agent }) {
  const actions = useDevAgentActions()
  const [tools, setTools] = useState(props.agent.devTools ?? [])
  const [deps, setDeps] = useState<DevAgentDep[]>(props.agent.devDeps ?? [])
  const save = (patch: Partial<Agent>) => void agentService.patch(props.agent.id, patch).then(actions.changed)
  const toggle = (id: string, on: boolean) => {
    const next = on ? [...tools, id] : tools.filter((x) => x !== id)
    setTools(next)
    save({ devTools: next })
  }
  const setDep = (next: DevAgentDep[], msg: string) => {
    setDeps(next)
    save({ devDeps: next })
    showToast({ variant: "success", title: msg })
  }
  const groups = [...new Set(DEV_TOOLS.map((x) => x.group))]
  return (
    <div className="flex flex-col gap-3 pb-5" data-testid="dev-capability-tab">
      <Section title="Build 原生开发工具" extra={<BrandButton variant="secondary" size="small" onClick={() => void actions.debug(props.agent.id)}>调试</BrandButton>}>
        <span className="text-[12px] text-text-weak">启用不代表获得全部权限：运行时按使用者身份、所在空间权限与环境安全策略校验。</span>
        {groups.map((g) => (
          <div key={g} className="flex flex-col gap-1">
            <span className="text-[12px] text-text-weak">{g}</span>
            {DEV_TOOLS.filter((x) => x.group === g).map((tool) => (
              <div key={tool.id} className="flex items-center gap-3 rounded-[10px] bg-[var(--neutral-50)] px-3 py-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13px] text-text-strong">{tool.name}</span>
                  <span className="text-[12px] text-text-weak truncate">{tool.desc}</span>
                </div>
                <Switch checked={tools.includes(tool.id)} onChange={(on) => toggle(tool.id, on)} hideLabel>{tool.name}</Switch>
              </div>
            ))}
          </div>
        ))}
      </Section>
      <Section title="依赖的技能与连接器">
        {!deps.length && <span className="text-[12px] text-text-weak">暂无依赖</span>}
        {deps.map((d) => (
          <div key={d.name} className="flex items-center gap-2 rounded-[10px] bg-[var(--neutral-50)] px-3 py-2 text-[13px]">
            <Icon name={d.issue ? "warning-circle" : "circle-check-16"} size="small" />
            <span className="text-text-weak">{d.kind}</span>
            <span className="text-text-strong">{d.name}</span>
            {d.issue && <span className="text-[12px] text-[var(--red-600,#d93026)]">{d.issue}</span>}
            <span className="ml-auto flex gap-2">
              {d.issue && <BrandButton variant="secondary" size="small" onClick={() => setDep(deps.map((x) => (x.name === d.name ? { ...x, issue: undefined } : x)), `已模拟发布${d.kind}「${d.name}」`)}>去发布依赖</BrandButton>}
              <BrandButton variant="text" size="small" onClick={() => setDep(deps.filter((x) => x.name !== d.name), `已移除依赖「${d.name}」`)}>移除</BrandButton>
            </span>
          </div>
        ))}
      </Section>
      <Section title="开发上下文">
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[12px] leading-[18px] text-text-base">
          <li>当前开发空间（个人空间或所在空间）及其开发规范</li>
          <li>当前项目 / 工作目录（如有）；创建时无需绑定固定项目</li>
          <li>使用者有权访问的开发资产：技能、连接器、知识</li>
        </ul>
      </Section>
    </div>
  )
}

/** 「发布管理」页签：各范围的生效版本、待审版本、审核状态与操作 */
export function DevPublishTab(props: { agent: Agent }) {
  const dialog = useDialog()
  const actions = useDevAgentActions()
  const store = useDevAgents()
  const records = store.records.filter((r) => r.agentId === props.agent.id)
  const versions = store.versions[props.agent.id] ?? []
  const latest = versions[versions.length - 1]
  const dirty = !latest || latest.rev !== (store.draftRev[props.agent.id] ?? 0)
  const revoke = (r: PublishRecord) =>
    dialog.show(() => (
      <ConfirmDialog
        variant="danger"
        title={`取消${SCOPE_LABEL[r.scope]}？`}
        description="取消后该范围不能再开启新会话，其他范围的发布不受影响，源智能体不会被删除。"
        confirmText="取消发布"
        cancelText="保留"
        onConfirm={() => { store.revoke(r.id); showToast({ variant: "success", title: "已取消发布" }) }}
      />
    ))
  return (
    <div className="flex flex-col gap-3 pb-5" data-testid="dev-publish-tab">
      <div className="flex items-center justify-between rounded-[12px] bg-[var(--neutral-50)] px-3 py-2 text-[12px]">
        <span className="text-text-base">
          最新版本：{latest ? `v${latest.version}` : "未发布"} · 草稿{dirty ? (latest ? "有未发布的修改" : "未发布") : "与最新版本一致"}
        </span>
        <span className="flex gap-2">
          <BrandButton variant="text" size="small" onClick={() => { store.bumpDraft(props.agent.id); showToast({ variant: "success", title: "已模拟修改草稿", description: "已发布版本不受影响" }) }}>模拟修改草稿</BrandButton>
          <BrandButton variant="primary" size="small" onClick={() => void actions.publish(props.agent.id)}>发布</BrandButton>
        </span>
      </div>
      {!records.length ? (
        <div className="rounded-[12px] border border-dashed border-[var(--border-weak-base)] p-6 text-center text-[13px] text-text-weak">尚未发布到任何范围</div>
      ) : (
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-[12px] text-text-weak">
              {["使用范围", "目标空间", "生效版本", "待审版本", "状态", "操作"].map((h) => <th key={h} className="border-b border-[var(--border-weak-base)] py-2 font-normal">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {records.map((r) => {
              const st = recordStatus(r)
              return (
                <tr key={r.id} className="align-top">
                  <td className="border-b border-[var(--border-weak-base)] py-2">{SCOPE_LABEL[r.scope]}</td>
                  <td className="border-b border-[var(--border-weak-base)] py-2">{r.scope === "team" ? spaceName(r.spaceId) : r.scope === "tenant" ? (r.visibility && r.visibility !== "all" ? `可见：${spaceName(r.visibility)}` : "当前租户") : "本人"}</td>
                  <td className="border-b border-[var(--border-weak-base)] py-2">{r.activeVersion && !r.revoked ? `v${r.activeVersion}` : "—"}</td>
                  <td className="border-b border-[var(--border-weak-base)] py-2">{r.pending ? `v${r.pending.version}` : "—"}</td>
                  <td className="border-b border-[var(--border-weak-base)] py-2">
                    <RecordStatusTag record={r} />
                    {st === "rejected" && <div className="mt-1 max-w-[200px] text-[12px] text-[var(--red-600,#d93026)]">驳回原因：{r.pending?.reason}</div>}
                    <div className="mt-1 text-[11px] text-text-weak">{fmtTime(r.updatedAt)}</div>
                  </td>
                  <td className="border-b border-[var(--border-weak-base)] py-2">
                    <div className="flex flex-wrap gap-1">
                      {st === "pending" && <BrandButton variant="text" size="small" onClick={() => { store.withdraw(r.id); showToast({ variant: "success", title: "已撤回申请" }) }}>撤回申请</BrandButton>}
                      {st === "rejected" && <BrandButton variant="text" size="small" onClick={() => void actions.publish(props.agent.id, r.scope, r.spaceId)}>重新提交</BrandButton>}
                      {st === "active" && <BrandButton variant="text" size="small" onClick={() => void actions.publish(props.agent.id, r.scope, r.spaceId)}>发布更新</BrandButton>}
                      {st === "revoked" && <BrandButton variant="text" size="small" onClick={() => void actions.publish(props.agent.id, r.scope, r.spaceId)}>重新发布</BrandButton>}
                      {r.activeVersion && !r.revoked && st !== "pending" && <BrandButton variant="text" size="small" onClick={() => revoke(r)}>取消发布</BrandButton>}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** 开发智能体 / 团队的操作菜单：编辑 / 评测 / 提交 / 导出 / 卸载（exclude 去掉页面上已单独放置的操作） */
export function DevOpsMenu(props: { agent: Agent; exclude?: Array<"edit" | "eval" | "submit" | "export" | "uninstall">; onChanged?: () => void; disabled?: boolean }) {
  const actions = useDevAgentActions(props.onChanged)
  const { agent } = props
  const has = (k: "edit" | "eval" | "submit" | "export" | "uninstall") => !props.exclude?.includes(k)
  return (
    <DropdownMenu placement="bottom-end" gutter={4}>
      <DropdownMenu.Trigger aria-label="更多" disabled={props.disabled} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-none bg-transparent text-text-strong hover:bg-surface-base-hover">
        <span aria-hidden="true">•••</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="skill-card-actions-menu" style={{ minWidth: 100 }}>
          {has("edit") && <DropdownMenu.Item className="flex items-center gap-1 cursor-pointer" onSelect={() => actions.edit(agent)}><Icon name="edit-doc-16" size="small" />编辑</DropdownMenu.Item>}
          {has("eval") && <DropdownMenu.Item className="flex items-center gap-1 cursor-pointer" onSelect={() => actions.evaluate(agent)}><Icon name="checklist" size="small" />评测</DropdownMenu.Item>}
          {has("submit") && <DropdownMenu.Item className="flex items-center gap-1 cursor-pointer" onSelect={() => void actions.publish(agent.id)}><Icon name="submit-upload" size="small" />提交</DropdownMenu.Item>}
          <DropdownMenu.Item className="flex items-center gap-1 cursor-pointer" onSelect={() => actions.records(agent)}><Icon name="git-history" size="small" />发布记录</DropdownMenu.Item>
          {has("export") && <DropdownMenu.Item className="flex items-center gap-1 cursor-pointer" onSelect={() => actions.exportPkg(agent)}><Icon name="export" size="small" />导出</DropdownMenu.Item>}
          {has("uninstall") && <DropdownMenu.Item variant="destructive" className="flex items-center gap-1 cursor-pointer" onSelect={() => actions.uninstall(agent)}><Icon name="trash-16" size="small" />卸载</DropdownMenu.Item>}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  )
}

const NO_LOGS: PublishLog[] = []
const LOG_TYPE = { published: "success", reviewing: "warning", rejected: "error", withdrawn: "disable", removed: "disable" } as const
/** 发布记录：哪个版本发布到了哪个空间 / 租户，审核结果及驳回原因 */
export function PublishRecordsDialog(props: { agent: Agent }) {
  const all = useDevAgents((s) => s.logs) ?? NO_LOGS
  const logs = all.filter((l) => l.agentId === props.agent.id)
  const where = (l: PublishLog) => (l.scope === "tenant" ? "租户内共享" : l.spaceId ? `空间：${spaceName(l.spaceId)}` : "空间共享")
  const td = "border-b border-[var(--border-weak-base)] px-2 py-2.5"
  return (
    <Dialog title={`发布记录 · ${props.agent.name}`} fit className="w-[760px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
      <div className="max-h-[66vh] overflow-y-auto px-5 pb-5" data-testid="publish-records">
        {!logs.length ? <div className="py-12 text-center text-[13px] text-text-weak">暂无发布记录</div> : (
          <table className="w-full border-collapse text-[13px]">
            <thead><tr className="text-left text-[12px] text-text-weak">{["版本", "发布位置", "发布人", "时间", "状态", "驳回原因"].map((h) => <th key={h} className="border-b border-[var(--border-weak-base)] px-2 py-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className={`${td} font-medium text-text-strong`}>v{l.version}</td>
                  <td className={td}>{where(l)}</td>
                  <td className={td}>{l.by}</td>
                  <td className={`${td} text-text-weak`}>{fmtTime(l.at)}</td>
                  <td className={td}><Tag type={LOG_TYPE[l.state]}>{l.scope === "team" && l.state === "published" ? "已加入" : LOG_STATE_LABEL[l.state]}</Tag></td>
                  <td className={`${td} max-w-[200px] text-[12px] text-[var(--red-600,#d93026)]`}>{l.reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Dialog>
  )
}
