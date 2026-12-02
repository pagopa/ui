// The drift body has a size ceiling the review depends on: GitHub refuses a pull
// request body over 65,536 characters, and a first census of a large library
// carries hundreds of cards. The cap drops cards, never the run: what it leaves
// out is named on the page and carried whole by `delta.json`.
import assert from "node:assert/strict"
import { test } from "node:test"

import { renderCataloguePrBody } from "../../src/figma/catalogue-render.ts"

const GITHUB_BODY_LIMIT = 65_536

const card = (index) => ({
  nodeId: `7:${index}`,
  name: `Card ${index}`,
  type: "COMPONENT_SET",
  pageId: "1:1",
  pageName: "• Cards 🟢",
  variants: [
    {
      nodeId: `7:${index}:1`,
      name: "Device=Mobile",
      device: "mobile",
      box: { width: 320, height: 48 },
    },
    {
      nodeId: `7:${index}:2`,
      name: "Device=Desktop",
      device: "desktop",
      box: { width: 960, height: 48 },
    },
  ],
})

const context = (delta, tokenDrift = null) => ({
  workspace: { root: "/tmp" },
  inventory: { fileKey: "fixture" },
  registry: { bulkRules: [], entries: {} },
  delta,
  live: null,
  committed: [],
  devicePolicy: null,
  deviceStats: null,
  bulkByNode: new Map(),
  bulkByPage: new Map(),
  entries: {},
  tokenDrift,
  rulesDrift: null,
  commentDrift: null,
})

const empty = {
  added: [],
  changed: [],
  changedVariants: [],
  renamed: [],
  moved: [],
  removed: [],
  affected: [],
  baseline: [],
  pageRenames: [],
}

const body = (renamed) =>
  renderCataloguePrBody(
    context({
      added: [],
      changed: [],
      changedVariants: [],
      renamed: renamed.map((_, index) => card(index)),
      moved: [],
      removed: [],
      affected: [],
      baseline: [],
      pageRenames: [],
    }),
  )

test("the body stays under the GitHub limit and names what the cap dropped", () => {
  const total = 400
  const text = body(Array.from({ length: total }, (_, index) => index))
  assert.ok(
    text.length <= GITHUB_BODY_LIMIT,
    `body is ${text.length} characters, over the ${GITHUB_BODY_LIMIT} GitHub allows`,
  )
  assert.match(text, /^# Figma drift — \d{4}-\d{2}-\d{2}/)
  assert.match(text, /- Renamed identities: 400/)
  assert.match(text, /### Card 0\n/)
  assert.match(text, /## Artifacts/)
  const shown = (text.match(/^### /gm) ?? []).length
  const omitted = Number(text.match(/- (\d+) more card\(s\) not shown — `delta\.json`/)?.[1])
  assert.ok(omitted > 0, "the cap dropped cards, so the body has to say how many")
  assert.equal(shown + omitted, total)
})

test("a delta that fits renders every card and no notice", () => {
  const text = body([0, 1])
  assert.match(text, /### Card 0\n/)
  assert.match(text, /### Card 1\n/)
  assert.doesNotMatch(text, /more card\(s\) not shown/)
  assert.doesNotMatch(text, /\n{3,}/, "each card closes with one blank line, not two")
})

test("a renamed page is one card, and no node card repeats it", () => {
  const text = renderCataloguePrBody(
    context({
      added: [],
      changed: [],
      changedVariants: [],
      renamed: [],
      moved: [],
      removed: [],
      affected: [],
      baseline: [],
      pageRenames: [{ pageId: "1:1", from: "• Divider", to: "• Divider 🟢", nodesOnPage: 1 }],
    }),
  )
  assert.match(text, /- Renamed identities: 0/)
  assert.match(text, /- Renamed pages: 1/)
  assert.match(text, /## Renamed pages\n/)
  assert.match(text, /### • Divider 🟢\n/)
  assert.match(text, /- name: `• Divider` → `• Divider 🟢`/)
  assert.match(text, /- nodes on the page: 1/)
  assert.match(text, /ready for implementation/)
  assert.equal((text.match(/^### /gm) ?? []).length, 1)
})

/** A card too tall for a fair share once two classes compete for the budget. */
const wideCard = (index) => ({ ...card(index), name: `Card ${index} ${"x".repeat(1_200)}` })

const tokenDrift = (count) => ({
  added: Array.from({ length: count }, (_, index) => ({
    id: `VariableID:${index}`,
    name: `Color/Icon/Entry${index}`,
    type: "COLOR",
    value: "#0033ff",
  })),
  changed: [],
  renamed: [],
  removed: [],
  unmapped: [],
  unreadable: [],
})

test("a class whose share went unspent gives it back to the wide class before it", () => {
  const added = Array.from({ length: 33 }, (_, index) => wideCard(index))
  const text = renderCataloguePrBody(context({ ...empty, added, changed: [card(999)] }))
  assert.doesNotMatch(
    text,
    /more card\(s\) not shown/,
    "the whole delta fits the budget, so the cap drops nothing",
  )
  assert.equal((text.match(/^### /gm) ?? []).length, added.length + 1)
  assert.ok(
    text.length <= GITHUB_BODY_LIMIT,
    `body is ${text.length} characters, over the ${GITHUB_BODY_LIMIT} GitHub allows`,
  )
})

test("the token drift entries are budgeted with the cards, and the cut names the record", () => {
  const text = renderCataloguePrBody(context({ ...empty }, tokenDrift(3_000)))
  assert.ok(
    text.length <= GITHUB_BODY_LIMIT,
    `body is ${text.length} characters, over the ${GITHUB_BODY_LIMIT} GitHub allows`,
  )
  assert.match(text, /## Token drift\n\nCompared with/)
  assert.match(text, /- added: `Color\/Icon\/Entry0`[^\n]*\n- added: `Color\/Icon\/Entry1`/)
  const omitted = Number(
    text.match(
      /- (\d+) more token drift entries not shown — `docs\/figma-drift\/token-drift\.json`/,
    )?.[1],
  )
  assert.ok(omitted > 0, "the cap dropped entries, so the body has to say how many")
  assert.match(text, /## Artifacts/)
  assert.doesNotMatch(text, /\n{3,}/)
})

test("an empty token drift keeps the line that says so", () => {
  const text = renderCataloguePrBody(context({ ...empty }, tokenDrift(0)))
  assert.match(text, /## Token drift\n\nNone: the variables match the committed manifest\.\n/)
})

test("the page summary names forty pages and counts the rest", () => {
  const added = Array.from({ length: 45 }, (_, index) => ({
    ...card(index),
    pageName: `• Page ${index}`,
  }))
  const text = renderCataloguePrBody(context({ ...empty, added }))
  assert.match(text, /By page: [^\n]*· \+ 5 more pages/)
  assert.doesNotMatch(text, /• Page 40 \(1\)/)
})
