# Parity tooling

Signatures come from `pnpm ui-cli parity <command> --help`. Three verbs, no
fourth: `source` prints a node's pinned spec, `render` probes one story, `check`
compares the two. Nothing is written — no case, no bundle, no baseline — so the
verdict belongs to the session that asked for it and a later session must ask
again. `check` and `source` read `--input`, else `figma.snapshot`; `check` and
`render` need Storybook (`STORYBOOK_URL=<url>`, default `http://localhost:6006`).
`--device <name>` is repeatable and narrows a run to the named declared devices;
`--all-devices` names every declared device, and both `align` and `parity check`
compare every declared device by default. `align` compares every declared device
in one invocation before running the preflight a node needs; `parity check`
leaves the device unpinned only when the node declares none or `--variant` picks
one composition ([commands](commands.md)). `--story` takes the story id or a
declared export name. The source reader is the only reader of the source;
`check --screenshot <file>` renders one device to look at, so it refuses a run
with several devices (`--device <name>` narrows it); trust `check` over the
render module's `--root` (which forces `display:block`).

## Exit codes

`0` pass (declared residues may remain) · `1` violation · `2` cannot run (usage,
missing input, refused capture) · `3` reconciliation required. A refused capture
is never a pass, and an aggregate code certifies no row. The default profile is
the reviewed one: mapped deltas and residues decide, composition evidence is an
`advisory`; `--strict` promotes advisories.

## Reading the result

`deltas` carry the token class (`token|near-token|inline`) against the token
vocabulary; `advisories` are offsets from the declared origin and inverted sibling
order; `responsive` reports `clipped`, `escaped`, `truncated`, the band rows,
advisory `scrollable` and, under a `layoutScope`, `scope viewport|container:
verified|NOT confirmed`; `residues` are declared deltas with a reason; `capture`
reports devicePixelRatio, the ruler, forced root width, kept focus and offset
origin. Text compares only with `--compare-text`: the fixture owns its copy.

Read `deltas` as a question, not a verdict — a difference can be the
implementation being wrong or the source having moved. Report the numbers you
saw to whoever reviews the change: they exist only in your session.

## The bound variable

A paint in the source is a hex *and* the variable a designer bound it to.
`check` decides on the hex and carries the binding as context: a delta prints
`bound: Name` beside its `token` class, a matching paint's note reads
`#hex (bound: Name)` and prints under `--notes`. The numbers the spec measures —
width, height, the four paddings, the gap, the corner radius — carry their
binding the same way: `16px (bound: Spacing/Inset)`. A radius is one value, so it
takes the name only when all four corners share a variable. The binding never
changes a verdict, `--strict` included: the render resolves to a value and
carries no name, so a role the value did not pick is a question for the design
owner ([design request](design-request.md)). When several tokens carry a hex the
class prints `(one of n)`, and the binding is the role.

Names come from the token snapshot's `variableNames`
([tokens](tokens.md#the-manifest-refresh)). The two exports are separate:
refresh the source with `figma export` and run `figma tokens export` beside it,
or the spec carries no `bound` key and a nearest-token class stands alone,
silently. An id the snapshot cannot
name comes from a library the export does not read, and prints nothing.

## Capturing a state

Hardened before any number: motion off, caret and scrollbars hidden, fonts
awaited, focus blurred (`--keep-focus`), pointer parked; a scaled capture exits 2.
`--viewport` follows the frame width, `--height` the artboard; a mockup wider than
the device viewport raises the viewport below the next breakpoint, and Storybook's
minimum is 320. `--expect-state <state>` exits 2 when the story does not show it;
the generic predicates are `enabled`, `disabled`, `focused`, `filled`, `empty`,
`open`, `error`, else `--state-evidence <selector>`. No Figma-label → prop map
exists: the state is checked, never inferred. Always pass `--state`: it names the
state being compared.

For pointer hover, set `--expect-state hover` and make `--state-evidence` end in
`:hover`, for example `--state-evidence '#storybook-root .switch-control:hover'`.
The Storybook adapter removes the suffix to hover the target; the DOM probe uses
the full selector as state evidence.

## Devices

A node whose set declares a device axis is compared once per declared device by
default: each run resolves the device through the vocabulary and sets the width
and the viewport together, so the same story is measured at the declared width
rather than at a width you chose. `--device <name>` (repeatable) narrows to those
devices; `--all-devices` refuses to combine with `--device` or `--variant`. A
node that declares no device measures the story's own frame and reports the
responsive bands.

## Case mapping

`--node` finds the registry target (module, export, story, `storyExports`);
`--story` takes the story id or a declared export name; a plain
component is its own single variant (`--variant <node id>`). When the target
records a `capture` scope ([commands](commands.md#--capture--where-align-looks-by-default)),
its story export and `root` apply unless a flag names others. `--root` is the compared element; `--subject-root <layer>` maps the
component's own layer, never the wrapper; `--subject "<layer>=<selector>"` adds a
nested subject, declared per device (a missing layer exits 2), paths key first
(`X.offset.top`). The root subject is `field`, so `--ignore gap` may omit the
prefix. Scope selectors under `#storybook-root`; prefer
`:nth-of-type` when separators sit between items. `namedLeaves` match
exact layer names, emoji and `[ID: …]`. A `TEXT` subject compares the vertical
offset only; `--compare-box height` adds its height, `full` its width.

## A set with variants

A set a query leaves with more than one variant stops before capturing, exit `2`,
and lists the candidates as `<node id>  <declared name>`. A silent pick compares
whichever comes first — on a dropdown, the closed trigger rather than the open
panel — so the run refuses instead. Narrow with `--variant <node id>`, copied off
that message, or with a `--state` whose declared value leaves exactly one. A
token no variant declares (`--state hover` on a set without it) refuses with
`declares no state "hover"` and lists the candidates, so a typo never falls
back to the first variant.

## Portalled overlays

A dropdown panel, tooltip or dialog renders under `body`, beside
`#storybook-root`: the case then compares an empty root, and the numbers describe
the trigger alone. That capture is refused too, naming what the story painted
outside the root. Pass the overlay as the compared element, opened before the
capture:

```bash
pnpm ui-cli align <nodeId> --variant <panel variant> --root '[role="menu"]' \
  --click 'button[data-slot="dropdown"]' --state open --expect-state open
```

`--click` opens it, `--expect-state open` proves it stayed open, `--root` puts the
offsets on the panel. Choose the click selector from what stays inside
`#storybook-root` once the panel is out: the trigger's own attribute (`data-slot`,
`aria-haspopup`) rather than a positional `button`. The `open` predicate reads
`aria-expanded='true'`, `data-state='open'` or `[open]` from the story root, so a
trigger carrying one of those needs no `--state-evidence`.

## What does not exist

No case file, no evidence slice, no manifest, no pinned image, no cap, no
`--save-case`, no `--saved`, no `--case`, no queue and no proposal flow: a
comparison leaves the tree as it found it, and `check` cannot be silenced by
writing a file. No PNG pixel diff or percentage budget either — the comparison
is 2px per property plus structural deltas, so a render-to-render regression is
the visual suite's question, not this one. Device requirements are in
`references/devices/vocabulary.md`.
