import { evaluationEn, evaluationZh } from "./evaluation"
import { create } from "zustand"
import { dict as appEn } from "./dict/app/en"
import { dict as appZh } from "./dict/app/zh"
import { protoEn, protoZh } from "./dict/proto"
import { dict as uiEn } from "./dict/ui/en"
import { dict as uiZh } from "./dict/ui/zh"
import { localEn, localZh } from "./local"

export type Locale = "zh" | "en"
export const LOCALES: readonly Locale[] = ["zh", "en"]

const zhDict: Record<string, string> = {
  ...uiZh,
  ...appZh,
  ...localZh,
  ...evaluationZh,
  ...protoZh,
}
const enDict: Record<string, string> = {
  ...uiEn,
  ...appEn,
  ...localEn,
  ...evaluationEn,
  ...protoEn,
}

/**
 * 英文缺 key 时回退中文，避免界面出现 `proto.xxx.yyy` 这样的裸 key。
 * 缺失项由 `bun run check:i18n` 在构建前拦截，这里的回退只兜底运行期观感。
 */
const dicts: Record<Locale, Record<string, string>> = {
  zh: zhDict,
  en: { ...zhDict, ...enDict },
}

const STORAGE_KEY = "lingee-prototype.locale"

const initialLocale: Locale = localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "zh"
if (typeof document !== "undefined") document.documentElement.lang = initialLocale

export const useLocaleStore = create<{ locale: Locale; setLocale: (locale: Locale) => void }>((set) => ({
  locale: initialLocale,
  setLocale: (locale) => {
    localStorage.setItem(STORAGE_KEY, locale)
    document.documentElement.lang = locale
    set({ locale })
  },
}))

export type Translate = (key: string, params?: Record<string, string | number | boolean>) => string

const missingEnKeys = new Set<string>()

export function translate(locale: Locale, key: string, params?: Record<string, string | number | boolean>) {
  const template = dicts[locale][key] ?? key
  if (import.meta.env.DEV && locale === "en" && !(key in enDict) && key in zhDict && !missingEnKeys.has(key)) {
    missingEnKeys.add(key)
    console.warn(`[i18n] 英文文案缺失，已回退中文：${key}`)
  }
  if (!params) return template
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) => String(params[name] ?? ""))
}

/** 文案 key 与线上完全一致，直接照抄原工程的 t("...") 调用即可 */
export function useT(): Translate {
  const locale = useLocaleStore((s) => s.locale)
  return (key, params) => translate(locale, key, params)
}

/** 非组件上下文（services / 剧本）里取当前语言的文案 */
export const tSync: Translate = (key, params) => translate(useLocaleStore.getState().locale, key, params)

export const localeLabel = (locale: Locale) => translate(locale, `language.${locale}`)
