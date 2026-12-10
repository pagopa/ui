# UI CLI and checks

`pagopa-ui-cli` is the single command-line entry point of the design system:
the repository checks and the Figma tools. The checks enforce the rules in
[CONTRIBUTING.md](../../CONTRIBUTING.md) and in the agent skills under
`.agents/skills` at the workspace root. The Figma tools read the design file and
compare it with the source code of the audited package, `packages/pagopa-ui`.

## Rules

- Agents invoke CLI commands as `pnpm ui-cli …`; Nx targets remain the gates and
  CI entry points. The CLI reads the design system through an explicit root
  (`PAGOPA_UI_ROOT`), never from the working directory. Paths inside a command
  are relative to that root.
- Figma is read-only. Figma REST calls use GET requests only; tools never write
  to the Figma file.
- `src/figma/rest.ts` handles Figma API reads. The handoff adapters also access
  GitHub pull-request data and the local Storybook preview as documented by
  their commands.
- A token comes from the process environment variable `FIGMA_TOKEN`. The token
  needs the `file_content:read` and `library_content:read` scopes. The live
  commands preflight it at startup and exit with explicit guidance when it is
  missing. Do not commit the token. Do not load `.env` automatically.
- Agents must not read `.env`. If the token is only in `.env`, the user runs the
  export and gives the JSON output to the agent.
- Do not edit a generated file by hand. The generated files are
  `src/catalog/figma/inventory.json` in the design system and
  `packages/artwork/src/assets/figma-icons/*`,
  `packages/artwork/src/assets/figma-pictograms/*`,
  `packages/artwork/src/components/icons/icon-assets.ts`,
  `packages/pagopa-ui/src/components/icons/generated/*`,
  `packages/artwork/src/components/icons/pictogram-assets.ts` and
  `packages/artwork/src/components/icons/figma-inventory.ts`; the token
  generator owns `packages/tokens/src/manifest.json`, `packages/tokens/src/figma.generated.css`,
  `packages/tokens/src/figma-tokens.generated.ts` and
  `packages/tokens/src/figma-text-classes.generated.ts`.
- `src/catalog/figma/registry.json` is hand-maintained, reviewed data: so is
  `device-policy.json` beside it — the vocabulary of the device axis, holding
  the axes, the devices with their aliases and the values that mean "no device
  axis", never a component list. `check:catalogue` validates its shape and
  resolves every axis value the inventory declares.
- `packages/tokens/src/foundations.json` is hand-maintained, reviewed data: the
  foundation entries without a single published variable (spacing steps, sizes,
  breakpoints, container thresholds, z-index steps, radius extensions, effect
  styles), each with its source and, for a local extension, the reason. Its
  `stylesheet` list declares, one `declaration` (`property: value`) and `reason`
  at a time, the literals of `packages/pagopa-ui/src/index.css`: a hardcoded
  colour or an unbacked pixel dimension in that stylesheet fails the foundation
  check unless this list carries exactly that value, and so does a declaration
  the stylesheet no longer holds.
- `packages/tokens/src/foundation-baseline.json` is the ceiling of the foundation lint
  and can only go down; `packages/tokens/src/foundation-exceptions.json` is its reasoned
  burn-down list (`rule`, `file`, `match`, `nodeId`, `reason`). A stale
  exception fails the check.
- `data/css-budget.json` is the ceiling of the published
  stylesheet: raw bytes and the two payloads a server sends, gzip and brotli.
  Growth fails; a ceiling kept ahead of the artifact only warns.
  `pnpm ui-cli update css` records the size you accept and
  never raises a ceiling — a raise is a reviewed edit with its reason — and
  `pnpm ui-cli check css --measure` prints the sizes to copy into the file.
- Do not commit the `.figma/` directory. It is in `.gitignore`. The REST
  snapshot can be larger than 100 MB.

## Figma workflow commands

### Cache boundaries

Run recurring local checks through `pnpm nx run <project>:<target>` to reuse
their cache. The caller invokes Nx explicitly; the CLI never starts Nx.
Unchanged inputs reuse the same checks; source, stories and the ignored
`.figma/rules.json` snapshot invalidate the relevant cached results.
The snapshot fingerprint is produced by `src/adapters/rules-cache-input.ts`,
which distinguishes a missing snapshot and propagates other read errors.

The cache contracts cover the standard workspace paths and default arguments.
Use the direct CLI for alternate roots or an external `--input` file;
those files are outside the default Nx input sets.
Direct CLI invocations are uncached. Live reads, writers and browser captures
remain fresh, including each node's `align <node> --device <device>`.

### Operations

The deterministic handoff, design-request and page-surface operations are
available from the CLI:

- `pnpm ui-cli figma handoff resolve [<pr|url|branch>]` resolves an open drift
  pull request; `checkout <pr>` creates a sibling worktree named for its branch,
  reusing the one that already holds it, and installs its dependencies;
  `brief <pr>` reads its delta and ordered node briefs; its `orderSource` says
  whether the artifact's `implementationOrder` resolved (`delta`) or the run fell
  back to the queue (`queue`), and `dropped` names the ids the artifact ordered
  that the queue no longer carries. Its `delta` field is the artifact's identity
  and order (`source`, `path`, `implementationOrder`), never its bytes, so a
  large saved delta stays printable; only `.figma/delta.json` and
  `.figma/live-delta.json` are read as a local delta, and `delta` is `null` —
  the queue ordering the brief — when the pull request carries none.
- `pnpm ui-cli figma request open --input <request.json>` creates the issue and
  record; `list --waiting` and `list --answered` query open issues by status;
  `close <record> --decision <text> --commit <sha>` records the answer and
  closes its issue. `open` input includes `slug`, `title`, `type`, `question`,
  `context`, `options`, `recommendation`, `ask`, and `when`; visual options
  also include the preview captures. `open` refuses a record that already
  exists, naming the issue it holds: edit that record, or open a new slug.
- `pnpm ui-cli figma surface sync --page <pageId> --input <tree.json>` refreshes
  the identity census and reports unrecorded composition candidates and missing
  compositions from a saved page tree; `--page` accepts comma-separated page IDs,
  `--uncensused` targets every published page missing from `page-surface.json`,
  `--all` targets every published and censused page (skipping censused pages
  no longer present in Figma with a warning), and `--rest` reads the
  pages in batched REST reads from Figma. A missing composition is printed as
  `! stale` only when a live read confirms the node was explicitly nulled/deleted;
  a composition the page-tree read did not reach (or omitted from a response) is
  printed as `~ unverified` and must be checked in Figma before its review is
  removed. `--input` cannot verify, so it always reports `~ unverified`. With
  `--json`, one unique explicit `--page` returns the single-page plan shape
  (`page`, `added`, `removed`, `compositionCandidates`, `staleCompositions`,
  `unverifiedCompositions`, `surface`, `dryRun`, `check`), while `--uncensused`,
  `--all`, or multiple pages return `{ surface, pages, dryRun, check }` (with
  `check: null` when no page is refreshed and an optional `missingPages` array
  when `--all` skips censused pages absent from Figma).

Writers and external mutations accept `--dry-run` to print planned actions
without applying them. Live REST reads use `FIGMA_TOKEN`; `--require-token`
keeps the same preflight behavior as the other live Figma commands.

## Files

| File                                   | Type             | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/source-modules.ts`            | Shared library   | Parses TypeScript and TSX files with `oxc-parser`. Resolves import specifiers, finds runtime export identities, reads the story meta title, the components of a story and its Design panel node ids, so checks link Figma entries to actual exports instead of matching text.                                                                                                                                                     |
| `src/figma/snapshot.ts`                | Shared library   | Normalizes a live Figma export, builds contract and design fingerprints, compares snapshots and orders work by dependency, so meaningful drift is visible and dependent work is done in the right order.                                                                                                                                                                                                                          |
| `src/figma/devices.ts`                 | Shared library   | Resolves the device vocabulary (`device-policy.json`): every axis value the inventory declares maps to a canonical device or to `any`. `--check` fails on an unmapped value, a duplicate alias or a declared axis nobody uses; it warns on an unused alias and on a device-like value on a non-device axis, so changes to Figma's device vocabulary stay explicit instead of being silently misclassified.                        |
| `src/figma/rest.ts`                    | Shared library   | Sends read-only GET requests to the Figma REST API, returns a pinned component snapshot, the local variables and the published text and effect styles — each style read from the node that holds its value — and the rendered SVG variants, and writes the snapshot as streamed compact JSON, so live reads are explicit, a document larger than one string still saves, and the rest of the CLI can use reproducible local data. |
| `src/checks/import-layers.ts`          | Check            | Enforces the import contract between the layers `primitives`, `icons` and the families, the retired `screens` and `templates` paths and the third-party confinement, preventing dependency-boundary drift from undermining the architecture.                                                                                                                                                                                      |
| `src/checks/foundation.ts`             | Check            | Enforces the component class contract over the string literals of `src/components`: no arbitrary px/rem values, default Tailwind text sizes or font weights, raw Figma variables, palette or hex colours, off-scale spacing. Exceptions need a node and a reason; the baseline can only go down, keeping one-off styles from silently diverging from the design foundations.                                                      |
| `src/figma/icons.ts`                   | Tool and check   | Generates all source icon variants offline; checks pinned provenance, complete identities, standalone SVGs and the runtime map, so public icon aliases stay traceable to complete, reproducible artwork.                                                                                                                                                                                                                          |
| `src/checks/doc-links.ts`              | Check            | Resolves the links and path claims in the agent documentation, the guides, `figma-to-code.yaml` and the script/workflow citations; keeps the `figma-to-code` skill free of project component names, Figma node ids and `docs/` references, so instructions stay actionable without coupling the skill to this repository.                                                                                                         |
| `src/checks/library.ts`                | Check            | Packs the library, installs the tarball in a temporary application and drives the Playwright specs against it, proving consumers can use the packed artifact rather than only the source tree.                                                                                                                                                                                                                                    |
| `src/checks/library-artifact.ts`       | Shared module    | Defines the static artifact contract (CSS, fonts, licenses, dependency boundaries, export lists) used by `src/checks/library.ts` before the consumer install, catching packaging defects before browser tests.                                                                                                                                                                                                                    |
| `tests/e2e/library/`                   | Playwright specs | Runs the packed artifact's browser domains (SSR and hydration, native forms, overlays, forced colors and artwork, responsive reflow) one spec per domain, so a failure names the domain that broke while every assertion and the artifact verdict stay the same. Each spec boots the consumer on its own page, which is why they run in parallel: one project per engine and one retry.                                           |
| `src/checks/css-budget.ts`             | Check            | Enforces the published stylesheet budget recorded in `data/css-budget.json` (raw bytes, gzip level 9, brotli): growth fails, a ceiling ahead of the artifact only warns, and `update css` records the size you accept without ever raising a ceiling, preventing unreviewed payload growth.                                                                                                                                       |
| `src/build/prepare-types.ts`           | Build step       | Rewrites the specifiers in the emitted `.d.ts` files to produce alias-free ESM, so consumers can resolve the package declarations without this repository's TypeScript aliases. Runs inside `pnpm nx run pagopa-ui:build`.                                                                                                                                                                                                        |
| `src/figma/catalogue/index.ts`         | Check and tool   | Validates the catalogue, reports live drift, refreshes the inventory, queues the delta and renders the drift PR body, making Figma/source mismatches explicit and reviewable instead of silent.                                                                                                                                                                                                                                   |
| `src/figma/align.ts`                   | Tool             | Runs a node's preflight, its Storybook probe and the comparison in one invocation and writes nothing, so target, devices and residues are read in a single call and a second run on the same tree says the same thing.                                                                                                                                                                                                            |
| `src/figma/record.ts`                  | Tool             | Writes one node's decision and every document it entails — registry, page surface, note baseline, story titles, consumer map — atomically: a failed step restores every snapshotted byte, so a run applies all of them or none and the re-run starts from the same place.                                                                                                                                                         |
| `src/figma/export.ts`                  | Tool             | Joins the MCP inventory with the REST data and writes one pinned snapshot to `.figma/live-rest.json`, so sync can work from reproducible evidence instead of querying Figma for every check. `figma tokens export` puts the token snapshot beside it, in the same textual vocabulary the manifest carries.                                                                                                                        |
| `src/figma/pictograms.ts`              | Tool and check   | Exports the pictogram variants, writes the asset manifest and validates the committed artwork, keeping published variants reproducible and catching drift before it reaches consumers.                                                                                                                                                                                                                                            |
| `src/figma/tokens.ts`                  | Tool and check   | Curates a pinned variable snapshot into the committed token manifest; keys every token by its published Figma id, so a rename is a delta; merges the reviewed foundation entries and generates and validates the CSS foundation layer and the documentation inventory, keeping token identity and published styles aligned.                                                                                                       |
| `src/parity/bound.ts`                  | Shared library   | Names the variable a paint or a number is bound to, from the token snapshot's `variableNames`: naming needs no alias resolution, a missing snapshot names nothing and stays silent, and an unreadable one reports itself instead of failing the comparison.                                                                                                                                                                       |
| `src/parity/source.ts`                 | Tool             | Reads the pinned export into the compact per-node spec (geometry, layout, paint, type) and picks the source variant, so each Storybook capture is compared with the intended Figma variant.                                                                                                                                                                                                                                       |
| `src/parity/render.ts`                 | Tool             | Defines the pure capture contracts used by `src/adapters/storybook.ts`; the preflight refuses a scaled, unfixed-width or wrong-state capture, and the offsets are measured from the declared origin, so setup errors cannot masquerade as design drift.                                                                                                                                                                           |
| `src/parity/diff.ts`                   | Shared library   | Compares spec and probe using a 2px tolerance, the weight law, the 44px target rule, composition offsets/order (advisory unless `--strict`) and token classification, separating meaningful mismatches from tolerated visual noise.                                                                                                                                                                                               |
| `src/parity/check.ts`                  | Tool             | Runs one ephemeral comparison: it reads the pinned source and the rendered story in one process, prints the residues that survive the tolerance and writes nothing, so the verdict belongs to the session that asked for it.                                                                                                                                                                                                      |
| `src/parity/case-rows.ts`              | Shared library   | Joins `registry.json` with the story files (story ids, declared exports, Design-panel nodes) and emits one row per registry target, so parity runs use explicit, reproducible mappings rather than guessed ones.                                                                                                                                                                                                                  |
| `src/testing/changed.ts`               | Tool             | Runs the test files affected by sources changed since the last successful run of the same pass and records the new baseline, keeping iteration fast without skipping relevant tests or advancing after a failed run.                                                                                                                                                                                                              |
| `tests/checks/import-layers.test.mjs`  | Regression tests | Covers the layer rules with `pnpm nx run pagopa-ui-cli:test:unit`, so changes to import syntax cannot bypass the architecture boundaries.                                                                                                                                                                                                                                                                                         |
| `tests/checks/foundation.test.mjs`     | Regression tests | Covers foundation ceilings, exemptions, stale exceptions and string-literal extraction against temporary trees, so both intended rules and failure cases stay enforced.                                                                                                                                                                                                                                                           |
| `tests/checks/css-budget.test.mjs`     | Regression tests | Covers the budget ceiling, slack, missing metric and `update css` ratchet, protecting the rule that accepted size changes cannot silently raise the budget.                                                                                                                                                                                                                                                                       |
| `tests/checks/doc-links.test.mjs`      | Regression tests | Covers link, path-claim and skill-agnosticism rules against temporary trees, so the documentation gate catches regressions without depending on repository state.                                                                                                                                                                                                                                                                 |
| `tests/checks/story-taxonomy.test.mjs` | Regression tests | Enforces the Storybook taxonomy: every meta title is `Foundations/*` or a known `Components/<section>/*`, and the retired `Screens/*`, `Templates/*` and `Alignment/*` sections stay retired, keeping taxonomy changes explicit.                                                                                                                                                                                                  |
| `tests/commands/*.test.mjs`            | Regression tests | Covers `align` and `record` against fixtures: one invocation does the whole preflight or the whole write, a re-run on an unchanged tree writes the same bytes, `--dry-run` writes nothing, an injected failure restores the tree byte for byte, and a rejected entry exits before any document changes.                                                                                                                           |
| `tests/parity/*.test.mjs`              | Regression tests | Covers the parity rules (tolerance, weight law, targets, classification, composition) and the ephemeral contract of the diagnostic against fixtures, with no snapshot and no browser, so the comparison stays fast and deterministic to verify.                                                                                                                                                                                   |
| `tests/contracts/*.test.mjs`           | Regression tests | Covers what reads this repository rather than a temporary tree — the Nx inputs and the cache flags, the task graph, the workflow contracts and the complexity gate — so these five suites run uncached and every other suite keeps a cacheable unit target.                                                                                                                                                                       |
| `src/catalog/figma/device-policy.json` | Reviewed data    | Defines the device vocabulary: the axes that mean "device", canonical devices with aliases, widths and default layout scopes, and values meaning "no device axis". It holds no component name, file or path, so scripts and agents resolve devices consistently without node-specific rules.                                                                                                                                      |
| `src/catalog/figma/rules.json`         | Reviewed data    | The English record of every consolidated `.Regole` card: verbatim Italian title, English title and summary, source hash, targets, disposition and review date. `figma:rules` writes it, `check:rules` reports it, and the guide's `## Component Rules` block carries the consumer-facing subset with no source reference.                                                                                                         |
| `tests/figma/pictograms.test.mjs`      | Regression tests | Covers pictogram export against a mock Figma API, so export behavior can be checked without live network access.                                                                                                                                                                                                                                                                                                                  |
| `tests/figma/rules.test.mjs`           | Regression tests | Covers the `.Regole` card extraction (sections, status, placeholder, unfiled card), the source hash and the plan diff, and the component-rules block markers, so a rules-box change is either reviewed or reported as drift.                                                                                                                                                                                                      |
| `tests/figma/tokens.test.mjs`          | Regression tests | Covers token curation, generation and check failure modes against fixtures, ensuring changes cannot silently desynchronize token identities, CSS and documentation.                                                                                                                                                                                                                                                               |
| `tests/figma/icons.test.mjs`           | Regression tests | Exercises offline icon extraction, masks, transforms, Boolean geometry, defaults and complete source coverage, guarding against artwork variants silently disappearing or changing.                                                                                                                                                                                                                                               |
| `tests/figma/sync.test.mjs`            | Regression tests | Covers delta logic, fingerprints, evidence rules and write protection, preserving the guarantees that make Figma updates reviewable and safe.                                                                                                                                                                                                                                                                                     |
| `tests/testing/changed.test.mjs`       | Regression tests | Covers the changed-only window, per-pass baselines, fallbacks and argument handling against temporary repositories, so incremental runs stay relevant and reliable.                                                                                                                                                                                                                                                               |
| `tests/fixtures/library-consumer/`     | Test fixture     | The packed-library application exercises native forms/reset, Dialog/Drawer/Popover, responsive Table, text fonts and source artwork in all three engines, proving the built package works in a consumer app.                                                                                                                                                                                                                      |
| `tests/fixtures/vitest-changed/`       | Test fixture     | A Vitest test double that records the arguments a changed-only run would execute, allowing selection and fallback behavior to be verified without running the full test suite.                                                                                                                                                                                                                                                    |

## What the checks protect

1. **The architecture.** The layer check rejects a wrong import, also through a
   barrel file, an alias, a type-only import, a dynamic import or `require`. It
   rejects a dependency cycle. It rejects the removed layers `atoms`,
   `molecules`, `organisms`, `figma-primitives`, `ui` and the retired `screens`.
   It rejects a direct `cn`
   import outside `src/lib/cn.ts`, where the merge tables know the generated
   type scale. It rejects a family barrel — `@/components/<family>` — in a
   story: a story names the module that declares the component, so a change to
   one component reaches only its own stories.
2. **The story taxonomy.** The taxonomy test proves that every library story
   still lives under `Foundations/*` or `Components/<section>/*`, so a
   prototype or fidelity section cannot be added under a new top-level title
   without a recorded decision. It also proves that the retired `Screens`,
   `Templates` and `Alignment` surfaces stay deleted.
3. **The published artifact.** `src/build/prepare-types.ts` makes the typings
   consumable. `src/checks/library.ts` proves that an external application can
   install, type-check, server-render and use the package. It also proves that
   the CSS, the fonts and the artwork are standalone.
4. **The Figma alignment.** `src/figma/catalogue/index.ts` proves that each published node is
   accounted for, that each `implemented` target exists, that a story renders
   that exact export, that a node linked to a single story export shows it in
   the story's `parameters.design` (the Storybook Design panel mapping), that
   the reviews are current and that each public export has a mapping. A missing
   item is an error, not a silent gap.
   The device dimension is part of the check: `src/figma/devices.ts` resolves every
   axis value the inventory declares against the committed vocabulary, so a new
   source value fails with its axis in the message and the fix is one alias line.
   `check:catalogue` prints the vocabulary line and the inventory line
   (`devices: <n> sets with an axis · declared <n> · aliases resolved <n>/<n> ·
   unmapped <n>`), and fails only on a value it cannot resolve: no node owes a
   comparison the repository does not store. The per-node comparison is
   `pnpm ui-cli align <node> --device <name>`, run in the session that draws or
   aligns the node.
5. **The artwork.** The icon check and the pictogram check prove that each public
   alias maps to a real source identity with pinned export provenance. Names
   remain stable through source renames and page moves. A newer metadata-only
   version does not invalidate unchanged artwork: current fingerprints, variant
   identities, checksums and icon geometry must still match.
6. **The design foundations.** `src/figma/tokens.ts` proves that the committed
   token manifest matches the generated CSS foundation layer and the
   documentation inventory, that every `var(--pui-*)` reference in
   `src/index.css` names a declaration of the semantic block, and that every
   `var(--figma-*)` reference resolves. The projections it emits carry the
   contract alone: the primitives are build-time input, and the library build
   replaces each reference with its literal. Legacy namespaces are excluded with
   recorded reasons; unknown namespaces fail the refresh, and an unresolved
   variable either gets a value or a reasoned exclusion — none can linger
   silently.
7. **The component class contract.** `src/checks/foundation.ts` proves that
   `src/components` consumes the token scale: no arbitrary px/rem values, no
   default Tailwind text sizes or standalone font weights, no raw
   `--figma-*` variables, no palette or hex colours, no off-scale spacing. A
   value may stay only through a reasoned exception that names its source
   node, and the baseline that bounds the counts can only go down.

## TypeScript and lint

Every module under `src/` is TypeScript and runs directly on Node's type
stripping (`node src/cli.ts`), with no build step. The `node:test` specs and the
Playwright spec stay `.mjs`: they are executable documentation of the CLI and
are run as-is. `pnpm nx run pagopa-ui-cli:typecheck` checks the tree
with `tsc`; the reviewed JSON shapes are Zod schemas under `src/schemas` rather
than hand-written if-chains. Every source module, including the parity probe,
diff and CLI, is typechecked with no `@ts-nocheck`.

`oxlint` uses this package's own `.oxlintrc.json`: it lints TypeScript and the
Node runtime, not React or Vitest, and the browser consumer fixture is ignored.
There are no compatibility entry points at the package root: the CLI is the
only way in, and a new command is added to `src/cli.ts`.

## CLI

Every command is a subcommand of one entry point, so `--help` is the reference:

From the workspace root, use the installed CLI entry point:

```bash
pnpm ui-cli --help
pnpm ui-cli check --help
pnpm ui-cli check catalogue --help
pnpm ui-cli parity check --help
pnpm ui-cli align --help
pnpm ui-cli record --help
```

Nx targets remain the gates and CI entry points. A direct call is always
`pnpm ui-cli <group> <command>`.

The packed-artifact check is not aliased here: it audits the built package, so
it belongs to that package and runs as `pnpm nx run pagopa-ui:library:check`,
which builds it first.

### Parity and testing boundaries

`src/commands/parity.ts` and `src/commands/test.ts` are typed citty adapters:
only they print results and set the command exit code. The diagnostic is split
by operation (`source`, `render`, `check`, `read-source`). Shared `context`,
`evaluate` and `format` modules receive an explicit `Workspace`; they neither
change directories nor parse argv. Browser/DOM capture, pinned image requests
and test-runner processes live in `src/adapters/` and are injectable in tests.
The changed-only domain lives in `src/testing/`.

`pnpm ui-cli align <node> --device <name>` is the whole loop: it prints the
residues for one node on one declared device and writes nothing, so there is no
wave to select and no case to reproduce — the work order comes from the delta
plan and a node is compared when it is drawn or aligned. Hover states
set `--expect-state hover` and end `--state-evidence` with `:hover`; see the
[parity state-capture contract](../../.agents/skills/figma-to-code/references/parity-tooling.md#capturing-a-state).

### Alignment and recording

A node's bookkeeping is two invocations. `src/figma/align.ts` and
`src/figma/record.ts` hold the sequences; `src/commands/align.ts` and
`src/commands/record.ts` are their citty adapters. Both take their dependencies
as arguments, so the fixture suites drive them without a browser or a network.

`pnpm ui-cli align <node>` runs everything a comparison needs before and after
the capture, in the order that fails fastest: the node in the inventory (a node
the inventory does not hold stops the run and names the refresh), the registry
target and the story the case captures, the declared devices, the Storybook
probe when `STORYBOOK_URL` is set (a silent storybook stops the run before a
browser is opened), then the diagnostic itself. It prints the plan and the
residues and writes nothing, so a second run on the same tree says the same
thing and there is nothing to resume. Exit codes are the diagnostic's: `3` on
residues, `2` on a refused capture, a silent storybook or a usage error.

`pnpm ui-cli record <node> --status <status>` writes the decision and every
document it entails — registry, page surface, note baseline, story titles,
consumer map — in one atomic run, then regenerates the catalogue and reports
what the written documents still say. The registry update is computed first
with nothing written, so a rejected entry exits `2` before any document
changes; `--dry-run` stops there and prints the transition. A step that throws
restores every snapshotted byte, so a failed run leaves the tree as it found it
— there is no half-recorded node to repair, and the re-run starts from the same
place. The generators are deterministic, so a second run on an unchanged tree
prints `unchanged:` and writes the same bytes. The exit code is the catalogue's,
`1` when it or a leftover residue failed, else `0`.

### Figma workflow helpers

`pnpm ui-cli figma status` reports whether a token is available and its source,
without revealing it. Add `--require-token` to live-capable commands to fail
with a usage error when no token can be resolved. Its `nextCommand` names the
next step the whole state asks for, not only the delta's: stale or pending
rules, uncensused pages (named, from the inventory against the census),
unreadable records, open requests, open comments, pending census identities,
pending registry entries and unaccounted nodes each take precedence over
"nothing to align". A pending census identity is routed to a review and
`record`, never to `figma:triage`, which preserves the decision it
reopens; unaccounted nodes are routed to `check:catalogue`, because the
node-brief queue selects registry-pending entries only. `requests`
counts the `open` records and lists the `unreadable` ones — a record whose
`Status:` line no reader can parse — so a mistyped status is reported instead of
being counted as answered.

`pnpm ui-cli figma brief --queue` reads the delta in hand: the nodes the pinned
snapshot change added, changed, renamed, moved or affected, in implementation
order, capped at 60 lines. A scoped read names the pending nodes it omitted;
`--full` reads the whole pending queue instead and `--limit <lines>` moves the
cap. A delta read becomes the pending queue, and says so, when there is no
`.figma/live-rest.json` snapshot to scope to and when that snapshot names no
change node — triage and the drift refresh rewrite the inventory from it, so the
comparison is empty while the queued nodes are still pending. `--json` adds a
`scope` object with the kind, the `fallback` (`no-snapshot`, `empty-delta`, or
`null` when the read is the delta it asked for), the omitted count, the
truncated count and the cap. The counts and the cap hold in both fallbacks. Use
`--node <id>` for one brief; `--refresh` refreshes the rules and comments
snapshots when their versions do not match the inventory pin.

`pnpm ui-cli figma brief --node <id> --card` prints the node card instead of
the brief: one line per section, under 1.5 KB, every field derived from the
catalogue the brief already reads, with `… +N more` where a section is cut.
The open threads are printed with their text and the rules with their title,
and the `detail` line names the full brief the same command wrote to
`.figma/briefs/<id>.txt` — the ceiling summarises, it never hides.
`--card --json` prints the same record. It carries no timestamp and no absolute
path, so two runs on the same catalogue are byte-identical.

Catalogue drift and parity differences above tolerance return exit code 3;
validation failures return 1 and missing inputs return 2. A catalogue run with
both an error and drift exits 1: the error is graded first, whatever its text.

`pnpm ui-cli record <node> --status <status>` records a decision. Use
`--module`, `--export`, `--story`, `--story-exports`, `--note` and `--reason`
for its evidence. `--dry-run --json` previews the registry, page-surface and
consumer-map edits without writing. A real edit writes the registry, the page
surface and the consumer map in one atomic run, then regenerates the catalogue
and returns its overall verdict: a step that throws restores every snapshotted
byte, so a failed run leaves the tree as it found it and a re-run starts from
the same place.

`figma close` has been removed: closing orchestration belongs to the caller.
Run the local gates through Nx, each touched node's diagnostic through the CLI,
then docs and the full Nx verification chain. The complete sequence
and reporting requirements live in the Figma skill's
[definition of done](../../.agents/skills/figma-to-code/references/definition-of-done.md#closing-and-delivery).

## npm tasks

| Task                      | Command                                  | Network     | Notes                                                                                                                                                                                                                                                                                                            |
| ------------------------- | ---------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check:catalogue`         | `check catalogue`                        | No          | The hermetic check. Runs on each push and pull request.                                                                                                                                                                                                                                                          |
| `figma:export`            | `figma export`                           | Yes         | Uses `FIGMA_TOKEN` from the environment or macOS keychain (`figma-pat`). Writes `.figma/live-rest.json`.                                                                                                                                                                                                         |
| `figma:tokens:export`     | `figma tokens export`                    | Yes         | Writes the token snapshot `update tokens --input` re-pins from: every local variable and every published text and effect style, in one textual vocabulary, plus `variableNames` — every variable the response holds — which the parity comparison reads to name a paint's binding. Default `.figma/tokens.json`. |
| `update:inventory`        | `update inventory`                       | Yes         | Refreshes the inventory and reports the delta. `figma triage` is the run that queues it.                                                                                                                                                                                                                         |
| `figma:triage`            | `figma triage`                           | Yes         | Refreshes the inventory and queues the delta for review.                                                                                                                                                                                                                                                         |
| `figma:rules`             | `figma rules <command>`                  | `refresh`   | `plan` reports changes, `refresh` reads the boxes, `mark` records a decision, and `node` or `show` reads rules.                                                                                                                                                                                                  |
| `check:devices`           | `check devices`                          | No          | Resolves the declared device vocabulary: the gate inside `check:catalogue`, and the report `--json` feeds tooling.                                                                                                                                                                                               |
| `check:rules`             | `check rules`                            | No          | Reports the ledger and guide drift and exits 0; `--strict` fails on it instead.                                                                                                                                                                                                                                  |
| `figma:comments`          | `figma comments`                         | `--refresh` | The node comments: `--refresh` snapshots the threads, `--node` prints the threads of a node, `--open` keeps the unresolved ones.                                                                                                                                                                                 |
| `figma:brief`             | `figma brief --node <id>`                | No          | The implementation brief of a node: registry entry, rules, open comments and design requests, read offline from the local snapshots. `--card` prints the bounded node card, in text or with `--json`, and writes the full brief it summarises to `.figma/briefs/<id>.txt`.                                       |
| `parity:source`           | `parity source`                          | No          | Prints the pinned numeric spec of one node: geometry, layout, paint and type, resolved against the device policy.                                                                                                                                                                                                |
| `parity:render`           | `parity render`                          | No          | Probes the story the node maps to and prints the measurements the comparison reads; the preflight refuses a scaled, unfixed-width or wrong-state capture.                                                                                                                                                        |
| `parity:check`            | `parity check`                           | No          | Compares the source with the render and prints the residues: exit 3 on residues, 2 on a refused capture or a missing story; writes no case and no evidence. `--node <id> --device <name>` narrows the run; `--notes` adds the aligned values, including the variable each paint or measured number is bound to.  |
| `check:tokens`            | `check tokens`                           | No          | Validates the manifest against generated tokens and styles.                                                                                                                                                                                                                                                      |
| `check:icons`             | `check icons [--input <file>]`           | No          | Validates icon identities, SVG variants and provenance.                                                                                                                                                                                                                                                          |
| `check:pictograms`        | `check pictograms [--input <file>]`      | No          | Validates committed pictograms, generated module and provenance.                                                                                                                                                                                                                                                 |
| `check:artwork`           | `check artwork`                          | No          | Runs both icon and pictogram checks.                                                                                                                                                                                                                                                                             |
| `update:tokens`           | `update tokens --input <file>`           | No          | Curates a pinned variable snapshot and regenerates token files.                                                                                                                                                                                                                                                  |
| `update:icons`            | `update icons --input <file>`            | No          | Generates local icon assets from a pinned snapshot.                                                                                                                                                                                                                                                              |
| `update:pictograms`       | `update pictograms --input <file>`       | No          | Imports pictogram assets from a pinned snapshot.                                                                                                                                                                                                                                                                 |
| `figma:pictograms:export` | `figma pictograms export --input <file>` | Yes         | Exports individual pictogram variants from a pinned snapshot.                                                                                                                                                                                                                                                    |
| `layers:check`            | `check layers`                           | No          | Reads `src`.                                                                                                                                                                                                                                                                                                     |
| `foundation:check`        | `check foundation`                       | No          | Enforces the component class contract; `--measure` prints the current counts.                                                                                                                                                                                                                                    |
| `docs:check`              | `check docs`                             | No          | Reads the repository; fails on a dead link or path and on a project identifier inside the skill.                                                                                                                                                                                                                 |
| `test`                    | `node --test "tests/**/*.test.mjs"`      | No          | Runs the CLI regressions.                                                                                                                                                                                                                                                                                        |
| `test:changed`            | `test changed`                           | No          | The fast pass (Firefox and WebKit) on the affected test files only.                                                                                                                                                                                                                                              |
| `test:coverage:changed`   | `test changed --coverage`                | No          | The Chromium/v8 coverage pass on the affected test files; the report covers the changed files.                                                                                                                                                                                                                   |

Task names follow the command surface: read-only gates are `check:<contract>`
(`check:tokens`, `check:icons`, `check:pictograms`, `check:artwork`) or
`<scope>:check` for existing checks; writers are `update:<artifact>`. Figma sync/export
tasks remain `<scope>:<action>`
(`figma:export`, `update:inventory`, `figma:triage`, `storybook:build`) and the
everyday primitives are bare verbs (`dev`, `build`, `lint`, `typecheck`, `test`,
`format`).

The task `check:catalogue` runs this tool without flags. Add a flag after the task
name when you need it.

## The changed-only test loop

`pnpm nx run pagopa-ui-cli:test:changed` and
`pnpm nx run pagopa-ui-cli:test:coverage:changed` are the local iteration
tools. Vitest resolves the test files that import, directly or transitively, the
sources changed since the last successful run of the same command. The window
opens at the `HEAD` commit of that run, so every commit is covered by a local
run at least once, the uncommitted work is always inside the window, and a red
run does not move it. Each command records its own baseline under
`node_modules/.cache/pagopa-ui`, so a fast pass never hides the coverage pass.

- `--all` runs every test file and records the new baseline.
- `--since <ref>` asks about an explicit git ref and records nothing.
- `-- <args>` passes arguments to Vitest: `pnpm nx run pagopa-ui-cli:test:changed -- --bail=1`.
- A change to `package.json` or to `vite.config.ts` runs every test file: those
  are the Vitest `forceRerunTriggers` defaults.
- A change to `.storybook/**` or to a stylesheet runs every test file too:
  neither path is part of the module graph of a story, and both reach every
  rendered story.
- The changed-only coverage report holds the changed files and their per-file
  gates. The global thresholds are aggregate numbers, so they stay with the full
  run; the first run of a command, `--all` and `--since` on a full set behave
  like the full suite and check them.
- The Vitest `fsModuleCache` is not enabled (measured on 2026-10-15). It
  persists the transformed modules of the node module runner only: a storybook
  run never writes to `node_modules/.vitest-cache`, and the unit project saves
  40 KB and no measurable time. The browser side already reuses Vite's
  pre-bundle through the Storybook cache
  (`node_modules/.cache/storybook/<version>/<hash>/sb-vitest`). Revisit it if the
  node-side suite grows. `pnpm exec vitest doctor` agrees: it measured
  `fsModuleCache: true` at +1%, `pool: 'threads'` at +5% and `isolate: false` at
  +2%, and recommended keeping the current configuration.
- Neither command replaces
  [the green chain](../../CONTRIBUTING.md#the-green-chain): run it
  before a commit or a pull request.

## Where the scripts run

- **On your machine.** Run the full chain before each commit; while you iterate,
  the changed-only loop above keeps the feedback short. The chain is at the end
  of [CONTRIBUTING.md](../../CONTRIBUTING.md).
- **In CI.** `.github/workflows/validate.yaml` runs the DX code review on the
  affected projects: `fmt`, `lint`, `typecheck`, `docs`, `build` and the unit
  project, with the hermetic checks riding along as dependencies of `test`.
  `.github/workflows/deep-checks.yml` adds the suites that need a browser — the
  story projects with the coverage gates on Chromium, the WebKit pass, and the
  packed artifact consumer — in parallel jobs, on pull requests and nightly,
  where Firefox joins the engines. A merge to `main` starts nothing: the pull
  request it came from already ran them on the same diff.
- **Each Monday at 04:00 UTC.** `.github/workflows/figma-drift.yml` runs
  `pnpm ui-cli update inventory --rest --save .figma/live-rest.json --prBody .figma/pr-body.md --delta .figma/delta.json --tokens --tokenDrift docs/figma-drift/token-drift.json`.
  The job needs the read-only `FIGMA_TOKEN` secret and fails when it is missing.
  One read answers both halves of the drift: the component delta and the
  variables compared with the pinned manifest, so a run whose only drift is a
  token still opens the pull request and records it in a `token-drift.json` the
  run writes beside `docs/figma-drift-handoff.md`. With drift it refreshes the
  inventory and opens one review pull
  request with the job's `GITHUB_TOKEN`, whose runs wait for the reviewer's
  approval, uploading `delta.json`, `run.json` and the body as artifacts; without drift it leaves the tree untouched and opens nothing. The
  branch guard refuses to force-push a branch whose head is not the bot's
  commit. The merge is the review record.

## When to run which Figma command

| Situation                                     | Command                                                                                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Before each commit                            | `pnpm nx run pagopa-ui:check:catalogue`                                                                                               |
| You need the current delta and the work order | `pnpm ui-cli figma plan --input .figma/live-rest.json`                                                                                |
| You need a new live snapshot                  | `pnpm ui-cli figma export --input .figma/live-mcp.json`                                                                               |
| A delta must enter the repository             | `pnpm ui-cli figma triage --input .figma/live-rest.json`                                                                              |
| The design foundations changed in Figma       | `pnpm ui-cli figma tokens export`, then `pnpm ui-cli update tokens --input .figma/tokens.json`                                        |
| The artwork of a pictogram changed            | `pnpm ui-cli figma pictograms export --input .figma/live-rest.json` and `pnpm ui-cli update pictograms --input .figma/live-rest.json` |
| Icon artwork or variants changed              | `pnpm ui-cli update icons --input .figma/live-rest.json`                                                                              |

The token snapshot (`--input`) is a local read-only read of the published
variables and the published text and effect styles; `pnpm ui-cli figma tokens
export` writes it, and it is not committed, like `.figma/live-rest.json`. A
style's value lives on the node it names rather than in the variables response,
so the export follows each published style to its node and writes the value in
the same text the manifest carries. The committed manifest is the
reviewed result. The snapshot may carry an `ids` map (`name -> {key, kind,
library}`, harvested read-only from the Figma MCP asset search) with the
published key of every variable and text or effect style: `update tokens` keys the
manifest by it, so a rename in Figma keeps the id and the generated CSS name
and is reported as a delta. When the snapshot has no ids, `update tokens` carries
the previous ids over by name and says how many it carried.

The step-by-step procedure is in the `figma-to-code` skill
([SKILL.md](../../.agents/skills/figma-to-code/SKILL.md)).

## The output of the plan mode

The flag `--plan` prints JSON. Use these keys:

- `added`, `removed`, `changed`, `renamed` and `moved`: the identity delta.
  `renamed` means a node's own name changed; a page whose name changed is one
  entry in `pageRenames` — `pageId`, `from`, `to` and `nodesOnPage`, the number of
  nodes the live page holds.
- `baseline`: a node without a full design baseline. A new snapshot must give
  the design evidence.
- `affected`: a node that depends on a changed node.
- `implementationOrder`: the work order. The dependencies come first; `mocked`
  demos are never part of it, even when a dependency change affects them.
- `unverifiedDesign`: a node without a design fingerprint.

Review is not tracked by a fingerprint: the queued `pending` nodes are the
visible signal, the drift pull request carries the review instructions and its
merge is the record (ADR-0001).

Rendered instance-swap defaults contribute their actual master identity to the
dependency graph. A swappable Avatar slot is still an Avatar dependency, so a
later Avatar change reaches its rows and their transitive parents.

The command writes a file only when it finds no error. A validation failure
never persists a proposed update.

## Figma Code Connect

Code Connect is a Figma feature. It links a design component to a code
component. It shows a code example in the Dev Mode Inspect panel. It also gives
code context to AI agents through the Figma MCP server. It has two forms:

- the Code Connect UI, inside Figma;
- the Code Connect CLI (`@figma/code-connect`), in the repository.

The CLI reads `.figma.ts` template files and publishes the connections to
Figma. The token needs the Code Connect scope set to Write and the File content
scope set to Read. The feature is available on the Organization and Enterprise
plans only, with a Full or Dev seat. See the
[Code Connect documentation](https://developers.figma.com/docs/code-connect/).

Code Connect is not a replacement for these scripts.

- The CLI publishes connection data to Figma. The rule in
  [CONTRIBUTING.md](../../CONTRIBUTING.md) keeps Figma read-only. Do not confuse this
  connection data with the design nodes. The CLI does not edit the nodes.
  However, it needs a write scope. This repository uses a read-only token
  (`file_content:read`, `library_content:read`).
- Code Connect shows only the components that have a template file. A node
  without a mapping stays silent. Code Connect does not prove coverage.
- Code Connect has no reverse coverage of the public API. It cannot prove that
  each export of `src/pagopa-ui.ts` has a mapping.
- Code Connect has no design fingerprint and no dependency-aware drift
  detection. It cannot tell that a source change reached a mapped
  implementation.
- The Storybook integration helps you write a template from a story. It is a
  legacy feature for React, and it gets no more updates. Code Connect still
  cannot prove that the story renders the mapped export.
- Code Connect can publish in CI. It can fail on an unreadable template file.
  It has no delta report against a pinned Figma version and no work order.
- Code Connect has no artwork pipeline for the icon and the pictogram variants.

The story `Foundations/Figma inventory` shows the same mapping in this
repository, under review in a pull request.

## Simpler alternatives for one check

| Check             | Alternative                                        | What you lose                                                                              |
| ----------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `layers:check`    | `eslint-plugin-boundaries` or `dependency-cruiser` | The alias, type-only, dynamic and `require` rules; the cycle rules; the current CLI tests. |
| `check:icons`     | Render smoke test                                  | Source/default/variant identity, pinned geometry, checksums and standalone SVG guarantees. |
| `library:check`   | `publint` and `@arethetypeswrong/cli`              | The browser flows, the focus containment, the fonts, the artwork and the reflow test.      |
| `check:catalogue` | No equivalent                                      | All the Figma guarantees.                                                                  |

## Limits

- The static checks read the source. They do not replace browser tests, visual
  review or assistive-technology tests.
- The files `evidence-exceptions.json` and `api-exceptions.json` are burn-down
  lists. They must shrink. A new entry needs a reason.
- `record` refuses a note longer than 600 characters. `check:catalogue` counts
  the committed notes already past it and fails when the count passes
  `NOTE_LENGTH_CEILING` (`src/schemas/catalogue.ts`), so a hand edit cannot add
  one. A change that shortens notes lowers the ceiling to the new count; the
  report says so.
- `check:catalogue` warns about implemented sets with a variant axis and no
  `--props` map, and lists the first five. `--props '{}'` declares that no axis
  has a prop.
- `check:catalogue` warns when the inventory is older than 30 days.
- Storybook and `library:check` need Playwright Chromium, Firefox and WebKit. Run
  `pnpm exec playwright install chromium firefox webkit` one time.
