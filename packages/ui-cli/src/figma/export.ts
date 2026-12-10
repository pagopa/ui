import fs from "node:fs"
import path from "node:path"

import { readJson, writeJson } from "../lib/json.ts"
import type { Workspace } from "../adapters/workspace.ts"
import { TOKENS_PATH } from "../schemas/tokens.ts"
import { fetchFigmaSnapshot, fetchLocalTokens, writeFigmaSnapshot } from "./rest.ts"
import { fileKeyFromSource, normalizeLive } from "./snapshot.ts"
import { figmaToken, type KeychainRunner } from "../adapters/figma-token.ts"

export async function exportFigma(
  workspace: Workspace,
  env: NodeJS.ProcessEnv,
  input?: string,
  run?: KeychainRunner,
): Promise<string> {
  figmaToken(env, run)
  const mcpNodes = input ? normalizeLive(readJson(input), { workspace }) : []
  const snapshot = await fetchFigmaSnapshot(
    fileKeyFromSource(workspace),
    mcpNodes,
    figmaToken(env, run),
  )
  const nodes = normalizeLive(snapshot, { workspace })
  const target = workspace.path(".figma/live-rest.json")
  writeFigmaSnapshot(target, snapshot)
  return (
    `Read-only export: ${nodes.length} component roots, version ${snapshot.version}` +
    `${snapshot.lastModified ? ` (modified ${snapshot.lastModified})` : ""} -> ${target}`
  )
}

/**
 * The token snapshot `update tokens --input` re-pins from: the local variables
 * and the text and effect styles, in the manifest's textual form. Writing it is
 * a separate, explicit act: the weekly run reads the same data only to report
 * drift, and never re-pins on its own.
 */
export async function exportTokens(
  workspace: Workspace,
  env: NodeJS.ProcessEnv,
  out?: string,
  run?: KeychainRunner,
): Promise<string> {
  const token = figmaToken(env, run)
  const fileKey = fileKeyFromSource(workspace)
  const live = await fetchLocalTokens(fileKey, token)
  const syncedAt = new Date().toISOString().slice(0, 10)
  const snapshot = {
    fileKey,
    // The manifest carries the date the file was read, not the instant.
    syncedAt,
    source: {
      method: "rest-variables-local + rest-file-styles + rest-file-nodes",
      ids: `published keys from REST /variables/local and /files/<key>/styles, ${syncedAt}`,
      libraries: live.libraries ?? [],
      note:
        "Every local colour and float variable and every published TEXT and EFFECT style, " +
        "read over REST together with the source node each style names. A style is a token " +
        "like a variable: it publishes a key, carries a value and retires by disappearing. " +
        "The GRID styles are layout, not tokens; a value that belongs to the foundation layer " +
        "is recorded in the exclusions with the reason, and a name the designer keeps hidden " +
        "is left out as an unpublished draft.",
    },
    ids: live.ids,
    // The variable id -> name map a parity run needs to name the variable a
    // paint or a measured number is bound to: `boundVariables` carries the id,
    // the file publishes the name, and only this read sees both.
    variableNames: live.variableNames ?? {},
    variables: live.variables,
  }
  const target = out ? path.resolve(out) : workspace.path(TOKENS_PATH)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  writeJson(target, snapshot)
  const styles = Object.values(live.ids).filter(
    (id) => typeof id === "object" && id.kind === "style",
  ).length
  return `Token export: ${Object.keys(live.variables).length} values (${styles} styles) -> ${target}`
}
