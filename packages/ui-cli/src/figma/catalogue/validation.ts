import type { Workspace } from "../../adapters/workspace.ts"
import { readDevicePolicy } from "../../records/committed.ts"
import {
  NOTE_LENGTH_CEILING,
  NOTE_LENGTH_LIMIT,
  registryNotes,
  type Inventory,
  type InventoryNode,
  type PageSurface,
  type Registry,
} from "../../schemas/catalogue.ts"
import type { DevicePolicy } from "../../schemas/devices.ts"
import { checkDevicePolicy, deviceAxes, type DeviceStats } from "../devices.ts"
import { fileKeyFromSource } from "../snapshot.ts"
import {
  checkPageSurface,
  loadPageSurface,
  PAGE_SURFACE_PATH,
  surfacePending,
  surfaceUncensused,
  type SurfacePending,
  type SurfaceStats,
  type SurfaceUncensused,
} from "../surface.ts"

const CATALOGUE_GATE = "pnpm nx run pagopa-ui:check:catalogue"

export type ValidationResult = { errors: string[]; warnings: string[] }
export type DeviceValidation = ValidationResult & {
  policy: DevicePolicy | null
  stats: DeviceStats | null
}
export type SurfaceValidation = ValidationResult & {
  stats: SurfaceStats | null
  waiting: SurfacePending[]
  uncensused: SurfaceUncensused[]
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function validateInventoryMetadata(
  workspace: Workspace,
  inventory: Inventory,
): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const fileKey = fileKeyFromSource(workspace)
  if (!fileKey) errors.push("src/catalog/figma/file.ts: FIGMA_FILE_KEY not found")
  else if (fileKey !== inventory.fileKey)
    errors.push("src/catalog/figma/file.ts: FIGMA_FILE_KEY != inventory.fileKey")
  const syncedAt = Date.parse(inventory.syncedAt)
  if (Number.isFinite(syncedAt)) {
    const ageDays = Math.floor((Date.now() - syncedAt) / 86_400_000)
    if (ageDays > 30)
      warnings.push(
        `inventory snapshot is ${ageDays} days old — reconcile with the live file (pnpm ui-cli figma triage)`,
      )
  }
  return { errors, warnings }
}

export function validateDeviceVocabulary(
  workspace: Workspace,
  nodes: InventoryNode[],
): DeviceValidation {
  try {
    const policy = readDevicePolicy(workspace.root)
    const result = checkDevicePolicy(policy, nodes)
    return { policy, stats: result.stats, errors: result.errors, warnings: result.warnings }
  } catch (error) {
    return { policy: null, stats: null, errors: [errorMessage(error)], warnings: [] }
  }
}

export function validatePageSurface(
  workspace: Workspace,
  surface: PageSurface | null,
  nodes: InventoryNode[],
  registry: Registry,
  policy: DevicePolicy | null,
  fileKey: string | null,
): SurfaceValidation {
  try {
    const census = surface ?? loadPageSurface(workspace.path(PAGE_SURFACE_PATH))
    const result = checkPageSurface(census, {
      nodes,
      registry,
      fileKey: fileKey ?? "",
      devices: Object.keys(policy?.devices ?? {}),
    })
    return {
      errors: result.errors,
      warnings: result.warnings,
      stats: result.stats,
      waiting: surfacePending(census),
      uncensused: surfaceUncensused(census, nodes),
    }
  } catch (error) {
    return {
      errors: [errorMessage(error)],
      warnings: [],
      stats: null,
      waiting: [],
      uncensused: [],
    }
  }
}

// The limit is what a writer is held to; the ceiling is what the file is held
// to. Notes already past the limit stay reported with their count, so the residue
// is visible, but one more than the ceiling stops the branch: it can only come
// from an edit that bypassed `record`.
export function noteLengthFindings(registry: Registry): ValidationResult {
  const notes = registryNotes(registry)
  const long = notes.filter((note) => note.length > NOTE_LENGTH_LIMIT).length
  const errors: string[] = []
  const warnings: string[] = []
  if (long > NOTE_LENGTH_CEILING) {
    errors.push(
      `${long} of ${notes.length} registry notes exceed ${NOTE_LENGTH_LIMIT} characters, the ceiling is ${NOTE_LENGTH_CEILING} — shorten the notes you edited with \`pnpm ui-cli record\`, then run \`${CATALOGUE_GATE}\``,
    )
  } else {
    const lower =
      long < NOTE_LENGTH_CEILING
        ? `; lower NOTE_LENGTH_CEILING from ${NOTE_LENGTH_CEILING} to ${long} in packages/ui-cli/src/schemas/catalogue.ts`
        : ""
    if (long > 0)
      warnings.push(
        `${long} of ${notes.length} registry notes exceed ${NOTE_LENGTH_LIMIT} characters — shorten them with \`pnpm ui-cli record\`${lower}`,
      )
    else if (lower)
      warnings.push(`no registry note exceeds ${NOTE_LENGTH_LIMIT} characters${lower}`)
  }
  return { errors, warnings }
}

// The variant → prop translation is what a consuming agent renders from, so an
// implemented set that has variant axes and no recorded map leaves it guessing
// a prop name from a layer name. Device axes are not props: the device policy
// owns them. `--props '{}'` is the declaration that no axis has a prop.
export function propsMapWarnings(
  nodes: InventoryNode[],
  registry: Registry,
  policy: DevicePolicy | null,
): string[] {
  const unmapped: string[] = []
  let withAxes = 0
  for (const node of nodes) {
    const entry = registry.entries[node.nodeId]
    if (node.type !== "COMPONENT_SET" || entry?.status !== "implemented") continue
    const device = new Set(policy ? deviceAxes(policy, node).map((axis) => axis.name) : [])
    const hasAxis = Object.entries(node.properties ?? {}).some(
      ([name, property]) =>
        property.type === "VARIANT" && property.variantOptions.length > 1 && !device.has(name),
    )
    if (!hasAxis) continue
    withAxes += 1
    if (!entry.target?.props) unmapped.push(node.nodeId)
  }
  if (!unmapped.length) return []
  const first = unmapped.slice(0, 5).join(", ")
  return [
    `${unmapped.length} of ${withAxes} implemented sets with a variant axis record no prop map (first: ${first}) — map them with \`pnpm ui-cli record <node> --props\`, or \`--props '{}'\` when no axis has a prop`,
  ]
}
