import type { Workspace } from "../adapters/workspace.ts"
import { UsageError } from "../lib/command.ts"
import { readDevicePolicy, readInventory } from "../records/committed.ts"
import { requiredDevices } from "../figma/devices.ts"
import { buildCases } from "./case-rows.ts"
import type { DiagnoseOptions } from "./types.ts"

export function devicePolicy(workspace: Workspace) {
  return readDevicePolicy(workspace.root)
}
export function inventoryNodes(workspace: Workspace) {
  return readInventory(workspace.root).components
}
export function inventoryFileKey(workspace: Workspace) {
  return readInventory(workspace.root).fileKey
}
export function inventoryNode(workspace: Workspace, nodeId: string) {
  return inventoryNodes(workspace).find((node) => node.nodeId === nodeId)
}
// The registry target a node id names: the identity and the stories the
// diagnostic compares. A node the registry does not point at has nothing to
// open in Storybook, so it is a usage error rather than an empty report.
export function registryCase(workspace: Workspace, nodeId: string) {
  const known = buildCases(workspace, { statuses: ["pending", "implemented", "mocked"] }).find(
    (item) => item.nodeId === nodeId,
  )
  if (!known) throw new UsageError(`${nodeId} has no registry target with a story`)
  return known
}

// The declared devices a run compares: `--device` narrows to the names given
// (repeatable), `--all-devices` asks for every one the set declares, and no
// flag leaves the run unpinned (a node with no declared devices still captures
// its single frame).
export function requestedDevices(
  workspace: Workspace,
  options: DiagnoseOptions,
): string[] | undefined {
  const requested = (typeof options.device === "string" ? [options.device] : (options.device ?? []))
    .map((device) => device.trim().toLowerCase())
    .filter(Boolean)
  if (options.allDevices && requested.length)
    throw new UsageError("--all-devices covers every declared device: drop --device")
  if (options.allDevices && options.variant)
    throw new UsageError("--variant picks one variant: drop --all-devices")
  if (!options.nodeId) return undefined
  const node = inventoryNode(workspace, options.nodeId)
  const declared = node ? requiredDevices(devicePolicy(workspace), node) : []
  if (options.allDevices) {
    if (!declared.length)
      throw new UsageError(
        `${options.nodeId} declares no device: --all-devices has nothing to resolve`,
      )
    return declared
  }
  if (!requested.length) return undefined
  if (!declared.length)
    throw new UsageError(`${options.nodeId} declares no device: --device has nothing to resolve`)
  const unknown = requested.find((device) => !declared.includes(device))
  if (unknown)
    throw new UsageError(
      `${options.nodeId} declares ${declared.join(", ")}: "${unknown}" is not among them`,
    )
  const resolved = declared.filter((device) => requested.includes(device))
  if (options.variant && resolved.length > 1)
    throw new UsageError("--variant picks one variant: pass at most one --device")
  return resolved
}
