// A package's export map, as the published manifest declares it: a subpath
// request resolves to the file that serves it, wildcard included.
export type ExportMap = Record<string, string | { types?: string } | undefined>

// Resolves `subpath` (relative, without the leading `./`) to the target pattern
// the map names, with the wildcard substituted. The caller resolves the result
// against the package root: this stays a pure function so the pattern matching
// is testable without a manifest on disk.
export function exportTarget(
  exportsMap: ExportMap | undefined,
  subpath: string,
): string | undefined {
  const request = `./${subpath}`
  for (const [key, value] of Object.entries(exportsMap ?? {})) {
    const star = key.indexOf("*")
    const wildcard = star !== -1
    const prefix = wildcard ? key.slice(0, star) : key
    const suffix = wildcard ? key.slice(star + 1) : ""
    if (wildcard) {
      if (!request.startsWith(prefix) || !request.endsWith(suffix)) continue
    } else if (key !== request) continue
    // `-suffix.length` would be `-0` for a trailing wildcard, which slices to
    // nothing instead of to the end.
    const rest = suffix
      ? request.slice(prefix.length, -suffix.length)
      : request.slice(prefix.length)
    const target = typeof value === "string" ? value : value?.types
    if (!target) continue
    return target.replaceAll("*", rest)
  }
  return undefined
}
