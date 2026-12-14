# Two commands: `align` and `record`

A node's bookkeeping is two invocations, not a queue of reads. `align` reads and
measures and writes nothing; `record` writes the decision the measurement
justifies. Neither has a step to resume: a run either produced its answer or said
why it could not, and the next run re-reads the tree in front of it.

Signatures come from `pnpm ui-cli align --help` and `pnpm ui-cli record --help`.

## `align <nodeId>` — preflight, capture, diagnose

One run does every read the comparison needs, in the order that fails fastest:

1. The node in the inventory. A node the inventory does not hold has no page, no
   variants and no story, so the run stops and names the refresh
   (`pnpm ui-cli update inventory`).
2. The registry's targets for it — module, export, story — and the story and
   export the case captures. The target's `capture` scope (see
   [`--capture`](#--capture--where-align-looks-by-default)) picks the story export
   and the compared element when no flag does.
3. The declared devices, from the inventory's set and the device policy. One
   invocation runs every declared device; `--device <name>` is repeatable and
   narrows the run to the named devices, and an undeclared name fails here with
   the declared list.
4. The Storybook probe, when a URL is given (`STORYBOOK_URL`). A silent storybook
   stops the run before a browser is opened, so a missing story costs a message.
5. The comparison itself (`parity check`), under the case arguments:
   `--state`, `--variant`, `--device`, `--all-devices`, `--story`, `--width`,
   `--strict`, `--residue`, `--ignore`, `--screenshot`, `--compare-text`.
   `--story` takes the story id or a declared export name. Signatures and result
   fields are [parity tooling](parity-tooling.md).

It prints the plan — node, page, status, story, export, declared devices, the
devices it runs, probe — then one comparison per device and a verdict line per
device. `--json` prints `{plan, diagnostic}` for one run and `{plan, diagnostic}`
with `diagnostic.data.runs` when several devices run.

Nothing is written: no case, no bundle, no baseline, no file anywhere in the tree.
The verdict belongs to the run that asked for it, so **a second run says the same
thing** and a run you did not make leaves no trace to trust.

Exit codes are the comparison's: `0` pass, `1` violation, `2` cannot run (usage,
missing input, refused capture, silent Storybook), `3` reconciliation required. A
`2` is a fix to the run, not a delta.

The default run is the whole device loop: every declared device is compared in
the same invocation, so a node with two declared devices needs no second call.
`--device <name>` repeated narrows it; `--all-devices` is the explicit spelling
of the default and refuses to combine with `--device` or `--variant`
([devices](devices/loop.md)). `--screenshot` captures one device, so it refuses
a run with several devices until `--device` narrows it.

## `record <nodeId> --status implemented` — one atomic write

`--status` decides; the target flags (`--module`, `--export`, `--story`,
`--story-exports`, `--note`, `--reason`, `--props`, `--capture`) travel with it
([statuses](catalogue/statuses.md)). One run writes every document the decision
entails — the registry, the page surface, the story titles and the consumer
map — then regenerates the catalogue and reports what the
written documents still say: `warn:` lines for a target that reads oddly,
`stale:` for a residue the write left behind, and the catalogue verdict. A
target declaring several `storyExports` warns that `align` captures the first
one by default until `--capture` pins the component story.

Run precedence:

1. **Preflight.** The registry update is computed first with nothing written, so a
   rejected entry (a status that requires a module, export and story it was not
   given, an unknown status) exits `2` before any document changes.
2. **Dry run.** `--dry-run` stops after the preflight and prints
   `dry run: <node> <before> → <after>`: the decision is reviewable without a
   write.
3. **Write.** The five documents are snapshotted byte for byte, then the registry,
   the page surface, the stories and the map are written in order. A step that
   throws puts every snapshotted byte back, so a failed `record` leaves the tree
   exactly as it found it — nothing half-written to clean up and nothing to
   resume. Fix the cause it named and run it again.
4. **Report.** The catalogue sync and the residual checks run against what was
   written; the exit code is the catalogue's verdict, `1` when it or a residue
   failed, else `0`.

Two runs are idempotent: the generators are deterministic, so a second run on an
unchanged tree prints `unchanged:` and writes the same bytes. Repeating a `record`
is the safe way to confirm the tree already says what you meant.

## `--props` — the variant mapping a consumer reads

A component set's Figma variants are not the React props that carry them: the
layer says `Size=Medium`, the API says `size="md"`. `--props` records the
translation with the decision, as JSON keyed by the Figma property name:

```bash
pnpm ui-cli record 12:34 --status implemented \
  --module components/primitives/example \
  --export Example --story "Primitives/Example" --story-exports Example \
  --props '{"Size":{"prop":"size","values":{"Small":"sm","Medium":"md"}},"Kind":{"prop":"variant"}}'
```

Each entry names the React prop in `prop`; `values` renames options whose
spelling differs, and is omitted when the option names already are the prop
values. The option values keep their JSON type, so a record that maps
`Padding=16` to a number yields `padding={16}` for the consumer.

The mapping reaches the package through the consumer map: `figma-map.json`
carries it as `propsMap` per node, `@pagopa/ui/figma-map.json` ships it, and a
consuming agent renders the component from the map instead of guessing a prop
name or an option spelling from a layer. `record` validates it against the
pinned inventory before writing — a property the node does not declare as a
variant, or an option its variants do not carry, exits `2` and the tree is
unchanged. `check map` re-validates every recorded map against the snapshot, so
a mapping that outlived the file it was written against fails the gate instead
of shipping.

## `--capture` — where `align` looks by default

A story file often exports a grid of every state beside the single component
story, and the first declared export is the grid. `align` then compares a root
that is not the component and reports a hundred deltas that are not drift.
`--capture` records, once, which declared export and which element `align` and
`check` use when the command line names none, as JSON:

```bash
pnpm ui-cli record 12:34 --status implemented \
  --capture '{"storyExport":"Playground","root":"[data-slot=\"example\"]"}'
```

`storyExport` must be one of the target's `storyExports`; `root` and
`subjectRoot` are the same selectors `--root` and `--subject-root` take. A flag
always wins, key by key. Like `--props` it is the whole value: `--capture '{}'`
clears it, and a run that omits the flag leaves it alone. It points at where to
look and stores no measurement, so nothing about a render is persisted.
`align` prints the root it resolved on its `story` line.

**What "resumable" means here.** `align` writes nothing, so there is nothing to
resume — a re-run is a fresh read. `record` is all-or-nothing, so there is no
partial state to resume either: after a failure the tree is the pre-run tree, and
the re-run starts from it. What a session must carry between the two commands is
the *decision* — which stories, which devices, which residues and their reasons —
because that is what the documents store and the commands cannot infer it.
