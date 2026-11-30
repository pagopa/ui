// Environment-probe contract: the shipped source asks "is this a development
// build" in one guarded module, `src/lib/is-development.ts`, and nowhere else.
//
// A bare probe is not a style question: `process.env` throws a `ReferenceError`
// in a browser bundle that carries no `process` shim, and `import.meta.env` is
// absent outside a Vite graph — both before the diagnostic the probe guards
// runs, so the surface that hosts it fails instead of warning. The helper reads
// each probe defensively and answers `false` when neither exists.
import fs from "node:fs"
import path from "node:path"
import { parseSync } from "oxc-parser"

import type { Workspace } from "../adapters/workspace.ts"
import { walkRelative } from "../lib/fs.ts"
import { report, type CheckReport } from "./report.ts"

const SOURCE = "src"

/** The one module the shipped source reads the environment through. */
const GUARD = "src/lib/is-development.ts"

const PROBE = /\b(process\.env|import\.meta\.env)\b/g

// Source text without comments: the guard's own documentation quotes both
// probes, and explaining a rule is not breaking it.
function codeOnly(source: string, comments: ReadonlyArray<{ start: number; end: number }>): string {
  const characters = [...source]
  for (const comment of comments) {
    for (let index = comment.start; index < comment.end; index += 1) {
      if (characters[index] !== "\n") characters[index] = " "
    }
  }
  return characters.join("")
}

// A 1-based line for a character offset in the source.
function lineOf(source: string): (offset: number) => number {
  const starts = [0]
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === "\n") starts.push(index + 1)
  }
  return (offset) => {
    let line = 1
    while (line < starts.length && starts[line] <= offset) line += 1
    return line
  }
}

/** Every shipped module, minus the ones no consumer receives. */
function sourceFiles(root: string): string[] {
  return walkRelative(
    root,
    SOURCE,
    (file) =>
      /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file) && !/\.stories\.tsx?$/.test(file),
  )
}

/** The bare probes a module reads, one entry per occurrence, with its line. */
export function bareProbes(root: string, file: string): Array<{ line: number; probe: string }> {
  const source = fs.readFileSync(path.join(root, file), "utf8")
  const parsed = parseSync(file, source)
  if (parsed.errors.length) {
    throw new Error(`${file}: ${parsed.errors.map((error) => error.message).join("; ")}`)
  }
  const code = codeOnly(source, parsed.comments)
  const line = lineOf(code)
  const found: Array<{ line: number; probe: string }> = []
  for (const match of code.matchAll(PROBE)) {
    found.push({ line: line(match.index), probe: match[0] })
  }
  return found
}

export function checkEnvironmentProbes(workspace: Workspace): CheckReport {
  const files = sourceFiles(workspace.root)
  const problems = files
    .filter((file) => file !== GUARD)
    .flatMap((file) =>
      bareProbes(workspace.root, file).map(
        (found) =>
          `${file}:${found.line}: bare "${found.probe}" in shipped source (read it through isDevelopment() in ${GUARD})`,
      ),
    )
  return report(
    "environment probes",
    `${files.length} shipped module(s), ${problems.length} bare probe(s)`,
    problems,
  )
}
