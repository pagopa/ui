# ADR-0002 — Deferred decisions with triggers

- **Status:** Accepted — deferrals recorded on 2026-10-12; the Titillio entry
  added and resolved on 2026-10-14; the distribution entry (§8) resolved on
  2026-11-26; the lucide entry (§3) resolved on 2026-11-26.
- **Date:** 2026-10-12 (Titillio entry: 2026-10-14; distribution entry:
  2026-11-26; lucide entry: 2026-11-26)
- **Related:** [ADR-0001](./0001-rework.md) — the rework whose boundaries produced these deferrals.

## 1. Context

The rework (F0–F6) deliberately stopped at boundaries that need a product or
infrastructure trigger rather than more engineering. This ADR records each
deferred decision with its context, the options that remain open, the trigger
that reopens it and the expected impact, so none of them is rediscovered as a
surprise.

## 2. Workspace split — resolved 2026-10-19

**Resolved 2026-10-19:** the repository is an Nx monorepo with one package,
`packages/pagopa-ui` ([ADR-0005](./0005-nx-monorepo.md)). The workspace, the
validation flow and `nx release` exist; the layer split (tokens, artwork, the
stories as an application) stays deferred with its own trigger. The original
deferral is kept below for the record.

**Decision deferred:** splitting the repository into separately versioned
packages (tokens, components, assets, Figma catalogue) instead of the current
single private package with layered `src/` directories.

- **Current state:** one package (`pagopa-ui`), `private`, unpublished; the
  layers are enforced by `check-import-layers` and the tokens and assets are
  generated into `src/`.
- **Options:** (a) keep the single package; (b) split tokens/assets into a
  foundation package consumed by the UI package; (c) a full multi-package
  workspace.
- **Trigger:** a second consumer package, or independent versioning needs for
  tokens/assets (for example an application that wants the tokens without the
  components).
- **Impact when triggered:** pnpm workspace, per-package exports, CI matrix and
  release flow; the import-layer contract becomes cross-package dependency
  rules.

## 3. lucide → `PagoPAIcon` replacement — resolved 2026-11-26

**Resolved 2026-11-26:** option (c), drop lucide entirely. Every icon a shipped
component renders now resolves from the artwork pipeline: `primitives/icons.ts`
is deleted, the modules that imported it render `PagoPAIcon` or a generated
variant component, and `lucide-react` left the `packages/pagopa-ui` and
`apps/storybook` manifests and the lockfile. Four identities have no pinned
counterpart and use the closest source glyph, recorded in the icon guide:
`Camera` → `photo`, `Building2` → `account_balance`, `FileText` →
`receipt_long` and the neutral sort `ArrowUpDown` → `unfold`. `DropdownItem.icon`
no longer exposes the lucide `LucideIcon` type — it takes a published `Glyph` —
which is the breaking change the deferral anticipated.

**Decision deferred (2026-10-12):** replacing the remaining `lucide-react` icons
with the published `PagoPAIcon` catalogue.

- **Current state:** lucide is confined to `src/components/primitives` through
  `primitives/icons.ts`; the public components expose `PagoPAIcon`.
- **Options:** (a) keep both (lucide for internal affordances); (b) replace
  icon-by-icon as source coverage allows; (c) drop lucide entirely.
- **Trigger:** the PagoPA source set covers the internal glyphs actually used
  (chevrons, close, check, loader, calendar affordances).
- **Impact when triggered:** a smaller dependency surface and one artwork
  pipeline; requires re-checking every affected story and the artifact
  contract.

## 4. Public API evolution

**Decision deferred:** renaming or reshaping public exports (names, prop
shapes) beyond the current frozen surface.

- **Current state:** the 109 runtime exports of `src/pagopa-ui.ts` are frozen
  through the rework; retired pass-throughs are documented in the README.
- **Options:** (a) keep the surface; (b) additive evolution with deprecations;
  (c) breaking cleanups before the first release.
- **Trigger:** the first publication of the package.
- **Impact when triggered:** semver and a changelog are adopted (Changeset,
  _adopt_ in the PagoPA DX Technology Radar); breaking changes need a migration
  note.

## 5. Dark mode

**Decision deferred:** supporting a dark application theme.

- **Current state:** the application theme is light-only; the dark pictogram
  artwork is artwork, not dark-theme support. The semantic tokens in
  `src/index.css` are single-valued.
- **Options:** (a) light-only; (b) dark variants for the semantic layer behind
  a class/attribute switch; (c) system-preference driven.
- **Trigger:** a product requirement for dark surfaces.
- **Impact when triggered:** the semantic layer gains a second set of values,
  the Figma collections need dark values (today they are light), and every
  forced-colors and contrast test must be re-run.

## 6. Titillio font adoption — resolved 2026-10-14

**Decision deferred:** shipping the source Titillio family instead of the
bundled Titillium Web substitution.

**Resolved 2026-10-14:** option (b) executed. The three unmodified WOFF2 faces
(Regular/Semibold/Bold) are vendored under `src/assets/fonts/titillio` at
upstream commit `d648338512b6e224ed8bdca50b75f72ba1e8711f` with the OFL text and
recorded digests; `src/index.css` declares them at the canonical CSS weights
(600/700), `BUNDLED_FAMILIES` maps Titillio to itself, and the artifact and
licence checks follow (`dist/licenses/titillio.txt`). The obsolete
`font-family-map` adaptations were removed from the workbench case corpus
(itself retired on 2026-10-15 — §7) because the family now matches the source.
Substitute-font measurements recorded in the registry notes and the remaining
visual-contract reasons are historical and
require per-node re-measurement — not a re-approval.

- **Current state:** the source file uses Titillio for every text style (29 of
  the 30 typography variables; `Body/Mono` is DM Mono, which still ships no file
  and now resolves through the published `--pui-font-mono`, DM Mono first and the
  platform `ui-monospace` stack behind it — ADR-0013 RD6). The library bundles `@fontsource/titillium-web` (Latin
  and Latin-ext subsets at 400/600/700) and records the replacement as a global
  adaptation (`scripts/figma-tokens.mjs`, the visual contracts and the registry
  notes). The substitution is not
  metric-compatible: Figma's Semibold (declared 500) renders at Titillium Web
  600 and Figma's Bold (declared 600) at 700 because the bundled family has no
  500 face, and the narrower substitute is compensated by curated width and
  line-break notes across the catalogue.
- **Options:** (a) keep the documented substitution; (b) vendor the
  `pagopa/titillio` WOFF2 faces unmodified at a pinned commit and ship the OFL
  text (no upstream change needed; ~50KB per face); (c) vendor subsetted faces
  (Latin/Latin-ext, ~12KB per face like today): subsetting is a Modified Version
  under the OFL, so either rename the family or obtain the reserved-name
  permission; (d) ask upstream for a package/subset distribution first (the
  repository has no tags, releases or npm package).
- **Trigger:** a user-facing pixel-fidelity requirement against the source
  typography, or the first publication of the package with a font contract to
  freeze.
- **Impact when triggered:** `src/index.css` (`@font-face` and `--font-sans`),
  `scripts/figma-tokens.mjs` (the identity family map and the declared CSS
  weights keep every existing weight reference on its face), `vite.config.ts`
  and `scripts/check-library` (licence copy and font assertions), the generated
  type-scale comments, README and every guide, visual contract or registry note
  that justifies a width deviation with the substitute; the fidelity evidence
  chain must be re-run.

## 7. Visual-contracts corpus retired — resolved 2026-10-15

The source-bound alignment workbench introduced on 2026-10-13 recorded 296 capture
cases with subjects, checks and 66 distinct deliberate adaptations in
`src/catalog/figma/visual-contracts.json`. The workbench scripts, its packets and
its protocol were retired on 2026-10-15 (`0d9577a`) and the corpus lost its
consumer: its story bindings pointed at `Alignment/*` fixtures that only the
workbench read, and the render-first method now captures the component story
itself (`references/visual-parity.md`).

- **Decision:** retire the corpus. The adaptations it recorded are archived
  in a report (removed in the F0 cleanup) and the component guides plus the
  registry notes remain the primary record;
  their re-verification belongs to the parity loop per node, not to the file.
- **Trigger (reopen):** a parity tool needs a machine-readable case list. The
  diagnostic derives one from `registry.json` and the story options on demand
  (`ui-cli parity check`), so that derivation is the answer — never a resurrected
  workbench file.
- **Impact:** `visual-contracts.json` is deleted; the adaptation ids it carried
  stay binding until their component is re-verified, exactly as the registry
  notes and guides already state.

## 8. Distribution — licence, registry and peer range — resolved 2026-11-26

**Decision:** `@pagopa/ui` is released under the MIT licence and published to
GitHub Packages (`https://npm.pkg.github.com`) under the `@pagopa` scope with
`publishConfig.access: "public"`. The React peer range is `^19.0.0`.

**Resolved 2026-11-26** (pagopa/ui#158, #169): the first publication was the
trigger of §4, and it forced three answers the repository had left open —
the manifest declared `UNLICENSED` and no `LICENSE` file existed.

- **Licence — MIT.** A single licence, not a dual arrangement. The root
  `LICENSE` is the repository's, an identical copy ships inside the package
  (`files` includes it, so consumers receive it), and every manifest that
  declares a licence declares `MIT`. The licence covers the source; the bundled
  fonts keep their own OFL text in `dist/licenses/`, which the artifact
  contract already checks.
- **Registry — GitHub Packages, npmjs dropped.** The package is consumed by
  internal PagoPA applications, which already reach GitHub Packages with a
  GitHub identity and need no second account; npmjs would add a separate
  publisher credential, org policy and provenance chain for no consumer. The
  `nx-release-publish` target is pinned in `packages/pagopa-ui/project.json`
  and the manifest's `publishConfig.registry` says the same, so a plain
  `npm publish` cannot land on npmjs by accident.
- **Authentication — the repository's own `GITHUB_TOKEN`.** `release.yaml`
  publishes with `${{ github.token }}` under a `packages: write` permission, so
  the release needs no additional secret to maintain or rotate.
- **Peer range — `^19.0.0`.** React 18 is rejected, not supported: the
  components use React 19 APIs and rendering, so a `^18` consumer would fail at
  runtime rather than at install. `^19.0.0` admits every React 19 minor while
  keeping the floor honest.

**Accepted trade-off:** GitHub Packages requires an authenticated request even
for a public package, so "a public package needs no private-registry token"
does not hold here. A consumer still configures the `@pagopa` scope in
`.npmrc` and presents a token with `read:packages`; both READMEs say so plainly
instead of promising a token-free install. The alternative — npmjs, where a
public package installs anonymously — was dropped for the credential and policy
reasons above.

**No migration:** the package has no installed base, so no consumer needs to
move a peer range or a registry.

**Impact when triggered:** `packages/pagopa-ui/package.json` (licence,
`publishConfig`, peers, `files`), the root and package `LICENSE`,
`packages/pagopa-ui/plugin.json`, `packages/ui-cli/src/checks/library-artifact.ts`
(the distribution contract the `library:check` gate asserts), and the READMEs.

## 9. Consequences

- Each trigger is an explicit entry condition: when it appears, the decision
  reopens here rather than inside an implementation PR.
- Nothing else in the ADR-0001 plan is blocked by these deferrals.
