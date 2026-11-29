import { expect, test } from "vitest"

import dtcgJson from "../../tokens/src/tokens.dtcg.generated.json"

import { semanticTokens } from "./tokens"

const dtcg: {
  primitives?: Record<string, { $type: string; $value: string | number }>
  pui: Record<string, { $type: string; $value: string | number }>
} = dtcgJson

// A numeric token is a JSON number in DTCG, so the projection is compared
// against the type the role declares rather than against its CSS spelling.
function dtcgValue(token: { type: string; value: string }): string | number {
  return token.type === "number" || token.type === "fontWeight" ? Number(token.value) : token.value
}

test("every role is a rendered value, named for its role", () => {
  expect(new Set(semanticTokens.map((token) => token.cssName)).size).toBe(semanticTokens.length)
  for (const token of semanticTokens) {
    expect(token.cssName).toBe(`--pui-${token.name}`)
    expect(token.value.length).toBeGreaterThan(0)
    expect(token.value).not.toMatch(/^var\(/)
    expect(["color", "dimension", "fontFamily", "fontWeight", "number", "shadow"]).toContain(
      token.type,
    )
  }
})

test("the DTCG projection carries the same roles and the same values", () => {
  expect(Object.keys(dtcg.pui)).toHaveLength(semanticTokens.length)
  for (const token of semanticTokens) {
    expect(dtcg.pui[token.name]).toEqual({ $type: token.type, $value: dtcgValue(token) })
  }
})

test("the DTCG projection stands alone, with no alias into the primitive layer", () => {
  expect(dtcg.primitives).toBeUndefined()
  for (const value of Object.values(dtcg.pui)) expect(String(value.$value)).not.toMatch(/^\{/)
})
