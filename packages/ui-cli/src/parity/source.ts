// Figma parity — source reader.
//
// Turns the pinned export (`.figma/live-rest.json`, local and gitignored) into
// the compact spec the parity diff compares against a rendered story. The
// export shape and the catalogue identity come from the shared snapshot
// module; this module only reads the document tree (geometry, layout, paint and
// type) — it never re-implements snapshot loading, node normalization or node
// lookup for the catalogue.
//
// Usage:
//   node src/cli.ts parity source <nodeId> [--depth N] [--json]
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { z } from "zod"

import type { Workspace } from "../adapters/workspace.ts"
import { normalizeLive } from "../figma/snapshot.ts"
import { UsageError } from "../lib/command.ts"
import { decodeJsonBytes } from "../lib/json.ts"
import { parseSchema } from "../lib/validate.ts"
import type { InventoryNode } from "../schemas/catalogue.ts"

export const SNAPSHOT_PATH = ".figma/live-rest.json"
export const SCHEMA_VERSION = 1
export type SourceOrigin = "input" | "snapshot"

type VariableAlias = { type?: string; id?: string }

type Paint = {
  type?: string
  visible?: boolean
  opacity?: number
  color?: { r: number; g: number; b: number; a?: number }
  // The variable the paint's colour is bound to. Figma writes it on the paint,
  // next to the value it produced.
  boundVariables?: { color?: VariableAlias }
}

type TextStyle = {
  fontSize?: number
  lineHeightPx?: number
  lineHeightPercentFontSize?: number
  fontWeight?: number
  fontPostScriptName?: string
  fontStyle?: string
}

export type RawNode = {
  id: string
  name: string
  type: string
  children?: RawNode[]
  visible?: boolean
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number }
  layoutMode?: string
  itemSpacing?: number
  paddingTop?: number
  paddingRight?: number
  paddingBottom?: number
  paddingLeft?: number
  primaryAxisAlignItems?: string
  counterAxisAlignItems?: string
  strokes?: Paint[]
  strokeWeight?: number
  fills?: Paint[]
  cornerRadius?: number
  layoutSizingHorizontal?: string
  layoutSizingVertical?: string
  characters?: string
  style?: TextStyle
  // The node-level form: `fills`, `strokes` and `textRangeFills` as arrays of
  // aliases, used when a paint carries no binding of its own, and the numeric
  // properties keyed by the name Figma gives them.
  boundVariables?: {
    fills?: Array<VariableAlias | null>
    strokes?: Array<VariableAlias | null>
    textRangeFills?: Array<VariableAlias | null>
    size?: { x?: VariableAlias; y?: VariableAlias }
    cornerRadius?: VariableAlias
    rectangleCornerRadii?: Record<string, VariableAlias | undefined>
    itemSpacing?: VariableAlias
    paddingTop?: VariableAlias
    paddingRight?: VariableAlias
    paddingBottom?: VariableAlias
    paddingLeft?: VariableAlias
  }
}

// Figma REST writes `null` for an optional style, layout or paint field it has
// no value for (an unpinned `fontPostScriptName`, an unset alignment). The spec
// types use `undefined`, so the reader normalizes the two here instead of
// rejecting a legitimate export.
const optionalString = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined)
const optionalNumber = z
  .number()
  .nullish()
  .transform((value) => value ?? undefined)
const optionalBoolean = z
  .boolean()
  .nullish()
  .transform((value) => value ?? undefined)
const optionalBox = z
  .looseObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
  .nullish()
  .transform((value) => value ?? undefined)

const VariableAliasSchema = z.looseObject({
  type: optionalString,
  id: optionalString,
})

const PaintSchema = z.looseObject({
  type: optionalString,
  visible: optionalBoolean,
  color: z
    .looseObject({ r: z.number(), g: z.number(), b: z.number() })
    .nullish()
    .transform((value) => value ?? undefined),
  boundVariables: z
    .looseObject({
      color: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
    })
    .nullish()
    .transform((value) => value ?? undefined),
})

const RawNodeSchema: z.ZodType<RawNode> = z.lazy(() =>
  z.looseObject({
    id: z.string(),
    name: z.string(),
    type: z.string(),
    children: z.array(RawNodeSchema).optional(),
    visible: optionalBoolean,
    absoluteBoundingBox: optionalBox,
    layoutMode: optionalString,
    itemSpacing: optionalNumber,
    paddingTop: optionalNumber,
    paddingRight: optionalNumber,
    paddingBottom: optionalNumber,
    paddingLeft: optionalNumber,
    primaryAxisAlignItems: optionalString,
    counterAxisAlignItems: optionalString,
    strokes: z.array(PaintSchema).optional(),
    strokeWeight: optionalNumber,
    fills: z.array(PaintSchema).optional(),
    cornerRadius: optionalNumber,
    layoutSizingHorizontal: optionalString,
    layoutSizingVertical: optionalString,
    characters: optionalString,
    boundVariables: z
      .looseObject({
        fills: z
          .array(VariableAliasSchema.nullable())
          .nullish()
          .transform((value) => value ?? undefined),
        strokes: z
          .array(VariableAliasSchema.nullable())
          .nullish()
          .transform((value) => value ?? undefined),
        textRangeFills: z
          .array(VariableAliasSchema.nullable())
          .nullish()
          .transform((value) => value ?? undefined),
        size: z
          .looseObject({
            x: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
            y: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
          })
          .nullish()
          .transform((value) => value ?? undefined),
        cornerRadius: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
        rectangleCornerRadii: z
          .record(
            z.string(),
            VariableAliasSchema.nullish().transform((value) => value ?? undefined),
          )
          .nullish()
          .transform((value) => value ?? undefined),
        itemSpacing: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
        paddingTop: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
        paddingRight: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
        paddingBottom: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
        paddingLeft: VariableAliasSchema.nullish().transform((value) => value ?? undefined),
      })
      .nullish()
      .transform((value) => value ?? undefined),
    style: z
      .looseObject({
        fontSize: optionalNumber,
        lineHeightPx: optionalNumber,
        lineHeightPercentFontSize: optionalNumber,
        fontWeight: optionalNumber,
        fontPostScriptName: optionalString,
        fontStyle: optionalString,
      })
      .optional(),
  }),
)

const ExportSchema = z.looseObject({
  kind: z.string().optional(),
  fileKey: z.string().optional(),
  version: z.string().optional(),
  nodes: z.record(z.string(), z.looseObject({ document: RawNodeSchema.optional() })).optional(),
})

export type Project = {
  file: string
  origin: SourceOrigin
  version: string | undefined
  sourceSha256: string
  raw: z.infer<typeof ExportSchema>
  catalogue: InventoryNode[]
}

export type SpecNode = {
  schemaVersion: number
  nodeId: string
  name: string
  type: string
  box: { width: number; height: number } | undefined
  at: { x: number; y: number } | undefined
  radius: number | undefined
  visible: false | undefined
  sizing: { horizontal: string | undefined; vertical: string | undefined } | undefined
  layout:
    | {
        mode: string
        gap: number
        padding: number[]
        align?: string
        counterAlign?: string
      }
    | undefined
  strokes: Array<{ width: number; color: string | undefined }> | undefined
  fills: Array<string | undefined> | undefined
  /**
   * The Figma variable each comparable property is bound to, named through the
   * token snapshot. `fills` / `strokes` are aligned with those arrays, `padding`
   * with `layout.padding` (top, right, bottom, left). Absent when nothing is
   * bound: a spec read without a token snapshot is the same spec the value-only
   * comparison always produced.
   */
  bound?:
    | {
        fills?: Array<string | undefined>
        strokes?: Array<string | undefined>
        color?: string
        box?: { width?: string; height?: string }
        radius?: string
        gap?: string
        padding?: Array<string | undefined>
      }
    | undefined
  text:
    | {
        characters: string | undefined
        fontSize: number | undefined
        lineHeight: number | undefined
        weight: number | undefined
        cssWeight: number | undefined
        styleName: string | undefined
        color: string | undefined
      }
    | undefined
  children?: SpecNode[]
  parent?: { name: string; mode: string | undefined }
}

export type VariantInfo = {
  nodeId: string
  name: string
  state: Record<string, string>
  box: { width: number; height: number } | undefined
}

// The bundled Titillio has no 500 face: the source style names map to the CSS
// weights that keep the declared face (figma-to-code skill, references/visual-parity.md).
const CSS_WEIGHT = new Map([
  [300, 400],
  [400, 400],
  [500, 600],
  [600, 700],
  [700, 700],
])

export function cssWeight(sourceWeight: number | undefined): number | undefined {
  return sourceWeight === undefined ? undefined : (CSS_WEIGHT.get(sourceWeight) ?? sourceWeight)
}

export function hexOf(paint: Paint | undefined): string | undefined {
  if (!paint || paint.type !== "SOLID" || !paint.color) return undefined
  const { r, g, b, a } = paint.color
  const channel = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value * 255)))
      .toString(16)
      .padStart(2, "0")
  const alpha = (a ?? 1) * (paint.opacity ?? 1)
  const suffix = alpha < 1 ? channel(alpha) : ""
  return `#${channel(r)}${channel(g)}${channel(b)}${suffix}`
}

// The source a parity run reads, in order: an explicit `--input`, the local
// pinned snapshot. Nothing is committed for the source side (ADR-0015): a clone
// without `.figma/` asks for `--input` or re-exports.
export function resolveExport(
  workspace: Workspace,
  input?: string,
): { file: string; origin: SourceOrigin } {
  // Every path is relative to the design-system root, like the rest of the CLI;
  // an absolute path is taken as written.
  if (input)
    return { file: path.isAbsolute(input) ? input : workspace.path(input), origin: "input" }
  const snapshot = workspace.path(SNAPSHOT_PATH)
  if (fs.existsSync(snapshot)) return { file: snapshot, origin: "snapshot" }
  throw new UsageError(
    `${SNAPSHOT_PATH} is missing: pass an existing --input file or export the source again.`,
  )
}

export function loadExport(workspace: Workspace, input?: string): Project {
  const { file, origin } = resolveExport(workspace, input)
  if (!fs.existsSync(file))
    throw new UsageError(`${file} is missing: pass an existing --input file`)
  const contents = decodeJsonBytes(fs.readFileSync(file), file)
  const raw = parseSchema(ExportSchema, JSON.parse(contents.toString("utf8")), file)
  const catalogue = normalizeLive(raw, { workspace })
  const sourceSha256 = createHash("sha256").update(contents).digest("hex")
  return { file, origin, version: raw.version, sourceSha256, raw, catalogue }
}

const documentIndexes = new WeakMap<Project, Map<string, RawNode>>()

// Every document node of the export, id → raw node: the published set, its
// variants and the nested instances all become addressable.
export function documentIndex(project: Project): Map<string, RawNode> {
  const cached = documentIndexes.get(project)
  if (cached) return cached
  const index = new Map<string, RawNode>()
  const walk = (node: RawNode): void => {
    index.set(node.id, node)
    for (const child of node.children ?? []) walk(child)
  }
  for (const record of Object.values(project.raw.nodes ?? {})) {
    if (record.document) walk(record.document)
  }
  documentIndexes.set(project, index)
  return index
}

export function sourceNode(project: Project, nodeId: string): RawNode | undefined {
  return documentIndex(project).get(nodeId)
}

function boxOf(node: RawNode): { width: number; height: number } | undefined {
  const box = node.absoluteBoundingBox
  return box ? { width: Math.round(box.width), height: Math.round(box.height) } : undefined
}

function layoutOf(node: RawNode): SpecNode["layout"] {
  if (!node.layoutMode || node.layoutMode === "NONE") return undefined
  const layout: NonNullable<SpecNode["layout"]> = {
    mode: node.layoutMode,
    gap: node.itemSpacing ?? 0,
    padding: [
      node.paddingTop ?? 0,
      node.paddingRight ?? 0,
      node.paddingBottom ?? 0,
      node.paddingLeft ?? 0,
    ],
  }
  // The two alignment axes decide whether a computed padding is comparable at
  // all (a centred axis keeps the visual inset while the padding moves).
  if (node.primaryAxisAlignItems && node.primaryAxisAlignItems !== "MIN") {
    layout.align = node.primaryAxisAlignItems
  }
  if (node.counterAxisAlignItems && node.counterAxisAlignItems !== "MIN") {
    layout.counterAlign = node.counterAxisAlignItems
  }
  return layout
}

// `fills` and `strokes` are read by position; `textRangeFills` is a text
// node's colour binding fallback, read as a whole list instead.
type PaintList = "fills" | "strokes"

function paintsOf(node: RawNode, list: PaintList): Paint[] {
  return (list === "strokes" ? node.strokes : node.fills) ?? []
}

// The variable a paint is bound to, as the node writes it: on the paint itself
// where Figma recorded it there, and on the node's list by position otherwise.
function boundId(node: RawNode, list: PaintList, index: number): string | undefined {
  return (
    paintsOf(node, list)[index]?.boundVariables?.color?.id ??
    node.boundVariables?.[list]?.[index]?.id
  )
}

// The paints the spec keeps and the variable each is bound to, at the same
// index: `bound.fills[0]` names the variable of `fills[0]`, the pair the
// comparison walks.
function keptPaints(
  node: RawNode,
  list: PaintList,
  keep: (paint: Paint) => boolean,
): { paints: Paint[]; ids: Array<string | undefined> } {
  const all = paintsOf(node, list)
  const indices = all.flatMap((paint, index) => (keep(paint) ? [index] : []))
  return {
    paints: indices.map((index) => all[index] ?? {}),
    ids: indices.map((index) => boundId(node, list, index)),
  }
}

function namedIds(
  ids: Array<string | undefined>,
  variableName: ((id: string) => string | undefined) | undefined,
): Array<string | undefined> | undefined {
  if (!variableName) return undefined
  const named = ids.map((id) => (id ? variableName(id) : undefined))
  return named.some(Boolean) ? named : undefined
}

// `layout.padding` reads the box model clockwise from the top, and the spec
// compares one radius for the node, which a per-corner binding can only name
// when every corner shares it.
const PADDING_KEYS = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const

// The four keys Figma writes a per-corner binding under. A Drawer binds two, so
// a partial record is not a radius binding: the spec compares one radius, and a
// binding over half the corners would say four.
const CORNER_KEYS = [
  "RECTANGLE_TOP_LEFT_CORNER_RADIUS",
  "RECTANGLE_TOP_RIGHT_CORNER_RADIUS",
  "RECTANGLE_BOTTOM_LEFT_CORNER_RADIUS",
  "RECTANGLE_BOTTOM_RIGHT_CORNER_RADIUS",
] as const

function cornerId(
  radii: Record<string, VariableAlias | undefined> | undefined,
): string | undefined {
  const ids = CORNER_KEYS.map((key) => radii?.[key]?.id)
  const first = ids[0]
  return first && ids.every((id) => id === first) ? first : undefined
}

// The variable each comparable number is bound to. Same contract as a paint: the
// name is context for a value the comparison already decided on.
function numericBound(
  node: RawNode,
  variableName: ((id: string) => string | undefined) | undefined,
): NonNullable<SpecNode["bound"]> | undefined {
  if (!variableName) return undefined
  const name = (id: string | undefined): string | undefined => (id ? variableName(id) : undefined)
  const variables = node.boundVariables ?? {}
  const width = name(variables.size?.x?.id)
  const height = name(variables.size?.y?.id)
  const radius = name(cornerId(variables.rectangleCornerRadii) ?? variables.cornerRadius?.id)
  const gap = name(variables.itemSpacing?.id)
  const padding = PADDING_KEYS.map((key) => name(variables[key]?.id))
  const bound: NonNullable<SpecNode["bound"]> = {
    ...(width || height
      ? {
          box: {
            ...(width ? { width } : {}),
            ...(height ? { height } : {}),
          },
        }
      : {}),
    ...(radius ? { radius } : {}),
    ...(gap ? { gap } : {}),
    ...(padding.some(Boolean) ? { padding } : {}),
  }
  return Object.keys(bound).length ? bound : undefined
}

function strokesOf(
  node: RawNode,
  variableName?: (id: string) => string | undefined,
): { strokes: SpecNode["strokes"]; bound: Array<string | undefined> | undefined } {
  const { paints, ids } = keptPaints(node, "strokes", (paint) => paint.visible !== false)
  if (!paints.length) return { strokes: undefined, bound: undefined }
  return {
    strokes: paints.map((paint) => ({
      width: node.strokeWeight ?? 1,
      color: paint.type === "SOLID" ? hexOf(paint) : paint.type,
    })),
    bound: namedIds(ids, variableName),
  }
}

function fillsOf(
  node: RawNode,
  variableName?: (id: string) => string | undefined,
): { fills: SpecNode["fills"]; bound: Array<string | undefined> | undefined } {
  const { paints, ids } = keptPaints(
    node,
    "fills",
    (paint) => paint.visible !== false && paint.type === "SOLID",
  )
  if (!paints.length) return { fills: undefined, bound: undefined }
  return { fills: paints.map((paint) => hexOf(paint)), bound: namedIds(ids, variableName) }
}

function textOf(
  node: RawNode,
  variableName?: (id: string) => string | undefined,
): { text: SpecNode["text"]; bound: string | undefined } {
  if (node.type !== "TEXT") return { text: undefined, bound: undefined }
  const style = node.style ?? {}
  const lineHeight =
    style.lineHeightPx ??
    (style.lineHeightPercentFontSize != null && style.fontSize != null
      ? round2((style.lineHeightPercentFontSize / 100) * style.fontSize)
      : undefined)
  const fills = node.fills ?? []
  // The face the text draws with is the first visible solid fill, which is the
  // same index its binding is recorded at.
  const face = fills.findIndex((paint) => paint.visible !== false && paint.type === "SOLID")
  const id =
    face < 0
      ? undefined
      : (boundId(node, "fills", face) ?? node.boundVariables?.textRangeFills?.[0]?.id)
  return {
    text: {
      characters: node.characters,
      fontSize: style.fontSize,
      lineHeight,
      weight: style.fontWeight,
      cssWeight: cssWeight(style.fontWeight),
      styleName: style.fontPostScriptName ?? style.fontStyle,
      color: hexOf(fills[face]),
    },
    bound: id ? variableName?.(id) : undefined,
  }
}

const round2 = (value: number): number => Math.round(value * 100) / 100

// The two source facts the diff does not compare but a review reads: the node
// can be hidden in the file (the tree still lists it) and each axis can hug its
// content or fill its parent, which is what explains who drives a geometry.
function visibilityOf(node: RawNode): false | undefined {
  return node.visible === false ? false : undefined
}

function sizingOf(node: RawNode): SpecNode["sizing"] {
  if (!node.layoutSizingHorizontal && !node.layoutSizingVertical) return undefined
  return {
    horizontal: node.layoutSizingHorizontal,
    vertical: node.layoutSizingVertical,
  }
}

// The compact spec of one node and (bounded) its children. `at` is the node's
// offset from the spec root, so a nested subject can be compared against a DOM
// element measured from the same origin (the `compareOffset` contract).
export function nodeSpec(
  node: RawNode,
  {
    depth = 2,
    origin,
    variableName,
  }: {
    depth?: number
    origin?: { x: number; y: number }
    /** Names a bound variable id; absent, the binding is not read. */
    variableName?: (id: string) => string | undefined
  } = {},
): SpecNode {
  const box = node.absoluteBoundingBox
  const root = origin ?? (box ? { x: box.x, y: box.y } : undefined)
  const strokes = strokesOf(node, variableName)
  const fills = fillsOf(node, variableName)
  const text = textOf(node, variableName)
  const spec: SpecNode = {
    schemaVersion: SCHEMA_VERSION,
    nodeId: node.id,
    name: node.name,
    type: node.type,
    box: boxOf(node),
    at: box && root ? { x: round2(box.x - root.x), y: round2(box.y - root.y) } : undefined,
    radius: node.cornerRadius ?? undefined,
    visible: visibilityOf(node),
    sizing: sizingOf(node),
    layout: layoutOf(node),
    strokes: strokes.strokes,
    fills: fills.fills,
    text: text.text,
  }
  const bound = {
    ...(fills.bound ? { fills: fills.bound } : {}),
    ...(strokes.bound ? { strokes: strokes.bound } : {}),
    ...(text.bound ? { color: text.bound } : {}),
    ...numericBound(node, variableName),
  }
  if (Object.keys(bound).length) spec.bound = bound
  if (depth > 0 && node.children?.length) {
    spec.children = node.children.map((child) =>
      nodeSpec(child, {
        depth: depth - 1,
        origin: root,
        ...(variableName ? { variableName } : {}),
      }),
    )
  }
  return spec
}

// The axes a variant name declares (`Status=Enabled, Filled=False, *
// Required=True`): the Figma property is the key, the declared value the value.
export function variantState(name: string): Record<string, string> {
  return Object.fromEntries(
    name
      .split(",")
      .map((part) => part.trim().split("="))
      .filter((pair): pair is [string, string] => Boolean(pair[0] && pair[1]))
      .map(([key, value]) => [key.trim().replace(/^\*/, ""), value.trim()]),
  )
}

// The variant-level nodes of a published set, with their size and the state the
// name declares.
export function variantsOf(node: RawNode): VariantInfo[] {
  if (node.type !== "COMPONENT_SET") return []
  return (node.children ?? []).map((child) => ({
    nodeId: child.id,
    name: child.name,
    state: variantState(child.name),
    box: boxOf(child),
  }))
}

// One line per node, indented by depth: the anatomy read (`--compact`). It is
// derived from `nodeSpec`, so the view and the diff can never disagree, and it
// carries the two review-only facts the numeric diff skips: a hidden layer and
// the hug/fill sizing of each axis.
export function formatSpecTree(spec: SpecNode, depth = 0): string[] {
  const parts = [spec.nodeId, spec.type, JSON.stringify(spec.name)]
  if (spec.radius !== undefined) parts.push(`r=${spec.radius}`)
  if (spec.strokes) {
    parts.push(
      `stroke=${spec.strokes
        .map((stroke) => `${stroke.width}${stroke.color ? ` ${stroke.color}` : ""}`)
        .join(",")}`,
    )
  }
  if (spec.fills && spec.type !== "TEXT") parts.push(`fill=${spec.fills.join(",")}`)
  if (spec.box) parts.push(`${spec.box.width}x${spec.box.height}`)
  if (spec.at) parts.push(`@${spec.at.x},${spec.at.y}`)
  const layout: string[] = []
  if (spec.layout) {
    layout.push(spec.layout.mode)
    if (spec.layout.gap) layout.push(`gap=${spec.layout.gap}`)
    if (spec.layout.padding.some(Boolean)) layout.push(`pad=${spec.layout.padding.join("/")}`)
    if (spec.layout.align || spec.layout.counterAlign) {
      layout.push(`align=${spec.layout.align ?? "-"}/${spec.layout.counterAlign ?? "-"}`)
    }
  }
  if (spec.sizing)
    layout.push(`sizing=${spec.sizing.horizontal ?? "-"}/${spec.sizing.vertical ?? "-"}`)
  if (layout.length) parts.push(layout.join(" "))
  if (spec.text) {
    const text = spec.text
    const style = [
      text.styleName ?? "",
      text.fontSize !== undefined ? `${text.fontSize}px` : "",
      text.lineHeight !== undefined ? `lh=${text.lineHeight}` : "",
      text.color ?? "",
    ]
      .filter(Boolean)
      .join(" ")
    parts.push(`text=${JSON.stringify(text.characters)} ${style}`)
  }
  if (spec.visible === false) parts.push("hidden")
  const lines = [`${"  ".repeat(depth)}- ${parts.join(" | ")}`]
  for (const child of spec.children ?? []) lines.push(...formatSpecTree(child, depth + 1))
  return lines
}

// The same set narrowed to the variants a predicate accepts (`--device`): the
// state rules then apply inside the device, so a review names the device instead
// of reading the first variant — which is the desktop one.
export function variantsWhere(
  node: RawNode | undefined,
  predicate: (name: string, node: RawNode) => boolean,
): RawNode | undefined {
  if (!node || node.type !== "COMPONENT_SET") return node
  return {
    ...node,
    children: (node.children ?? []).filter((child) => predicate(child.name, child)),
  }
}

function matchesValue(state: Record<string, string>, token: string): boolean {
  return Object.values(state).some((value) => {
    const declared = value.toLowerCase()
    return declared === token || declared.includes(token)
  })
}

function pipeTokens(wanted: string): string[] {
  return wanted
    .split("|")
    .map((token) => token.trim())
    .filter(Boolean)
}

// One variant's declared axes against a state token: multi-axis tokens split
// by `|`, a declared value or partial token (`md`), or the natural-language
// alias for a boolean axis.
function declaresState(state: Record<string, string>, wanted: string): boolean {
  if (wanted.includes("|")) {
    // Multi-axis sets (`Device=MD Desktop, Message=Thank you page`): every
    // token must match one of the declared values.
    const tokens = pipeTokens(wanted)
    if (tokens.length && tokens.every((token) => matchesValue(state, token))) return true
  }
  if (matchesValue(state, wanted)) return true
  return (
    ("filled" === wanted && state.Filled === "True") ||
    ("empty" === wanted && state.Filled === "False")
  )
}

// `--state` narrows a set the way the source states it: exact match on a
// declared value wins; then the natural-language aliases (`filled` ->
// `Filled=True`, `empty` -> `Filled=False`) so the command line reads the way
// the source does; then a short token (`md`, `desktop`) matches the declared
// device value. Every variant that matches is returned, in declaration order.
function stateMatches(variants: VariantInfo[], state: string | undefined): VariantInfo[] {
  const wanted = (state ?? "").toLowerCase()
  if (!wanted) return variants
  if (wanted.includes("|")) {
    const tokens = pipeTokens(wanted)
    const match = variants.filter((item) =>
      tokens.every((token) => matchesValue(item.state, token)),
    )
    if (match.length) return match
  }
  const exact = variants.filter((item) =>
    Object.values(item.state).some((value) => value.toLowerCase() === wanted),
  )
  if (exact.length) return exact
  const partial = variants.filter((item) =>
    Object.values(item.state).some((value) => value.toLowerCase().includes(wanted)),
  )
  if (partial.length) return partial
  const alias = variants.filter(
    (item) =>
      ("filled" === wanted && item.state.Filled === "True") ||
      ("empty" === wanted && item.state.Filled === "False"),
  )
  if (alias.length) return alias
  // A state token the set does not declare names the case without narrowing it.
  return variants
}

// Whether any variant declares the queried state. A token that declares
// nothing is a typo or an axis this set does not carry, and a run that leaves
// every variant for it must say so instead of offering a choice it ignored.
export function stateDeclared(variants: VariantInfo[], state: string | undefined): boolean {
  const wanted = (state ?? "").toLowerCase()
  if (!wanted) return true
  return variants.some((item) => declaresState(item.state, wanted))
}

// Every variant a query leaves, so a caller can tell a decision from a guess:
// `pickVariant` keeps the first and is what the commands read, a caller that
// must not choose silently reads the list. A published node without variants (a
// plain `COMPONENT`) is its own single variant: there is no axis to select, so
// `--state` only names the case and `--variant`, when given, has to be the node
// itself.
export function variantMatches(
  node: RawNode,
  { variant, state }: { variant?: string; state?: string } = {},
): VariantInfo[] {
  const variants = variantsOf(node)
  if (!variants.length) {
    if (variant && variant !== node.id) {
      throw new UsageError(`${variant} is not a variant of ${node.id}: the node has no variants`)
    }
    return [{ nodeId: node.id, name: node.name, state: {}, box: boxOf(node) }]
  }
  if (variant) {
    const match = variants.find((item) => item.nodeId === variant)
    if (!match) throw new UsageError(`${variant} is not a variant of ${node.id}`)
    return [match]
  }
  return stateMatches(variants, state)
}

// `--state filled` / `--variant 529:6110`: the first variant the query leaves.
export function pickVariant(
  node: RawNode,
  query: { variant?: string; state?: string } = {},
): VariantInfo {
  const [first] = variantMatches(node, query)
  if (!first) throw new UsageError(`${node.id} has no variants`)
  return first
}

// The named leaves of a spec subtree, so a subject can be addressed by the layer
// name the source uses (`Label text`, `Description`, `Button`). A nested match
// carries its parent identity: the composition checks need to know which layers
// the source declares as siblings, and on which axis they are ordered.
export function namedLeaves(
  spec: SpecNode,
  name: string,
  matches: SpecNode[] = [],
  parent?: SpecNode,
): SpecNode[] {
  if (spec.name.toLowerCase() === name.toLowerCase()) {
    matches.push(
      parent ? { ...spec, parent: { name: parent.name, mode: parent.layout?.mode } } : spec,
    )
  }
  for (const child of spec.children ?? []) namedLeaves(child, name, matches, spec)
  return matches
}

// The offset of one spec node from another layer of the same tree: both sides
// live in the variant's coordinate space, so the difference is the relationship
// the DOM probe measures against the element the case declares as its origin.
export function offsetBetween(
  node: SpecNode,
  origin: SpecNode,
): { left: number; top: number } | undefined {
  if (!node.at || !origin.at) return undefined
  return { left: round2(node.at.x - origin.at.x), top: round2(node.at.y - origin.at.y) }
}
