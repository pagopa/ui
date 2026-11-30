import fs from "node:fs"
import path from "node:path"
import { z } from "zod"

import { sha256 } from "../lib/hash.ts"
import type { Workspace } from "../adapters/workspace.ts"
import { report, type CheckReport } from "../checks/report.ts"
import { formatText, readJson } from "../lib/json.ts"
import { parseSchema } from "../lib/validate.ts"
import { IconManifestSchema, type IconManifestEntry } from "../schemas/artwork.ts"
import type { LocalAsset, Registry } from "../schemas/catalogue.ts"
import { committedFile, readRegistry } from "../records/committed.ts"
import { resolveProvenance } from "./asset-provenance.ts"
import { requireBulkRule, selectRuleNodes } from "./artwork/catalogue.ts"
import { assertGeneratedModule, propertyKey } from "./artwork/generate-module.ts"
import { assertPinnedManifest, readManifest, writeManifest } from "./artwork/manifest.ts"
import {
  assertRenderedPixels,
  assertStandaloneSvg,
  pruneOrphanSvgs,
  xmlEscape as xml,
} from "./artwork/svg.ts"
import { svgToJsx } from "./artwork/svg-jsx.ts"
import { normalizeLive } from "./snapshot.ts"

const SnapshotSchema = z.looseObject({
  fileKey: z.string(),
  version: z.string().optional(),
  nodes: z
    .record(
      z.string(),
      z.looseObject({
        document: z
          .looseObject({
            id: z.string(),
            name: z.string(),
            type: z.string(),
            children: z
              .array(z.looseObject({ id: z.string(), name: z.string(), type: z.string() }))
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
})

function number(value: unknown, label: string, minimum = -Infinity, maximum = Infinity): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`Invalid ${label}`)
  }
  return value
}

type SvgPaint = {
  visible?: boolean
  type?: string
  blendMode?: string
  color?: { r: number; g: number; b: number; a?: number }
  opacity?: number
}
type SvgShape = { windingRule?: string; path?: string }
type SvgNode = {
  id: string
  type: string
  name?: string
  visible?: boolean
  isMask?: boolean
  maskType?: string
  size?: { x: number; y: number }
  relativeTransform?: number[][]
  opacity?: number
  children?: SvgNode[]
  fills?: SvgPaint[]
  strokes?: SvgPaint[]
  strokeAlign?: string
  fillGeometry?: SvgShape[]
  strokeGeometry?: SvgShape[]
  effects?: Array<{ visible?: boolean }>
  blendMode?: string
  clipsContent?: boolean
  cornerRadius?: number
  rectangleCornerRadii?: number[]
}

const SvgPaintSchema = z.looseObject({
  visible: z.boolean().optional(),
  type: z.string().optional(),
  blendMode: z.string().optional(),
  color: z
    .looseObject({ r: z.number(), g: z.number(), b: z.number(), a: z.number().optional() })
    .optional(),
  opacity: z.number().optional(),
})
const SvgShapeSchema = z.looseObject({
  windingRule: z.string().optional(),
  path: z.string().optional(),
})
const SvgNodeSchema: z.ZodType<SvgNode> = z.lazy(() =>
  z.looseObject({
    id: z.string(),
    type: z.string(),
    name: z.string().optional(),
    visible: z.boolean().optional(),
    isMask: z.boolean().optional(),
    maskType: z.string().optional(),
    size: z.looseObject({ x: z.number(), y: z.number() }).optional(),
    relativeTransform: z.array(z.array(z.number())).optional(),
    opacity: z.number().optional(),
    children: z.array(SvgNodeSchema).optional(),
    fills: z.array(SvgPaintSchema).optional(),
    strokes: z.array(SvgPaintSchema).optional(),
    strokeAlign: z.string().optional(),
    fillGeometry: z.array(SvgShapeSchema).optional(),
    strokeGeometry: z.array(SvgShapeSchema).optional(),
    effects: z.array(z.looseObject({ visible: z.boolean().optional() })).optional(),
    blendMode: z.string().optional(),
    clipsContent: z.boolean().optional(),
    cornerRadius: z.number().optional(),
    rectangleCornerRadii: z.array(z.number()).optional(),
  }),
)

class SvgRenderer {
  paths = 0
  definitionId = 0
  readonly definitions: string[] = []

  paint(
    node: SvgNode,
    geometry: SvgShape[] | undefined,
    paints: SvgPaint[] | undefined,
    alphaMask = false,
  ): string {
    const visible = (paints ?? []).filter((item) => item.visible !== false)
    if (!visible.length) return ""
    if (
      visible.length !== 1 ||
      visible[0].type !== "SOLID" ||
      (visible[0].blendMode && visible[0].blendMode !== "NORMAL")
    )
      throw new Error(`Unsupported paint on ${node.id}`)
    if (!geometry?.length) throw new Error(`Missing source geometry on ${node.id}`)
    const item = visible[0]
    const color = item.color
    if (!color) throw new Error(`Missing paint color on ${node.id}`)
    const fill =
      "#" +
      ["r", "g", "b"]
        .map((channel) =>
          Math.round(
            number(
              channel === "r" ? color.r : channel === "g" ? color.g : color.b,
              `paint channel on ${node.id}`,
              0,
              1,
            ) * 255,
          )
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    const opacity =
      number(item.opacity ?? 1, `paint opacity on ${node.id}`, 0, 1) *
      number(color.a ?? 1, `paint alpha on ${node.id}`, 0, 1)
    return geometry
      .map((shape) => {
        if (
          typeof shape.windingRule !== "string" ||
          !["NONZERO", "EVENODD"].includes(shape.windingRule) ||
          typeof shape.path !== "string" ||
          !shape.path.trim()
        )
          throw new Error(`Invalid source path on ${node.id}`)
        if (!alphaMask) this.paths += 1
        return `<path d="${xml(shape.path)}" fill="${alphaMask ? "#ffffff" : fill}" fill-opacity="${opacity}" fill-rule="${shape.windingRule === "EVENODD" ? "evenodd" : "nonzero"}"/>`
      })
      .join("")
  }

  children(node: SvgNode, alphaMask: boolean): string {
    if (node.type === "BOOLEAN_OPERATION") {
      if (!node.fillGeometry?.length && !node.strokeGeometry?.length)
        throw new Error(`Missing flattened Boolean geometry on ${node.id}`)
      return ""
    }
    const visible = (node.children ?? []).filter((child) => child.visible !== false)
    const masks = visible.filter((child) => child.isMask)
    if (!masks.length) return visible.map((child) => this.render(child, false, alphaMask)).join("")
    if (alphaMask || masks.length !== 1 || masks[0].maskType !== "ALPHA")
      throw new Error(`Unsupported source mask on ${node.id}`)
    const mask = masks[0]
    const index = visible.indexOf(mask)
    const id = `mask_${this.definitionId++}`
    const width = number(node.size?.x, `mask width on ${node.id}`, Number.MIN_VALUE)
    const height = number(node.size?.y, `mask height on ${node.id}`, Number.MIN_VALUE)
    this.definitions.push(
      `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" style="mask-type:alpha">${this.render(mask, false, true)}</mask>`,
    )
    const before = visible
      .slice(0, index)
      .map((child) => this.render(child))
      .join("")
    const masked = visible
      .slice(index + 1)
      .map((child) => this.render(child))
      .join("")
    return `${before}<g mask="url(#${id})">${masked}</g>`
  }

  clip(node: SvgNode, content: string): string {
    if (!node.clipsContent) return content
    const id = `clip_${this.definitionId++}`
    let shape: string
    if (node.fillGeometry?.length) {
      shape = this.paint(
        node,
        node.fillGeometry,
        [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }],
        true,
      )
    } else {
      if (node.cornerRadius || (node.rectangleCornerRadii ?? []).some((radius) => radius))
        throw new Error(`Missing rounded clipping geometry on ${node.id}`)
      const width = number(node.size?.x, `clip width on ${node.id}`, Number.MIN_VALUE)
      const height = number(node.size?.y, `clip height on ${node.id}`, Number.MIN_VALUE)
      shape = `<rect width="${width}" height="${height}"/>`
    }
    this.definitions.push(`<clipPath id="${id}">${shape}</clipPath>`)
    return `<g clip-path="url(#${id})">${content}</g>`
  }

  render(node: SvgNode, root = false, alphaMask = false): string {
    if (node.visible === false) return ""
    const supported = [
      "COMPONENT",
      "VECTOR",
      "RECTANGLE",
      "BOOLEAN_OPERATION",
      "FRAME",
      "GROUP",
      "INSTANCE",
    ]
    if (
      !supported.includes(node.type) ||
      (node.isMask && !alphaMask) ||
      (node.effects ?? []).some((effect) => effect.visible !== false) ||
      (node.blendMode && !["NORMAL", "PASS_THROUGH"].includes(node.blendMode))
    ) {
      throw new Error(`Unsupported source node ${node.id}: ${node.type}`)
    }
    const transform = node.relativeTransform
    if (
      !Array.isArray(transform) ||
      transform.length !== 2 ||
      transform.some((row) => !Array.isArray(row) || row.length !== 3)
    ) {
      throw new Error(`Missing source transform on ${node.id}`)
    }
    const [a, c, x, b, d, y] = transform
      .flat()
      .map((value) => number(value, `transform on ${node.id}`))
    const opacity = number(node.opacity ?? 1, `node opacity on ${node.id}`, 0, 1)
    let stroke = this.paint(node, node.strokeGeometry, node.strokes, alphaMask)
    if (stroke && node.strokeAlign === "INSIDE" && node.fillGeometry?.length) {
      const id = `clip_${this.definitionId++}`
      const fill = this.paint(
        node,
        node.fillGeometry,
        [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }],
        true,
      )
      this.definitions.push(`<clipPath id="${id}">${fill}</clipPath>`)
      stroke = `<g clip-path="url(#${id})">${stroke}</g>`
    }
    const fill = this.paint(node, node.fillGeometry, node.fills, alphaMask)
    return `<g transform="matrix(${a} ${b} ${c} ${d} ${root ? 0 : x} ${root ? 0 : y})" opacity="${opacity}">${fill}${stroke}${this.clip(node, this.children(node, alphaMask))}</g>`
  }

  document(document: SvgNode): string {
    const width = number(document.size?.x, `width on ${document.id}`, Number.MIN_VALUE)
    const height = number(document.size?.y, `height on ${document.id}`, Number.MIN_VALUE)
    const content = this.render(document, true)
    if (!this.paths) throw new Error(`Icon ${document.id} has no source artwork`)
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">${this.definitions.length ? `<defs>${this.definitions.join("")}</defs>` : ""}${content}</svg>\n`
  }
}

function svg(value: unknown): string {
  return new SvgRenderer().document(parseSchema(SvgNodeSchema, value, "source document"))
}

function localAssets(registry: Registry): Record<string, LocalAsset> {
  const policies: Record<string, LocalAsset> = {}
  for (const [id, entry] of Object.entries(registry.entries)) {
    if (!entry.localAsset) continue
    if (
      !/^\d+:\d+$/.test(id) ||
      entry.target?.export !== "PagoPAIcon" ||
      !["image", "mask"].includes(entry.localAsset.rendering)
    ) {
      throw new Error(`Invalid local icon policy for ${id}`)
    }
    policies[id] = entry.localAsset
  }
  if (!Object.keys(policies).length) throw new Error("No local icon asset policies in the registry")
  return policies
}

export interface IconOptions {
  input?: string
}

export async function checkIcons(
  workspace: Workspace,
  options: IconOptions = {},
): Promise<CheckReport> {
  try {
    const result = await runIcons(workspace, "check", options.input)
    return report("icons", result)
  } catch (error) {
    return report("icons", "published icon identities and artwork must agree", [messageOf(error)])
  }
}

export async function updateIcons(workspace: Workspace, input: string): Promise<string> {
  return runIcons(workspace, "write", input)
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function figmaFileKey(workspace: Workspace): string {
  const file = fs.readFileSync(workspace.path("src/catalog/figma/file.ts"), "utf8")
  const match = file.match(/FIGMA_FILE_KEY\s*=\s*["']([^"']+)["']/)
  if (!match?.[1]) throw new Error("src/catalog/figma/file.ts must export a literal FIGMA_FILE_KEY")
  return match[1]
}

type IconContext = {
  fileKey: string
  snapshot: z.infer<typeof SnapshotSchema>
  nodes: ReturnType<typeof normalizeLive>
  policies: Record<string, LocalAsset>
  provenanceByNode: Map<string, IconManifestEntry["provenance"]>
  directory: string
  componentsDirectory: string
  sourceFile: string
  manifestFile: string
  previousManifest: z.infer<typeof IconManifestSchema> | undefined
}

function loadIconContext(workspace: Workspace, input?: string): IconContext {
  const fileKey = figmaFileKey(workspace)
  const snapshot = parseSchema(
    SnapshotSchema,
    readJson(committedFile("inventory", workspace.root, input)),
    "icon snapshot",
  )
  if (
    snapshot.fileKey !== fileKey ||
    ((snapshot.nodes || snapshot.version !== undefined) &&
      (typeof snapshot.version !== "string" || !snapshot.version))
  ) {
    throw new Error(
      "Local icons require the configured Figma file and a pinned version for full source exports",
    )
  }
  const registry = readRegistry(workspace.root)
  const policies = localAssets(registry)
  const rule = requireBulkRule(registry, "figmaIconNames", "Local icons")
  if (!/^\d+:\d+$/.test(rule.pageId))
    throw new Error("Local icons require one identity-keyed catalogue page rule")
  const provenanceByNode = resolveProvenance(rule, new Set(Object.keys(policies)))
  const nodes = selectRuleNodes(registry, rule, normalizeLive(snapshot, { workspace }), workspace)
  if (
    !nodes.length ||
    nodes
      .map((node) => node.nodeId)
      .sort()
      .join() !== Object.keys(policies).sort().join()
  ) {
    throw new Error("Every published icon identity must have a local source asset policy")
  }
  const directory = path.join(workspace.artworkRoot, "src/assets/figma-icons")
  const componentsDirectory = path.join(workspace.root, "src/components/icons/generated")
  const sourceFile = path.join(workspace.artworkRoot, "src/components/icons/icon-assets.ts")
  const manifestFile = path.join(directory, "manifest.json")
  const previousManifest = readManifest(manifestFile, IconManifestSchema)
  assertPinnedManifest(previousManifest, fileKey, "Local icon provenance")
  return {
    fileKey,
    snapshot,
    nodes,
    policies,
    provenanceByNode,
    directory,
    componentsDirectory,
    sourceFile,
    manifestFile,
    previousManifest,
  }
}

function expectedIconEntry(
  context: IconContext,
  mode: "write" | "check",
  node: ReturnType<typeof normalizeLive>[number],
  rendered: Map<string, string>,
  publicNames: Set<string>,
): IconManifestEntry {
  const policy = context.policies[node.nodeId]
  if (!policy) throw new Error(`Invalid local icon policy for ${node.nodeId}`)
  const aliases = policy.aliases ?? {}
  const defaultVariantNodeId = policy.defaultVariantNodeId ?? node.nodeId
  if (
    !node.designFingerprint ||
    !/^\d+:\d+$/.test(defaultVariantNodeId) ||
    Object.entries(aliases).some(
      ([name, id]) => !/^[a-z][a-z0-9-]*$/.test(name) || !/^\d+:\d+$/.test(id),
    )
  ) {
    throw new Error(`Invalid local icon variant policy for ${node.nodeId}`)
  }
  const variantIds = [...new Set([defaultVariantNodeId, ...Object.values(aliases)])].sort()
  const document = context.snapshot.nodes?.[node.nodeId]?.document
  if (mode === "write" && !document) throw new Error(`Missing full source document ${node.nodeId}`)
  if (document) renderIconVariants(node, document, variantIds, defaultVariantNodeId, rendered)
  const name = context.previousManifest?.entries[node.nodeId]?.name ?? node.name
  if (!name.trim() || publicNames.has(name))
    throw new Error(`Local icon ${node.nodeId} requires a unique public name`)
  publicNames.add(name)
  const provenance = context.provenanceByNode.get(node.nodeId)
  if (!provenance) throw new Error(`Missing provenance for local icon ${node.nodeId}`)
  if (!node.contractFingerprint)
    throw new Error(`Missing contract fingerprint for local icon ${node.nodeId}`)
  return {
    name,
    rendering: policy.rendering,
    kind: policy.rendering === "image" ? "logo" : "glyph",
    designFingerprint: node.designFingerprint,
    contractFingerprint: node.contractFingerprint,
    defaultVariantNodeId,
    aliases,
    provenance,
    variants: Object.fromEntries(
      variantIds.map((id) => [id, { nodeId: id, file: `${id.replace(":", "-")}.svg` }]),
    ),
  }
}

function renderIconVariants(
  node: ReturnType<typeof normalizeLive>[number],
  document: NonNullable<z.infer<typeof SnapshotSchema>["nodes"]>[string]["document"],
  variantIds: string[],
  defaultVariantNodeId: string,
  rendered: Map<string, string>,
): void {
  if (!document) return
  const variants = document.type === "COMPONENT_SET" ? (document.children ?? []) : [document]
  if (
    !variants.length ||
    variants.some((variant) => variant.type !== "COMPONENT") ||
    variants
      .map((variant) => variant.id)
      .sort()
      .join() !== variantIds.join()
  ) {
    const published = variants.map((variant) => `${variant.name} (${variant.id})`).sort()
    throw new Error(
      `Unsupported source variants for ${node.nodeId}: source publishes ${published.join(", ") || "none"}; review defaultVariantNodeId and aliases in the localAsset policy (expected ${variantIds.join(", ")})`,
    )
  }
  if (document.type === "COMPONENT_SET") {
    const defaults = Object.entries(node.properties ?? {}).filter(
      ([, property]) => property.type === "VARIANT",
    )
    const matches = variants.filter((variant) =>
      defaults.every(([key, property]) =>
        property.type === "VARIANT"
          ? variant.name.split(", ").includes(`${key}=${property.defaultValue}`)
          : false,
      ),
    )
    if (!defaults.length || matches.length !== 1 || matches[0]?.id !== defaultVariantNodeId) {
      throw new Error(`Local icon ${node.nodeId} must retain its source default variant identity`)
    }
  }
  for (const variant of variants) rendered.set(variant.id, svg(variant))
}

function expectedIconEntries(
  context: IconContext,
  mode: "write" | "check",
): { expected: Record<string, IconManifestEntry>; rendered: Map<string, string> } {
  const expected: Record<string, IconManifestEntry> = {}
  const rendered = new Map<string, string>()
  const publicNames = new Set<string>()
  for (const node of context.nodes) {
    expected[node.nodeId] = expectedIconEntry(context, mode, node, rendered, publicNames)
  }
  return { expected, rendered }
}

async function verifyIconSources(
  mode: "write" | "check",
  expected: Record<string, IconManifestEntry>,
  manifest: z.infer<typeof IconManifestSchema> | undefined,
  directory: string,
  rendered: Map<string, string>,
): Promise<Map<string, string>> {
  const sources = new Map<string, string>()
  if (mode === "check") {
    if (!manifest)
      throw new Error(
        'Missing local icon asset manifest; run "ui-cli update icons --input <snapshot>"',
      )
    if (Object.keys(manifest.entries).sort().join() !== Object.keys(expected).sort().join()) {
      throw new Error("Local icon manifest identities do not match the registry")
    }
  }
  for (const [id, entry] of Object.entries(expected)) {
    verifyIconManifestEntry(id, entry, manifest)
    for (const [variantId, variant] of Object.entries(entry.variants)) {
      const source =
        mode === "check"
          ? fs.readFileSync(path.join(directory, variant.file), "utf8")
          : rendered.get(variantId)
      if (!source) throw new Error(`Missing local icon artwork for ${variantId}`)
      sources.set(variantId, source)
      assertStandaloneSvg(source, variantId)
      verifyIconVariant(id, variantId, variant, source, manifest, rendered)
      await assertRenderedPixels(source, variantId)
      variant.sha256 = sha256(source)
    }
  }
  return sources
}

function verifyIconManifestEntry(
  id: string,
  entry: IconManifestEntry,
  manifest: z.infer<typeof IconManifestSchema> | undefined,
): void {
  if (!manifest) return
  const actual = manifest.entries[id]
  if (!actual) throw new Error(`Local icon ${id} is missing from the manifest`)
  for (const key of [
    "name",
    "rendering",
    "kind",
    "designFingerprint",
    "contractFingerprint",
    "defaultVariantNodeId",
    "aliases",
    "provenance",
  ] as const) {
    if (JSON.stringify(actual[key]) !== JSON.stringify(entry[key]))
      throw new Error(`Stale local icon evidence for ${id}: ${key}`)
  }
  if (Object.keys(actual.variants).sort().join() !== Object.keys(entry.variants).sort().join()) {
    throw new Error(`Local icon ${id} has incomplete variant identities`)
  }
}

function verifyIconVariant(
  id: string,
  variantId: string,
  variant: IconManifestEntry["variants"][string],
  source: string,
  manifest: z.infer<typeof IconManifestSchema> | undefined,
  rendered: Map<string, string>,
): void {
  if (!manifest) return
  const actual = manifest.entries[id]?.variants[variantId]
  if (
    !actual ||
    actual.nodeId !== variantId ||
    actual.file !== variant.file ||
    actual.sha256 !== sha256(source)
  ) {
    throw new Error(`Local icon ${variantId} identity or checksum mismatch`)
  }
  if (rendered.has(variantId) && rendered.get(variantId) !== source) {
    throw new Error(`Local icon ${variantId} does not reproduce its pinned source geometry`)
  }
}

function generateIconModule(expected: Record<string, IconManifestEntry>): string {
  const declarations: string[] = []
  const byName: string[] = []
  const variantsByType: string[] = []
  for (const [id, entry] of Object.entries(expected).sort(([a], [b]) => a.localeCompare(b))) {
    const variants: string[] = []
    for (const variant of Object.values(entry.variants)) {
      variants.push(
        `${JSON.stringify(variant.nodeId)}: { nodeId: ${JSON.stringify(variant.nodeId)}, file: ${JSON.stringify(variant.file)} }`,
      )
    }
    const aliases = Object.entries(entry.aliases).map(
      ([name, nodeId]) => `${propertyKey(name)}: ${JSON.stringify(nodeId)}`,
    )
    declarations.push(
      `${JSON.stringify(id)}: { name: ${JSON.stringify(entry.name)}, rendering: ${JSON.stringify(entry.rendering)}, defaultVariantNodeId: ${JSON.stringify(entry.defaultVariantNodeId)}, aliases: { ${aliases.join(", ")} }, variants: { ${variants.join(", ")} } }`,
    )
    const names = Object.keys(entry.aliases).sort()
    byName.push(`${propertyKey(entry.name)}: iconAssets[${JSON.stringify(id)}]`)
    variantsByType.push(
      `  ${propertyKey(entry.name)}: ${names.length ? names.map((name) => JSON.stringify(name)).join(" | ") : "never"}`,
    )
  }
  byName.sort()
  variantsByType.sort()
  return `// Generated from pinned source geometry by packages/ui-cli/src/figma/icons.ts; keys are nodeIds.\nimport type { FigmaIconName } from "./figma-inventory"\n\nexport type IconAsset = {\n  name: FigmaIconName\n  rendering: "image" | "mask"\n  defaultVariantNodeId: string\n  aliases: Partial<Record<string, string>>\n  variants: Record<string, { nodeId: string; file: string }>\n}\n\nexport const iconAssets: Record<string, IconAsset> = {\n${declarations.join(",\n")}\n}\n\n/** Public-name index of the node-keyed catalogue; exhaustive by construction. */\nexport const iconAssetsByName = {\n${byName.join(",\n")}\n} as const satisfies Record<FigmaIconName, IconAsset>\n\n/** Variant aliases published by each icon (\`never\` when the identity has none). */\nexport type IconVariantsByName = {\n${variantsByType.join("\n")}\n}\n`
}

const GENERATED_MARKER =
  "// Generated from pinned source geometry by packages/ui-cli/src/figma/icons.ts; do not edit."

// The identifier `svgToJsx` compiles surviving artwork ids against. It is bound
// per render, not per module, so two instances of one glyph never collide.
// React 19 hands `useId()` «r0»-shaped values: the guillemets are legal in the
// attribute React writes and not in a DOM id an artwork reference can point at,
// so the binding strips them before the artwork concatenates anything onto it.
const ID_NAMESPACE = "uid"
const ID_SCOPE = `const ${ID_NAMESPACE} = useId().replace(/[^a-zA-Z0-9_-]/g, "")`

function camelName(value: string): string {
  const [first, ...rest] = value.split("-")
  return `${first ?? ""}${rest.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("")}`
}

function pascalName(value: string): string {
  return value
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("")
}

function kebabName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

type IconComponentPlan = {
  slug: string
  exportName: string
  name: string
  variants: { nodeId: string; exportName: string; alias: string | undefined }[]
}

function uniqueName(base: string, taken: Set<string>): string {
  let candidate = base
  for (let index = 2; taken.has(candidate); index += 1) candidate = `${base}${index}`
  taken.add(candidate)
  return candidate
}

// A slug and an export name are public API, so a collision is a source defect to
// resolve, not something to paper over with a suffix: the duplicate the suffix
// left behind (`send2` next to the `SEND` logo) named nothing a consumer could
// have guessed.
function publicName(base: string, taken: Set<string>, source: string): string {
  if (taken.has(base)) {
    throw new Error(
      `Icon identity ${source} publishes the public name "${base}", already taken; give it a distinct source name`,
    )
  }
  taken.add(base)
  return base
}

/**
 * Canonical names for the source identities whose own name cannot be public: a
 * layer named after a language built-in (`error` exports `Error`, which shadows
 * the global) or a brand mark competing with the glyph of the same word (`SEND`
 * claimed the `send` slug, pushing the glyph to `send2`). Keyed by node id, so
 * it survives renames on the Figma side.
 */
const ICON_CANONICAL_NAMES: Record<string, string> = {
  "98:1162": "error_circle",
  "8717:781": "SEND logo",
}

function canonicalIconName(nodeId: string, source: string): string {
  return ICON_CANONICAL_NAMES[nodeId] ?? source
}

// The language built-ins an export would shadow. A DOM interface (`Event`,
// `Image`) is a global too, but it is a platform name a component can own
// without surprising anyone reading `import { Event }`.
const LANGUAGE_GLOBALS = new Set([
  "AggregateError",
  "Array",
  "BigInt",
  "Boolean",
  "Date",
  "Error",
  "EvalError",
  "Function",
  "JSON",
  "Map",
  "Math",
  "Number",
  "Object",
  "Promise",
  "Proxy",
  "RangeError",
  "ReferenceError",
  "Reflect",
  "RegExp",
  "Set",
  "String",
  "Symbol",
  "SyntaxError",
  "TypeError",
  "URIError",
  "WeakMap",
  "WeakSet",
])

function iconComponentPlans(expected: Record<string, IconManifestEntry>): IconComponentPlan[] {
  const slugs = new Set<string>()
  const exports = new Set<string>()
  return Object.keys(expected)
    .sort()
    .map((id) => {
      const entry = expected[id]
      if (!entry) throw new Error(`Missing local icon entry for ${id}`)
      // Preferences decide which alias names a variant; the first decides it.
      const aliasByNode = new Map<string, string>()
      for (const [alias, nodeId] of Object.entries(entry.aliases).sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        if (!aliasByNode.has(nodeId)) aliasByNode.set(nodeId, alias)
      }
      // The default variant owns `Default`, which the module also exports.
      const variantNames = new Set<string>()
      const variants = Object.keys(entry.variants)
        .sort()
        .map((nodeId) => {
          const alias = aliasByNode.get(nodeId)
          const base =
            nodeId === entry.defaultVariantNodeId
              ? uniqueName("Default", variantNames)
              : uniqueName(pascalName(alias ?? `variant ${nodeId}`), variantNames)
          return { nodeId, exportName: base, alias }
        })
      const canonical = canonicalIconName(id, entry.name)
      const exportName = pascalName(canonical)
      if (LANGUAGE_GLOBALS.has(exportName)) {
        throw new Error(
          `Icon identity ${id} would export "${exportName}", which shadows a language built-in; name it in ICON_CANONICAL_NAMES`,
        )
      }
      return {
        slug: publicName(kebabName(canonical), slugs, id),
        exportName: publicName(exportName, exports, id),
        name: entry.name,
        variants,
      }
    })
}

function iconComponentModule(
  entry: IconManifestEntry,
  plan: IconComponentPlan,
  sources: Map<string, string>,
): string {
  // Artwork that keeps an id makes its module read render-time state, so the
  // module is a client module and says so; the other glyphs stay render-neutral.
  let declaresIds = false
  const components = plan.variants.map(({ nodeId, exportName, alias }) => {
    const source = sources.get(nodeId)
    if (!source) throw new Error(`Missing local icon artwork for ${nodeId}`)
    const element = svgToJsx(source, {
      monochrome: entry.rendering !== "image",
      namespace: ID_NAMESPACE,
      suffix: `data-figma-node-id="${nodeId}" {...props}`,
    })
    if (element.declaresIds) declaresIds = true
    // The namespace is derived per render, so two instances of one glyph, or two
    // glyphs on one page, never resolve each other's definitions.
    const scope = element.declaresIds ? `  ${ID_SCOPE}\n` : ""
    const description = alias ? `the \`${alias}\` variant` : "the default variant"
    // Two exports per variant: the drawing the registry hands to `Icon`, and the
    // component a consumer imports from the subpath. The second is the first
    // inside the shell, so `@pagopa/ui/icons/<slug>` cannot ship a bare `svg`
    // that loses the box, the decoration default and the `pagopa-icon` hook. The
    // wrapper adds no text: a `decorative={false}` call passes `label`, exactly
    // as `Icon` asks it to, and `PagoPAIcon` is the surface that can fall back to
    // the name it was given.
    return `/** The \`${nodeId}\` drawing, in the source coordinate space. */\nfunction ${exportName}Glyph(props: SVGProps<SVGSVGElement>) {\n${scope}  return (\n    ${element.markup}\n  )\n}\n\n/** \`${plan.name}\`: ${description}, in the shared icon box. */\nexport function ${exportName}(props: GlyphProps) {\n  return <Icon {...props} source={${exportName}Glyph} />\n}`
  })
  const variants = plan.variants
    .map(({ nodeId, exportName }) => `  "${nodeId}": ${exportName}Glyph,`)
    .join("\n")
  const fallback =
    plan.variants.find((variant) => variant.nodeId === entry.defaultVariantNodeId) ??
    plan.variants[0]
  const directive = declaresIds ? '"use client"\n\n' : ""
  const imports = declaresIds
    ? `import { useId, type SVGProps } from "react"`
    : `import type { SVGProps } from "react"`
  return `${directive}${GENERATED_MARKER}\n${imports}\n\nimport { Icon, type GlyphProps } from "../icon"\nimport type { IconVariantComponents } from "./types"\n\n// \`${plan.name}\` as inline SVG: one component per pinned variant, so a bundle\n// that imports one of them carries no other icon artwork.\n${components.join("\n\n")}\n\n/**\n * Every pinned variant of \`${plan.name}\`, keyed by source node id. The registry\n * resolves a runtime name to one of these drawings, which \`Icon\` owns the box\n * for; the exports above are the same drawings with that box already applied.\n */\nexport const variants: IconVariantComponents = {\n${variants}\n}\n\nexport default ${fallback?.exportName ?? plan.exportName}\n`
}

function generateIconComponents(
  expected: Record<string, IconManifestEntry>,
  sources: Map<string, string>,
): Map<string, string> {
  const plans = iconComponentPlans(expected)
  const files = new Map<string, string>()
  files.set(
    "types.ts",
    `${GENERATED_MARKER}\nimport type { ReactElement, SVGProps } from "react"\n\n/** One pinned variant of a published icon, painted with \`currentColor\`. */\nexport type IconComponent = (props: SVGProps<SVGSVGElement>) => ReactElement\n\n/** The pinned variants of one published icon, keyed by source node id. */\nexport type IconVariantComponents = Record<string, IconComponent>\n`,
  )
  // The binding is a module identifier, not a display name: a slug that spells a
  // reserved word (`delete`, `switch`) takes a suffix so the module still parses.
  const bindings = new Map(plans.map((plan) => [plan.slug, `${camelName(plan.slug)}Variants`]))
  const registry = plans.map(
    (plan) => `import { variants as ${bindings.get(plan.slug)} } from "./${plan.slug}"`,
  )
  const entries = plans.map((plan) => `  ${propertyKey(plan.name)}: ${bindings.get(plan.slug)},`)
  files.set(
    "registry.ts",
    `${GENERATED_MARKER}\nimport type { FigmaIconName } from "pagopa-ui-artwork"\n\nimport type { IconVariantComponents } from "./types"\n${registry.join("\n")}\n\n/**\n * Every published icon variant, by public name and pinned source node id. It is\n * the only module that imports the whole family: \`@pagopa/ui/icons\` exposes the\n * named components, so a consumer importing one of them ships one component.\n */\nexport const iconVariantsByName: Record<FigmaIconName, IconVariantComponents> = {\n${entries.join("\n")}\n}\n`,
  )
  files.set(
    "index.ts",
    `${GENERATED_MARKER}\n${plans
      .map((plan) => `export { default as ${plan.exportName} } from "./${plan.slug}"`)
      .join("\n")}\n`,
  )
  for (const plan of plans) {
    const entry = Object.entries(expected).find(([, value]) => value.name === plan.name)
    if (!entry) throw new Error(`Missing local icon entry for ${plan.name}`)
    files.set(`${plan.slug}.tsx`, iconComponentModule(entry[1], plan, sources))
  }
  return files
}

function writeGeneratedIconFiles(context: IconContext, files: Map<string, string>): void {
  const written = new Set<string>()
  fs.mkdirSync(context.componentsDirectory, { recursive: true })
  for (const [file, source] of files) {
    const target = path.join(context.componentsDirectory, file)
    fs.writeFileSync(target, source)
    written.add(path.resolve(target))
  }
  for (const entry of fs.readdirSync(context.componentsDirectory, { withFileTypes: true })) {
    const target = path.join(context.componentsDirectory, entry.name)
    if (entry.isFile() && !written.has(path.resolve(target))) fs.rmSync(target)
  }
}

function assertGeneratedIconFiles(context: IconContext, files: Map<string, string>): void {
  for (const [file, source] of files) {
    const target = path.join(context.componentsDirectory, file)
    if (!fs.existsSync(target))
      throw new Error(
        `Missing local icon component ${file}; run "ui-cli update icons --input <snapshot>"`,
      )
    assertGeneratedModule(target, source, `Local icon component ${file}`)
  }
  for (const file of fs.readdirSync(context.componentsDirectory)) {
    if (!files.has(file))
      throw new Error(
        `Stale local icon component ${file}; run "ui-cli update icons --input <snapshot>"`,
      )
  }
}

function writeIconFiles(
  context: IconContext,
  manifest: z.infer<typeof IconManifestSchema>,
  expected: Record<string, IconManifestEntry>,
  rendered: Map<string, string>,
  source: string,
): void {
  fs.mkdirSync(context.directory, { recursive: true })
  const written = new Set<string>()
  for (const entry of Object.values(expected)) {
    for (const variant of Object.values(entry.variants)) {
      const art = rendered.get(variant.nodeId)
      if (!art) throw new Error(`Missing rendered icon ${variant.nodeId}`)
      fs.writeFileSync(path.join(context.directory, variant.file), art)
      written.add(variant.file)
    }
  }
  pruneOrphanSvgs(context.directory, written)
  writeManifest(context.manifestFile, manifest)
  fs.mkdirSync(path.dirname(context.sourceFile), { recursive: true })
  fs.writeFileSync(context.sourceFile, source)
}

async function runIcons(
  workspace: Workspace,
  mode: "write" | "check",
  input?: string,
): Promise<string> {
  const context = loadIconContext(workspace, input)
  const { expected, rendered } = expectedIconEntries(context, mode)
  const manifest = mode === "check" ? context.previousManifest : undefined
  const sources = await verifyIconSources(mode, expected, manifest, context.directory, rendered)
  const outputManifest = manifest ?? {
    fileKey: context.fileKey,
    version: context.snapshot.version ?? "",
    entries: expected,
  }
  // A generated source file is compared byte for byte by the check mode, so it
  // is written the way the format gate expects it, never as one long line.
  const source = formatText(generateIconModule(expected), context.sourceFile)
  const components = generateIconComponents(expected, sources)
  if (mode === "check") {
    assertGeneratedModule(context.sourceFile, source, "Generated local icon module")
    assertGeneratedIconFiles(context, components)
  } else {
    writeIconFiles(context, outputManifest, expected, rendered, source)
    writeGeneratedIconFiles(context, components)
  }
  const variants = Object.values(expected).reduce(
    (count, entry) => count + Object.keys(entry.variants).length,
    0,
  )
  return `Local icons ${mode}: ${context.nodes.length} roots, ${variants} standalone SVG variants`
}

export { generateIconComponents, generateIconModule, iconComponentPlans, svg }
