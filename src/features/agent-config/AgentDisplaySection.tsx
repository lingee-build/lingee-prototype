import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { useT } from "@/i18n"
import type { AgentDisplayInfo } from "@/mock/fixtures/dev"
import { Icon, IconButton, Input, Tag, Tooltip, showToast } from "@/ui"
import { AUDIENCE_LIMIT, displayInfoErrors, QUESTION_LIMIT, questionLength } from "./display-info"

const key = (name: string) => `proto.agentDisplay.${name}`
const scenarioFields = ["title", "problem", "solution", "question"] as const
type ScenarioField = (typeof scenarioFields)[number]
const bodyFields = ["problem", "solution", "question"] as const
const emptyScenario = { title: "", problem: "", solution: "", question: "" }

/** 只读的「标签 + 内容」行，标签列定宽让各卡片内容起点对齐 */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="agent-info-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}


/** 适用人群标签：详情与编辑共用，填写时看到的就是展示效果 */
export function AudienceTag({ label, removeLabel, onRemove }: { label: string; removeLabel?: string; onRemove?: () => void }) {
  return (
    <Tag type="normal" className="agent-audience-tag" title={label}>
      <span className="min-w-0 truncate">{label}</span>
      {onRemove && (
        <button type="button" aria-label={removeLabel} onClick={onRemove}>
          <Icon name="close-small" size="small" />
        </button>
      )}
    </Tag>
  )
}

/** 示例问法 + 复制，交互与会话里的复制按钮一致 */
export function ExampleQuestion({ text }: { text: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      showToast({ variant: "error", title: t(key("copyFailed")) })
    }
  }
  return (
    <div className="agent-info-question">
      <span>{text}</span>
      <Tooltip value={t(key(copied ? "copied" : "copy"))} placement="top" gutter={4}>
        <IconButton icon={copied ? "check" : "copy"} variant="ghost" iconSize="small" aria-label={t(key("copy"))} onClick={() => void copy()} />
      </Tooltip>
    </div>
  )
}

/** 只读的业务场景列表：只铺序号和标题，点击展开问题、方案和示例问法 */
function ScenarioList({ scenarios, empty }: { scenarios: AgentDisplayInfo["businessScenarios"]; empty: ReactNode }) {
  const t = useT()
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const toggle = (index: number) => setExpanded(prev => {
    const next = new Set(prev)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    return next
  })
  if (!scenarios.length) return <>{empty}</>
  return (
    <div className="agent-scenario-accordion">
      {scenarios.map((scenario, index) => {
        const open = expanded.has(index)
        const label = scenario.title || t(key("scenarioItem"), { index: index + 1 })
        return (
          <div key={index} className="agent-scenario-item" data-open={open || undefined}>
            <button type="button" className="agent-scenario-item-head agent-scenario-item-toggle" aria-expanded={open} onClick={() => toggle(index)}>
              <span className="agent-scenario-index">{index + 1}.</span>
              <span className="agent-scenario-item-title" title={label}>{label}</span>
              <Icon name={open ? "chevron-up" : "chevron-down"} size="small" className="agent-scenario-chevron" />
            </button>
            {open && (
              <div className="agent-scenario-body agent-scenario-form">
                <div><div className="agent-scenario-label">{t(key("problem"))}</div>{scenario.problem ? <p>{scenario.problem}</p> : empty}</div>
                <div><div className="agent-scenario-label">{t(key("solution"))}</div>{scenario.solution ? <p>{scenario.solution}</p> : empty}</div>
                <div><div className="agent-scenario-label">{t(key("scenarioQuestion"))}</div>{scenario.question ? <ExampleQuestion text={scenario.question} /> : empty}</div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * 详情（只读）：概览卡片（描述 / 示例问法）→ 模型策略（middle）→ 业务说明（业务场景、适用人群）。
 * 历史智能体没有这些字段时仍显示字段名，值显示「未填写」，版式不随数据变化。
 */
export function AgentDisplayOverview({ info, description, middle }: { info: AgentDisplayInfo; description: string; middle?: ReactNode }) {
  const t = useT()
  const empty = <span className="text-text-weak">{t(key("empty"))}</span>
  return (
    <div className="agent-display-overview">
      <dl className="agent-config-surface agent-info-list">
        <InfoRow label={t("kcode.agentConfig.basic.desc")}>{description || empty}</InfoRow>
        <InfoRow label={t(key("question"))}>{info.exampleQuestion ? <ExampleQuestion text={info.exampleQuestion} /> : empty}</InfoRow>
      </dl>
      {middle}
      <section className="agent-display-group">
        <h3 className="agent-config-section-title">{t(key("introScenarios"))}</h3>
        <div className="agent-config-surface agent-info-list">
          <InfoRow label={t(key("scenarios"))}><ScenarioList scenarios={info.businessScenarios} empty={empty} /></InfoRow>
          <InfoRow label={t(key("audience"))}>
            {info.targetAudience.length ? (
              <span className="agent-audience-tags">
                {info.targetAudience.map((value, index) => <AudienceTag key={`${index}-${value}`} label={value} />)}
              </span>
            ) : empty}
          </InfoRow>
        </div>
      </section>
    </div>
  )
}

/** 适用人群：外观沿用公共输入框，已填写的人群以标签显示在框内；回车添加，退格删除最后一项 */
function AudienceField({ value, onChange, error }: { value: string[]; onChange: (value: string[]) => void; error?: string }) {
  const t = useT()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState("")
  const [notice, setNotice] = useState("")
  const full = value.length >= AUDIENCE_LIMIT
  const message = notice || error
  const commit = () => {
    const text = draft.trim()
    if (!text) return setDraft("")
    if (value.includes(text)) return setNotice(t(key("audienceExists")))
    if (full) return
    onChange([...value, text])
    setDraft("")
  }
  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index))
    setNotice("")
    requestAnimationFrame(() => input.current?.focus())
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === "Enter") {
      event.preventDefault()
      commit()
    } else if (event.key === "Backspace" && !draft && value.length) {
      event.preventDefault()
      remove(value.length - 1)
    }
  }
  const placeholder = full ? "audienceFull" : value.length ? "audienceMore" : "audiencePlaceholder"

  return (
    <div data-component="form-input" className="agent-audience-field">
      <div data-slot="form-input-label-row">
        <label data-slot="form-input-label" htmlFor={id}>{t(key("audience"))}</label>
        <span className="agent-field-count" aria-hidden="true">{value.length}/{AUDIENCE_LIMIT}</span>
      </div>
      <div data-slot="form-input-wrapper" className="agent-tag-input"
        onMouseDown={(event) => {
          if (event.target !== event.currentTarget) return
          event.preventDefault()
          input.current?.focus()
        }}>
        {value.map((item, index) => (
          <AudienceTag key={`${index}-${item}`} label={item} removeLabel={t(key("removeAudience"), { name: item })} onRemove={() => remove(index)} />
        ))}
        <input ref={input} id={id} data-slot="form-input-field" data-invalid={message ? "" : undefined} aria-invalid={message ? true : undefined}
          value={draft} disabled={full} placeholder={t(key(placeholder))}
          onChange={(event) => { setDraft(event.currentTarget.value); setNotice("") }}
          onKeyDown={onKeyDown} onBlur={commit} />
      </div>
      {message && <div data-slot="form-input-error">{message}</div>}
    </div>
  )
}

/** 带字数的示例问法输入框，字数放在标签行右侧 */
function QuestionInput({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  const t = useT()
  const size = questionLength(value.trim())
  const over = size > QUESTION_LIMIT
  return (
    <div className="agent-counted-field">
      <Input label={t(key("question"))} value={value} error={over ? t(key("questionLimit")) : error}
        placeholder={t(key("questionPlaceholder"))} onChange={onChange} />
      <span className="agent-field-count" data-over={over || undefined} aria-hidden="true">{size}/{QUESTION_LIMIT}</span>
    </div>
  )
}


/** 示例问法：留在「基本资料」卡片，紧跟功能描述 */
export function AgentAudienceFields({ info, onChange, attempt }: { info: AgentDisplayInfo; onChange: (info: AgentDisplayInfo) => void; attempt: number }) {
  const t = useT()
  const errors = displayInfoErrors(info)
  const error = (name: string) => (attempt > 0 && errors[name] ? t(key(errors[name])) : undefined)
  return <QuestionInput value={info.exampleQuestion} error={error("question")} onChange={exampleQuestion => onChange({ ...info, exampleQuestion })} />
}

/**
 * 业务说明：业务场景 + 适用人群。
 * 业务场景只铺出标题，内容默认收起，点击标题展开；新增的场景和保存校验出错的场景自动展开。
 */
export function AgentDisplayEditor({ info, onChange, attempt }: {
  info: AgentDisplayInfo
  onChange: (info: AgentDisplayInfo) => void
  /** 保存尝试次数，大于 0 才显示错误 */
  attempt: number
}) {
  const t = useT()
  const id = useId()
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const errors = displayInfoErrors(info)
  const patch = (value: Partial<AgentDisplayInfo>) => onChange({ ...info, ...value })
  const error = (name: string) => (attempt > 0 && errors[name] ? t(key(errors[name])) : undefined)
  const scenarios = info.businessScenarios
  const fieldError = (index: number, field: ScenarioField) => errors[`scenario-${index}-${field}`]
  const fieldLabel = (field: ScenarioField) => t(key(field === "question" ? "scenarioQuestion" : field))
  const fieldHint = (field: ScenarioField) => t(key(field === "question" ? "scenarioQuestionPlaceholder" : `${field}Placeholder`))
  const scenarioInvalid = (index: number) => attempt > 0 && scenarioFields.some(field => fieldError(index, field))
  const scenariosError = error("scenarios")

  useEffect(() => {
    if (!attempt) return
    const bad = scenarios.map((_, i) => i).filter(i => scenarioFields.some(field => fieldError(i, field)))
    if (bad.length) setExpanded(prev => new Set([...prev, ...bad]))
  }, [attempt])

  const toggle = (index: number) => setExpanded(prev => {
    const next = new Set(prev)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    return next
  })
  const updateScenario = (index: number, field: ScenarioField, value: string) =>
    patch({ businessScenarios: scenarios.map((item, i) => (i === index ? { ...item, [field]: value } : item)) })
  const addScenario = () => {
    const index = scenarios.length
    setExpanded(prev => new Set([...prev, index]))
    patch({ businessScenarios: [...scenarios, { ...emptyScenario }] })
    requestAnimationFrame(() => document.querySelectorAll<HTMLInputElement>(".agent-scenario-title-input")[index]?.focus())
  }
  const removeScenario = (index: number) => {
    patch({ businessScenarios: scenarios.filter((_, i) => i !== index) })
    // 删除后，后面场景的下标前移
    setExpanded(prev => new Set([...prev].filter(i => i !== index).map(i => (i > index ? i - 1 : i))))
  }

  return (
    <section className="agent-display-group">
      <h3 className="agent-config-section-title">{t(key("introScenarios"))}</h3>
      <div className="agent-config-surface agent-config-fields">
        <div data-component="form-input">
          <div data-slot="form-input-label-row">
            <span data-slot="form-input-label">{t(key("scenarios"))}</span>
            <button type="button" className="agent-scenario-add agent-scenario-accordion-add" onClick={addScenario}>
              <Icon name="plus-16" size="small" />{t(key("add"))}
            </button>
          </div>
          <div className="agent-scenario-accordion" data-display-invalid={scenariosError ? "" : undefined}>
            {scenarios.map((scenario, index) => {
              const open = expanded.has(index)
              const placeholder = t(key("scenarioItem"), { index: index + 1 })
              const label = scenario.title.trim() || placeholder
              const titleError = attempt > 0 && fieldError(index, "title") ? t(key(fieldError(index, "title")!)) : undefined
              return (
                <div key={index} className="agent-scenario-item" data-open={open || undefined}>
                  <div className="agent-scenario-item-head" onClick={event => { if (event.target === event.currentTarget) toggle(index) }}>
                    <span className="agent-scenario-index" aria-hidden="true">{index + 1}.</span>
                    {/* 场景名称直接在标题行编辑，前面显示序号，未填写时占位显示「场景名称」 */}
                    <input className="agent-scenario-title-input" value={scenario.title} placeholder={t(key("title"))} aria-label={t(key("title"))}
                      data-invalid={titleError ? "" : undefined} onChange={event => updateScenario(index, "title", event.currentTarget.value)} />
                    {scenarioInvalid(index) && !open && <i className="agent-tab-dot" aria-hidden="true" />}
                    <IconButton icon={open ? "chevron-up" : "chevron-down"} variant="ghost" iconSize="small" aria-expanded={open} aria-controls={`${id}-scenario-${index}`}
                      aria-label={label} onClick={() => toggle(index)} />
                    <IconButton icon="close-small" variant="ghost" aria-label={t(key("removeScenario"), { index: index + 1 })} onClick={() => removeScenario(index)} />
                  </div>
                  {titleError && <div data-slot="form-input-error" className="agent-scenario-title-error">{titleError}</div>}
                  {open && (
                    <div id={`${id}-scenario-${index}`} className="agent-config-fields agent-scenario-form">
                      {bodyFields.map(field => (
                        <Input key={`${index}-${field}`} label={fieldLabel(field)} multiline={field === "problem" || field === "solution"} value={scenario[field] ?? ""}
                          className={field === "problem" || field === "solution" ? "min-h-[56px] max-h-[160px] overflow-y-auto" : undefined}
                          placeholder={fieldHint(field)} error={attempt > 0 && fieldError(index, field) ? t(key(fieldError(index, field)!)) : undefined}
                          onChange={value => updateScenario(index, field, value)} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            {!scenarios.length && <p className="agent-scenario-form agent-display-hint">{t(key("scenarioEmpty"))}</p>}
          </div>
        </div>
        <AudienceField value={info.targetAudience} error={error("audience")} onChange={targetAudience => patch({ targetAudience })} />
      </div>
    </section>
  )
}
