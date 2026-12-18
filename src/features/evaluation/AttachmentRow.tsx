import { Icon } from "@/ui"
import { useT } from "@/i18n"
import type { EvalAttachment } from "@/services/evaluation"

export function AttachmentRow({ file, download, remove }: { file: EvalAttachment; download: () => void; remove?: () => void }) {
  const t = useT()
  return <div className="eval-file-row">
    <Icon name="attachment" size="small" />
    <button type="button" className="eval-file-name" title={t("proto.evalUi.attachment.download", { name: file.name })} aria-label={t("proto.evalUi.attachment.download", { name: file.name })} onClick={download}>{file.name}</button>
    <span className="eval-muted eval-file-size">{Math.max(1, Math.ceil(file.size / 1024))} KB</span>
    {remove && <button type="button" className="eval-file-remove" aria-label={t("proto.evalUi.attachment.remove", { name: file.name })} onClick={remove}>{t("proto.evalUi.attachment.removeShort")}</button>}
  </div>
}
