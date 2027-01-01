import { useId, useRef, useState } from "react"
import { Button, Dialog, Icon } from "@/ui"
import { foundationReportStyle } from "@/vendor/build-evaluation/foundation-report-style"
import { renderFoundationQualityScale } from "@/vendor/build-evaluation/foundation-quality-scale"

/** 下载报告：一个入口，用复选项区分是否包含附件和产物。 */
export function DownloadReportDialog({ code, zipUnavailable, onDownload, close }: { code: string; zipUnavailable?: string; onDownload: (withFiles: boolean) => void; close: () => void }) {
  const [withFiles, setWithFiles] = useState(false)
  return <Dialog title="下载报告" width="min(440px, 100vw - 32px)" fit className="eval-download-dialog" onClose={close}><div className="eval-download-dialog-body">
    <p className="eval-download-version"><strong>{code}</strong></p>
    <label className="eval-check eval-download-option">
      <input type="checkbox" checked={withFiles} disabled={!!zipUnavailable} onChange={event => setWithFiles(event.target.checked)} />
      包含附件和产物
    </label>
    <p className="eval-download-hint">{zipUnavailable ?? (withFiles ? "打包为 ZIP，包含报告、原始附件和产物。下载前会列出文件清单供你核对。" : "只下载 HTML 报告，可以直接用浏览器打开。")}</p>
    <div className="eval-paired-actions eval-download-footer">
      <button type="button" className="eval-dialog-cancel" onClick={close}>取消</button>
      <Button variant="primary" onClick={() => { close(); onDownload(withFiles) }}>下载</Button>
    </div>
  </div></Dialog>
}

/** 继续评测时原来的模型或连接器不可用：本次不继续，引导发起新评测。 */
export function ContinueUnavailableDialog({ message, onNewRun, close }: { message: string; onNewRun: () => void; close: () => void }) {
  return <Dialog title="无法继续评测" width="min(440px, 100vw - 32px)" fit className="eval-download-dialog" onClose={close}><div className="eval-download-dialog-body">
    <p>{message}</p>
    <p className="eval-download-hint">报告保持未完成，已有结果保留。一份报告只使用一套模型和 SaaS 连接器，换用其他模型或连接器需要运行新的评测。</p>
    <div className="eval-paired-actions eval-download-footer">
      <button type="button" className="eval-dialog-cancel" onClick={close}>关闭</button>
      <Button variant="primary" onClick={() => { close(); onNewRun() }}>运行评测</Button>
    </div>
  </div></Dialog>
}

/** 评分标准：所有报告共用 Foundation M2R1，在报告列表和报告头部集中查看，内容不改。 */
/**
 * 「评分标准」链接：点开右侧抽屉，样式和「占位符写法」一致。
 * 去掉报告附录里的 4.1、4.2 编号，各节默认展开。
 */
export function ScoringStandardLink() {
  const drawer = useRef<HTMLDialogElement>(null)
  const id = useId()
  const scale = renderFoundationQualityScale("zh-CN").replace(/(<summary[^>]*>)4\.[12] /g, "$1").replace(/<details class="rule-section">/g, '<details class="rule-section" open>')
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${foundationReportStyle}body{padding:0 20px 24px}</style></head><body class="embedded report-grade-theme"><main class="main" style="margin:0">${scale}</main></body></html>`
  return <>
    <button type="button" className="eval-link-button eval-report-standard-entry" data-with-icon onClick={() => drawer.current?.showModal()}><Icon name="info" size="small" />评分标准</button>
    <dialog ref={drawer} className="eval-placeholder-guide-drawer eval-scoring-drawer" aria-labelledby={id} onClick={event => { if (event.target === event.currentTarget) drawer.current?.close() }}>
      <div className="eval-placeholder-guide-panel">
        <header><h2 id={id}>评分标准：系统默认</h2><Button variant="ghost" icon="close" aria-label="关闭" onClick={() => drawer.current?.close()} /></header>
        <div className="eval-scoring-drawer-body">
          <p className="eval-muted">所有评测报告都按这套标准评分：八个维度、权重、计分标准和等级评定。下载和归档的报告也附带这份标准。</p>
          <iframe title="评分标准" sandbox="" srcDoc={html} />
        </div>
      </div>
    </dialog>
  </>
}
export function ScoringStandardDialog({ close }: { close: () => void }) {
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${foundationReportStyle}body{padding:16px}</style></head><body class="embedded report-grade-theme"><main class="main" style="margin:0">${renderFoundationQualityScale("zh-CN")}</main></body></html>`
  return <Dialog title="评分标准：系统默认" width="min(880px, 100vw - 32px)" fit className="eval-download-dialog" onClose={close}><div className="eval-download-dialog-body">
    <p className="eval-download-hint">所有评测报告都按这套标准评分：八个维度、权重、计分标准和等级评定。下载和归档的报告仍附带这份标准。</p>
    <iframe title="评分标准" sandbox="" srcDoc={html} style={{ width: "100%", height: "min(70vh, 640px)", border: "1px solid var(--border-weak-base, #ddd)", borderRadius: 8 }} />
  </div></Dialog>
}
