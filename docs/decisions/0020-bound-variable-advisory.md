# ADR-0020 — Parity decides on the value and advises on the bound variable

- **Status:** Accepted — 2026-12-09.
- **Date:** 2026-12-09
- **Context:** the comparison read a paint as a hex. Figma stores a paint as a
  hex _and_ the variable the designer bound it to, so two paints that share a
  value and mean different roles were the same paint. In the pinned library that
  is most of them: of 31,203 paint bindings across 358 component roots, 31,072
  resolve and 29,800 sit on a hex more than one token carries — and **27,043 name
  a token the value-only lookup gets wrong**. A paint bound to
  `Color/Icon/Action` on `#0b3ee3` reads as `Color/Surface/Surface blue`, which
  is a different role at the same colour. The reviewed comparison therefore could
  not say the one thing a designer's binding states outright.
- **Related:** [ADR-0015](./0015-ephemeral-parity-diagnostic.md) (the comparison
  is an ephemeral diagnostic), [ADR-0013](./0013-semantic-token-contract.md) (the
  public token contract is named for the role, which is what the binding is),
  [ADR-0009](./0009-ratified-design-defaults.md) (what a session decides itself).

## 1. Problem

Issue #243 asked whether the comparison should read the bound variable, and the
three answers were an advisory (A), an opt-in gate (B) and nothing (C). The
numbers above settle C: the value-only reader is blind to a third of the
library's role decisions.

They are a source-side proxy, and the issue asked for numbers on the render side
too. The rule is: walk every root in the pinned export, read the
`boundVariables.color` alias of each paint in `fills` and `strokes`, and join it
to the snapshot's `variableNames`. One instance of that join is one run of
`pnpm ui-cli parity check --node <id> --notes`, which prints the line quoted in
§2; the aggregate came from the same fields over every root, from a throwaway
scan of the gitignored export. Read them as magnitudes — a third of the library,
not 27,043.

The same blindness reaches numbers, on fewer nodes. Of 68,005 nodes in that
export, 1,768 bind at least one number: `rectangleCornerRadii` on 1,312, `size`
on 438, `itemSpacing` on 10, each padding edge on four or five. The window the
comparison walks holds 3,546 nodes, of which 266 bind `size`, 293 a radius, nine
a padding and six `itemSpacing`. Fewer, and the same shape: `744px` is a width
two design decisions can share.

B is the answer that looks stronger and is worse. A binding is a claim about
intent, not about the render: the render cannot be wrong about it, because the
render has no binding to be wrong about — it has a CSS variable the component
chose. Comparing two names would turn a session's judgement about which role a
surface means into a gate exit code, and it would do so on 27,043 fields whose
"correct" answer nobody has ruled on. That is the corpus failure ADR-0015
already paid for, one layer down.

## 2. Decision

The comparison decides on the value. The binding rides along as an advisory.

- A delta whose paint is bound carries `bound` next to its token class, and the
  printed suffix joins the two; a matching paint's note reads
  `#hex (bound: Name)`.
- `--strict` promotes composition evidence only. A differently bound paint never
  changes a verdict, and the session reports it as a question for the design
  owner ([design request](./0019-design-requests-in-the-tracker.md)) when it
  wants one answered.
- The name comes from the token snapshot's `variableNames`, the map `figma tokens
  export` writes next to `ids` and `variables`: the export already reads every
  variable, so naming a binding costs no extra network call and no new artefact.
- A binding the snapshot cannot name stays silent. It belongs to a library the
  export does not read, and a raw `VariableID:` is not a handle a reviewer can
  look up in Figma.
- A clone with no snapshot produces the spec it always produced: no `bound` key,
  no note, every earlier verdict unchanged, and nothing on stderr. A snapshot
  that is there and does not parse reports itself and compares the values alone.
- Naming needs no alias resolution. An alias chain resolves a _value_; the paint
  carries one variable, and that variable's own name is the role it states.
- When several tokens carry the paint's hex the class prints `(one of n)`,
  because the value cannot pick between them: the binding, not the value match,
  is what says the role.
- The same rule reads every number the comparison measures: `size.x`/`size.y` as
  the box's width and height, the four paddings in the box model's order,
  `itemSpacing` as the layout gap, and the corner radius. A delta joins the
  pixels to the name, and an aligned edge's note reads `16px (bound:
  Spacing/Inset)`.
- Naming a number never resolves it. The comparison still puts the source's
  pixels against the render's, so `TOLERANCE = 2` decides exactly what it decided
  before and the name is context on that decision.
- The spec compares one radius, so `rectangleCornerRadii` names it only when all
  four corners share a variable — true of all 1,312 in the pinned export. Corners
  that disagree leave the radius unnamed, because the spec has one value to
  annotate and the binding says four.
- The printed line, from a real delta:

  ```
  DELTA field.background: source #0b3ee3 render rgb(244, 245, 248) (token: Color/Surface/Surface placeholder (one of 2); bound: Color/Icon/Action)
  DELTA field.padding.right: source 16 render 12 (token: space-3; bound: Spacing/Inset x)
  ```

## 3. Consequences

- A session now reads the role the source means, next to the value it compares,
  without a new gate to keep green.
- `tokens.json` gains a field that is optional and loose, so an older snapshot
  stays a valid snapshot; the manifest is untouched, because it is keyed by name
  and its entry schema is a stylesheet contract.
- The advisory cannot grow into a check without a new ADR: the day a role
  mismatch must fail a run, the decision is a policy with a rule table, not a
  field this comparison happens to print.

## 4. Left open

- **Mode-dependent bindings.** A value resolves through the collection's
  `defaultModeId` only, so a binding whose value differs per mode is named and
  not compared per mode. Dark and device modes need a mode-selecting reader, and
  no parity run declares one today.
- **Where an aligned binding surfaces.** A mismatch prints on the delta; an
  aligned paint's `#hex (bound: Name)` is a note, and notes print under
  `--notes`. The default output stays the residues a session acts on.
- **Manifest persistence.** The ids stay out of `packages/tokens/src/manifest.json`
  and live in the snapshot's `variableNames`/`ids`. Persisting them in the
  manifest was option 1 of the issue; the manifest is keyed by name and its entry
  schema is a stylesheet contract, so a reader that needs Figma ids belongs to
  the artefact Figma produced.
- **Scope.** The issue ended at a recommendation and numbers; this lands A in
  full, because A's whole value is the line it prints. The gate (B) stays exactly
  where the issue left it: undecided.
