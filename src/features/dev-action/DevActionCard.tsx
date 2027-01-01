import { BrandButton } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { devCardAction } from "@/services/dev-action-trigger"
import { ScopeChecks } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import { submitConfirmKey } from "@/features/mcp-app-detail/status"
import type { McpApp } from "@/mock/fixtures/dev"
import type { DevActionCardData, DevActionCardPart, DevCardState } from "@/mock/types"

/**
 * 会话内确认卡 / 结果卡（PRD《会话方式发起-技能》v0.8 §5、《会话方式发起-业务组件》v0.5 §5）：
 * 渲染程序按票据推入当轮消息的卡 part。技能的检查与业务组件的云端测试直接执行（结果卡）；
 * 其余动作先在卡上确认再执行（确认卡）。业务组件卡（kind=mcpapp）与技能同名动作的形态不同。
 * 卡不持有任何本地状态：勾选、步骤、进度都在 part.data 里（程序侧经 ticket 增量更新），
 * 按钮 / 勾选统一经 devCardAction 按 partId 分发回程序侧——渲染层只分发、不判断。
 */

/** 技能导出包内的条目数（与 createDemoArtifactPackage 打包的内容一致） */
const EXPORT_PACKED = 4

/** 业务组件交付包内的条目数（与 createDemoMcpAppPackage 打包的内容一致） */
const APP_EXPORT_PACKED = 3

export function DevActionCard(props: { part: DevActionCardPart }) {
  const t = useT()
  const { part } = props
  return (
    <div data-component="dev-action-card" className="my-2 flex w-full flex-col gap-3 rounded-[16px] border border-[var(--border-weak-base)] bg-[var(--surface-raised-base,#fff)] p-4 shadow-[0_1px_6px_0_var(--neutral-50)]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[14px] font-semibold leading-[22px] text-text-strong">
          {t(`proto.devCard.title.${part.action}`, { name: part.name })}
          {part.code && <span className="ml-1.5 font-normal text-text-weak">{part.code}</span>}
        </span>
        <StateChip state={part.state} />
      </div>
      {part.state === "pending" ? <PendingBody part={part} /> : part.state === "executing" ? <ExecutingBody part={part} /> : <EndBody part={part} />}
    </div>
  )
}

function StateChip(props: { state: DevCardState }) {
  const t = useT()
  const color =
    props.state === "failed" || props.state === "expired"
      ? "text-[#dc2626]"
      : props.state === "done"
        ? "text-[var(--primary-600)]"
        : props.state === "pending"
          ? "text-text-strong"
          : "text-text-weak"
  return <span className={cx("shrink-0 text-[12px] leading-[18px]", color)}>{t(`proto.devCard.state.${props.state}`)}</span>
}

/* ───────────────────────── 结束态：结论 + 可选「去修复」 ───────────────────────── */

function EndBody(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const send = (kind: string) => devCardAction(props.part.id, kind)
  // 「去修复」只在有明细时出现：检查完成不通过、提交 / 云端测试被上传前校验拦下（结论已带回会话，点了直接转修复会话）
  const goFixable =
    props.part.state !== "cancelled" &&
    (props.part.action === "check" || props.part.action === "submit" || props.part.action === "cloudTest") &&
    (d.fixEntries?.length ?? 0) > 0
  return (
    <>
      {props.part.action === "check" && d.pass !== undefined && (
        <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.check.summary", { pass: d.pass ?? 0, fail: d.fail ?? 0 })}</p>
      )}
      {props.part.action === "check" && (d.reasons?.length ?? 0) > 0 && <Reasons reasons={d.reasons ?? []} />}
      {(props.part.action === "submit" || props.part.action === "cloudTest") && props.part.state === "failed" && (d.reasons?.length ?? 0) > 0 && <Reasons reasons={d.reasons ?? []} />}
      {d.note && <p className="text-[13px] leading-[20px] text-text-weak">{d.note}</p>}
      {goFixable && (
        <div className="flex justify-end gap-3">
          <BrandButton variant="primary" size="normal" onClick={() => send("goFix")}>{t("proto.devCard.goFix")}</BrandButton>
        </div>
      )}
    </>
  )
}

function Reasons(props: { reasons: string[] }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-1 rounded-[10px] border border-[var(--border-weak-base)] bg-[var(--surface-base)] p-2.5">
      <span className="text-[12px] font-medium leading-[18px] text-[#dc2626]">{t("proto.devCard.check.reasons")}</span>
      {props.reasons.map((reason, index) => (
        <span key={index} className="text-[13px] leading-[20px] text-text-base">· {reason}</span>
      ))}
    </div>
  )
}

/* ───────────────────────── 执行中：进度 / 说明 ───────────────────────── */

function ExecutingBody(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const checking = (props.part.action === "check" || (props.part.action === "submit" && d.step === "checking")) && d.progress !== undefined
  return (
    <div className="flex flex-col gap-2.5">
      {d.progress !== undefined && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-base)]">
          <div className="h-full rounded-full bg-[var(--primary-600)] transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, d.progress))}%` }} />
        </div>
      )}
      <p className="text-[13px] leading-[20px] text-text-weak">
        {checking ? t(props.part.action === "check" ? "proto.devCard.check.running" : "proto.devCard.submit.checking") : d.note}
      </p>
    </div>
  )
}

/* ───────────────────────── 待确认：各动作的确认形态 ───────────────────────── */

function PendingBody(props: { part: DevActionCardPart }) {
  // 检查与云端测试没有确认卡（直接执行、结果落卡），pending 态按理不会出现；业务组件卡按 kind 走自己的形态，提交卡按步骤走
  if (props.part.kind === "mcpapp") return <AppConfirmBody part={props.part} />
  if (props.part.kind === "agent") return <AgentConfirmBody part={props.part} />
  return <ConfirmBody part={props.part} data={props.part.data} />
}

/* ───────────────────────── 智能体确认卡：提交（选路径 → 确认内容）、撤回、导出、删除 ───────────────────────── */

/** 一并提交 / 一并撤回的下级成员清单（智能体与技能 / 组件同名动作的差异所在） */
function MembersList(props: { members: NonNullable<DevActionCardData["members"]>; titleKey?: string }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-1 rounded-[10px] border border-[var(--border-weak-base)] bg-[var(--surface-base)] p-2.5">
      <span className="text-[12px] font-medium leading-[18px] text-text-strong">{t(props.titleKey ?? "proto.devCard.agent.submit.membersDesc")}</span>
      {props.members.map((m) => (
        <span key={`${m.kind}:${m.id}`} className="text-[13px] leading-[20px] text-text-base">
          · {t(m.kind === "skill" ? "proto.devCard.agent.member.skill" : "proto.devCard.agent.member.component")} {m.name}
        </span>
      ))}
    </div>
  )
}

/** 路径选项（企业分发 / 个人自用）：企业不可用时置灰并显示原因 */
function RouteOption(props: { title: string; desc: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex flex-col items-start gap-0.5 rounded-[10px] border border-[var(--border-weak-base)] px-3 py-2 text-left hover:border-[var(--primary-500)] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="text-[13px] font-medium leading-[20px] text-text-strong">{props.title}</span>
      <span className="text-[12px] leading-[18px] text-text-weak">{props.desc}</span>
    </button>
  )
}

/** 提交（会话卡两步）：先选路径，再确认内容（含一并提交的下级） */
function AgentSubmitConfirm(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const send = (kind: string, arg?: unknown) => devCardAction(props.part.id, kind, arg)
  if (d.step !== "confirm") {
    return (
      <>
        <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.agent.submit.routeDesc")}</p>
        <div className="flex flex-col gap-2">
          <RouteOption
            title={t("proto.devCard.agent.submit.enterpriseBtn")}
            desc={d.enterpriseDisabled ?? t("proto.devCard.agent.submit.enterpriseDesc")}
            disabled={!!d.enterpriseDisabled}
            onClick={() => send("chooseRoute", "enterprise")}
          />
          <RouteOption
            title={t("proto.devCard.agent.submit.personalBtn")}
            desc={t("proto.devCard.agent.submit.personalDesc")}
            onClick={() => send("chooseRoute", "personal")}
          />
        </div>
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        </div>
      </>
    )
  }
  return (
    <>
      {(d.members?.length ?? 0) > 0 ? <MembersList members={d.members ?? []} /> : (
        <p className="text-[13px] leading-[20px] text-text-weak">{t("proto.devCard.agent.submit.noMembers")}</p>
      )}
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <BrandButton variant="primary" size="normal" onClick={() => send("confirm")}>
          {t(d.route === "personal" ? "proto.devCard.agent.submit.personalBtn" : "proto.devCard.agent.submit.enterpriseBtn")}
        </BrandButton>
      </div>
    </>
  )
}

function AgentConfirmBody(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const send = (kind: string, arg?: unknown) => devCardAction(props.part.id, kind, arg)
  if (props.part.action === "submit") return <AgentSubmitConfirm part={props.part} />
  if (props.part.action === "withdraw") {
    return (
      <>
        <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.agent.withdraw.desc")}</p>
        {(d.members?.length ?? 0) > 0 && <MembersList members={d.members ?? []} titleKey="proto.devCard.agent.withdraw.membersDesc" />}
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" onClick={() => send("confirm")}>{t("kcode.agentConfig.withdraw.confirmBtn")}</BrandButton>
        </div>
      </>
    )
  }
  if (props.part.action === "export") {
    return (
      <>
        <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.agent.export.desc")}</p>
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-[12px] leading-[18px] text-text-weak">{t("proto.devCard.export.dir")}</span>
          <span className="min-w-0 flex-1 truncate rounded-[8px] border border-[var(--border-weak-base)] bg-[var(--input-base)] px-2.5 py-1.5 text-[13px] leading-[20px] text-text-base">
            {d.dir || t("proto.devCard.export.dirPlaceholder")}
          </span>
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("pickDir")}>{t("proto.devCard.export.pickDir")}</BrandButton>
        </div>
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" disabled={!d.dir?.trim()} onClick={() => send("confirm")}>{t("proto.devCard.export.btn")}</BrandButton>
        </div>
      </>
    )
  }
  return (
    <>
      <Warn text={t("kcode.agentDev.delete.content")} />
      <ConfirmCheck checked={!!d.confirmed} label={t("proto.devCard.agent.delete.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <BrandButton variant="primary" size="normal" disabled={!d.confirmed} onClick={() => send("confirm")}>{t("kcode.agentDev.delete.confirm")}</BrandButton>
      </div>
    </>
  )
}

/* ───────────────────────── 业务组件确认卡：提交 / 导出 / 删除（文案与开发页确认框同一组线上 key） ───────────────────────── */

/** 提交（会话卡）：确认（产物未修改时先勾「仍然上传」）后直接上传，校验与结论都收敛在卡上 */
function AppSubmitConfirm(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const send = (kind: string, arg?: unknown) => devCardAction(props.part.id, kind, arg)
  return (
    <>
      <p className="text-[13px] leading-[20px] text-text-base">{t(submitConfirmKey((d.appStatus ?? "") as McpApp["mcpStatus"]))}</p>
      <p className="text-[13px] leading-[20px] text-text-weak">{t("proto.releaseBackup.hint.mcpApp")}</p>
      {d.unchanged && <Warn text={t("kcode.mcpApp.preview.unchanged.description")} />}
      {d.unchanged && <ConfirmCheck checked={!!d.confirmed} label={t("kcode.mcpApp.preview.unchanged.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />}
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <BrandButton variant="primary" size="normal" disabled={!!d.unchanged && !d.confirmed} onClick={() => send("confirm")}>{t("kcode.mcpApp.submit.confirmBtn")}</BrandButton>
      </div>
    </>
  )
}

/** 导出（会话卡）：选目录 + 旧产物 / 同名覆盖勾选 */
function AppExportConfirm(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const send = (kind: string, arg?: unknown) => devCardAction(props.part.id, kind, arg)
  return (
    <>
      <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.app.export.desc", { packed: APP_EXPORT_PACKED })}</p>
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-[12px] leading-[18px] text-text-weak">{t("proto.devCard.export.dir")}</span>
        <span className="min-w-0 flex-1 truncate rounded-[8px] border border-[var(--border-weak-base)] bg-[var(--input-base)] px-2.5 py-1.5 text-[13px] leading-[20px] text-text-base">
          {d.dir || t("proto.devCard.export.dirPlaceholder")}
        </span>
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("pickDir")}>{t("proto.devCard.export.pickDir")}</BrandButton>
      </div>
      {d.dir && d.conflict && <Warn text={t("proto.devCard.app.export.conflict")} />}
      {d.dir && d.conflict && <ConfirmCheck checked={!!d.confirmed} label={t("proto.devCard.app.export.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />}
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <BrandButton
          variant="primary"
          size="normal"
          disabled={!d.dir?.trim() || (!!d.conflict && !d.confirmed)}
          onClick={() => send("confirm")}
        >
          {t(d.conflict ? "proto.devCard.export.overwriteBtn" : "proto.devCard.export.btn")}
        </BrandButton>
      </div>
    </>
  )
}

/** 删除（会话卡）：勾选「我确认删除该业务组件」后才能删除 */
function AppDeleteConfirm(props: { part: DevActionCardPart }) {
  const t = useT()
  const d = props.part.data
  const send = (kind: string, arg?: unknown) => devCardAction(props.part.id, kind, arg)
  return (
    <>
      <Warn text={t("kcode.mcpApp.delete.confirm.uploaded")} />
      <ConfirmCheck checked={!!d.confirmed} label={t("proto.devCard.app.delete.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <BrandButton variant="primary" size="normal" disabled={!d.confirmed} onClick={() => send("confirm")}>{t("kcode.mcpApp.action.delete")}</BrandButton>
      </div>
    </>
  )
}

function AppConfirmBody(props: { part: DevActionCardPart }) {
  if (props.part.action === "submit") return <AppSubmitConfirm part={props.part} />
  if (props.part.action === "export") return <AppExportConfirm part={props.part} />
  return <AppDeleteConfirm part={props.part} />
}

function ConfirmBody(props: { part: DevActionCardPart; data: DevActionCardData }) {
  const { part, data: d } = props
  if (part.action === "submit") return <SubmitBody part={part} data={d} />
  const send = (kind: string, arg?: unknown) => devCardAction(part.id, kind, arg)
  const t = useT()
  return (
    <>
      {part.action === "install" && (
        <>
          <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.install.desc", { name: part.name })}</p>
          {d.conflict && <Warn text={t("proto.devCard.install.conflict", { name: part.name })} />}
          {d.conflict && <ConfirmCheck checked={!!d.confirmed} label={t("proto.devCard.install.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />}
        </>
      )}
      {part.action === "export" && (
        <>
          <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.export.desc", { packed: EXPORT_PACKED })}</p>
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[12px] leading-[18px] text-text-weak">{t("proto.devCard.export.dir")}</span>
            <span className="min-w-0 flex-1 truncate rounded-[8px] border border-[var(--border-weak-base)] bg-[var(--input-base)] px-2.5 py-1.5 text-[13px] leading-[20px] text-text-base">
              {d.dir || t("proto.devCard.export.dirPlaceholder")}
            </span>
            <BrandButton variant="auxiliary" size="normal" onClick={() => send("pickDir")}>{t("proto.devCard.export.pickDir")}</BrandButton>
          </div>
          {d.dir && d.conflict && <Warn text={t("proto.devCard.export.conflict")} />}
          {d.dir && d.conflict && <ConfirmCheck checked={!!d.confirmed} label={t("proto.devCard.export.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />}
        </>
      )}
      {part.action === "withdraw" && (
        <>
          <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.withdraw.desc")}</p>
          {(d.members?.length ?? 0) > 0 && (
            <>
              <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.withdraw.bundleDesc")}</p>
              <MembersList members={d.members ?? []} titleKey="proto.devCard.withdraw.membersDesc" />
            </>
          )}
        </>
      )}
      {part.action === "delete" && (
        <>
          <Warn text={t("proto.devCard.delete.warn")} />
          <ConfirmCheck checked={!!d.confirmed} label={t("proto.devCard.delete.confirm")} onChange={(checked) => send("toggleConfirm", checked)} />
        </>
      )}
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <ConfirmButton part={part} send={send} />
      </div>
    </>
  )
}

/** 确认按钮的文案与可用条件按动作走：冲突 / 未勾选 / 没选目录时不可点 */
function ConfirmButton(props: { part: DevActionCardPart; send: (kind: string) => void }) {
  const t = useT()
  const { part, send } = props
  const d = part.data
  if (part.action === "install")
    return <BrandButton variant="primary" size="normal" disabled={!!d.conflict && !d.confirmed} onClick={() => send("confirm")}>
      {t(d.conflict ? "proto.devCard.install.overwriteBtn" : "proto.devCard.install.btn")}
    </BrandButton>
  if (part.action === "export")
    return <BrandButton variant="primary" size="normal" disabled={!d.dir?.trim() || (!!d.conflict && !d.confirmed)} onClick={() => send("confirm")}>
      {t(d.conflict ? "proto.devCard.export.overwriteBtn" : "proto.devCard.export.btn")}
    </BrandButton>
  if (part.action === "withdraw")
    return <BrandButton variant="primary" size="normal" onClick={() => send("confirm")}>{t("proto.devCard.withdraw.btn")}</BrandButton>
  // 删除：勾选「我确认删除本地工程文件」后才能点
  return <BrandButton variant="primary" size="normal" disabled={!d.confirmed} onClick={() => send("confirm")}>{t("proto.devCard.delete.btn")}</BrandButton>
}

/* ───────────────────────── 提交卡：选路径 → 选范围 → 检查 → 确认 ───────────────────────── */

function SubmitBody(props: { part: DevActionCardPart; data: DevActionCardData }) {
  const t = useT()
  const { part, data: d } = props
  const send = (kind: string, arg?: unknown) => devCardAction(part.id, kind, arg)
  // 确认步（检查通过）：按通道给提示与按钮；有提示项时结论「通过，有提示」，提示项列出、不阻断提交
  if (d.step === "confirm") {
    const route = d.route === "personal" ? "personal" : "enterprise"
    const warns = (d.fixEntries ?? []).filter((e) => e.status === "warn")
    return (
      <>
        <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.check.summary", { pass: d.pass ?? 1, fail: d.fail ?? 0 })}</p>
        {warns.length > 0 && (
          <div className="flex flex-col gap-1 rounded-[10px] border border-[var(--border-weak-base)] bg-[var(--surface-base)] p-2.5">
            <span className="text-[12px] font-medium leading-[18px] text-[#a16207]">{t("proto.devCard.check.warns")}</span>
            {warns.map((w, i) => (
              <span key={i} className="text-[13px] leading-[20px] text-text-base">· {w.reason}</span>
            ))}
          </div>
        )}
        <p className="text-[13px] leading-[20px] text-text-weak">{t(`proto.devCard.submit.confirmHint.${route}`)}</p>
        {(d.members?.length ?? 0) > 0 && <MembersList members={d.members ?? []} titleKey="proto.devCard.submit.membersDesc" />}
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" onClick={() => send("confirm")}>{t(`proto.devCard.submit.btn.${route}`)}</BrandButton>
        </div>
      </>
    )
  }
  // 范围步（企业通道且首次提交）：复用开发页同一组发布范围开关
  if (d.step === "scope") {
    return (
      <>
        <p className="text-[13px] leading-[20px] text-text-base">{t("proto.devCard.submit.scopeTitle")}</p>
        <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--border-weak-base)] p-2.5">
          <ScopeChecks value={{ mall: !!d.scope?.mall, build: !!d.scope?.build }} onChange={(value) => send("scope", value)} />
          <span className="text-[12px] leading-[18px] text-text-weak">{t("proto.devCard.submit.scopeHint")}</span>
        </div>
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
          <BrandButton variant="auxiliary" size="normal" onClick={() => send("back")}>{t("proto.devCard.submit.back")}</BrandButton>
          <BrandButton variant="primary" size="normal" onClick={() => send("startCheck")}>{t("proto.devCard.submit.startCheck")}</BrandButton>
        </div>
      </>
    )
  }
  // 路径步：企业分发 / 个人自用（文案与开发页「选择路径」窗口同一组线上 key）
  return (
    <>
      <p className="text-[13px] leading-[20px] text-text-base">{t("kcode.skillSubmit.pathSelect.title")}</p>
      {(d.members?.length ?? 0) > 0 && <MembersList members={d.members ?? []} titleKey="proto.devCard.submit.membersDesc" />}
      <div className="flex flex-col gap-2">
        {(["enterprise", "personal"] as const).map((route) => (
          <button
            key={route}
            type="button"
            data-selected={d.route === route || undefined}
            className={cx(
              "flex cursor-pointer flex-col gap-0.5 rounded-[12px] border p-3 text-left transition-colors",
              d.route === route
                ? "border-[var(--border-selected)] bg-[color-mix(in_srgb,var(--primary-600)_8%,transparent)]"
                : "border-[var(--border-weak-base)] hover:bg-[var(--surface-base)]",
            )}
            onClick={() => send("route", route)}
          >
            <span className="text-[14px] font-medium leading-[22px] text-text-strong">{t(`kcode.skillSubmit.pathSelect.${route}`)}</span>
            <span className="text-[12px] leading-[18px] text-text-weak">{t(`kcode.skillSubmit.pathSelect.${route}Desc`)}</span>
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-3">
        <BrandButton variant="auxiliary" size="normal" onClick={() => send("cancel")}>{t("kcode.skillDev.action.cancel")}</BrandButton>
        <BrandButton variant="primary" size="normal" disabled={!d.route} onClick={() => send("next")}>{t("proto.devCard.submit.next")}</BrandButton>
      </div>
    </>
  )
}

/* ───────────────────────── 小件 ───────────────────────── */

function Warn(props: { text: string }) {
  return (
    <p className="rounded-[10px] border border-[color-mix(in_srgb,#dc2626_30%,transparent)] bg-[color-mix(in_srgb,#dc2626_5%,transparent)] px-3 py-2 text-[13px] leading-[20px] text-[#dc2626]">
      {props.text}
    </p>
  )
}

function ConfirmCheck(props: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 py-0.5 text-[13px] leading-[20px] text-text-base">
      <input type="checkbox" checked={props.checked} onChange={(event) => props.onChange(event.currentTarget.checked)} className="size-4 shrink-0 accent-[#495DFF]" />
      {props.label}
    </label>
  )
}
