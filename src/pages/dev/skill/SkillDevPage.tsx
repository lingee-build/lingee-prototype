import { currentDisplayName } from "@/stores/auth"
import { pendingBundleOf } from "@/features/agent-bundle-submit/bundle"
import { exportArtifactPackage } from "@/features/artifact-config/package-export"
import { openSkillConfirm } from "@/services/dev-action-trigger"
import { guardArtifactConfig } from "@/features/artifact-config/config-state"
import { guardUpgrade } from "@/features/artifact-upgrade/UpgradeGate"
import { useState } from "react"
import { BrandButton, ConfirmDialog, Empty, Icon, Tooltip, showToast, useDialog } from "@/ui"
import { cx } from "@/lib/cx"
import { useT } from "@/i18n"
import { SkillSubmitPathDialog, isFirstSubmission } from "@/features/skill-publish-scope/SkillPublishScopeDialog"
import type { Skill } from "@/mock/fixtures/dev"
import { consoleScopeService, mcpAppService, skillService } from "@/services"
import { DEV_GRID, DevPageLayout, TOOL_ICON_BUTTON } from "@/features/dev-page/DevPageLayout"
import { useDevList } from "@/features/dev-page/use-dev-list"
import { useDuplicatedCodes } from "@/features/dev-page/duplicated-codes"
import { useEditSession } from "@/features/dev-page/use-edit-session"
import { useStartFixSessions } from "@/features/dev-page/use-fix-sessions"
import { fixItemOf } from "@/features/skill-batch/fix-prompt"
import { useStandardGuard } from "@/features/agent-extension/standard"
import { useStartSession } from "@/features/dev-page/use-start-session"
import { BatchActionBar } from "./BatchActionBar"
import { SkillCard } from "./SkillCard"
import { SkillCardActions, type SkillActionHandlers } from "./SkillCardActions"
import { UploadDialog } from "./UploadDialog"
import { BatchDialog, type BatchDialogProps } from "@/features/skill-batch/BatchDialog"
import { SkillDetailDialog } from "@/features/skill-detail/SkillDetailDialog"
import { InstallPersonalSkillDialog } from "@/features/skill-install/InstallPersonalSkillDialog"
import { ReleaseBackupEntry } from "@/features/release-backup/ReleaseBackupDialog"
import { CloudTestDialog } from "@/features/cloud-test/CloudTestDialog"

// 页签 → 企业通道状态
const TAB_STATUS: Record<string, Skill["enterpriseStatus"]> = {
  unsubmitted: "saved",
  pending: "submitted",
  published: "published",
  rejected: "rejected",
}
const HEADER_ICON = "[&_[data-component=icon]]:!w-[14px] [&_[data-component=icon]]:!h-[14px]"

/** 技能开发页：卡片列表 + 状态页签 + 搜索 + 批量操作 + 卡片菜单 */
export function SkillDevPage() {
  const t = useT()
  const dialog = useDialog()
  const startSession = useStartSession()
  const editSession = useEditSession()
  const startFixSessions = useStartFixSessions()
  const [batchMode, setBatchMode] = useState(false)
  const standardGuard = useStandardGuard()
  const [selected, setSelected] = useState<string[]>([])
  const data = useDevList<Skill>({
    queryKey: "skills",
    fetch: skillService.list,
    matchTab: (skill, tab) => tab === "unsubmitted" ? skill.enterpriseStatus === "saved" || skill.enterpriseStatus === "withdrawn" : skill.enterpriseStatus === TAB_STATUS[tab],
    searchText: (skill) => `${skill.displayName} ${skill.name} ${skill.desc}`,
  })
  // 同名技能（编码不同）的卡片补编码，否则列表里看着像重复数据
  const sameName = useDuplicatedCodes(data.list, (skill) => skill.displayName, (skill) => skill.name)

  const patch = (id: string, change: Partial<Skill>) => {
    data.update((items) => items.map((x) => (x.id === id ? { ...x, ...change } : x)))
    void skillService.patch(id, change)
  }
  /** 打开批量向导。检查 / 企业分发 / 个人自用 / 删除、单个或多个，都走同一个弹窗 */
  const showBatch = (config: Pick<BatchDialogProps, "mode" | "route" | "skills" | "skipSelect">) =>
    dialog.show(
      () => (
        <BatchDialog
          {...config}
          onSubmitted={(skills, route, scopes) => {
            skills.forEach((skill) => {
              patch(skill.id, route === "personal" ? { personalInstalled: true, perChanged: false } : { enterpriseStatus: "submitted", entChanged: false, reason: undefined })
              // 仅开发页单个提交带联提成员；批量提交保持现有逐技能行为。
              if (config.skipSelect && skill.componentRef) void mcpAppService.patch(skill.componentRef, { mcpStatus: "PENDING_REVIEW" })
              // 只有首次发布才把发布范围带给 Console；Build 本地不存
              const scope = scopes?.[skill.name]
              if (route === "enterprise" && scope && isFirstSubmission(skill)) void consoleScopeService.submitFirst(skill.name, scope)
            })
            exitBatch()
          }}
          onDeleted={async (skills) => {
            const ids = skills.map((x) => x.id)
            await skillService.remove(ids)
            data.update((items) => items.filter((x) => !ids.includes(x.id)))
            exitBatch()
          }}
          onGoFix={async (entries) => {
            // 单会话承载全部修复指令并进入（原型简化；产品侧按项目分组的逻辑见 PRD）
            await startFixSessions(entries)
          }}
        />
      ),
      undefined,
      { closeOnOverlayClick: false },
    )
  const openBatch = (config: Pick<BatchDialogProps, "mode" | "route" | "skills" | "skipSelect">) => {
    // 随标品下载的技能只能随所属智能体整包提交
    if (config.mode === "submit" && config.skills.length === 1 && config.skills[0].origin) return void standardGuard.item({ origin: config.skills[0].origin, name: config.skills[0].displayName }, config.route === "personal" ? "install" : "submit")
    if (config.mode === "submit" && standardGuard.batch(config.skills.map((x) => ({ origin: x.origin, name: x.displayName })))) return
    if (config.mode === "submit" && config.skills.some(skill => guardArtifactConfig("skill", skill.id))) return
    const run = () => showBatch(config)
    if (!guardUpgrade(config.skills.map((skill) => skill.id), run)) run()
  }
  // 编辑：建一个会话直接进去，输入框带上「编辑【名称】技能：」，右侧打开技能预览
  // extra：「去修复」时附在后面的修复提示词
  const edit = (skill: Skill, extra = "") => {
    const draft = t("kcode.skillDev.edit.draft", { name: skill.displayName })
    return void editSession({ title: draft.replace(/[:：]\s*$/, ""), draft: `/kingdee-skill-creator ${draft}${extra}`, projectId: skill.projectId, target: { kdskill: skill.id } })
  }

  const rawHandlers: SkillActionHandlers = {
    // 导出：与会话发起同一条链（缺失文件检查 → 选目录 → 同名覆盖确认 → 写文件）
    onExport: (skill) => openSkillConfirm(skill, "export"),
    // 安装：与设置页「+ 个人安装」共用弹窗，只是来源已定（关闭行为与线上一致，不做拦截）
    onInstallPersonal: (skill) => skill.origin ? void standardGuard.item({ origin: skill.origin, name: skill.displayName }, "install") : dialog.show(() => <InstallPersonalSkillDialog source={{ kind: "project", skill }} />),
    onEdit: (skill) => {
      // 已提交 / 已发布的技能，编辑前需要二次确认
      if (skill.enterpriseStatus === "saved" || skill.enterpriseStatus === "rejected" || skill.enterpriseStatus === "withdrawn") return edit(skill)
      dialog.show(() => (
        <ConfirmDialog
          title={t("kcode.skillDev.edit.confirmTitle")}
          description={t(skill.enterpriseStatus === "submitted" ? "kcode.skillDev.edit.confirmContent.submitted" : "kcode.skillDev.edit.confirmContent")}
          cancelText={t("kcode.skillDev.action.cancel")}
          confirmText={t("kcode.skillDev.edit.confirmBtn")}
          onConfirm={() => edit(skill)}
        />
      ))
    },
    onLocalTest: (skill) => startSession(`/${skill.name} `, skill.projectId, { objectId: `skill:${skill.id}`, name: skill.displayName }),
    onCloudTest: (skill) => dialog.show(() => <CloudTestDialog target={{ kind: "skill", skill }} />, undefined, { closeOnOverlayClick: false }),
    onCheck: (skill) => openBatch({ mode: "check", skills: [skill], skipSelect: true }),
    onSubmit: (skill) => {
      if (skill.origin) return void standardGuard.item({ origin: skill.origin, name: skill.displayName }, "submit")
      // 随智能体审核中：原提交人可以单独再次提交，覆盖审核中的这一项；其他人不能
      const bundle = pendingBundleOf(`skill:${skill.name}`)
      if (bundle && bundle.submitter !== currentDisplayName()) return void showToast({ variant: "error", title: t("proto.settingsUi.skillDev.errorInBundleSubmit", { name: skill.displayName, agent: bundle.agentName }) })
      dialog.show(() => <SkillSubmitPathDialog skill={skill} onConfirm={(route) => openBatch({ mode: "submit", route, skills: [skill], skipSelect: true })} />)
    },
    onWithdraw: (skill) => {
      const bundle = pendingBundleOf(`skill:${skill.name}`)
      if (bundle) return void showToast({ variant: "error", title: t("proto.settingsUi.skillDev.errorInBundleWithdraw", { name: skill.displayName, agent: bundle.agentName }) })
      dialog.show(() => (
        <ConfirmDialog
          title={t("kcode.skillPreview.withdraw.confirmTitle")}
          description={t("kcode.skillPreview.withdraw.confirmContent", { name: skill.displayName })}
          cancelText={t("kcode.skillDev.action.cancel")}
          confirmText={t("kcode.skillPreview.withdraw.confirmBtn")}
          onConfirm={() => {
            // 撤回后状态变为「已撤回」，云图标出现（PRD 需求项 3：已撤回是通道级状态）
            patch(skill.id, { enterpriseStatus: "withdrawn", entChanged: false })
            showToast({ variant: "success", description: t("kcode.skillDev.withdraw.success") })
          }}
        />
      ))
    },
    onDelete: (skill) => {
      openBatch({ mode: "delete", skills: [skill] })
    },
  }

  const handlers = Object.fromEntries(Object.entries(rawHandlers).map(([key, action]) => [key, (skill: Skill) => {
    if (["onLocalTest", "onCloudTest", "onSubmit"].includes(key) && guardArtifactConfig("skill", skill.id)) return
    const run = () => action(skill)
    if (!guardUpgrade([skill.id], run)) run()
  }])) as unknown as SkillActionHandlers

  const exitBatch = () => {
    setBatchMode(false)
    setSelected([])
  }
  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))
  const selectedSkills = data.list.filter((x) => selected.includes(x.id))
  const openDetail = (skill: Skill) => {
    // 详情「检查」页签去修复：单规则只带该条；检查不通过时工具栏整单入口带全部失败明细与提示项，同向导的去修复机制
    const open = () =>     dialog.show(() => <SkillDetailDialog skill={skill} onEdit={() => handlers.onEdit(skill)} onSubmit={() => handlers.onSubmit(skill)} onFix={(brief) => void startFixSessions([{ skill, items: [fixItemOf(brief)] }])} onFixAll={(items) => void startFixSessions([{ skill, items }])} />)
    if (!guardUpgrade([skill.id], open)) open()
  }

  return (
    <DevPageLayout
      title={t("kcode.skillDev.pageTitle")}
      searchWrapperStyle={{ background: "color-mix(in srgb, var(--surface-raised-stronger-non-alpha) 64%, transparent)", width: 220 }}
      toolIcons={<>
        <ReleaseBackupEntry type="skill" />
        <Tooltip value={t(batchMode ? "kcode.skillDev.batch.cancelSelect" : "kcode.skillDev.batch.enter")} placement="top" gutter={4}>
          <button
            type="button"
            aria-label={t(batchMode ? "kcode.skillDev.batch.cancelSelect" : "kcode.skillDev.batch.enter")}
            aria-pressed={batchMode}
            className={cx(TOOL_ICON_BUTTON, batchMode && "!border-[var(--primary-600)] [--icon-base:var(--primary-600)]")}
            onClick={() => (batchMode ? exitBatch() : setBatchMode(true))}
          >
            <Icon name={batchMode ? "close" : "grid-16"} size="small" />
          </button>
        </Tooltip>
      </>}
      addBeforeAction={
        <>
          <BrandButton
            variant="secondary"
            size="normal"
            icon="import-24"
            iconSize="xs"
            className={HEADER_ICON}
            onClick={() =>
              dialog.show(() => (
                <UploadDialog
                  onUploaded={(file, projectId) => {
                    const name = file.name.replace(/\.(zip|tar\.gz)$/i, "")
                    startSession(t("kcode.skillDev.upload.detect.prompt", { name }), projectId)
                  }}
                />
              ))
            }
          >
            {t("kcode.skillDev.action.upload")}
          </BrandButton>
          <BrandButton variant="primary" size="normal" icon="plus-fill" iconSize="xs" onClick={() => startSession("/kingdee-skill-creator ")}>{t("kcode.skillDev.action.new")}</BrandButton>
        </>
      }
      tabs={["all", "unsubmitted", "pending", "published", "rejected"].map((value) => ({ value, label: t(`kcode.skillDev.filter.${value}`) }))}
      tab={data.tab}
      onTabChange={(value) => {
        // 切换页签清空当前勾选
        data.setTab(value)
        setSelected([])
      }}
      searchValue={data.query}
      onSearchChange={data.setQuery}
      onRefresh={data.refresh}
      searchPlaceholder={t("kcode.skillDev.search.placeholder")}
      subToolbar={
        batchMode ? (
          <BatchActionBar
            selectedCount={selectedSkills.length}
            totalCount={data.list.length}
            onToggleAll={() => setSelected(selectedSkills.length === data.list.length ? [] : data.list.map((x) => x.id))}
            onCheck={() => openBatch({ mode: "check", skills: selectedSkills })}
            onSubmitEnterprise={() => openBatch({ mode: "submit", route: "enterprise", skills: selectedSkills })}
            onSubmitPersonal={() => openBatch({ mode: "submit", route: "personal", skills: selectedSkills })}
            onDelete={() => openBatch({ mode: "delete", skills: selectedSkills })}
          />
        ) : undefined
      }
    >
      {data.loading ? (
        <div className="text-14-regular text-text-weak py-8 text-center">{t("kcode.skillDev.loading")}</div>
      ) : data.list.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-2">
          <Empty description={t(data.filtered ? "kcode.skillDev.empty.noMatch" : "ui.empty.description")} />
        </div>
      ) : (
        <div className={DEV_GRID}>
          {data.list.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              showCode={sameName.has(skill.name)}
              selected={batchMode && selected.includes(skill.id)}
              // 批量模式下卡片点击是勾选，不打开详情
              onClick={() => (batchMode ? toggle(skill.id) : openDetail(skill))}
              // 云＝该通道快捷提交入口（AC-7：点击云直接进对应通道的检查→确认→上传，不再弹路径选择）
              onContinueSubmit={(route) => {
                openBatch({ mode: "submit", route, skills: [skill], skipSelect: true })
              }}
              action={
                batchMode ? (
                  <button
                    type="button"
                    className={cx(
                      "flex size-4 shrink-0 items-center justify-center rounded-[3.5px] border-[1.33px] cursor-pointer transition-colors",
                      selected.includes(skill.id) ? "border-[#495DFF] bg-[#495DFF]" : "border-[var(--border-weak-base)] bg-[var(--surface-raised-stronger-non-alpha)]",
                    )}
                    onClick={(e) => {
                      e.stopPropagation()
                      toggle(skill.id)
                    }}
                    aria-label={selected.includes(skill.id) ? "deselect" : "select"}
                  >
                    {selected.includes(skill.id) && (
                      <span className="block h-[4.5px] w-2 -translate-y-[0.5px] -rotate-45 border-b-[1.8px] border-l-[1.8px] border-[#fff]" />
                    )}
                  </button>
                ) : (
                  <SkillCardActions skill={skill} handlers={handlers} />
                )
              }
            />
          ))}
        </div>
      )}
    </DevPageLayout>
  )
}
