// Figma parity — bound variables.
//
// A paint in the source is not a hex: it is a hex *and* the variable the
// designer bound it to. The comparison has always read the first and dropped
// the second, so a paint bound to `Color/Icon/Error icon` and one bound to
// `Color/Status Error/Error 600` were the same value when they shared a hex —
// which, in this library, is most of the time. The numbers the spec measures —
// width, height, the four paddings, the gap, the corner radius — carry their
// binding the same way.
//
// Naming the variable needs a map the export does not carry: a node writes the
// variable's id (`VariableID:…`), the token snapshot writes its name. The map
// is read from `.figma/tokens.json`, the file `figma tokens export` already
// writes for other reasons, so this costs no extra network read and no new
// artefact. A clone without it reports no binding rather than a wrong one.
import fs from "node:fs"

import type { Workspace } from "../adapters/workspace.ts"
import { readJson } from "../lib/json.ts"
import { TOKENS_PATH, TokenSnapshotSchema, type TokenSnapshot } from "../schemas/tokens.ts"

export type VariableNames = {
  /** The file the map came from; `undefined` when the workspace has no snapshot. */
  file: string | undefined
  /** The id a `boundVariables` field carries -> the variable name the file publishes. */
  names: Map<string, string>
  /** Why an existing snapshot names nothing, when the file itself fails. */
  problem?: string
}

const EMPTY: VariableNames = { file: undefined, names: new Map() }

/**
 * The variable names of the pinned token snapshot, in the shape the source
 * reader wants: a lookup by the id a node's `boundVariables` carries.
 *
 * Naming an id the snapshot lacks is a plain `Map` miss, and needs no alias
 * resolution: aliases are how a *value* is resolved, while a paint carries one
 * variable, whose own name is what the designer bound to it.
 */
export function variableNames(workspace: Workspace): VariableNames {
  const file = workspace.path(TOKENS_PATH)
  if (!fs.existsSync(file)) return EMPTY
  let snapshot: TokenSnapshot
  try {
    snapshot = readJson(file, TokenSnapshotSchema)
  } catch {
    // The token commands own the fix, but an unreadable snapshot would leave
    // the advisory silently empty: the reader says so instead of implying the
    // file carries no bindings.
    return { file, names: new Map(), problem: "does not parse" }
  }
  return { file, names: new Map(Object.entries(snapshot.variableNames ?? {})) }
}

/** What a source read passes to `nodeSpec` to name its bindings. */
export type Naming = {
  /** The namer a paint's variable id is looked up with. */
  variableName?: (id: string) => string | undefined
  /** The stderr line reporting a snapshot that exists and cannot be read. */
  problem?: string
}

/**
 * The naming a source read uses, plus the line to report when the snapshot
 * exists and cannot be read.
 *
 * No snapshot is the normal state: a fresh clone has none, because `.figma/`
 * stays out of git, and the spec is then exactly the one the value-only
 * comparison always produced. Only a file that is present and unreadable is an
 * anomaly worth a line.
 */
export function namingFor(workspace: Workspace): Naming {
  const { file, names, problem } = variableNames(workspace)
  if (!file) return {}
  if (problem) return { problem: `bound variables: ${file} ${problem}` }
  return { variableName: (id: string) => names.get(id) }
}
