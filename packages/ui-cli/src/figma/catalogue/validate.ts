import type { Workspace } from "../../adapters/workspace.ts"
import type { Registry } from "../../schemas/catalogue.ts"
import type { DevicePolicy } from "../../schemas/devices.ts"
import { fileKeyFromSource } from "../snapshot.ts"
import type { CatalogueBase } from "./load.ts"
import {
  type CatalogueCandidate,
  type CatalogueSources,
  createCatalogueSources,
} from "./context.ts"
import { type SurfacePending, type SurfaceStats, type SurfaceUncensused } from "../surface.ts"
import { type DeviceStats } from "../devices.ts"
import { staleStoryTitles } from "../stories.ts"
import {
  validateBulkRules,
  validateIconNames,
  validatePublicApi,
  validateRegistry,
  findUnaccountedNodes,
} from "./registry-validation.ts"
import {
  noteLengthFindings,
  propsMapWarnings,
  validateDeviceVocabulary,
  validateInventoryMetadata,
  validatePageSurface,
} from "./validation.ts"

export type CatalogueValidation = {
  errors: string[]
  warnings: string[]
  fileKey: string
  entries: Registry["entries"]
  bulkByPage: Map<string, Registry["bulkRules"][number]>
  bulkByNode: ReturnType<typeof validateBulkRules>["bulkByNode"]
  devicePolicy: DevicePolicy | null
  deviceStats: DeviceStats | null
  surfaceStats: SurfaceStats | null
  surfaceWaiting: SurfacePending[]
  surfaceUncensused: SurfaceUncensused[]
}

function validateRegistryCatalogue(
  workspace: Workspace,
  context: CatalogueSources,
  errors: string[],
): {
  entries: Registry["entries"]
  bulk: ReturnType<typeof validateBulkRules>
} {
  const bulk = validateBulkRules(workspace, context.registry)
  errors.push(...bulk.errors)
  const entries = context.registry.entries ?? {}
  errors.push(
    ...validateRegistry(
      workspace,
      context.registry,
      context.committed,
      context.sourceModules,
      context.storyImportsByFile,
      context.allStoryImports,
      context.evidenceExceptions,
    ),
  )
  errors.push(
    ...validatePublicApi(
      workspace,
      context.sourceModules,
      entries,
      context.apiExceptions,
      context.publicExports,
    ),
  )
  errors.push(
    ...findUnaccountedNodes(context.committed, context.registry, bulk.bulkByPage, bulk.bulkByNode),
  )
  errors.push(
    ...validateIconNames(
      workspace,
      context.registry,
      context.committed,
      entries,
      bulk.bulkByPage,
      bulk.bulkByNode,
      bulk.manifests,
    ),
  )
  return { entries, bulk }
}

/**
 * The registry's hermetic diagnostics: no live export, no delta, no writes. This
 * is what the entry's read door returns, and it runs on every brief, so it must
 * stay off the network.
 */
export function registryDiagnostics(workspace: Workspace, base: CatalogueBase): string[] {
  const errors = [...base.errors]
  validateRegistryCatalogue(workspace, createCatalogueSources(workspace, base), errors)
  return errors
}

export function validateCatalogue(context: CatalogueCandidate): CatalogueValidation {
  const workspace = context.workspace
  const errors: string[] = []
  const warnings: string[] = []
  const fileKey = fileKeyFromSource(workspace) ?? ""
  const metadata = validateInventoryMetadata(workspace, context.inventory)
  errors.push(...metadata.errors)
  warnings.push(...metadata.warnings)
  const device = validateDeviceVocabulary(workspace, context.committed)
  errors.push(...device.errors)
  warnings.push(...device.warnings)
  const surface = validatePageSurface(
    workspace,
    context.reconciledSurface,
    context.committed,
    context.registry,
    device.policy,
    fileKey,
  )
  errors.push(...surface.errors)
  warnings.push(...surface.warnings)
  const { entries, bulk } = validateRegistryCatalogue(workspace, context, errors)
  const notes = noteLengthFindings(context.registry)
  errors.push(...notes.errors)
  warnings.push(...notes.warnings)
  warnings.push(...propsMapWarnings(context.inventory.components, context.registry, device.policy))
  warnings.push(...staleStoryTitles(workspace, context.registry))
  return {
    errors,
    warnings,
    fileKey,
    entries,
    bulkByPage: bulk.bulkByPage,
    bulkByNode: bulk.bulkByNode,
    devicePolicy: device.policy,
    deviceStats: device.stats,
    surfaceStats: surface.stats,
    surfaceWaiting: surface.waiting,
    surfaceUncensused: surface.uncensused,
  }
}
