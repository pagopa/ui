# Review of an existing node

For a node already in `catalog.inventory`: a drift pull request node that is
`pending` again, a historical `implemented` entry the person asks to re-review,
or a code-side fix or refactor of a mapped component. One node at a time; never a
bulk re-approval.

## Steps

1. **Read the record.** `pnpm ui-cli figma brief --node <nodeId> --card`
   gathers the registry entry (status, target, `note`), the rules that target the
   node, the open comments and the design requests ([rules.md](rules.md)). Read
   the registry `note` for what the last review adapted, and the guide of the
   target component too. The note's constraints and open decisions are binding
   until the review changes them.
   **Done when** the current target, stories, adaptations and outstanding
   rule/comment work are known.

2. **Read what changed.** For a drift node: its class (`changed`, `affected`,
   `renamed`, `moved`) and changed devices from the handoff brief or
   `figma plan`; an `affected` node changes because a dependency did. For a
   historical node: the whole source, every declared device. For a code-side
   change: the source the change touches.
   **Done when** the source variants to compare are listed.

3. **Align on every declared device.** `pnpm ui-cli align <nodeId>` reads the
   target, the story and every declared device in one run, probes Storybook and
   compares each device, following the parity route in `visual-parity.md`
   ([commands.md](commands.md)); repeat `--device <name>` only to narrow. Nothing was stored to re-run:
   the comparison is this session's pin against this session's render, and a
   residue the note recorded under conditions that no longer hold (an old font, a
   removed dependency) is re-measured, never re-approved.
   **Done when** every declared device reports a verdict and each remaining
   residue has a reason you can restate.

4. **Decide** using [catalogue review semantics](catalogue/statuses.md#review-semantics).
   Record the result with `pnpm ui-cli record <nodeId> --status <status>` and its
   target, note and reason flags: one run writes the registry entry, the page
   surface and the generated documents, or none of them
   ([commands.md](commands.md)). A design-owner blocker uses `design-request.md`.

   A `mocked` demo keeps its status and note: a review is not a renewal. A
   mapping to an existing implementation needs that implementation to cover the
   node's whole contract, every device included. A changed rule updates the
   guide and its ledger entry in the same pull request
   ([rules.md](rules.md)).
   **Done when** the registry entry reflects the decision; a constraint or
   residue is in the note, and an open question names its design request.

5. **Close** with source alignment and delivery (`definition-of-done.md`),
   including reviews that need no code change.
