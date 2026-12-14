// The case spec a run captures: the registry target supplies the defaults, the
// command line wins. A target's capture scope is the one place a story export
// other than the first is chosen without a flag.
import assert from "node:assert/strict"
import { test } from "node:test"

import { buildCases } from "../../src/parity/case-rows.ts"
import { specFromOptions } from "../../src/parity/spec.ts"
import { fixtureTree, workspaceAt } from "../helpers/cli.mjs"

const known = {
  nodeId: "1:1",
  status: "implemented",
  module: "src/components/alert.tsx",
  export: "Alert",
  additionalTargets: [],
  story: "src/stories/Alert.stories.tsx",
  title: "Components/Alert",
  exports: ["AllStatuses", "Playground"],
  storyIds: ["components-alert--all-statuses", "components-alert--playground"],
  design: {},
}
const capture = { storyExport: "Playground", root: '[data-slot="alert"]', subjectRoot: "Alert" }

test("the capture scope picks the story and the elements the flags leave out", () => {
  const spec = specFromOptions({ ...known, capture }, { nodeId: "1:1" })
  assert.equal(spec.storyId, "components-alert--playground")
  assert.equal(spec.root, '[data-slot="alert"]')
  assert.equal(spec.subjectRoot, "Alert")
})

test("a flag wins over the capture scope, key by key", () => {
  const spec = specFromOptions(
    { ...known, capture },
    { nodeId: "1:1", storyId: "components-alert--all-statuses", root: "#storybook-root > div" },
  )
  assert.equal(spec.storyId, "components-alert--all-statuses")
  assert.equal(spec.root, "#storybook-root > div")
  assert.equal(spec.subjectRoot, "Alert", "the key the flags omit still comes from the scope")
})

test("--story accepts a declared export name as well as the story id", () => {
  const byName = specFromOptions(known, { nodeId: "1:1", storyId: "Playground" })
  assert.equal(byName.storyId, "components-alert--playground")
  const byId = specFromOptions(known, {
    nodeId: "1:1",
    storyId: "components-alert--playground",
  })
  assert.equal(byId.storyId, "components-alert--playground")
})

test("a target with no scope keeps the first declared story and no root", () => {
  const spec = specFromOptions(known, { nodeId: "1:1" })
  assert.equal(spec.storyId, "components-alert--all-statuses")
  assert.equal(spec.root, undefined)
})

test("a target without a registered story keeps its capture scope", () => {
  const tree = fixtureTree()
  const capture = { root: '[data-slot="alert"]', subjectRoot: "Alert" }
  const [row] = buildCases(workspaceAt(tree.root), {
    registry: {
      entries: {
        "1:1": {
          status: "pending",
          target: { module: "src/components/alert.tsx", export: "Alert", capture },
        },
      },
    },
  })

  const spec = specFromOptions(row, { nodeId: "1:1", storyId: "components-alert--playground" })
  assert.equal(row.capture, capture)
  assert.equal(spec.root, capture.root)
  assert.equal(spec.subjectRoot, capture.subjectRoot)
})
