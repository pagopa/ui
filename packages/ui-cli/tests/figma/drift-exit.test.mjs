import assert from "node:assert/strict"
import { test } from "node:test"
import { formatCatalogueDrift } from "../../src/figma/catalogue/drift.ts"

test("a variant-only delta is still reported as drift", () => {
  const delta = {
    added: [],
    removed: [],
    changed: [],
    renamed: [],
    moved: [],
    affected: [],
    pageRenames: [],
    baseline: [],
    changedVariants: [{ nodeId: "4:5", device: "mobile", class: "renamed" }],
  }
  const result = formatCatalogueDrift(
    delta,
    [{ nodeId: "4:4", name: "Control", variants: [{ nodeId: "4:5", device: "mobile" }] }],
    false,
    undefined,
    true,
    true,
  )
  assert.match(result.errors.join("\n"), /4:5/)
})

import { compareSnapshots } from "../../src/figma/snapshot.ts"

test("removing the final variant is a drift", () => {
  const node = {
    nodeId: "4:4",
    name: "Control",
    type: "COMPONENT_SET",
    pageId: "1:1",
    pageName: "Page",
  }
  const previous = {
    ...node,
    variants: [{ nodeId: "4:5", name: "Mobile", device: "mobile", designFingerprint: null }],
  }
  assert.deepEqual(
    compareSnapshots([previous], [{ ...node, variants: [] }]).changedVariants.map(
      (entry) => entry.nodeId,
    ),
    ["4:5"],
  )
})

test("a variant-only delta queues its parent for review", () => {
  const node = {
    nodeId: "4:4",
    name: "Control",
    type: "COMPONENT_SET",
    pageId: "1:1",
    pageName: "Page",
  }
  const previous = {
    ...node,
    variants: [{ nodeId: "4:5", name: "Old", device: "mobile", designFingerprint: null }],
  }
  const current = {
    ...node,
    variants: [{ nodeId: "4:5", name: "New", device: "mobile", designFingerprint: null }],
  }
  assert.deepEqual(
    compareSnapshots([previous], [current]).changed.map((entry) => entry.nodeId),
    ["4:4"],
  )
})

import { catalogueExitCode } from "../../src/figma/catalogue/finish.ts"

test("validation failures take precedence over drift", () => {
  assert.equal(catalogueExitCode({ errors: [], validationErrors: [], driftErrors: ["drift"] }), 3)
  assert.equal(
    catalogueExitCode({
      errors: [],
      validationErrors: ["invalid registry"],
      driftErrors: ["drift"],
    }),
    1,
  )
  assert.equal(
    catalogueExitCode({ errors: ["invalid input"], validationErrors: [], driftErrors: ["drift"] }),
    1,
  )
})

// The exit code used to match the two lists by their text, so an error that
// repeated a drift line was swallowed as drift and the run exited 3.
test("an error whose text repeats a drift line is still a failure", () => {
  assert.equal(
    catalogueExitCode({ errors: ["drift"], validationErrors: [], driftErrors: ["drift"] }),
    1,
  )
})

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
    { pageId: "1:1", from: "• Divider", to: "• Divider 🟢", nodes: 2 },
  ])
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
    pageRenames: [{ pageId: "1:1", from: "• Divider", to: "• Divider 🟢", nodes: 3 }],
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
