// Makes the emitted `.d.ts` files consumable: alias-free ESM, with the types of
// the bundled workspace packages inlined so the packed artifact stays standalone.
import fs from "node:fs"
import path from "node:path"
import { z } from "zod"

import type { Workspace } from "../adapters/workspace.ts"
import { readJson } from "../lib/json.ts"
import { createSourceModules } from "../lib/source-modules.ts"

// A bundled package is not a dependency of the published artifact: its
// declarations travel inside `dist/types/<folder>`.
type BundledTypes = { folder: string; root: string; types: string }

// The subpath a declaration names resolves through the bundled package's own
// export map, because the published entry and the emitted file are not the same
// path: `pagopa-ui-artwork/pictograms/message` ships as
// `components/icons/pictograms/message.d.ts` under the copy.
const PackageExportsSchema = z.object({
  exports: z
    .record(z.string(), z.union([z.string(), z.object({ types: z.string().optional() })]))
    .optional(),
})

function bundledSubpath(bundled: BundledTypes, subpath: string, copy: string): string | undefined {
  const manifest = readJson(path.join(bundled.root, "package.json"), PackageExportsSchema)
  const request = `./${subpath}`
  for (const [key, value] of Object.entries(manifest.exports ?? {})) {
    const [prefix, suffix] = key.split("*")
    // `-suffix.length` would be `-0` for a trailing wildcard, which slices to
    // nothing instead of to the end.
    const rest = key.includes("*")
      ? request.slice(prefix.length, suffix ? -suffix.length : undefined)
      : ""
    if (
      key.includes("*") ? !request.startsWith(prefix) || !request.endsWith(suffix) : key !== request
    )
      continue
    const target = typeof value === "string" ? value : value.types
    if (!target) continue
    const emitted = path.resolve(bundled.root, target.replaceAll("*", rest))
    return path.join(copy, path.relative(path.resolve(bundled.types), emitted))
  }
  return undefined
}

export function prepareTypes(workspace: Workspace): string {
  const { parseSource, sourceDependencies } = createSourceModules(workspace)
  const BUNDLED: Record<string, BundledTypes> = {
    "pagopa-ui-artwork": {
      folder: "artwork",
      root: workspace.artworkRoot,
      types: path.join(workspace.artworkRoot, "dist/types"),
    },
    "pagopa-ui-tokens": {
      folder: "tokens",
      root: workspace.tokensRoot,
      types: path.join(workspace.tokensRoot, "dist/types"),
    },
  }
  const root = path.join(workspace.root, "dist/types")

  // The artwork and the tokens are bundled into the library at build time, so
  // their declarations must travel in the tarball: copy them under
  // `dist/types/<folder>` and let the rewrite below point the specifier there.
  const bundled = new Map<string, string>()
  for (const [name, entry] of Object.entries(BUNDLED)) {
    const types = path.resolve(entry.types)
    if (!fs.existsSync(path.join(types, "index.d.ts"))) {
      throw new Error(`missing ${types}/index.d.ts — run "pnpm nx run ${name}:build"`)
    }
    const target = path.join(root, entry.folder)
    fs.rmSync(target, { recursive: true, force: true })
    fs.cpSync(types, target, { recursive: true })
    bundled.set(name, target)
  }

  const files = fs
    .readdirSync(root, { recursive: true })
    .filter((file): file is string => typeof file === "string" && file.endsWith(".d.ts"))
  for (const relative of files) {
    const file = path.join(root, relative)
    let source = fs.readFileSync(file, "utf8")
    const edits = new Map<number, { end: number; value: string }>()
    for (const request of sourceDependencies(file, parseSource(file))) {
      // A bundled package inlined above is reachable by its subpaths too: a
      // declaration that names one illustration still points at the copy.
      const owner = [...bundled.keys()].find(
        (name) => request.specifier === name || request.specifier.startsWith(`${name}/`),
      )
      const packageRoot = owner ? bundled.get(owner) : undefined
      if (
        !packageRoot &&
        !request.specifier.startsWith(".") &&
        !request.specifier.startsWith("@/")
      ) {
        continue
      }
      const target =
        packageRoot && owner
          ? owner === request.specifier
            ? path.join(packageRoot, "index.d.ts")
            : bundledSubpath(BUNDLED[owner], request.specifier.slice(owner.length + 1), packageRoot)
          : request.specifier.startsWith("@/")
            ? path.join(root, request.specifier.slice(2))
            : path.resolve(path.dirname(file), request.specifier)
      if (!target) {
        throw new Error(`${file}: cannot resolve emitted declaration ${request.specifier}`)
      }
      const candidates = [
        target.endsWith(".d.ts") ? target : `${target.replace(/\.(?:jsx?|tsx?)$/, "")}.d.ts`,
        path.join(target, "index.d.ts"),
      ]
      const declaration = candidates.find(
        (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
      )
      if (!declaration || path.relative(root, declaration).startsWith(`..${path.sep}`)) {
        throw new Error(`${file}: cannot resolve emitted declaration ${request.specifier}`)
      }
      let specifier = path
        .relative(path.dirname(file), declaration)
        .replace(/\.d\.ts$/, ".js")
        .split(path.sep)
        .join("/")
      if (!specifier.startsWith(".")) specifier = `./${specifier}`
      edits.set(request.start, { end: request.end, value: JSON.stringify(specifier) })
    }
    for (const [start, edit] of [...edits].sort(([a], [b]) => b - a)) {
      source = source.slice(0, start) + edit.value + source.slice(edit.end)
    }
    fs.writeFileSync(file, source)
  }
  return `library declarations OK: ${files.length} alias-free ESM modules, ${Object.keys(BUNDLED).length} bundled packages inlined`
}
