// The public token contract: the `--pui-*` custom properties the stylesheet
// ships are the semantic surface a host may override, and a rename or a removal
// is a breaking change. The `text-*` text styles follow, the other public
// spelling a host reads. The `--figma-*` primitives stay out: they are the
// internal layer the build resolves (ADR-0013 RD2), so an upstream rename of
// their names is not a consumer diff. The committed list is the reviewed diff
// every release carries.
//
// The contract is also a promise the shipped sources keep: a component that
// reads `--pui-x` must read a name the stylesheet declares, or the utility
// silently resolves to nothing in a consumer's build and the component loses the
// rule it was written for. Only `src/` is scanned — a demo's own geometry is not
// the package's promise — and a property a component keeps to itself takes
// another prefix, since `--pui-*` is the public namespace. A comment that names
// a retired token is prose, not a read, so the comments are blanked before the
// scan, in a stylesheet and in a module alike.
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseSync } from "oxc-parser"

import type { Workspace } from "../adapters/workspace.ts"
import { writeText } from "../lib/json.ts"
import { blankComments, blankCssComments } from "../lib/source.ts"
import { report, type CheckReport } from "./report.ts"

const CONTRACT_PATH = "etc/tokens.txt"
const TOKENS_CSS = "src/tokens.generated.css"
const INVENTORY = "src/figma-tokens.generated.ts"
const SEMANTIC_INVENTORY = "src/pui-tokens.generated.ts"

const CSS_NAME = /^ {2}(--(?:pui|figma)-[a-z0-9-]+):/gm
// A reference is any spelling of the name in a source: the `var(--pui-x)` of a
// stylesheet, the `pui:bg-(--pui-x)` of a class string, a template literal's
// `${}`. The primitives are read through the same spellings and stay internal.
const PUBLISHED_NAME = /--pui-[a-z0-9-]+/g
const SOURCE_FILE = /\.(?:css|ts|tsx)$/
const SKIPPED = new Set(["dist", "node_modules"])

type Inventory = {
  figmaTokens?: Array<{ cssName: string }>
  semanticTokens?: Array<{ cssName: string }>
}

export function cssTokenNames(source: string): string[] {
  return [...source.matchAll(CSS_NAME)].map((match) => match[1] ?? "").filter(Boolean)
}

// The CSS names the stylesheet declares, plus the typed list the package
// exports. The `js:` prefix keeps the two projections apart: a token that is
// only in the CSS is not in the typed list, and vice versa.
export async function publicTokenNames(
  tokensRoot: string,
): Promise<{ css: string[]; js: string[] }> {
  const cssFile = path.join(tokensRoot, TOKENS_CSS)
  const inventoryFile = path.join(tokensRoot, INVENTORY)
  const semanticFile = path.join(tokensRoot, SEMANTIC_INVENTORY)
  for (const file of [cssFile, inventoryFile, semanticFile]) {
    if (!fs.existsSync(file)) {
      throw new Error(`missing ${file} — run "pnpm nx run pagopa-ui-tokens:check:tokens"`)
    }
  }
  const css = cssTokenNames(fs.readFileSync(cssFile, "utf8")).filter(
    (name) => !name.startsWith("--figma-"),
  )
  const inventory: Inventory = await import(pathToFileURL(inventoryFile).href)
  const semantic: Inventory = await import(pathToFileURL(semanticFile).href)
  const js = [...(semantic.semanticTokens ?? []), ...(inventory.figmaTokens ?? [])]
    .filter((token) => !token.cssName.startsWith("--figma-"))
    .map((token) => `js:${token.cssName}`)
  return { css, js }
}

function contractNames(file: string): string[] {
  if (!fs.existsSync(file)) return []
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

function sourceFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return []
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : sourceFiles(file)
    return SOURCE_FILE.test(entry.name) ? [file] : []
  })
}

/** A shipped source without its prose: a comment naming a token is not a read. */
function codeOnly(file: string, source: string): string {
  if (file.endsWith(".css")) return blankCssComments(source)
  const parsed = parseSync(path.basename(file), source)
  if (parsed.errors.length) {
    throw new Error(`${file}: ${parsed.errors.map((error) => error.message).join("; ")}`)
  }
  return blankComments(source, parsed.comments)
}

/** Every `--pui-*` name a shipped source spells, as the identity it is read in. */
export function contractReferences(workspace: Workspace): Array<{ file: string; name: string }> {
  const seen = new Set<string>()
  const references: Array<{ file: string; name: string }> = []
  for (const file of sourceFiles(workspace.path("src")).sort()) {
    const source = fs.readFileSync(file, "utf8")
    if (!source.includes("--pui-")) continue
    for (const match of codeOnly(file, source).matchAll(PUBLISHED_NAME)) {
      const name = match[0]
      const identity = workspace.identity(file)
      if (seen.has(`${identity} ${name}`)) continue
      seen.add(`${identity} ${name}`)
      references.push({ file: identity, name })
    }
  }
  return references
}

async function compare(workspace: Workspace) {
  const { css, js } = await publicTokenNames(workspace.tokensRoot)
  const expected = [...new Set([...css, ...js])].sort()
  const current = contractNames(workspace.path(CONTRACT_PATH))
  const published = new Set([...css, ...js.map((name) => name.slice("js:".length))])
  const unpublished = contractReferences(workspace)
    .filter((reference) => !published.has(reference.name))
    .map(
      (reference) =>
        `${reference.file} reads ${reference.name}, which ${CONTRACT_PATH} does not publish`,
    )
  return {
    css,
    js,
    expected,
    current,
    unpublished,
    added: expected.filter((name) => !current.includes(name)),
    removed: current.filter((name) => !expected.includes(name)),
  }
}

export async function checkPublicTokens(workspace: Workspace): Promise<CheckReport> {
  const { css, js, current, added, removed, unpublished } = await compare(workspace)
  const changed = added.length + removed.length > 0
  return report(
    "public tokens",
    changed
      ? `${added.length} added, ${removed.length} removed — a removed or renamed token is a breaking change: add a CHANGELOG line and a \`minor\` version plan, then run \`ui-cli update public-tokens\``
      : `${css.length} CSS names, ${js.length} typed names, ${current.length} in ${CONTRACT_PATH}`,
    [...added.map((name) => `+ ${name}`), ...removed.map((name) => `- ${name}`), ...unpublished],
  )
}

export async function updatePublicTokens(workspace: Workspace): Promise<string> {
  const { expected } = await compare(workspace)
  writeText(workspace.path(CONTRACT_PATH), `${expected.join("\n")}\n`)
  return `public tokens written: ${expected.length} names -> ${CONTRACT_PATH}`
}
