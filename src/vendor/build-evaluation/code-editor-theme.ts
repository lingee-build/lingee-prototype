import { EditorView } from "@codemirror/view"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { tags as t } from "@lezer/highlight"

// 编辑器外观：全部引用项目既有 CSS 变量（--background-* / --text-* / --border-* / --syntax-*），
// 不写死任何颜色，确保与只读查看态（Pierre）及周边 UI 像素级一致，换肤自动跟随。
export const editorBaseTheme = EditorView.theme({
  "&": {
    height: "100%",
    // 背景与默认前景兜底式引用代码配色变量：只在预设作用域（选中代码配色时）有值，
    // 未选配色/预设作用域外的编辑器回落原值
    backgroundColor: "var(--code-block-bg, var(--background-base))",
    color: "var(--code-block-fg, var(--text-base))",
    fontSize: "var(--code-font-size)",
  },
  ".cm-scroller": {
    height: "100%",
    overflow: "auto",
    fontFamily: "var(--font-family-mono)",
    // 行高跟随代码字号：随字号增加，固定保留 11px 行间余量——默认档 13+11=24px
    // （与原固定值逐像素一致），大字号下行间不拥挤。
    lineHeight: "calc(var(--code-font-size) + 11px)",
    fontFeatureSettings: "var(--font-family-mono--font-feature-settings)",
  },
  // 滚动条（纵/横）纯 CSS 绘制，视觉规格与会话区 ScrollView 的 thumb 保持一致：
  // 透明轨道 + 4px 半透明圆角条（hover 加粗到 6px），暗色跟随边框变量。不使用 JS overlay。
  ".cm-scroller::-webkit-scrollbar": {
    width: "8px",
    height: "8px",
  },
  ".cm-scroller::-webkit-scrollbar-track": {
    background: "transparent",
  },
  ".cm-scroller::-webkit-scrollbar-corner": {
    background: "transparent",
  },
  ".cm-scroller::-webkit-scrollbar-thumb": {
    backgroundColor: "rgba(0, 0, 0, 0.12)",
    border: "2px solid transparent",
    backgroundClip: "content-box",
    borderRadius: "9999px",
  },
  ".cm-scroller::-webkit-scrollbar-thumb:hover": {
    border: "1px solid transparent",
  },
  ":root[data-color-scheme='dark'] & .cm-scroller::-webkit-scrollbar-thumb": {
    backgroundColor: "var(--border-weak-base)",
  },
  ":root[data-color-scheme='dark'] & .cm-scroller::-webkit-scrollbar-thumb:hover": {
    backgroundColor: "var(--border-strong-base)",
  },
  ".cm-content": {
    caretColor: "var(--text-strong)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--text-strong)",
  },
  "& .cm-content::selection, & .cm-content *::selection, & .cm-line::selection, & .cm-line *::selection": {
    // Light-mode fallback for low-version Chromium (Electron 25 / Chrome 114) that does not understand light-dark().
    // Uses the same input-selected color the rest of the UI uses; the @supports block below switches to
    // the original light-dark() expression on browsers that support it.
    backgroundColor: "var(--input-selected, #e0eaff) !important",
  },
  ":root[data-color-scheme='dark'] & .cm-content::selection, :root[data-color-scheme='dark'] & .cm-content *::selection, :root[data-color-scheme='dark'] & .cm-line::selection, :root[data-color-scheme='dark'] & .cm-line *::selection": {
    // Dark-mode fallback (same value the original light-dark() resolved to in dark mode).
    backgroundColor: "rgba(96, 96, 96, 0.72) !important",
  },
  "@supports (color: light-dark(red, blue))": {
    "& .cm-content::selection, & .cm-content *::selection, & .cm-line::selection, & .cm-line *::selection": {
      backgroundColor: "light-dark(var(--input-selected), rgba(96, 96, 96, 0.72)) !important",
    },
  },
  ".cm-gutters": {
    backgroundColor: "var(--background-stronger)",
    color: "var(--text-weaker)",
    border: "none",
  },
  ".cm-activeLine": {
    backgroundColor: "rgba(0, 0, 0, 0.04)",
  },
  ":root[data-color-scheme='dark'] & .cm-activeLine": {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "rgba(0, 0, 0, 0.04)",
    color: "var(--text-weak)",
  },
  ":root[data-color-scheme='dark'] & .cm-activeLineGutter": {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 8px 0 12px",
    minWidth: "4ch",
  },
  // 折叠箭头(markdown 标题等):标记本身换成了尺寸可控的 SVG(见 impl-codemirror 的 foldMarkerDOM)。
  // 折叠格靠顶对齐(align-items:flex-start),与行号一致——折叠行若换行,行号在首个可视行,箭头也须留在
  // 首行而非整块垂直中点(否则长标题换行时箭头飘到中间)。SVG 再在 24px 的首行盒内自身居中,即与行号像素级对齐。
  ".cm-foldGutter .cm-gutterElement": {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "center",
    padding: "0 4px",
  },
  ".cm-foldMarker": {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    height: "24px",
    color: "var(--text-weaker)",
    cursor: "pointer",
  },
  ".cm-foldMarker:hover": {
    color: "var(--text-base)",
  },
  ".cm-foldPlaceholder": {
    backgroundColor: "var(--surface-base)",
    border: "1px solid var(--border-base)",
    color: "var(--text-weak)",
  },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "rgb(from var(--text-weak) r g b / 0.20)",
    outline: "1px solid var(--border-hover)",
  },
  ".cm-panels": {
    backgroundColor: "var(--background-stronger)",
    color: "var(--text-base)",
  },
  ".cm-panels > .cm-search": {
    display: "none",
  },
  ".cm-panels.cm-panels-bottom": {
    borderTop: "1px solid var(--border-base)",
  },
  ".cm-panels.cm-panels-top": {
    borderBottom: "1px solid var(--border-base)",
  },
})

export const searchMatchTheme = EditorView.theme({
  // 普通命中：与 Markdown 预览 previewHighlightMatches 的 PREVIEW_FIND_BG 对齐，
  // 用 warning 色 30% 透明度，替代原来几乎不可见的 rgba(0,0,0,0.04)。
  ".cm-searchMatch": {
    backgroundColor: "rgb(from var(--border-warning-base, var(--text-weak)) r g b / 0.3)",
    position: "relative",
  },
  // 当前命中：实色 warning 底 + 白字 + 描边，与 setPreviewCurrentMark 对齐，
  // 让当前定位项在多个命中中一眼可辨。
  ".cm-searchMatch.cm-searchMatch-selected": {
    backgroundColor: "var(--border-warning-base, var(--text-weak))",
    color: "var(--text-on-warning-base, #fff)",
    outline: "2px solid var(--border-warning-base, var(--text-weak))",
    position: "relative",
  },
  ".cm-selectionMatch": {
    backgroundColor: "rgba(0, 0, 0, 0.04)",
    boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.08)",
    position: "relative",
  },
  ":root[data-color-scheme='dark'] & .cm-selectionMatch": {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.08)",
  },
  ".cm-searchMatch .cm-selectionMatch": {
    backgroundColor: "transparent",
    boxShadow: "none",
  },
  ":root[data-color-scheme='dark'] & .cm-searchMatch .cm-selectionMatch": {
    backgroundColor: "transparent",
    boxShadow: "none",
  },
})

// 语法高亮：tag → 现有 --syntax-* 变量，保证查看/编辑同一文件着色一致、无跳变。
const highlightStyle = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "var(--syntax-comment)", fontStyle: "italic" },
  { tag: [t.string, t.special(t.string), t.docString, t.character], color: "var(--syntax-string)" },
  { tag: [t.regexp], color: "var(--syntax-regexp)" },
  {
    tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.moduleKeyword],
    color: "var(--syntax-keyword)",
  },
  { tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom], color: "var(--syntax-primitive)" },
  { tag: [t.operator, t.derefOperator, t.compareOperator, t.logicOperator, t.arithmeticOperator], color: "var(--syntax-operator)" },
  { tag: [t.variableName, t.name, t.labelName], color: "var(--syntax-variable)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--syntax-property)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--syntax-object)" },
  { tag: [t.typeName, t.className, t.namespace, t.tagName], color: "var(--syntax-type)" },
  { tag: [t.constant(t.variableName), t.standard(t.variableName), t.constant(t.name)], color: "var(--syntax-constant)" },
  { tag: [t.punctuation, t.separator, t.bracket, t.brace, t.paren, t.squareBracket, t.angleBracket], color: "var(--syntax-punctuation)" },
  { tag: [t.meta, t.processingInstruction], color: "var(--syntax-comment)" },
  { tag: [t.link, t.url], color: "var(--syntax-property)", textDecoration: "underline" },
  { tag: [t.heading], color: "var(--syntax-keyword)", fontWeight: "bold" },
  { tag: [t.strong], fontWeight: "bold" },
  { tag: [t.emphasis], fontStyle: "italic" },
  { tag: [t.strikethrough], textDecoration: "line-through" },
  { tag: [t.invalid], color: "var(--syntax-warning, var(--text-base))" },
])

export const editorHighlight = syntaxHighlighting(highlightStyle)
