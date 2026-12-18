import { useId, type ReactNode } from "react"
import { Icon } from "@/ui"
import { useT } from "@/i18n"

export function TurnCard({ number, input, meta, status, actions, open, toggle, children, turnId, handle, reorder }: {
  number: number; input: string; meta: string; status: ReactNode; actions?: ReactNode;
  handle?: ReactNode; reorder?: { index:number; compact:boolean; active:boolean; target:boolean };
  open: boolean; toggle: () => void; children: ReactNode; turnId: string
}) {
  const t = useT()
  const bodyId = useId()
  const expanded = open && !reorder?.compact
  return <section className={`eval-turn-card${reorder ? " eval-editor-turn" : ""}`} data-turn-index={reorder?.index} data-dragged={reorder?.active || undefined} data-drop={reorder?.target || undefined} data-turn-id={turnId}>
    <div className="eval-turn-heading">{handle}
      <button type="button" className="eval-turn-toggle" aria-expanded={expanded} disabled={reorder?.compact} aria-controls={bodyId} aria-label={t(expanded ? "proto.evalUi.turn.collapseAria" : "proto.evalUi.turn.expandAria", { index: number })} onClick={toggle}>
        <span className="eval-turn-chevron" aria-hidden="true"><Icon name="chevron-right-round" size="small" /></span>
        <span className="eval-grow"><span className="eval-turn-name">{t("proto.evalUi.turn.label", { index: number })}</span>{!expanded && <span className="eval-turn-preview">{input.trim().split(/\n/)[0] || t("proto.evalUi.turn.emptyInput")}</span>}{meta && <span className="eval-turn-meta">{meta}</span>}</span>
        {status}
      </button>
      {actions && <div className="eval-actions">{actions}</div>}
    </div>
    <div id={bodyId} className="eval-turn-body" hidden={!expanded}>{children}</div>
  </section>
}
