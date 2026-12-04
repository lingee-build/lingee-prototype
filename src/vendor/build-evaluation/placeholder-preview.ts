import { hasPlaceholders, renderPlaceholders, type PlaceholderData } from "./placeholders"

type Criterion = { description: string }
type Turn = { input: string; criteria: Criterion[]; sourceFields?: Record<string, string> }
type Content = { turns: Turn[] }

export function previewCase<T extends Content>(content: T, data: PlaceholderData) {
  const expectedErrors: string[] = []
  const expected = (text: string) => {
    const rendered = renderPlaceholders(text, { mode: "expected", data })
    expectedErrors.push(...rendered.errors)
    return rendered.value
  }
  const criteria = <C extends Criterion>(item: C): C => ({ ...item, description: expected(item.description) })
  const resolved: T = { ...content, turns: content.turns.map(turn => ({ ...turn })) }
  const turns = content.turns.map((turn, index) => {
    const input = renderPlaceholders(turn.input, { mode: "preview", data })
    resolved.turns[index].criteria = resolved.turns[index].criteria.map(criteria)
    if (turn.sourceFields) resolved.turns[index].sourceFields = Object.fromEntries(
      Object.entries(turn.sourceFields).map(([key, value]) => [key, /^(session|turn):/.test(key) ? expected(value) : value]),
    )
    if (!input.dynamic.length && !input.errors.length && !input.value.trim()) input.errors.push("替换后的问题为空")
    return { ...input, expected: resolved.turns[index].criteria, sourceFields: resolved.turns[index].sourceFields,
      expectedErrors: expectedErrors.splice(0) }
  })
  return { resolved, turns }
}

export function caseUsesPlaceholders(content: Content) {
  const fields = (criterion: Criterion) => [criterion.description]
  return content.turns.flatMap(turn => [
    turn.input, ...turn.criteria.flatMap(fields),
    ...Object.entries(turn.sourceFields ?? {}).filter(([key]) => /^(session|turn):/.test(key)).map(([, value]) => value),
  ]).some(value => typeof value === "string" && hasPlaceholders(value))
}
