// A page name ends with the design owner's marker, so the page moves and no
// node under it does. These tests hold the classification of that delta and
// the one block the drift print gives it.
import assert from "node:assert/strict"
import { test } from "node:test"
import { formatCatalogueDrift } from "../../src/figma/catalogue/drift.ts"
import { compareSnapshots } from "../../src/figma/snapshot.ts"

// A page name carries the design owner's status marker, so a status change
// moves the page and no node under it. Reading it as a rename put every node in
// the `renamed` class and grew the pull request body by two hundred cards.
test("a page whose name changed is one page record, not a rename per node", () => {
  const node = {
    nodeId: "4:4",
    name: "Control",
    type: "COMPONENT_SET",
    pageId: "1:1",
    pageName: "• Divider",
  }
  const second = { ...node, nodeId: "4:5", name: "Control small" }
  const delta = compareSnapshots(
    [node, second],
    [
      { ...node, pageName: "• Divider 🟢" },
      { ...second, pageName: "• Divider 🟢" },
    ],
  )
  assert.deepEqual(delta.renamed, [])
  assert.deepEqual(delta.pageRenames, [
    { pageId: "1:1", from: "• Divider", to: "• Divider 🟢", nodesOnPage: 2 },
  ])
})

// The count is what the page holds now, not what the delta touched: a node added
// on the same run belongs to it as much as the ones that stayed put.
test("a page record counts every node the live page holds", () => {
  const node = {
    nodeId: "4:4",
    name: "Control",
    type: "COMPONENT_SET",
    pageId: "1:1",
    pageName: "A",
  }
  const kept = { ...node, pageName: "A 🟢" }
  const added = { ...node, nodeId: "4:5", name: "Extra", pageName: "A 🟢" }
  const delta = compareSnapshots([node], [kept, added])
  assert.deepEqual(
    delta.added.map((entry) => entry.nodeId),
    ["4:5"],
  )
  assert.deepEqual(delta.pageRenames, [{ pageId: "1:1", from: "A", to: "A 🟢", nodesOnPage: 2 }])
})

test("a renamed node is still found next to a changed page name", () => {
  const node = {
    nodeId: "4:4",
    name: "Control",
    type: "COMPONENT_SET",
    pageId: "1:1",
    pageName: "A",
  }
  const delta = compareSnapshots([node], [{ ...node, name: "Field", pageName: "A 🟢" }])
  assert.deepEqual(
    delta.renamed.map((entry) => [entry.nodeId, entry.name]),
    [["4:4", "Field"]],
  )
  assert.equal(delta.pageRenames.length, 1)
})

test("a moved node reports the move, not the page it left", () => {
  const node = {
    nodeId: "4:4",
    name: "Control",
    type: "COMPONENT_SET",
    pageId: "1:1",
    pageName: "A",
  }
  const delta = compareSnapshots([node], [{ ...node, pageId: "2:2", pageName: "B" }])
  assert.deepEqual(
    delta.moved.map((entry) => entry.nodeId),
    ["4:4"],
  )
  assert.deepEqual(delta.pageRenames, [])
})

test("a page-only delta is drift and prints one page block", () => {
  const delta = {
    added: [],
    removed: [],
    changed: [],
    renamed: [],
    moved: [],
    baseline: [],
    affected: [],
    changedVariants: [],
    pageRenames: [{ pageId: "1:1", from: "• Divider", to: "• Divider 🟢", nodesOnPage: 3 }],
  }
  const result = formatCatalogueDrift(
    delta,
    [{ nodeId: "4:4", name: "Control" }],
    false,
    undefined,
    false,
    true,
  )
  assert.match(
    result.errors.join("\n"),
    /RENAMED pages \(1\):\n {2}1:1 {2}• Divider → • Divider 🟢 {2}\(3 nodes\)/,
  )
  assert.doesNotMatch(result.lines.join("\n"), /drift: none/)
})
