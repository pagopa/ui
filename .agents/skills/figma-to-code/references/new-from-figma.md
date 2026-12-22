# New component from a Figma node

The node must be in `catalog.inventory` and `pending`. If the person names a
node that is not in the inventory, refresh and triage it through the delta route
before implementing it. A component with no node needs only its catalogue
coverage (`new-without-node.md`).

## Steps

1. **Read the source.** `pnpm ui-cli figma brief --node <nodeId> --card`
   gives the catalogue decision, the rules that target the node, the open
   comments and the open design requests (`rules.md`); refresh the
   local rules snapshot when the session started on a file that may have
   changed. The inventory records the devices the set declares; `pnpm ui-cli
   parity source <nodeId> --compact --depth 3`
   gives each variant's anatomy (box, offsets, layout, hug/fill sizing, radius,
   strokes, fills, text style, hidden layers). Confirm anatomy with the read-only
   `get_screenshot` / `get_design_context` when the numbers are not enough.
   List every component the node instantiates: each rendered dependency (an
   instance-swap default included) is a real dependency, aligned first or already
   `implemented`.
   **Done when** the variants, their states, the declared devices and the
   dependencies are written down.

2. **Place it.** Pick the family under `code.components` by what the component
   does; reuse existing components before writing new markup.
   **Done when** the module path and its imports are decided.

3. **Implement.** Build the source model, not a look-alike: `gap-*` for a vertical
   auto-layout (not child margins), hug/fill sizing from the spec, the source
   face and the token ladder for every value (`tokens.md`).
   A set with a device axis is built device by device (`devices/vocabulary.md`).
   Never encode a source frame width as a dimension: the component stays fluid and
   the capture forces the root width.
   **Done when** the component renders every source variant and state through
   props shaped by
   [prop-conventions.md](../../pagopa-ui-standards/references/prop-conventions.md).

4. **Story.** Under `code.stories`, one story export per source state the
   drawing distinguishes, framed at the exact source width
   (`max-w-full`, no invented wrapper width) and with `parameters.design` set to
   `figmaEmbedUrl("<nodeId>")`. Write or extend the guide in `code.guides` with
   the source mapping and import it into the docs description; add the
   consumer-facing rules in the guide's first block
   (`<!-- component-rules:start -->` … `<!-- component-rules:end -->`), under
   `## Component Rules` and without source references, and mark them
   (`rules.md`).
   **Done when** the story renders in Storybook, the a11y suite passes and the
   guide/ledger satisfy source alignment (`definition-of-done.md`).

5. **Register a capture target.** `align` needs a registry target before it can
   capture a new node. Once the component, public export and story exist, register
   them provisionally as `pending`. If the public export changed, update the API
   report first with `pnpm nx run pagopa-ui:api:update`.

   ```bash
   pnpm ui-cli record <nodeId> --status pending \
     --module src/components/<family>/<module>.tsx \
     --export <Component> \
     --story apps/storybook/src/<Component>.stories.tsx \
     --story-exports <StoryExport> \
     --note "Awaiting source alignment; target is provisional."
   ```

   **Done when** `record` reports a passing catalogue check and the registry
   entry names the module, export and story that `align` will capture. This
   provisional status is not an implementation decision.

6. **Align.** Follow the loop in `visual-parity.md` for every source case the
   stories expose. `align <nodeId>` alone selects the first/default story export
   and does not pin a variant. For each case, pass its `--story` and `--variant`,
   plus `--state` and `--width` when the case has a state or a specific source
   width; use `--device` for the matching declared device. A run compares every
   declared device only when the case is valid for all of them
   ([commands.md](commands.md)). A node with no declared devices still needs its
   default capture. Align writes nothing.
   **Done when** every source case has a matching capture (including the default
   capture when there are no declared devices), every result can be restated,
   and every delta is fixed, a reasoned residue or a mapping artifact.

7. **Record.** After the comparison is clear, use
   `pnpm ui-cli record <nodeId> --status implemented` with the target flags,
   `--props` for a component set and the implementation note from
   `catalogue/statuses.md`. Replace the provisional note: `record` keeps the
   existing note when `--note` is omitted. One atomic run writes the registry,
   the page surface and the generated documents, and reports the catalogue
   verdict. Several implementations of a set still require an in-place
   `additionalExports` edit. Export it publicly when it is a production component.
   An open point for the design owner is a design request
   (`design-request.md`); keep the node `pending` and name the request and blocker
   in the note.
   **Done when** the node is `implemented` with the catalogue verdict its own run
   reported, or remains `pending` with its design request named.

8. **Close** with the source-alignment checklist in
   `definition-of-done.md` and the closing steps of the
   skill.
