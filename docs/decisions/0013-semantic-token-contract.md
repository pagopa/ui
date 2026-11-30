# ADR-0013 — The public token contract is semantic: `--pui-*`, named for the role

- **Status:** Accepted — 2026-11-26. Revised 2026-11-27: RD5 records the three
  sentences of #174 this record supersedes. Revised 2026-12-01: RD6 publishes the
  manifest scale beside the roles and records the DM Mono decision.
- **Date:** 2026-11-26
- **Context:** the published token contract was the Figma Variables verbatim. A
  host page read `--figma-color-blue-500` or `--figma-spacing-24`, names the
  Figma library owns: a rename or a move in a collection — a routine design
  operation — changed the public contract of the package without a library
  change, and every host stylesheet reading the old name broke. The same layer
  also served two audiences at once: the components, which want the role
  (`primary`, `error-soft`, `page-gutter`), and the Figma collections, which
  hold palette steps and scale entries.
- **Related:** [ADR-0005](./0005-nx-monorepo.md) (the workspace and its gates),
  [ADR-0009](./0009-ratified-design-defaults.md) (the role/value table an
  alignment cites), [ADR-0002](./0002-deferred-decisions.md) (the deferred
  decisions this resolves the trigger of).

## 1. Problem

`packages/tokens/src/tokens.generated.css` emitted one `:root` block whose custom
properties were named after the Figma variables, and
`packages/pagopa-ui/etc/tokens.txt` — the committed gate contract — recorded
those names as the public surface. Nothing separated _what a host may style
against_ from _where the value came from_.

Two consequences followed. First, the guarantee the package cannot keep: an
upstream rename is invisible in review of this repository (the generator
regenerates the name), so no gate catches it, and the breaking change reaches
consumers as a silent no-op value. Second, the semantic aliases the components
already use — `--primary`, `--error-soft`, `--page-gutter` — existed only as
library-local declarations inside `packages/pagopa-ui/src/index.css`: they were
the reviewed naming of the roles, but they were neither published nor gated.

## 2. Decision space

**A — keep `--figma-*` public and document "do not rename".** Leave the
contract as it is and record the stability expectation in the guide.

- Pros: no change, no migration, nothing to publish.
- Cons: the expectation lives in prose, the gate cannot enforce it, and a
  designer renaming a collection is not a violation of anything — the guarantee
  would be a courtesy, not a contract.

**B — generate `--pui-*` from a committed role map.** Add
`packages/tokens/src/semantic.json`, one entry per role naming its CSS name and
its Figma variable, and generate the contract from it.

- Pros: the mapping is explicit and reviewable in one file.
- Cons: it is a second source of truth beside the stylesheet block that already
  carries the role names and their values, so a new role is three edits — the
  map, the block, and the components — and the map drifts the moment one is
  missed. It also invites the map to name a Figma variable the block never
  reads, which the generator would have to police anyway.

**C — derive the contract from the reviewed semantic block.** `index.css`
already declares the semantic layer: each `--pui-*` property names a role and
resolves to the primitive behind it. Make that block the naming authority, and
have the generator read it — at check time and at write time — to emit the
contract.

- Pros: one source of truth, reviewed as a stylesheet by the person changing a
  component; the role name and its primitive cannot disagree because they are
  one declaration.
- Cons: the stylesheet is the input to a generator that also validates it, so
  the round trip has to be stated and gated (see RD1 and RD4).

## 3. Decision

**C.** The `.pagopa-ui-root` block of `packages/pagopa-ui/src/index.css` is the
public token contract. Every declaration there is a `--pui-*` role, and its
value is the primitive it resolves to. `packages/ui-cli/src/figma/tokens.ts`
reads that block and emits one contract in three projections:

- `packages/tokens/src/tokens.generated.css` — `@pagopa/ui/tokens.css`: the
  `--pui-*` roles on `:root` with their resolved values, and nothing else. The
  contract stands alone: the primitive layer is not emitted, because the values
  reach the file already resolved.
- `packages/tokens/src/pui-tokens.generated.ts` — the same list as typed data
  (`semanticTokens`, `SemanticToken`, `SemanticTokenType`), re-exported by
  `@pagopa/ui/tokens`.
- `packages/tokens/src/tokens.dtcg.generated.json` — the same contract in Design
  Tokens Community Group format, published as `@pagopa/ui/tokens.dtcg.json`: the
  `pui` group carries `$type` and `$value`, and every `$value` is the value the
  stylesheet publishes. The file stands alone — no reader resolves an alias and
  no name in it comes from Figma.

### RD1 — the stylesheet is the naming authority

The role name is written by hand, in the stylesheet, in review; the value is
resolved by the generator. A rename in Figma therefore moves `--figma-*` and
nothing behind it: the block keeps `--pui-primary: var(--figma-color-blue-500)`
only until the primitives are refreshed, and the emitted value is what the
block resolves to. `packages/ui-cli/tests/figma/tokens.test.mjs` holds the
fixture that proves it: renaming the Figma variable changes no `--pui-*` name
and no `--pui-*` value.

The type of a role is derived, not declared: a colour primitive makes a `color`,
an effect makes a `shadow`, anything else a `dimension`; a role that only
carries a `var()` takes the type of its target. The derivation is
`semanticType` in the generator, and both typed projections carry its result: a
new DTCG type is a change there, not a field in the stylesheet.

### RD2 — `--figma-*` is build-time only, internal and never published

The primitive layer keeps its Figma names, because that is what makes the
regeneration mechanical, and it stays in the repository, because the contract is
generated from it and re-running the generator needs the names. It is no longer
part of any published artifact: the library build resolves every
`var(--figma-*)` in the stylesheet to the literal it names and drops the
declarations, so `@pagopa/ui/styles.css` and `@pagopa/ui/tokens.css` carry the
`--pui-*`, Tailwind theme and typography namespaces only. The plugin is
`packages/pagopa-ui/build/resolved-primitives.ts`; a primitive that is
referenced and never declared, or a cycle between primitives, fails the build.

The layer is documented as internal and build-time in the tokens guide, the
package README and this record, `packages/ui-cli/src/checks/foundation.ts` fails
a component that references one (`raw-figma-variable`), and the artifact check
fails a shipped stylesheet carrying a `--figma-*` name.

This retires the layer the §5 trigger deferred.

### RD3 — one read, three projections, no second source

Nothing downstream of the stylesheet is hand-edited. A role added to the block
reaches the stylesheet, the typed module, the DTCG file and the committed gate
contract in one `ui-cli update tokens` run; a divergence between the block and
any projection fails `ui-cli check tokens`.

### RD4 — the gates bound the contract in both directions

- A declaration inside the block that is not a `--pui-*` name fails the token
  refresh: a role cannot enter the contract unaudited (`--pui-* only`).
- A `var(--pui-*)` the block does not declare fails the token refresh: the
  stylesheet cannot reference a role the contract does not carry.
- `packages/pagopa-ui/etc/tokens.txt` records the published surface, the
  `--pui-*` names as CSS names and as typed names; the public-token check fails
  on a removal or a rename as a breaking change.
- The foundation gate reads the emitted contract back (`emittedTokenNames`) so
  the names a component may reference are the published ones, not a second
  derivation.

### RD5 — the three sentences of #174 this record supersedes

#174 was decided on 2026-11-26, before the implementation found the shape. Three
of its sentences describe something the tree deliberately does not do, and this
record is the one that binds:

- "--figma-*: stays emitted but marked internal and deprecated." RD2 retires the
  layer from every published artifact instead, so nothing is left to deprecate. A
  namespace a host can still read is a second public vocabulary, and RD1 exists
  because the contract has one; the names stay where the generation needs them,
  in `packages/tokens/src/manifest.json`.
- "A DTCG JSON projection of the semantic contract is published from
  `@pagopa/ui/tokens`." It is published beside the module, as
  `@pagopa/ui/tokens.dtcg.json`. Inlining the object in the module would load the
  JSON on every import of `semanticTokens`, require the consumer's bundler to
  accept JSON modules, and fight the module's own `types` entry. Same package,
  same data, no bundler contract added.
- "Semantic contract only, with `{alias}` references to the primitive layer." The
  projection carries the resolved value instead, and no `primitives` group. The
  alias form published the build-time layer RD2 keeps out of every artifact, it
  mixed 65 aliased roles with the 23 the generator already had to resolve (a
  `color-mix` has no alias form), and it made a reader depend on a vocabulary the
  record promises it never needs. With one value per role, the three projections
  say the same thing: `--pui-primary`, `semanticTokens[].value` and
  `pui.primary.$value` are one string, and the §4 consequence holds literally.

The surface this costs is provenance: a reader no longer learns which primitive a
role derives from. That graph is build-time data, it stays in the manifest the
generator reads, and it was never a contract.

### RD6 — the scale is published, and the mono face publishes no file

The contract began as the roles alone, because a role is the place a value is
decided. A surface that matches the library also needs the steps a role is
derived from: a page band that sits beside a card reads the same radius, the same
elevation and the same type ramp, and had no name to read. The generator
publishes the manifest scale beside the roles, one name per Figma entry with only
the namespace swapped — `--pui-font-mono`, `--pui-font-handwriting`,
`--pui-text-title-xs-size`, `--pui-radius-8`, `--pui-spacing-3`,
`--pui-shadow-16` — so a scale step keeps the manifest's own name and no step is
invented. The roles
stay hand-authored in the semantic block, because a role is the reviewed naming
of an intent and the scale has no intent to name. A name has one owner: a role
that shadows a published step, or a typography family with no declared stack,
fails the token refresh.

Component geometry stays out. A frame's own height is not a step a host reuses,
so `PageSurface` keeps the 650px floor its node hugs with — White Template,
`50:1700`, `minHeight: 650` at every breakpoint — as a literal beside the comment
that names the node, registered in the foundation exceptions with its reason. The
demo artboard heights live in the Storybook stylesheet, where only the frames
that draw them read them. A name per frame would make the contract describe the
artboards rather than the design system, which is what `--pui-artboard-height`
did before this record.

`Table`, `ErrorState` and `SnackbarErrorCode` render `font-mono`, and the Figma
source sets that face in DM Mono. **No font file ships for it.** Titillio ships
because the whole type scale rests on it; DM Mono renders a handful of code
surfaces, and a second bundled family for them costs every host a download it
mostly does not draw. The family is published instead as `--pui-font-mono`, with
DM Mono first in the stack and the platform's monospace faces behind it
(`ui-monospace`, `SFMono-Regular`, `Menlo`, `monospace`): a host that loads the
face gets the design, and a host that does not still gets a readable mono. The
stack is declared once, in the `@theme` block of `packages/pagopa-ui/src/index.css`,
and the generator reads it from there, so the published value cannot drift from
the one the components render.

The same rule publishes the source's handwritten face. `Body/Handwriting` is
Caveat, and no component in the library renders it yet; the style is published
anyway, because the scale is one name per Figma entry and a style the library
carries without a stack would fail the refresh. `--pui-font-handwriting` puts
Caveat first and the platform's script faces behind it (`Segoe Script`,
`Bradley Hand`, `cursive`), and the `handwriting` type utility sets the size and
weight without binding the family, so a host pairs it with the family utility the
way it already pairs `text-mono` with `font-mono`.

The open question belongs to the design owner, and it is a licensing and payload
one rather than a naming one: whether DM Mono, or Caveat, becomes a self-hosted
asset the package ships, and if it does, which weights. Until that is answered
the fallback chain is the contract, and a host that needs the source face loads
it itself.

### RD7 — an automatic line height publishes the ratio the file draws

A text style may leave its line height automatic. Figma then writes
`lineHeightPercent: 100` whatever the text measures, and `lineHeightPx` carries
the height it actually draws — 16.8px for the 14px `Label & Caption/Label
overline`. The read trusts the drawn height: the style pins
`lineHeight: 1.2`, and the utility resolves it against the size, so the row
measures what the source measures.

Both other readings were tried and both are wrong. A literal `100%` gives
`line-height: 1`, which draws the overline on 14px instead of 16.8px — the
stylesheet states a height the source does not. The pixel value would freeze a
metric of the face in the token, so a size that moves takes the ratio with it.
The ratio is the one number in the pair that survives a size change, and it is
what a host writing its own surface beside ours needs.

```
--pui-text-label-overline-size: 0.875rem;
--pui-text-label-overline-line-height: 1.2;
```

## 4. Consequences

- A Figma rename changes no `--pui-*` name and no `--pui-*` value: the contract
  survives the operation that used to break it. The guarantee is a fixture and a
  gate, not a paragraph.
- Consumers gain a vendor-neutral file: `@pagopa/ui/tokens.dtcg.json` is the
  same contract in a format Style Dictionary and similar tools read, with no
  Figma vocabulary in it.
- This is a breaking change of the published contract — every `--figma-*` name
  a host reads leaves the stylesheet. It ships without a migration guide and
  without a codemod: the package has no installed consumers yet, and the first
  release after this record is the first one to carry the contract.
- The block grows by hand as the first place a new role appears. That is the
  cost of one source of truth, and it is paid where the change is reviewed
  anyway.
- `etc/tokens.txt` records the semantic roles and, since RD6, the manifest scale
  they are drawn from, `js:` entries included: the primitives left the surface
  when the build began resolving them.
- The contract is a promise the shipped sources keep, not only a file the
  release reviews: `ui-cli check public-tokens` fails when a source spells a
  `--pui-*` name the stylesheet does not declare, so removing a token cannot
  leave a component reading nothing. The gate that caught `PageSurface`'s
  artboard floor is the one that keeps the next removal honest.
- The stylesheet a consumer downloads shrank by the primitive block, and the
  names it can read are the ones the contract names.

## 5. Deferred decisions with triggers

| Deferred                                 | Trigger                                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Publish the contract as a themed surface | A second theme is ratified; today the contract is one light theme, and dark mode would make `--pui-*` the theme's output |
| Give the DTCG file a version field       | A consumer reads the file and needs to tell one projection from the next without diffing it                              |

The `--figma-*` removal this section used to defer has been made: the trigger
("a tool in the repository reads the primitives at build time") fired, and RD2
records the build-time resolution that replaced the published layer.
