# Figma drift handoff

The weekly drift job opens one pull request on `figma-drift/<date>`. The job has
already refreshed the inventory, queued the delta as `pending` and refreshed the
offline evidence. The alignment is done by the person and their local agent on
that branch; CI never runs a coding agent.

The agent procedure lives in the `figma-to-code` skill, drift handoff reference:
[handoff.md](../.agents/skills/figma-to-code/references/handoff.md). It covers the
worktree, the token or committed-evidence fallback, the work order, the checks
and the delivery.

The workflow uploads `delta.json`, `run.json` and `pr-body.md` as artifacts
(retention 14 days). The pull request body carries the classes, nodes, devices,
work order and summaries. GitHub refuses a body over 65,536 characters, so the
body is capped below that: a class whose cards do not fit is cut with a line
naming how many were left out, and `delta.json` carries them whole. The token
drift entries are budgeted the same way, and the line that cuts them names
`docs/figma-drift/token-drift.json` instead. The page summary names at most forty
pages and counts the rest, because it is the one head line that grows with the
library. The cap is a guard, not the usual path; a drift wide enough to reach it
is a class of a few hundred nodes. The person pushes, reviews and merges; the
merge is the review record.

A page name ends with the design owner's marker — 🟢 ready for implementation,
🟠 in progress, 🚧 design work running, ❓ an open question — so a page can change
marker while every node on it stays put. That reaches the body as one
`## Renamed pages` card per page: the old name, the new one, the Figma link and
how many nodes the page holds, changed or not. It renames no node, because a
marker says what the design owner decided, not what the drawing did; a node is in
`renamed` when its own name changed. The page card is drift like every other
class, so a marker change alone opens the pull request, and the instructions say
the card owes no node decision. The registry keeps what the review approved, and
the inventory and the page's census follow the new name.

A second run on the same date — the recovery of a run that pushed the branch but
failed to open the pull request — replaces that branch's commit with its own,
based on that day's `main`, and updates the body in place. It refuses only when
the branch head is not the bot's commit, because that head is someone's review
work: the guard turns the run red instead of dropping it.

The same run reports both halves of the library drift: the components it already
compared and, through `--tokens`, the tokens against the manifest pinned in
`packages/tokens/src/manifest.json`. A run whose only drift is token drift still
opens the pull request, and the token half is recorded in
`docs/figma-drift/token-drift.json` while the body carries its `## Token drift`
section; the alignment then starts from the recorded entries instead of a
component delta.

The record exists only while there is drift: a run whose token half is empty
deletes the file a previous run left, so an alignment that finds no
`docs/figma-drift/token-drift.json` is reading a library whose tokens match the
pinned manifest.

### The three sources a token comes from

A token reaches the manifest from one of three places. The drift reads all three
in one run, and it reports what moved in all three; none of them is re-pinned
without the person accepting the change.

- **Variables** — the colour and number variables of the published collections,
  read with `/variables/local`.
- **Styles** — the published text and effect styles, read with `/styles` and then
  one batched `/nodes` read for the values. A style is a token like a variable:
  it carries a published key, so a rename reads as a rename and a retirement as a
  removal, and its value is written in the manifest's own textual form
  (`Font( … )`, `Effect( … )`). A grid style is a layout, not a token, and is
  never read. The line height keeps its unit, and the automatic case is the one
  to read carefully: on a style whose line height is auto Figma writes
  `lineHeightPercent: 100` whatever the text measures, while `lineHeightPx`
  carries the height the file actually draws. The read trusts the drawn height,
  so a 14px label drawn on 16.8px arrive as `lineHeight: 120%` and the manifest
  keeps the multiplier — the design intent — instead of the pixels a size would
  freeze or the 100% that renders 14px.
- **Foundations** — the values no published variable carries, recorded in
  `packages/tokens/src/foundations.json` with where each one came from. The run
  does not re-pin these. It checks every citation of a published variable or
  style against the live value — whatever the entry's origin, because a
  foundation the file also publishes is still a value that can move under it —
  and reports the ones the file has moved past: a variable compared by number, a
  style compared on the parsed effect list, since the file writes the value as
  text and the foundation keeps it structured. It also reports a foundation whose
  value the file now publishes under a name of the same category as a candidate,
  and never proposes a name the curation drops: a hidden draft is not a home for
  a value. Acting on either is a reviewed edit of the foundation file: a citation
  changes where a value comes from, which is a decision, not a refresh.

A name the file publishes and the contract does not carry is pinned as
`excluded` with its reason, so the run reports `unresolved: 0` instead of failing
on a name nobody triaged. The manifest's `excluded` map is the list to read when
a designer asks why a published variable is not a token.

### How a retirement is recorded

A token retires by disappearing: its key leaves the live read, the run reports
the manifest entry as `removed`, and nothing re-pins it. The manifest only holds
what is still published, and the `excluded` map is rebuilt from each read, so it
is not a place to keep a memory: a hand-written line there fails the next
re-pin. The record of the decision lives beside the change — the commit that
re-pins names the retired tokens, the version plan carries the consumer-visible
sentence into the changelog, and the generated contract
(`packages/pagopa-ui/etc/tokens.txt`) loses the name in the same commit. A
retirement missing from all three has no record: the review of that commit is
the only moment the decision exists.

`ui-cli figma tokens export [--out .figma/tokens.json]` writes the live snapshot
the re-pin reads, provenance included; `update tokens --input <snapshot>`
re-pins the manifest and the generated artifacts once the person accepts the
change.

## Metrics

The workflow records two durations:

- `handoffPrAt − figmaChangeAt`: from the run start to the pull request creation,
  in `run.json`.
- `mergedAt − handoffPrAt`: read after the merge with
  `gh pr view <number> --json mergedAt`; a monthly query is enough.

The drift schedule stays weekly, Monday 04:00 UTC, until both metrics have been
measured.
