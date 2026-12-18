import { useRef, useState, type KeyboardEvent } from "react"
import { useT } from "@/i18n"
import { Icon } from "@/ui"
import { AudienceTag, ExampleQuestion, InfoRow } from "./AgentDisplaySection"

/** 标签输入：回车添加，退格删除最后一个，可多个；外观沿用适用人群输入框 */
export function TagsField(props: { value: string[]; onChange: (v: string[]) => void; label?: string }) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState("")
  const commit = () => {
    const text = draft.trim()
    setDraft("")
    if (text && !props.value.includes(text)) props.onChange([...props.value, text])
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === "Enter") { e.preventDefault(); commit() }
    else if (e.key === "Backspace" && !draft && props.value.length) { e.preventDefault(); props.onChange(props.value.slice(0, -1)) }
  }
  return (
    <div data-component="form-input" className="agent-audience-field" data-testid="tags-field">
      <div data-slot="form-input-label-row"><label data-slot="form-input-label">{props.label ?? t("proto.agentConfig.tags")}</label></div>
      <div data-slot="form-input-wrapper" className="agent-tag-input" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus() } }}>
        {props.value.map((tag, i) => <AudienceTag key={`${i}-${tag}`} label={tag} removeLabel={t("proto.agentConfig.removeTag", { name: tag })} onRemove={() => props.onChange(props.value.filter((_, j) => j !== i))} />)}
        <input ref={input} data-slot="form-input-field" value={draft} placeholder={props.value.length ? t("proto.agentConfig.tagsMore") : t("proto.agentConfig.tagsPlaceholder")}
          onChange={(e) => setDraft(e.currentTarget.value)} onKeyDown={onKeyDown} onBlur={commit} />
      </div>
    </div>
  )
}

/** 示例问法：1-3 条 */
export function QuestionsField(props: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useT()
  const list = props.value.length ? props.value : [""]
  const set = (i: number, text: string) => props.onChange(list.map((x, j) => (j === i ? text : x)))
  return (
    <div data-component="form-input" data-testid="questions-field">
      <div data-slot="form-input-label-row">
        <label data-slot="form-input-label">{t("proto.agentConfig.questions")}</label>
        <span className="agent-field-count">{list.length}/3</span>
      </div>
      <div className="flex flex-col gap-2">
        {list.map((q, i) => (
          <div key={i} className="flex items-center gap-2">
            <div data-slot="form-input-wrapper" className="flex-1">
              <input data-slot="form-input-field" value={q} placeholder={t("proto.agentConfig.questionPlaceholder", { index: i + 1 })} onChange={(e) => set(i, e.currentTarget.value)} />
            </div>
            {list.length > 1 && (
              <button type="button" aria-label={t("proto.agentConfig.removeQuestion")} onClick={() => props.onChange(list.filter((_, j) => j !== i))} className="flex size-7 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent hover:bg-[var(--neutral-50)]">
                <Icon name="close-small" size="small" />
              </button>
            )}
          </div>
        ))}
        {list.length < 3 && (
          <button type="button" onClick={() => props.onChange([...list, ""])} className="flex w-fit cursor-pointer items-center gap-1 border-none bg-transparent p-0 text-[13px] text-text-brand">
            <Icon name="plus-small" size="small" />{t("proto.agentConfig.addQuestion")}
          </button>
        )}
      </div>
    </div>
  )
}

/** 只读：标签 */
export function TagsRow(props: { tags: string[] }) {
  const t = useT()
  return (
    <InfoRow label={t("proto.agentConfig.tags")}>
      {props.tags.length ? <span className="agent-audience-tags">{props.tags.map((tag) => <AudienceTag key={tag} label={tag} />)}</span> : <span className="text-text-weak">{t("proto.agentConfig.empty")}</span>}
    </InfoRow>
  )
}

/** 开发智能体只读概览：与业务智能体详情同一套区块（功能描述 / 示例问法） */
export function DevOverview(props: { desc: string; tags: string[]; questions: string[] }) {
  return <DescQuestions desc={props.desc} questions={props.questions} />
}

/** 功能描述 + 示例问法：业务智能体详情的「概览卡片」样式，开发智能体与团队共用 */
export function DescQuestions(props: { desc: string; questions: string[]; onChat?: (q: string) => void }) {
  const t = useT()
  const qs = props.questions.filter((x) => x.trim())
  const empty = <span className="text-text-weak">{t("proto.agentConfig.empty")}</span>
  return (
    <>
      <section className="agent-display-group" data-testid="desc-section">
        <h3 className="agent-config-section-title">{t("proto.agentConfig.functionalDesc")}</h3>
        <div className="agent-config-surface text-[14px] leading-[22px] text-text-strong">{props.desc || empty}</div>
      </section>
      <section className="agent-display-group" data-testid="questions-section">
        <h3 className="agent-config-section-title">{t("proto.agentConfig.questions")}</h3>
        <div className="agent-config-surface text-[14px] leading-[22px] text-text-strong">{qs.length ? <div className="flex flex-col gap-1.5">{qs.map((q) => (
          <span key={q} className="flex items-center gap-1">
            <ExampleQuestion text={q} />
            {props.onChat && <button type="button" aria-label={t("proto.agentConfig.startChat")} title={t("proto.agentConfig.startChat")} data-testid="question-chat" onClick={() => props.onChat!(q)} className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border-none bg-transparent text-[#495DFF] hover:bg-[rgba(73,93,255,0.08)]"><Icon name="chat" size="small" /></button>}
          </span>
        ))}</div> : empty}</div>
      </section>
    </>
  )
}
