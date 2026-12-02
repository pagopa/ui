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

const context = (delta) => ({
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
  tokenDrift: null,
  rulesDrift: null,
  commentDrift: null,
})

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
