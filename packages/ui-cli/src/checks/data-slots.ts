// The slot contract on the public surface: every public component stamps its
// root with `data-slot="<its kebab name>"` (a `-` suffix is allowed for the
// root of an anatomy, as `avatar-pair` does).
//
// The stamp is a behaviour hook, not a test convenience: `src/index.css` keys
// its focus, forced-colours and reduced-motion overrides on
// `:where([data-slot], [data-pagopa-ui-portal-root])`, so a root without one
// silently escapes them, and a consumer's selector stops working the day the
// markup around it changes. The gate reads `src/pagopa-ui.ts`, follows each
// export to the module that declares it, and judges the expression it renders.
import fs from "node:fs"

import { z } from "zod"

import type { Workspace } from "../adapters/workspace.ts"
import {
  asNode,
  isFunctionNode,
  keyName,
  nodes,
  unwrapExpression,
  walkOwn,
  type Ast,
} from "../lib/ast.ts"
import { applyExceptions } from "./exceptions.ts"
import { readJson } from "../lib/json.ts"
import { createSourceModules } from "../lib/source-modules.ts"
import { parseSchema } from "../lib/validate.ts"
import { DataSlotExceptionsSchema, type DataSlotRule } from "../schemas/checks.ts"
import { report, type CheckReport } from "./report.ts"

const ENTRY = "src/pagopa-ui.ts"
const EXCEPTIONS = "src/data-slot-exceptions.json"
const MAX_DEPTH = 8
// Only source under the package is readable: a package identity (`@x/y#Name`)
// re-exported through the entry declares nothing this gate can judge.
const SOURCE = /^src\/.+\.tsx?$/

// The slot names an attribute spells. `data-slot="x"` is one; a conditional
// whose branches are both literals (`secondary ? "a" : "b"`) is the anatomy
// `Avatar` renders, so both count. Anything else is computed at runtime and
// cannot be verified here.
function literalStrings(value: Ast): string[] | null {
  const names = new Set<string>()
  function visit(node: Ast): boolean {
    const inner = unwrapExpression(node)
    if (!inner) return false
    if (inner !== node) return visit(inner)
    switch (inner.type) {
      case "Literal":
        if (typeof inner.value !== "string") return false
        names.add(inner.value)
        return true
      case "JSXExpressionContainer": {
        const expression = asNode(inner.expression)
        return expression ? visit(expression) : false
      }
      case "ConditionalExpression":
      case "LogicalExpression":
        return bothSides(inner, visit)
      default:
        return false
    }
  }
  return visit(value) ? [...names] : null
}

const SLOT_ATTRIBUTE = "data-slot"

// `a ? b : c` and `a && b`: the value is readable only when both sides are.
function bothSides(node: Ast, visit: (node: Ast) => boolean): boolean {
  const [first, second] =
    node.type === "ConditionalExpression"
      ? [asNode(node.consequent), asNode(node.alternate)]
      : [asNode(node.left), asNode(node.right)]
  return first !== null && second !== null && visit(first) && visit(second)
}

// A stamp on one of Base UI's menu roots never reaches the DOM, so the primitive
// has to stamp the element it renders instead.
function isHeadlessRoot(tag: string): boolean {
  const [owner, member] = tag.split(".")
  return member !== undefined && /menu/i.test(owner) && /^Root$|^SubmenuRoot$/.test(member)
}

// Whether the opening name is a component rather than a host element. A member
// expression is always a component — `Menu.Root`, `React.Fragment` and
// `alertDirectionContext.Provider` all name one — and an identifier is one when
// it is capitalised, which is how JSX tells the two apart.
function isWrapperElement(node: Ast | null): boolean {
  if (node?.type === "JSXMemberExpression") return true
  if (node?.type !== "JSXIdentifier") return false
  const tag = typeof node.name === "string" ? node.name : null
  return tag !== null && /^[A-Z]/.test(tag)
}

// The tag an opening element renders, as JSX spells it: `Button`, `Menu.Root`,
// `div`.
function tagName(node: Ast): string | null {
  if (node.type === "JSXIdentifier") return typeof node.name === "string" ? node.name : null
  if (node.type !== "JSXMemberExpression") return null
  const object = asNode(node.object)
  const property = asNode(node.property)
  const owner = object ? tagName(object) : null
  return owner && property && typeof property.name === "string" ? `${owner}.${property.name}` : null
}

interface Slots {
  readonly names: string[]
  computed: boolean
}

const noSlots = (): Slots => ({ names: [], computed: false })

// The `data-slot` an element, or an object of props, spells. A value that is
// not a literal cannot be verified, so it is recorded as computed.
function addSlot(value: unknown, into: Slots): void {
  const node = asNode(value)
  const literals = node ? literalStrings(node) : null
  if (!literals) {
    into.computed = true
    return
  }
  for (const literal of literals) if (!into.names.includes(literal)) into.names.push(literal)
}

// Every slot the rendered root spells, wherever the anatomy puts it: the
// component's own stamp or the ones its parts carry. The stamp is matched by
// its exact name, so a `-` suffixed part never stands in for the root.
function collectSlots(
  node: Ast,
  reader: { resolve: (name: string) => Ast | null },
  into: Slots,
  depth = 0,
): void {
  if (depth > MAX_DEPTH) return
  const named =
    node.type === "JSXAttribute"
      ? keyName(node.name)
      : node.type === "Property"
        ? keyName(node.key)
        : null
  if (named === SLOT_ATTRIBUTE) addSlot(asNode(node.value), into)
  if (node.type === "CallExpression" || node.type === "NewExpression") {
    // `useRender({ props: … })` and `createElement`: the stamp travels in a
    // props object, which may itself live in a constant.
    for (const argument of nodes(node.arguments))
      absorb(into, propsStamp(argument, reader, depth + 1))
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === "type" || key === "start" || key === "end") continue
    const child = asNode(value)
    if (child) collectSlots(child, reader, into, depth + 1)
    else for (const entry of nodes(value)) collectSlots(entry, reader, into, depth + 1)
  }
}

function absorb(into: Slots, from: Slots): void {
  for (const name of from.names) if (!into.names.includes(name)) into.names.push(name)
  into.computed ||= from.computed
}

// `{ … } as const`, `{ … } satisfies X`, `({ … })`: the stamp sits in the
// object the expression carries, so the reader unwraps first and judges what is
// left.
function propsStamp(
  unresolved: Ast,
  reader: { resolve: (name: string) => Ast | null },
  depth: number,
): Slots {
  const slots = noSlots()
  if (depth > MAX_DEPTH) return slots
  const node = unwrapExpression(unresolved)
  if (!node) return slots
  switch (node.type) {
    case "ObjectExpression":
      return objectStamp(node, reader, depth)
    case "Identifier": {
      const name = typeof node.name === "string" ? node.name : null
      const target = name ? reader.resolve(name) : null
      return target ? propsStamp(target, reader, depth + 1) : slots
    }
    case "ConditionalExpression":
    case "LogicalExpression": {
      // The stamp may sit in either side, and one side is enough to know it.
      const sides =
        node.type === "ConditionalExpression"
          ? [asNode(node.consequent), asNode(node.alternate)]
          : [asNode(node.left), asNode(node.right)]
      return stampsOf(sides, reader, depth)
    }
    case "CallExpression":
      // `mergeProps({ … }, props)` keeps the literal in its first argument.
      return stampsOf(nodes(node.arguments), reader, depth)
    case "JSXExpressionContainer": {
      const expression = asNode(node.expression)
      return expression ? propsStamp(expression, reader, depth + 1) : slots
    }
    default:
      return slots
  }
}

// The stamp a props object spells, wherever it puts it: a `data-slot` key, a
// spread of another object, or one level in (`useRender({ props: … })`).
function objectStamp(
  node: Ast,
  reader: { resolve: (name: string) => Ast | null },
  depth: number,
): Slots {
  const slots = noSlots()
  for (const property of nodes(node.properties)) {
    if (property.type !== "SpreadElement" && keyName(property.key) === SLOT_ATTRIBUTE) {
      addSlot(property.value, slots)
      continue
    }
    // A spread stamp is the spread argument; anything else is one level in.
    const stamp = asNode(property.type === "SpreadElement" ? property.argument : property.value)
    if (stamp) absorb(slots, propsStamp(stamp, reader, depth + 1))
  }
  return slots
}

// The stamps several expressions carry, folded into one.
function stampsOf(
  candidates: (Ast | null | undefined)[],
  reader: { resolve: (name: string) => Ast | null },
  depth: number,
): Slots {
  const slots = noSlots()
  for (const candidate of candidates) {
    if (candidate) absorb(slots, propsStamp(candidate, reader, depth + 1))
  }
  return slots
}

type Rendering =
  | { readonly kind: "nothing" }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "element"; readonly slots: Slots }

const NOTHING: Rendering = { kind: "nothing" }
const unreadable = (reason: string): Rendering => ({ kind: "unreadable", reason })

// Kinds that render no element at all, and the kinds that render one - a JSX
// element, a fragment, or a call whose result is the element.
const SILENT = new Set(["JSXEmptyExpression", "Literal", "NullLiteral"])
const RENDERABLE = new Set(["CallExpression", "JSXElement", "JSXFragment", "NewExpression"])

// The kebab-case a component's slot is named with: `PagoPAIcon` reads
// `pago-pa-icon`, `MicroEvent` reads `micro-event`.
function kebab(name: string): string {
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
}

// The stamp is the component's own kebab name and nothing else: `card-header`
// is a part of `Card`, so a part never stands in for the component's root.
const owns = (expected: string) => (name: string) => name === expected

// The `const`s declared inside a component body: a rendering built in a local
// (`const line = <Separator … />; return line`) is still the root it returns.
function bodyConstants(functionNode: Ast): Map<string, Ast> {
  const index = new Map<string, Ast>()
  walkOwn(functionNode, (node) => {
    if (node.type !== "VariableDeclarator") return
    const name = keyName(node.id)
    const init = asNode(node.init)
    if (name && init) index.set(name, init)
  })
  return index
}

interface Component {
  readonly name: string
  readonly file: string
  readonly functionNode: Ast
}

// The declarations a file holds by local name, so `return row` resolves.
type Locals = Map<string, Ast>

function createComponentReader(workspace: Workspace) {
  const sources = createSourceModules(workspace)
  const locals = new Map<string, Locals>()

  function localsOf(file: string): Locals {
    const cached = locals.get(file)
    if (cached) return cached
    const index: Locals = new Map()
    locals.set(file, index)
    for (const statement of nodes(asNode(sources.parseSource(file).program)?.body)) {
      const declaration = asNode(statement.declaration) ?? statement
      if (declaration.type !== "VariableDeclaration") continue
      for (const declarator of nodes(declaration.declarations)) {
        const name = keyName(declarator.id)
        const init = asNode(declarator.init)
        if (name && init) index.set(name, init)
      }
    }
    return index
  }

  // The expression a name resolves to: a `const` of the rendering component's
  // own body, a module-level `const`, or a function whose body is the value.
  let bodyLocals = new Map<string, Ast>()

  function resolve(file: string, name: string, depth: number): Ast | null {
    if (depth > MAX_DEPTH) return null
    const init = bodyLocals.get(name) ?? localsOf(file).get(name)
    return init && !isFunctionNode(init) ? init : null
  }

  function componentOf(identity: string): Component | null {
    const separator = identity.lastIndexOf("#")
    if (separator < 0) return null
    const file = identity.slice(0, separator)
    const local = identity.slice(separator + 1)
    if (!SOURCE.test(file) || !fs.existsSync(workspace.path(file))) return null
    for (const statement of nodes(asNode(sources.parseSource(file).program)?.body)) {
      const declaration = asNode(statement.declaration) ?? statement
      if (declaration.type === "FunctionDeclaration" && keyName(declaration.id) === local) {
        return { name: local, file, functionNode: declaration }
      }
      if (declaration.type !== "VariableDeclaration") continue
      for (const declarator of nodes(declaration.declarations)) {
        if (keyName(declarator.id) !== local) continue
        const init = asNode(declarator.init)
        if (init && isFunctionNode(init)) {
          return { name: local, file, functionNode: init }
        }
      }
    }
    return null
  }

  // What the component renders: every return its own body carries, plus the
  // expression of an arrow that returns without a block.
  function renderings(component: Component): Rendering[] {
    bodyLocals = bodyConstants(component.functionNode)
    const roots: Ast[] = []
    walkOwn(component.functionNode, (node) => {
      if (node.type !== "ReturnStatement") return
      const argument = asNode(node.argument)
      if (argument) roots.push(argument)
    })
    if (component.functionNode.type !== "FunctionDeclaration") {
      const body = asNode(component.functionNode.body)
      if (body && body.type !== "BlockStatement") roots.push(body)
    }
    return roots.map((root) => rendered(root, component.file, 0))
  }

  function rendered(expression: Ast, file: string, depth: number): Rendering {
    if (depth > MAX_DEPTH) return unreadable("the rendered expression nests too deeply")
    const node = unwrapExpression(expression)
    if (!node) return unreadable("an empty wrapper")
    if (node !== expression) return rendered(node, file, depth + 1)
    // A literal renders text or nothing, never an element to stamp.
    if (SILENT.has(node.type)) return NOTHING
    switch (node.type) {
      case "Identifier":
        return node.name === "undefined" ? NOTHING : follow(node, file, depth)
      case "ConditionalExpression":
      case "LogicalExpression":
        return alternatives(node, file, depth)
      case "SequenceExpression": {
        const last = nodes(node.expressions).at(-1)
        return last ? rendered(last, file, depth + 1) : unreadable("an empty sequence")
      }
      case "ArrowFunctionExpression":
      case "FunctionExpression":
      case "FunctionDeclaration":
        return functionBody(node, file, depth)
      case "BlockStatement":
        return unreadable("a block statement renders nothing")
      default:
        return RENDERABLE.has(node.type)
          ? element(node, { resolve: (name) => resolve(file, name, depth + 1) })
          : unreadable(`\`${node.type}\` is not a rendering this gate can read`)
    }
  }

  // A branch or an operand renders only when every side does: `cond ? a : b`
  // and `a || b` both leave the gate with two renderings to read.
  function alternatives(expression: Ast, file: string, depth: number): Rendering {
    const conditional = expression.type === "ConditionalExpression"
    const [first, second] = conditional
      ? [asNode(expression.consequent), asNode(expression.alternate)]
      : [asNode(expression.left), asNode(expression.right)]
    if (!first || !second) {
      return unreadable(
        conditional ? "a branch renders nothing readable" : "an operand renders nothing readable",
      )
    }
    return merge([rendered(first, file, depth + 1), rendered(second, file, depth + 1)])
  }

  // A function body, however it is spelled: `() => <div />` and `function () {}`
  // both hand the gate the expression that renders.
  function functionBody(expression: Ast, file: string, depth: number): Rendering {
    const body = asNode(expression.body)
    return body ? rendered(body, file, depth + 1) : unreadable("an empty function body")
  }

  function follow(expression: Ast, file: string, depth: number): Rendering {
    const name = typeof expression.name === "string" ? expression.name : null
    const target = name ? resolve(file, name, depth + 1) : null
    return target ? rendered(target, file, depth + 1) : unreadable("the rendering is a name")
  }

  return { surface: () => sources.runtimeExports(ENTRY), componentOf, renderings }
}

function element(rendering: Ast, reader: { resolve: (name: string) => Ast | null }): Rendering {
  const slots = noSlots()
  const opening = rendering.type === "JSXElement" ? asNode(rendering.openingElement) : null
  const tag = opening ? tagName(asNode(opening.name) ?? opening) : null
  const headless = tag !== null && isHeadlessRoot(tag)
  for (const attribute of opening && !headless ? nodes(opening.attributes) : []) {
    if (attribute.type === "JSXSpreadAttribute") {
      const argument = asNode(attribute.argument)
      if (argument) absorb(slots, propsStamp(argument, reader, 0))
      continue
    }
    collectSlots(attribute, reader, slots)
  }
  // The root's own attributes are the contract. Only a wrapper that renders no
  // host element of its own - a Base UI root, a portal, a context provider -
  // pushes the anatomy down a level, and then the first stamped element inside
  // it is the root. A part is still never the root: it spells a different name
  // and the name is judged. An intrinsic tag renders the DOM element itself, so
  // its own attributes are the root's and a missing stamp is a failure rather
  // than an anatomy to follow.
  const wrapper = opening !== null && isWrapperElement(asNode(opening.name) ?? opening)
  const mayPushDown = opening === null || wrapper
  if (!headless && mayPushDown && slots.names.length === 0 && !slots.computed) {
    if (opening) for (const child of nodes(rendering.children)) collectSlots(child, reader, slots)
    // `useRender({ props: … })` and friends: the stamp lives in the props object
    // the call receives, so the call node carries the whole rendering.
    else collectSlots(rendering, reader, slots)
  }
  return { kind: "element", slots }
}

// A component with branches renders each of them, and the contract holds only
// when it holds for all: the slots accumulate, so one branch without the stamp
// leaves the count short rather than passing on its sibling.
function merge(renderings: Rendering[]): Rendering {
  const slots = noSlots()
  for (const rendering of renderings) {
    if (rendering.kind === "nothing") continue
    if (rendering.kind === "unreadable") return rendering
    for (const name of rendering.slots.names)
      if (!slots.names.includes(name)) slots.names.push(name)
    slots.computed ||= rendering.slots.computed
  }
  return slots.names.length || slots.computed ? { kind: "element", slots } : NOTHING
}

interface Finding {
  readonly component: string
  readonly rule: DataSlotRule
  readonly problem: string
}

function judge(component: Component, renderings: Rendering[]): Finding[] {
  const where = `${component.file.slice("src/".length)}: ${component.name}`
  const expected = kebab(component.name)
  const match = owns(expected)
  if (!renderings.length) {
    return [
      {
        component: component.name,
        rule: "root-slot",
        problem: `${where}: renders nothing, so it declares no root slot`,
      },
    ]
  }
  const findings: Finding[] = []
  for (const rendering of renderings) {
    if (rendering.kind === "nothing") continue
    if (rendering.kind === "unreadable") {
      findings.push({
        component: component.name,
        rule: "root-slot",
        problem: `${where}: the root is unreadable (${rendering.reason}), so the slot cannot be verified`,
      })
      continue
    }
    if (rendering.slots.names.some(match)) continue
    if (!rendering.slots.names.length && rendering.slots.computed) {
      findings.push({
        component: component.name,
        rule: "slot-name",
        problem: `${where}: the root slot is computed at runtime, so it cannot be read as "${expected}"`,
      })
      continue
    }
    const found = rendering.slots.names.length
      ? `the root slot is ${rendering.slots.names.map((name) => `"${name}"`).join(" / ")}, not "${expected}"`
      : `the root carries no ${SLOT_ATTRIBUTE}`
    findings.push({
      component: component.name,
      rule: rendering.slots.names.length ? "slot-name" : "root-slot",
      problem: `${where}: ${found}`,
    })
  }
  return findings
}

type Exceptions = z.infer<typeof DataSlotExceptionsSchema>

function readExceptions(workspace: Workspace): Exceptions {
  const file = workspace.path(EXCEPTIONS)
  if (!fs.existsSync(file)) return { schemaVersion: 1, exceptions: [] }
  return parseSchema(DataSlotExceptionsSchema, readJson(file), EXCEPTIONS)
}

export function checkDataSlots(workspace: Workspace): CheckReport {
  const reader = createComponentReader(workspace)
  const findings: Finding[] = []
  let components = 0
  for (const identity of reader.surface().values()) {
    const component = reader.componentOf(identity)
    if (!component) continue
    components += 1
    findings.push(...judge(component, reader.renderings(component)))
  }

  const waived = applyExceptions(findings, readExceptions(workspace).exceptions, {
    file: EXCEPTIONS,
  })

  return report(
    "data slots",
    `${components} public component(s), ${waived.waived.size} exempt`,
    waived.problems,
    { warnings: waived.warnings },
  )
}
