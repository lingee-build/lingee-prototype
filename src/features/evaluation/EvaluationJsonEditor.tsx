import {editorBaseTheme as appearance} from "@/vendor/build-evaluation/code-editor-theme"
import { useEffect, useRef } from "react"
import { defaultKeymap, history, historyKeymap, indentMore } from "@codemirror/commands"
import { json } from "@codemirror/lang-json"
import { bracketMatching, indentOnInput, foldGutter, foldKeymap } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder, MatchDecorator, Decoration, ViewPlugin } from "@codemirror/view"

// 显式的 JSON token 装饰与编辑器共用 View 实例，避免开发服务中依赖预构建
// 和语言包各自持有不同 Lezer tag 身份时丢失高亮；不改变原文或选择状态。
const tokens = new MatchDecorator({
  regexp: /"(?:[^"\\]|\\.)*"|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b|\b(?:true|false|null)\b|[{}\[\],:]/g,
  decoration: (match, view, pos) => Decoration.mark({class: match[0].startsWith('"')
    ? /^\s*:/.test(view.state.doc.sliceString(pos + match[0].length, pos + match[0].length + 80)) ? 'eval-json-token-property' : 'eval-json-token-string'
    : /^[{}\[\],:]$/.test(match[0]) ? 'eval-json-token-punctuation' : 'eval-json-token-primitive'}),
})
const jsonTokens = ViewPlugin.fromClass(class {
  decorations
  constructor(view: EditorView) { this.decorations = tokens.createDeco(view) }
  update(update: import("@codemirror/view").ViewUpdate) { this.decorations = tokens.updateDeco(update, this.decorations) }
}, {decorations: instance => instance.decorations})


function foldMarker(open: boolean) {
  const marker = document.createElement("span")
  marker.className = "cm-foldMarker"
  marker.setAttribute("aria-hidden", "true")
  marker.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${open ? "M4 6l4 4 4-4" : "M6 4l4 4-4 4"}"/></svg>`
  return marker
}

export function EvaluationJsonEditor({ value, invalid, onChange }: {
  value: string; invalid: boolean; onChange: (value: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const initial = useRef(value)
  const change = useRef(onChange)
  change.current = onChange
  useEffect(() => {
    if (!host.current) return
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({ doc: initial.current, extensions: [
        appearance, jsonTokens, json(), lineNumbers(), foldGutter({ markerDOM: foldMarker }), history(), drawSelection(),
        bracketMatching(), indentOnInput(), highlightActiveLine(), highlightActiveLineGutter(), EditorView.lineWrapping,
        placeholder('{"customer": {"code": "C001"}}'),
        EditorView.contentAttributes.of({
          "aria-labelledby": "evaluation-placeholder-label",
          "aria-describedby": "evaluation-placeholder-hint evaluation-placeholder-diagnostics",
          spellcheck: "false",
        }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, { key: "Mod-]", run: indentMore }]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) change.current(update.state.doc.toString())
        }),
      ] }),
    })
    editor.current = view
    return () => { editor.current = null; view.destroy() }
  }, [])
  useEffect(() => {
    const view = editor.current
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
    }
    view?.contentDOM.setAttribute("aria-invalid", String(invalid))
  }, [value, invalid])
  return <div className="eval-json-editor-content" ref={host} />
}
