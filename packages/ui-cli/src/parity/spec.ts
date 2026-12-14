import { UsageError } from "../lib/command.ts"
import type { CaseRow } from "./case-rows.ts"
import type { CaseSpec, DiagnoseOptions } from "./types.ts"

// A target's `capture` scope is a pointer at a declared story export and at the
// elements to compare. It fills what the flags leave out and loses to every flag.
function withCaptureScope(known: CaseRow, options: DiagnoseOptions): DiagnoseOptions {
  const scope = known?.capture
  if (!scope) return options
  const scopedStory = scope.storyExport
    ? known.storyIds?.[known.exports.indexOf(scope.storyExport)]
    : undefined
  return {
    ...options,
    storyId: options.storyId ?? scopedStory,
    root: options.root ?? scope.root,
    subjectRoot: options.subjectRoot ?? scope.subjectRoot,
  }
}

// `--story` accepts either the Storybook id or a declared story export name, so
// a session that read `Playground` in the target does not have to translate it.
function storyIdFrom(known: CaseRow, story: string | undefined): string | undefined {
  if (!story) return undefined
  if (known.storyIds?.includes(story)) return story
  const index = known.exports?.indexOf(story) ?? -1
  const mapped = index >= 0 ? known.storyIds?.[index] : undefined
  return mapped ?? story
}

// The flags of one ephemeral `check` run as the spec the comparison needs: the
// registry target supplies the identity and the story, the command line narrows
// it. Nothing here is written down, so a value the flags omit is either the
// target's or the source's — never a stored case.
export function specFromOptions(known: CaseRow, flags: DiagnoseOptions): CaseSpec {
  const options = withCaptureScope(known, flags)
  if (!known) throw new UsageError("case: no registry target")
  const storyId_ = storyIdFrom(known, options.storyId) ?? known.storyIds?.[0]
  if (!storyId_)
    throw new UsageError(`${known?.nodeId ?? "case"}: no declared story export to capture`)
  const exportName = options.export ?? known.export
  if (!exportName) throw new UsageError(`${known.nodeId}: no implementation export to capture`)
  return {
    nodeId: options.nodeId ?? known.nodeId,
    export: exportName,
    storyId: storyId_,
    state: options.state,
    device: typeof options.device === "string" ? options.device : undefined,
    layoutScope: options.layoutScope,
    variant: options.variant,
    width: options.width,
    viewport: options.viewport,
    height: options.height,
    depth: Number(options.depth ?? 3),
    root: options.root,
    subjectRoot: options.subjectRoot,
    offsetOrigin: options.offsetOrigin,
    subjects: options.subjects ?? {},
    residues: options.residues ?? [],
    ignores: options.ignores ?? [],
    fill: options.fill ?? [],
    click: options.click ?? [],
    focus: options.focus ?? [],
    blur: Boolean(options.blur),
    keepFocus: Boolean(options.keepFocus),
    compareText: Boolean(options.compareText),
    compareBox: options.compareBox,
    compareOffset: options.compareOffset,
    expectState: options.expectState,
    stateEvidence: options.stateEvidence,
    interactive: Boolean(options.interactive),
    strict: Boolean(options.strict),
    screenshot: options.screenshot,
  }
}
