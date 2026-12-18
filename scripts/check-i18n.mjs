#!/usr/bin/env node
/**
 * 多语言一致性检查。
 *
 *   bun run check:i18n          # 硬校验：中英 key 对齐、源码引用的 key 必须存在
 *   bun run check:i18n --scan   # 额外列出 UI 层仍写死的中文（人工复核）
 *
 * 约定见 src/i18n/dict/proto/README.md：
 * - 线上同步字典：src/i18n/dict/{app,ui}/{zh,en}.ts，key 与线上一致
 * - 原型新增字典：src/i18n/dict/proto/*.ts，中英成对，key 以 proto. 开头
 * - 原型补充文案：src/i18n/local.ts、src/i18n/evaluation.ts
 */
import fs from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "..")
const SRC = path.join(ROOT, "src")

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8")
}

/** 提取对象字面量里的 `"key": "value"`，跳过注释与嵌套 */
function objectKeys(text) {
  const keys = new Set()
  for (const m of text.matchAll(/^\s*"([^"]+)"\s*:/gm)) keys.add(m[1])
  return keys
}

function exportedBlock(text, name) {
  const start = text.indexOf(`export const ${name}`)
  if (start < 0) return null
  const brace = text.indexOf("{", start)
  // 一个文件通常导出 zh 与 en 两个对象：截到下一个 export 之前，否则会把对方的内容算进来
  const next = text.indexOf("export const ", brace)
  const end = next < 0 ? text.lastIndexOf("}") : text.lastIndexOf("}", next)
  return text.slice(brace + 1, end < brace ? text.length : end)
}

function collectPair(file, zhExport, enExport) {
  const text = read(file)
  const zhText = exportedBlock(text, zhExport)
  const enText = exportedBlock(text, enExport)
  if (zhText === null || enText === null) {
    fail(`${file} 缺少 ${zhExport} / ${enExport} 导出`)
    return { zh: new Set(), en: new Set() }
  }
  return { zh: objectKeys(zhText), en: objectKeys(enText) }
}

function protoPairs() {
  const dir = path.join(SRC, "i18n/dict/proto")
  const result = { zh: new Set(), en: new Set(), owner: new Map() }
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "index.ts")) {
    const text = fs.readFileSync(path.join(dir, file), "utf8")
    const zhText = exportedBlock(text, "zh")
    const enText = exportedBlock(text, "en")
    if (zhText === null || enText === null) {
      fail(`src/i18n/dict/proto/${file} 需要同时导出 zh 与 en`)
      continue
    }
    for (const key of objectKeys(zhText)) add(result, "zh", key, `proto/${file}`)
    for (const key of objectKeys(enText)) add(result, "en", key, `proto/${file}`)
  }
  return result
}

const duplicates = []

function add(result, locale, key, file) {
  if (result[locale].has(key)) duplicates.push(`${locale}:${key}（${file} 与 ${result.owner.get(`${locale}:${key}`) ?? "?"}）`)
  else result.owner.set(`${locale}:${key}`, file)
  result[locale].add(key)
}

function fail(message) {
  console.error(`✖ ${message}`)
  process.exitCode = 1
}

const app = collectPair("src/i18n/dict/app/zh.ts", "dict", "dict")
const appEn = collectPair("src/i18n/dict/app/en.ts", "dict", "dict")
const ui = collectPair("src/i18n/dict/ui/zh.ts", "dict", "dict")
const uiEn = collectPair("src/i18n/dict/ui/en.ts", "dict", "dict")
const local = collectPair("src/i18n/local.ts", "localZh", "localEn")
const evaluation = collectPair("src/i18n/evaluation.ts", "evaluationZh", "evaluationEn")
const proto = protoPairs()

const zh = new Set([...app.zh, ...ui.zh, ...local.zh, ...evaluation.zh, ...proto.zh])
const en = new Set([...appEn.en, ...uiEn.en, ...local.en, ...evaluation.en, ...proto.en])

const zhOnly = [...zh].filter((k) => !en.has(k))
const enOnly = [...en].filter((k) => !zh.has(k))

if (zhOnly.length) fail(`缺少英文文案 ${zhOnly.length} 条：\n  ${zhOnly.slice(0, 40).join("\n  ")}${zhOnly.length > 40 ? "\n  ..." : ""}`)
if (enOnly.length) fail(`缺少中文文案 ${enOnly.length} 条：\n  ${enOnly.slice(0, 40).join("\n  ")}${enOnly.length > 40 ? "\n  ..." : ""}`)
if (duplicates.length) console.warn(`⚠ 重复 key ${duplicates.length} 条（后者会覆盖前者，确认是否需要合并）：\n  ${duplicates.slice(0, 20).join("\n  ")}`)

/** 源码里 t("key") / tSync("key") / translate(locale, "key") 的静态 key，以及常量表里的 "proto.*" 字面量 */
const used = new Map()
/** `proto.x.${kind}` 这类模板拼接前缀：无法静态展开后缀，至少保证该前缀下有文案 */
const prefixes = new Map()
const UI_ROOTS = ["app", "features", "pages", "ui", "stores", "lib", "theme", "agent", "mock/scenarios"]

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".gen.ts")) scanFile(full)
  }
}

function scanFile(file) {
  const text = fs.readFileSync(file, "utf8")
  const rel = path.relative(ROOT, file)
  for (const m of text.matchAll(/\bt(?:Sync)?\(\s*"([^"]+)"/g)) used.set(m[1], rel)
  for (const m of text.matchAll(/\btranslate\([^,]+,\s*"([^"]+)"/g)) used.set(m[1], rel)
  // 常量表（如 GROUP_TITLES、BUSY_LABEL）里存的 key 不直接出现在 t() 参数位置，同样要校验存在
  for (const m of text.matchAll(/"((?:proto)\.[A-Za-z0-9_.]+)"/g)) used.set(m[1], rel)
  for (const m of text.matchAll(/`((?:proto)\.[A-Za-z0-9_.]*)\$\{/g)) prefixes.set(m[1], rel)
}

for (const dir of UI_ROOTS) {
  const full = path.join(SRC, dir)
  if (fs.existsSync(full)) walk(full)
}

const missingRefs = [...used].filter(([key]) => !zh.has(key))
if (missingRefs.length) {
  fail(`源码引用了字典里不存在的 key ${missingRefs.length} 条：\n  ${missingRefs.map(([k, f]) => `${k}  (${f})`).join("\n  ")}`)
}

const missingPrefixes = [...prefixes].filter(([prefix]) => ![...zh].some((key) => key.startsWith(prefix)))
if (missingPrefixes.length) {
  fail(`源码用模板拼接了字典里完全不存在的 key 前缀 ${missingPrefixes.length} 处（界面会显示裸 key）：\n  ${missingPrefixes.map(([p, f]) => `${p}*  (${f})`).join("\n  ")}`)
}

/** 未使用 key 只提示不失败：字典来自线上，允许暂时用不到 */
const unused = [...zh].filter((key) => key.startsWith("proto.") && !used.has(key))
if (unused.length) console.warn(`⚠ 未被引用的 proto.* key ${unused.length} 条（不影响构建）`)

if (process.argv.includes("--scan")) {
  const allow = [
    // 逻辑判断、正则、单位、示例路径、测试标识
    /\bdata-testid\b/, /\bcase\s+"[^"]*"[:：]/, /正则/, /例如[:：]/, /\/Users\//, /\baria-(label|description)\s*=\s*\{?`?[^`"]*`?\}?/,
  ]
  const rows = []
  for (const dir of UI_ROOTS.filter((d) => !d.startsWith("mock"))) {
    const full = path.join(SRC, dir)
    if (!fs.existsSync(full)) continue
    const stack = [full]
    while (stack.length) {
      const current = stack.pop()
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const next = path.join(current, entry.name)
        if (entry.isDirectory()) stack.push(next)
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".gen.ts")) {
          const lines = fs.readFileSync(next, "utf8").split("\n")
          lines.forEach((line, index) => {
            if (!/[\u4e00-\u9fa5]/.test(line)) return
            const trimmed = line.trim()
            if (/^(\/\/|\*|\/\*)/.test(trimmed)) return
            if (allow.some((re) => re.test(line))) return
            rows.push(`${path.relative(ROOT, next)}:${index + 1}  ${trimmed.slice(0, 140)}`)
          })
        }
      }
    }
  }
  console.log(`\n中文残留候选 ${rows.length} 行（含 mock 示例数据，需人工判断）：`)
  for (const row of rows) console.log(`  ${row}`)
}

if (!process.exitCode) console.log(`✔ 多语言检查通过：中文 ${zh.size} 条 / 英文 ${en.size} 条，源码引用 ${used.size} 条`)