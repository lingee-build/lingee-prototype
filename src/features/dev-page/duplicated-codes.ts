import { useMemo } from "react"

/**
 * 当前列表里显示名重复的编码：同名的技能 / 业务组件在卡片上只看显示名分不清（编码不同），
 * 这些卡片在副标题行补上编码，其余卡片保持原样。
 */
export function duplicatedCodes<T>(items: T[], nameOf: (item: T) => string, codeOf: (item: T) => string): Set<string> {
  const seen = new Map<string, number>()
  for (const item of items) {
    const name = nameOf(item).trim()
    if (name) seen.set(name, (seen.get(name) ?? 0) + 1)
  }
  return new Set(items.filter((item) => (seen.get(nameOf(item).trim()) ?? 0) > 1).map(codeOf))
}

export function useDuplicatedCodes<T>(items: T[], nameOf: (item: T) => string, codeOf: (item: T) => string): Set<string> {
  return useMemo(() => duplicatedCodes(items, nameOf, codeOf), [items, nameOf, codeOf])
}
