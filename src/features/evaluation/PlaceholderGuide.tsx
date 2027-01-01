import { useId, useRef } from "react"
import { marked } from "marked"
import { Button, Icon } from "@/ui"
import reference from "@/vendor/build-evaluation/evaluation-placeholder-reference.md?raw"

/**
 * 用例详情里的占位符说明：列出本轮用到的占位符分别是什么，并提供完整写法。
 * 运行参数（diyJson）在运行评测弹窗里填写；会话变量在用例里定义和引用；其他占位符发送前自动生成。
 */
const tokens = /\\?\{\{([^{}]+)\}\}/g
const assignment = /^([\p{L}_][\p{L}\p{N}_]*)=(.+)$/u
const known = /^(?:date|now|timestamp|(?:week|month|quarter|year)(?:Start|End)|roundNum|roundStr|roundRange|roundPick|uuid|batchNo|sessionCode|turnIndex)(?:$|[:+-])/

export function placeholderKinds(text: string) {
  const params = new Set<string>(), defines = new Set<string>(), refs = new Set<string>()
  let auto = false
  for (const [raw, body] of text.matchAll(tokens)) {
    if (raw.startsWith("\\") || /\s/.test(body)) continue
    const defined = body.match(assignment)
    if (defined) {
      // 定义会话变量：等号右边是运行参数时写明取哪个参数，否则在发送前自动生成。
      const source = defined[2]
      defines.add(/^diyJson(?:$|[.[])/.test(source) ? `${defined[1]}（取运行参数 ${source.slice(7).replace(/^\./, "") || "diyJson"}）` : `${defined[1]}（发送前自动生成）`)
      continue
    }
    const value = body
    if (value.startsWith("var.")) refs.add(value.slice(4))
    else if (/^diyJson(?:$|[.[])/.test(value)) params.add(value.slice(7).replace(/^\./, "") || "diyJson")
    else if (known.test(value)) auto = true
  }
  return { params: [...params], defines: [...defines], refs: [...refs], auto }
}

const [intro, ...sections] = reference.replace(/^# .*\r?\n+/, "").split(/^## /m)
const chapters = sections.map(section => {
  const newline = section.indexOf("\n")
  return { title: section.slice(0, newline).trim(), body: section.slice(newline + 1).trim() }
})
const markdown = (text: string) => ({ __html: marked.parse(text, { async: false }) as string })

/**
 * 「占位符写法」链接：点开右侧抽屉看完整写法。用例详情和运行弹窗共用。
 * section：打开后直接定位到这一节（按标题开头匹配），例如运行弹窗里定位到「运行参数」。
 */
export function PlaceholderGuideLink({ label = "占位符写法", section, icon = false }: { label?: string; section?: string; icon?: boolean }) {
  const drawer = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const id = useId()
  const open = () => {
    drawer.current?.showModal()
    const target = section ? [...body.current?.querySelectorAll<HTMLElement>("section[data-title]") ?? []].find(node => node.dataset.title?.startsWith(section)) : undefined
    if (!body.current) return
    body.current.scrollTop = 0
    if (target) body.current.scrollTop = target.getBoundingClientRect().top - body.current.getBoundingClientRect().top - 8
  }
  return <>
    <button type="button" className="eval-link-button" data-with-icon={icon || undefined} onClick={open}>{icon && <Icon name="info" size="small" />}{label}</button>
    <dialog ref={drawer} className="eval-placeholder-guide-drawer" aria-labelledby={id} onClick={event => { if (event.target === event.currentTarget) drawer.current?.close() }}>
      <div className="eval-placeholder-guide-panel">
        <header><h2 id={id}>占位符写法</h2><Button variant="ghost" icon="close" aria-label="关闭" onClick={() => drawer.current?.close()} /></header>
        <div ref={body} className="eval-placeholder-guide-body" data-component="markdown">
          <div dangerouslySetInnerHTML={markdown(intro)} />
          {chapters.map(chapter => <section key={chapter.title} data-title={chapter.title}><h3>{chapter.title}</h3><div dangerouslySetInnerHTML={markdown(chapter.body)} /></section>)}
        </div>
      </div>
    </dialog>
  </>
}
/** 会话变量名：定义写作 {{名称=…}}，返回在哪些文本里被定义。 */
function definedNames(text: string) {
  return [...text.matchAll(tokens)].flatMap(([raw, body]) => {
    if (raw.startsWith("\\") || /\s/.test(body)) return []
    const defined = body.match(assignment)
    return defined ? [defined[1]] : []
  })
}
/**
 * 本轮用到的占位符说明，每类一行；没有占位符时不显示。
 * earlier：前面各轮的文本，用来说明引用的会话变量在第几轮定义。
 */
/** 预期结果里除运行参数以外的占位符（日期、随机数、会话变量等），运行评测时会被拦住。 */
export function expectedOnlyTokens(text: string) {
  return [...new Set([...text.matchAll(tokens)].flatMap(([raw, body]) => {
    if (raw.startsWith("\\") || /\s/.test(body) || /^diyJson(?:$|[.[])/.test(body)) return []
    return assignment.test(body) || body.startsWith("var.") || known.test(body) ? [raw] : []
  }))]
}
export function PlaceholderNote({ text, earlier = [], expected = "" }: { text: string; earlier?: string[]; expected?: string }) {
  const kinds = placeholderKinds(text)
  const expectedTokens = expectedOnlyTokens(expected)
  const local = new Set(definedNames(text))
  const where = new Map<string, number>()
  earlier.forEach((round, index) => definedNames(round).forEach(name => { if (!where.has(name)) where.set(name, index + 1) }))
  const found = kinds.refs.filter(name => local.has(name) || where.has(name))
  const missing = kinds.refs.filter(name => !found.includes(name))
  // 按定义所在的轮次分组："将从第 1 轮的定义中取值"。
  const byRound = new Map<string, string[]>()
  for (const name of found) {
    const label = local.has(name) && !where.has(name) ? "本轮前面" : `第 ${where.get(name)} 轮`
    byRound.set(label, [...byRound.get(label) ?? [], name])
  }
  const lines = [
    kinds.params.length ? `本轮含运行参数：${kinds.params.join("、")}，将在运行评测时填写。` : "",
    kinds.defines.length ? `本轮定义会话变量：${kinds.defines.join("、")}，后面的轮次可以引用。` : "",
    found.length ? `本轮含会话变量：${found.join("、")}，将从${[...byRound.keys()].length > 1 ? [...byRound].map(([round, names]) => `${round}（${names.join("、")}）`).join("、") : [...byRound.keys()][0]}的定义中取值。` : "",
    missing.length ? `本轮引用了会话变量 ${missing.join("、")}，但前面的轮次没有定义，运行时这条用例会执行失败。` : "",
    kinds.auto ? "本轮含日期、随机数等占位符，将在发送前自动生成。" : "",
    expectedTokens.length ? `预期结果用了 ${expectedTokens.join("、")}，这里只能用运行参数，否则无法开始评测。请改为文字描述。` : "",
  ].filter(Boolean)
  if (!lines.length) return null
  return <div className="eval-placeholder-note eval-muted">
    {lines.map((line, index) => <div key={index} data-warning={line.includes("执行失败") || line.includes("无法开始评测") || undefined}>{line}{index === lines.length - 1 && <PlaceholderGuideLink />}</div>)}
  </div>
}
