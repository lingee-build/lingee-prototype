import { useRef, useState } from "react"
import { BrandButton, Dialog, Icon, showToast, useDialog } from "@/ui"
import { useT } from "@/i18n"
import { cx } from "@/lib/cx"
import { agentService } from "@/services"

/**
 * 导入开发智能体 / 开发智能体团队：选择配置根目录或 .zip 文件，每次导入一个资产。
 * 演示：不解析文件内容，按文件名生成一条「未提交」的资产。
 */
export function DevImportDialog(props: { kind: "dev" | "devTeam"; onDone?: () => void }) {
  const t = useT()
  const dialog = useDialog()
  const isTeam = props.kind === "devTeam"
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState<string>()
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const take = (files: FileList | null | undefined, folder?: boolean) => {
    const f = files?.[0]
    if (!f) return
    if (!folder && !f.name.toLowerCase().endsWith(".zip")) return void showToast({ variant: "warning", title: t("proto.devAgentUi.import.onlyZip") })
    setPicked(folder ? (f.webkitRelativePath.split("/")[0] || f.name) : f.name)
  }
  const submit = async () => {
    if (!picked) return
    setBusy(true)
    const name = picked.replace(/\.zip$/i, "")
    await agentService.create({
      name, desc: t(isTeam ? "proto.devAgentUi.import.descTeam" : "proto.devAgentUi.import.descAgent", { file: picked }), purpose: props.kind, role: "",
      ...(props.kind === "devTeam" ? { team: { captain: "", steps: [] } } : { devTools: [] }),
    })
    setBusy(false)
    dialog.close()
    props.onDone?.()
    showToast({ variant: "success", title: t("proto.devAgentUi.import.success"), description: t("proto.devAgentUi.import.successDesc", { name }) })
  }
  return (
    <Dialog title={t(isTeam ? "proto.devAgentUi.import.titleTeam" : "proto.devAgentUi.import.titleAgent")} fit className="w-[640px] !max-w-[92vw] !rounded-[24px] overflow-hidden">
      <div className="flex flex-col gap-5 px-6 pb-6" data-testid="dev-import-dialog">
        <div
          className={cx("group flex h-[180px] flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed transition-colors",
            over ? "border-[var(--primary-500)] bg-[rgba(73,93,255,0.04)]" : "border-[var(--border-weak-base)]")}
          onDragOver={(e) => { e.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files) }}
        >
          <input ref={fileInput} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => { take(e.currentTarget.files); e.currentTarget.value = "" }} />
          <input ref={folderInput} type="file" multiple {...{ webkitdirectory: "" }} className="hidden" onChange={(e) => { take(e.currentTarget.files, true); e.currentTarget.value = "" }} />
          <Icon name="folder-plus-24" size="medium" className="text-text-weak" />
          {picked ? (
            <span className="flex items-center gap-2 text-[14px] text-text-strong">
              {picked}
              <button type="button" aria-label={t("proto.devAgentUi.import.remove")} onClick={() => setPicked(undefined)} className="flex size-6 cursor-pointer items-center justify-center rounded-[6px] border-none bg-transparent hover:bg-[var(--neutral-50)]"><Icon name="close-small" size="small" /></button>
            </span>
          ) : (
            <span className="text-[14px] text-text-strong">
              {t("proto.devAgentUi.import.dropPrefix")}{" "}
              <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-[14px] text-[var(--primary-500)] hover:underline" onClick={() => folderInput.current?.click()}>{t("proto.devAgentUi.import.chooseFolder")}</button>
              {" / "}
              <button type="button" className="cursor-pointer border-none bg-transparent p-0 text-[14px] text-[var(--primary-500)] hover:underline" onClick={() => fileInput.current?.click()}>{t("proto.devAgentUi.import.chooseFile")}</button>
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[16px] font-medium text-text-strong">{t("proto.devAgentUi.import.requirements")}</span>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13px] text-text-weak">
            <li>{t("proto.devAgentUi.import.reqRoot")}</li>
            <li>{t("proto.devAgentUi.import.reqSingle")}</li>
          </ul>
        </div>
        <div className="flex justify-end gap-3">
          <BrandButton variant="auxiliary" size="normal" onClick={dialog.close}>{t("common.cancel")}</BrandButton>
          <BrandButton variant="primary" size="normal" disabled={!picked || busy} onClick={() => void submit()}>{busy ? t("proto.devAgentUi.import.importing") : t("proto.devAgentUi.import.submit")}</BrandButton>
        </div>
      </div>
    </Dialog>
  )
}