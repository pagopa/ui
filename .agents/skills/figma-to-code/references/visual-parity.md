# Visual parity — render first

A component is aligned when **its rendered story matches the source variant**:
same width, same state, same anatomy, same tokens, measured and seen. Reading the
code, a green suite or a component-set thumbnail does not establish it. Commands,
exit codes and result fields are in [parity-tooling.md](parity-tooling.md).

## Preflight

- A current source: the pinned snapshot or an explicit input. Without one the
  run exits 2; refresh through the delta route.
- Storybook on `storybook.url`; start `pnpm nx run pagopa-ui-storybook:storybook`
  if nothing answers. A concurrent session serves its own copy with `PORT=6007`
  and points the CLI at it with `STORYBOOK_URL=http://localhost:6007`. A new
  source file may need `tokens.stylesheet` touched to refresh the Tailwind scan.
- The scope is the person's: a **wave** of three nodes, highest in
  `implementationOrder` first, each finished before the next. "Re-check
  everything mapped" is not a wave, and nothing is accumulated: each run reads
  the source and the render in front of it.

**Done when** the source is current, Storybook answers, and the node ids are
written down with their variants and declared devices.

## The loop (per node)

One command, `align`, once the target and the declared devices are known. It
compares every declared device in the same run; narrow with `--device <name>`
(repeatable) when a device needs its own state or flags
([commands](commands.md)).

1. **Source numbers.** `parity source <nodeId> --compact --depth 3`, `--json` for
   the variant list, `--png` for the pinned source image.
2. **First capture.** `align <nodeId> --state <state>` with `--expect-state`,
   `--width` and `--strict` on this first run: strict is the only pass that
   catches a swapped stack whose sizes match. The run reports the target, the
   story and the devices it read before it captures, so a wrong story or a
   missing device costs a message and not a browser session. `--story` takes the
   story id or a declared export name. For pointer
   hover, use the [`:hover` state-evidence contract](parity-tooling.md#capturing-a-state).
   Exit 2 is a run to fix — no evidence, a silent Storybook, a node outside the
   inventory — not a delta. Two refusals have a flag behind them: a portalled
   overlay compares an empty root, and a set with several variants has none
   chosen ([portalled overlays and variant choice](parity-tooling.md#portalled-overlays)).
3. **Compare both ways.** The numbers and the images, at native size and with
   magnified crops of seams, notches and joined edges. Anything structural — a
   missing slot, a wrong edge, an off-token colour, the wrong face, a swapped
   stack — is a delta however small. `--screenshot <file>` renders the state you
   are looking at; keep it outside the tree, since nothing about a run is
   committed.
4. **Close every delta**: a token-ladder fix in the component, `--residue
   "<path>=<reason>"` for a deliberate adaptation, or `--ignore <path>` for a
   mapping artifact; a subject off on every edge is a mapping defect. **Three fix
   passes per story and device**, then stop and report. Never accept a deviation because it
   looks right.
5. **Read it twice.** Re-run `align` after the last fix, with the same state,
   width and device flags as the first run: the second pass is what you report,
   not the command line you first typed. The run writes nothing, so this second
   pass is the only record of the first. **Done when** the closing run shows no
   unexplained delta on any declared device, and the residues it still prints
   each carry a reason.

## Close the wave

`pnpm ui-cli record` for the verified nodes only: the registry entry and every
document it entails, in one atomic run that is idempotent, so repeating it is how
you confirm the tree already says what you meant. Carry the closing run's numbers
into the report — residues with their reasons, the device each node was measured
on — because the session ends and the numbers do not outlive it.

## What a reviewer decides

- **Evidence.** A whole-set screenshot is a contact sheet: scaled down it cannot
  decide typography or 1–2px geometry. The pinned export is the truth; a saved
  render can predate it and the Design-panel thumbnail is never evidence. Numbers
  read geometry, paint and type, not text opacity: on a muted or disabled state
  read the image, because a faded title is a delta even when every measured
  property matches. For a seam-sensitive fix add a focused regression that fails
  on the defect.
- **Type and paint.** A type-scale token carries its own weight; widths measured
  under an old font substitute are history. Elevation comes only from the Figma
  shadow scale, and a group's 50% opacity fades artwork, never text. Expand, never
  inflate: the 44px target is an invisible `::after`, never `min-h-11` on a 24px
  row.
- **The fixture is part of the contract.** Frame it at the exact source width with
  `max-w-full`; a capped wrapper makes the capture lie. When fixture copy wraps
  differently, record the height and offset residues, never change the copy.
- **What a residue is.** A declared delta with a reason, visible and not blocking:
  a deliberate adaptation, or a mockup that hides or overflows its own layers.
  Anything a token or class could fix is a fix.
