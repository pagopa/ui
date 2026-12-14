// Choosing which variant a case compares.
//
// A published set declares many variants. The render is one of them, and the
// run has no way to read React props off the page, so a run that declares no
// selector has to stop and name the candidates: comparing the first declared
// variant is how a closed trigger gets read against an open panel.
import assert from "node:assert/strict"
import { test } from "node:test"

import { check } from "../../src/parity/check.ts"
import { fixtureTree, workspaceAt } from "../helpers/cli.mjs"

const LABEL = {
  name: "Label",
  type: "TEXT",
  characters: "Fixture",
  absoluteBoundingBox: { x: 16, y: 12, width: 120, height: 20 },
  style: { fontSize: 16, lineHeightPx: 20, fontWeight: 400 },
  fills: [{ type: "SOLID", visible: true, color: { r: 0, g: 0, b: 0 } }],
}

function variant(id, name) {
  return {
    id,
    name,
    type: "COMPONENT",
    absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 48 },
    layoutMode: "VERTICAL",
    itemSpacing: 8,
    paddingTop: 12,
    paddingRight: 16,
    paddingBottom: 12,
    paddingLeft: 16,
    children: [{ ...LABEL, id: `${id}:1`, absoluteBoundingBox: { ...LABEL.absoluteBoundingBox } }],
  }
}

// Three variants, so the ambiguity is a list a person has to shorten.
const SET = {
  id: "10:1",
  name: "Fixture",
  type: "COMPONENT_SET",
  absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 48 },
  children: [
    variant("10:2", "Status=Enabled, Filled=True"),
    variant("10:3", "Status=Enabled, Filled=False"),
    variant("10:4", "Status=Disabled, Filled=True"),
  ],
}

function fixture(document = SET) {
  return fixtureTree({
    "src/figma.generated.css": ":root {\n  --text-body-small: 0.875rem;\n}\n",
    "src/manifest.json": { variables: {} },
    "src/catalog/figma/registry.json": {
      bulkRules: [],
      entries: {
        "10:1": {
          status: "implemented",
          target: {
            module: "src/components/fixture.tsx",
            export: "Fixture",
            story: "src/stories/Fixture.stories.tsx",
            storyExports: ["Playground"],
          },
        },
      },
    },
    "src/catalog/figma/inventory.json": {
      fileKey: "fixture",
      syncedAt: "2026-01-01",
      components: [
        {
          nodeId: "10:1",
          name: "Fixture",
          type: "COMPONENT_SET",
          pageId: "1:0",
          pageName: "Page",
        },
      ],
    },
    "src/stories/Fixture.stories.tsx": [
      'export default { title: "Fixture" }',
      "export const Playground = {}",
      "",
    ].join("\n"),
    "src/catalog/figma/device-policy.json": {
      axes: ["Device"],
      any: ["any"],
      devices: {
        desktop: { aliases: ["Desktop"], canonicalWidth: 1024, defaultLayoutScope: "viewport" },
      },
    },
    ".figma/live-rest.json": {
      meta: {
        components: [],
        component_sets: [
          {
            node_id: "10:1",
            name: "Fixture",
            containing_frame: { pageId: "1:0", pageName: "Page" },
          },
        ],
      },
      nodes: { "10:1": { document } },
    },
  })
}

function workspaceOf(tree) {
  return workspaceAt(tree.root, { PAGOPA_UI_TOKENS_ROOT: tree.root })
}

// The render of one declared variant, read back as the probe reports it: a run
// that selects that variant compares numbers it agrees with.
async function renderOf(tree, variantId) {
  const { loadExport, nodeSpec, sourceNode } = await import("../../src/parity/source.ts")
  const project = loadExport(workspaceOf(tree))
  const spec = nodeSpec(sourceNode(project, variantId), { depth: 1 })
  return {
    storyId: "fixture--playground",
    subjects: {
      field: {
        ...spec,
        padding: [...(spec.layout?.padding ?? [])],
        gap: spec.layout?.gap,
        rowGap: spec.layout?.gap,
        childCount: spec.children?.length ?? 0,
      },
    },
  }
}

test("a set with no selector stops before capturing and names every candidate", async () => {
  const tree = fixture()
  let captured = false
  try {
    await assert.rejects(
      () =>
        check(
          workspaceOf(tree),
          { nodeId: "10:1" },
          {
            capture: async () => {
              captured = true
              return {}
            },
          },
        ),
      (error) => {
        assert.match(error.message, /leaves 3 variants/)
        assert.match(error.message, /--variant <nodeId>/)
        for (const line of ["10:2", "10:3", "10:4"]) assert.match(error.message, new RegExp(line))
        assert.match(error.message, /Status=Enabled, Filled=True/)
        return true
      },
    )
    assert.equal(captured, false, "an ambiguous run must not spend a capture")
  } finally {
    tree.dispose()
  }
})

test("a state that leaves one variant runs and reports which one it compared", async () => {
  const tree = fixture()
  try {
    const result = await check(
      workspaceOf(tree),
      { nodeId: "10:1", state: "disabled" },
      { capture: async () => renderOf(tree, "10:4") },
    )
    const out = result.out.join("\n")
    assert.match(out, /^10:1 10:4 "Status=Disabled, Filled=True" -> fixture--playground/m)
    assert.equal(result.code, 0, out)
  } finally {
    tree.dispose()
  }
})

test("a state that narrows to several still refuses, and a variant by id does not", async () => {
  const tree = fixture()
  try {
    await assert.rejects(
      () =>
        check(
          workspaceOf(tree),
          { nodeId: "10:1", state: "enabled" },
          {
            capture: async () => ({}),
          },
        ),
      /leaves 2 variants for --state "enabled"/,
    )
    const picked = await check(
      workspaceOf(tree),
      { nodeId: "10:1", variant: "10:3" },
      { capture: async () => renderOf(tree, "10:3") },
    )
    const out = picked.out.join("\n")
    assert.match(out, /^10:1 10:3 "Status=Enabled, Filled=False"/m)
    assert.equal(picked.code, 0, out)
  } finally {
    tree.dispose()
  }
})

test("a state value the set does not declare refuses instead of falling back", async () => {
  const tree = fixture()
  try {
    await assert.rejects(
      () =>
        check(workspaceOf(tree), { nodeId: "10:1", state: "hover" }, { capture: async () => ({}) }),
      /declares no state "hover"/,
    )
  } finally {
    tree.dispose()
  }
})

test("a state no variant declares refuses even when the set has one variant", async () => {
  const tree = fixture({
    ...SET,
    children: [variant("10:2", "Status=Enabled, Filled=True")],
  })
  try {
    await assert.rejects(
      () =>
        check(workspaceOf(tree), { nodeId: "10:1", state: "hover" }, { capture: async () => ({}) }),
      /declares no state "hover"/,
    )
  } finally {
    tree.dispose()
  }
})

test("--variant refuses to combine with --all-devices or several devices", async () => {
  const tree = fixture()
  try {
    await assert.rejects(
      () =>
        check(
          workspaceOf(tree),
          { nodeId: "10:1", variant: "10:3", allDevices: true },
          { capture: async () => ({}) },
        ),
      /--variant picks one variant: drop --all-devices/,
    )
    await assert.rejects(
      () =>
        check(
          workspaceOf(tree),
          { nodeId: "10:1", variant: "10:3", device: "desktop", allDevices: true },
          { capture: async () => ({}) },
        ),
      /--all-devices covers every declared device: drop --device/,
    )
  } finally {
    tree.dispose()
  }
})
