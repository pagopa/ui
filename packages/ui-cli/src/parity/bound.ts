// Figma parity — bound variables.
//
// A paint in the source is not a hex: it is a hex *and* the variable the
// designer bound it to. The comparison has always read the first and dropped
// the second, so a paint bound to `Color/Icon/Error icon` and one bound to
// `Color/Status Error/Error 600` were the same value when they shared a hex —
// which, in this library, is most of the time.
//
// Naming the variable needs a map the export does not carry: a node writes the
// variable's id (`VariableID:…`), the token snapshot writes its name. The map
// is read from `.figma/tokens.json`, the file `figma tokens export` already
// writes for other reasons, so this costs no extra network read and no new
// artefact. A clone without it reports no binding rather than a wrong one.
import fs from "node:fs"

import type { Workspace } from "../adapters/workspace.ts"
import { readJson } from "../lib/json.ts"
import { TokenSnapshotSchema, type TokenSnapshot } from "../schemas/tokens.ts"

export const TOKENS_PATH = ".figma/tokens.json"

export type VariableNames = {
  /** The file the map came from, or `undefined` when no snapshot was found. */
  file: string | undefined
  /** The id a paint carries -> the variable name the file publishes. */
  names: Map<string, string>
}

const EMPTY: VariableNames = { file: undefined, names: new Map() }

function snapshotAt(workspace: Workspace): TokenSnapshot | undefined {
  const file = workspace.path(TOKENS_PATH)
  if (!fs.existsSync(file)) return undefined
  return readJson(file, TokenSnapshotSchema)
}

/**
 * The variable names of the pinned token snapshot, in the shape the source
 * reader wants: a lookup by the id a node's `boundVariables` carries.
 */
export function variableNames(workspace: Workspace): VariableNames {
  let snapshot: TokenSnapshot | undefined
  try {
    snapshot = snapshotAt(workspace)
  } catch {
    // A snapshot that does not parse is a token problem, reported by the token
    // commands; the parity reader falls back to values alone rather than
    // failing a run that is otherwise sound.
    return EMPTY
  }
  if (!snapshot) return EMPTY
  const names = new Map(Object.entries(snapshot.variableNames ?? {}))
  return { file: workspace.path(TOKENS_PATH), names }
}

/**
 * The name of one bound variable, or nothing when the snapshot cannot name it.
 *
 * An id it cannot name belongs to a library the export does not read, and a raw
 * `VariableID:<hash>/<n>` is not something a reviewer can look up in Figma: the
 * advisory stays silent rather than print a handle nobody can use. Naming is an
 * extra channel, never the one a run depends on.
 */
export function boundName(variables: VariableNames, id: string | undefined): string | undefined {
  if (!id) return undefined
  return variables.names.get(id)
}
