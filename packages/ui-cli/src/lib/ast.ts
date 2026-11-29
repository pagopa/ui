// Reading a parsed TypeScript module without binding to one AST union: the
// checks walk by `type` and by the keys a node kind carries, so every one of
// them needs the same guard and the same walk.

// An oxc node without its union.
export interface Ast {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

export const isNode = (value: unknown): value is Ast =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, "type") === "string"

export const asNode = (value: unknown): Ast | null => (isNode(value) ? value : null)

export const nodes = (value: unknown): Ast[] =>
  Array.isArray(value) ? value.map(asNode).filter((entry): entry is Ast => entry !== null) : []

const FUNCTION_NODES = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
])

/** Whether a node declares a function, in any of the three spellings source uses. */
export const isFunctionNode = (node: Ast): boolean => FUNCTION_NODES.has(node.type)

function descend(node: Ast, own: boolean, visit: (node: Ast) => void): void {
  visit(node)
  for (const [key, value] of Object.entries(node)) {
    if (key === "type" || key === "start" || key === "end") continue
    const child = asNode(value)
    if (child) {
      if (!own || !FUNCTION_NODES.has(child.type)) descend(child, own, visit)
      continue
    }
    for (const entry of nodes(value)) {
      if (!own || !FUNCTION_NODES.has(entry.type)) descend(entry, own, visit)
    }
  }
}

/** Every node under this one, this one included. */
export const walk = (node: Ast, visit: (node: Ast) => void): void => descend(node, false, visit)

/**
 * The same walk, but the node's own body: a return inside a callback is the
 * callback's, not the component's.
 */
export const walkOwn = (node: Ast, visit: (node: Ast) => void): void => descend(node, true, visit)

// `x as const`, `x satisfies T`, `x!`, `(x)`, `f<T>`: the value a check judges
// sits under the type-level wrapper, so a reader that judges the expression
// looks through every one of them rather than a list of its own.
const EXPRESSION_WRAPPERS = new Set([
  "ParenthesizedExpression",
  "TSAsExpression",
  "TSInstantiationExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
])

/** The value under the type-level wrappers, or null when one of them is empty. */
export function unwrapExpression(node: Ast): Ast | null {
  let current = node
  while (EXPRESSION_WRAPPERS.has(current.type)) {
    const inner = asNode(current.expression)
    if (!inner) return null
    current = inner
  }
  return current
}

/** A 1-based line for a byte offset in the source. */
export const lineOf = (source: string, offset: number): number =>
  source.slice(0, offset).split("\n").length

/** The node under one key, when that key holds one. */
export const childOf = (node: Ast, key: string): Ast | undefined => asNode(node[key]) ?? undefined

/** The name a member or a pattern property is keyed by, quoted or bare. */
export function keyName(key: unknown): string | null {
  const candidate = asNode(key)
  if (!candidate) return null
  if (typeof candidate.name === "string") return candidate.name
  if (typeof candidate.value === "string") return candidate.value
  return null
}
