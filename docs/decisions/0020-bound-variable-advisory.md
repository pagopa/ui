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
  no note, every earlier verdict unchanged.

## 3. Consequences

- A session now reads the role the source means, next to the value it compares,
  without a new gate to keep green.
- `tokens.json` gains a field that is optional and loose, so an older snapshot
  stays a valid snapshot; the manifest is untouched, because it is keyed by name
  and its entry schema is a stylesheet contract.
- The advisory cannot grow into a check without a new ADR: the day a role
  mismatch must fail a run, the decision is a policy with a rule table, not a
  field this comparison happens to print.
