// `align` — one node, one invocation (ticket #187).
//
// The preflight, the Storybook probe and the numeric diagnostic used to be three
// reads with two places to stop between them. The run below is the contract that
// replaced them: one call answers every preflight question, then compares, and
// writes nothing, so a second run on the same tree says the same thing.
import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { test } from "node:test"

import { align } from "../../src/figma/align.ts"
import { check } from "../../src/parity/check.ts"
import { requestedDevices } from "../../src/parity/context.ts"
import { loadExport, nodeSpec } from "../../src/parity/source.ts"
import { fixtureTree, runCli, workspaceAt } from "../helpers/cli.mjs"
import { snapshot } from "../helpers/snapshot.mjs"

const source = {
  id: "1:1",
  name: "Fixture",
  type: "COMPONENT",
  absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 48 },
  layoutMode: "VERTICAL",
  itemSpacing: 8,
  paddingTop: 12,
  paddingRight: 16,
  paddingBottom: 12,
  paddingLeft: 16,
  cornerRadius: 8,
  fills: [{ type: "SOLID", visible: true, color: { r: 1, g: 1, b: 1 } }],
  children: [
    {
      id: "1:2",
      name: "Label",
      type: "TEXT",
      characters: "Fixture",
      absoluteBoundingBox: { x: 16, y: 12, width: 120, height: 20 },
      style: { fontSize: 16, lineHeightPx: 20, fontWeight: 400 },
      fills: [{ type: "SOLID", visible: true, color: { r: 0, g: 0, b: 0 } }],
    },
  ],
}

function fixture() {
  return fixtureTree({
    "src/figma.generated.css": ":root {\n  --text-body-small: 0.875rem;\n}\n",
    "src/manifest.json": { variables: {} },
    "src/catalog/figma/registry.json": {
      bulkRules: [],
      entries: {
        "1:1": {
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
          nodeId: "1:1",
          name: "Fixture",
          type: "COMPONENT_SET",
          pageId: "1:0",
          pageName: "Components",
          variants: [
            {
              nodeId: "1:3",
              name: "Desktop",
              device: "desktop",
              designFingerprint: "a".repeat(64),
            },
          ],
        },
        {
          nodeId: "1:9",
          name: "Unmapped",
          type: "COMPONENT",
          pageId: "1:0",
          pageName: "Components",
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
        components: [
          {
            node_id: "1:1",
            name: "Fixture",
            type: "COMPONENT_SET",
            containing_frame: { pageId: "1:0", pageName: "Components" },
          },
        ],
        component_sets: [],
      },
      nodes: { "1:1": { document: source } },
    },
  })
}

function workspaceOf(tree) {
  return workspaceAt(tree.root, { PAGOPA_UI_TOKENS_ROOT: tree.root })
}

// The render the diagnostic compares against: the probe reads the numbers the
// source declares, so a plan that reports nothing is a plan whose source and
// render agree.
function probe(tree, edit = (render) => render) {
  const project = loadExport(workspaceOf(tree))
  const spec = nodeSpec(project.raw.nodes["1:1"].document, { depth: 1 })
  const render = {
    ...spec,
    padding: [...(spec.layout?.padding ?? [])],
    gap: spec.layout?.gap,
    rowGap: spec.layout?.gap,
    childCount: spec.children?.length ?? 0,
  }
  return { storyId: "fixture--playground", subjects: { field: edit(render) } }
}

// The real diagnostic with its capture injected, which is the composition the
// command performs against a live Storybook.
function diagnoseWith(tree, edit) {
  return (workspace, options) =>
    check(workspace, options, { capture: async () => probe(tree, edit) })
}

test("one invocation answers the preflight and the comparison, and writes nothing", async () => {
  const tree = fixture()
  try {
    const before = snapshot(tree.root)
    const result = await align(
      workspaceOf(tree),
      { nodeId: "1:1", notes: true },
      {
        diagnose: diagnoseWith(tree),
      },
    )
    const out = result.out.join("\n")
    assert.equal(result.code, 0, out)
    assert.deepEqual(result.plan, {
      nodeId: "1:1",
      name: "Fixture",
      page: "Components",
      status: "implemented",
      storyId: "fixture--playground",
      export: "Fixture",
      devices: ["desktop"],
      runs: ["desktop"],
    })
    assert.match(out, /1:1 "Fixture" · Components · implemented/)
    assert.match(out, /story fixture--playground · Fixture/)
    assert.match(out, /devices desktop \(1 declared\)/)
    assert.match(out, /note field\.padding\.top: 12px/)
    assert.deepEqual(snapshot(tree.root), before, "align left the tree as it found it")
  } finally {
    tree.dispose()
  }
})

test("a second run on the unchanged tree says exactly what the first said", async () => {
  const tree = fixture()
  try {
    const first = await align(
      workspaceOf(tree),
      { nodeId: "1:1" },
      { diagnose: diagnoseWith(tree) },
    )
    const second = await align(
      workspaceOf(tree),
      { nodeId: "1:1" },
      { diagnose: diagnoseWith(tree) },
    )
    assert.equal(second.code, first.code)
    assert.deepEqual(second.plan, first.plan)
    assert.deepEqual(second.out, first.out)
  } finally {
    tree.dispose()
  }
})

test("a difference is reported as drift, and is still not written down", async () => {
  const tree = fixture()
  try {
    const before = snapshot(tree.root)
    const result = await align(
      workspaceOf(tree),
      { nodeId: "1:1", notes: true },
      {
        diagnose: diagnoseWith(tree, (render) => ({
          ...render,
          padding: [0, ...render.padding.slice(1)],
        })),
      },
    )
    const out = result.out.join("\n")
    assert.equal(result.code, 3, out)
    assert.equal(result.diagnostic.data.report.deltas.length > 0, true)
    assert.match(out, /field\.padding\.top/)
    assert.deepEqual(snapshot(tree.root), before, "a finding is reported, never accumulated")
  } finally {
    tree.dispose()
  }
})

test("a node the inventory does not hold fails before the capture, naming the refresh", async () => {
  const tree = fixture()
  try {
    await assert.rejects(
      () =>
        align(
          workspaceOf(tree),
          { nodeId: "9:9" },
          { diagnose: async () => assert.fail("no capture") },
        ),
      /9:9 is not in the inventory — refresh it with "pnpm ui-cli update inventory"/,
    )
  } finally {
    tree.dispose()
  }
})

test("a node with no registry target fails before the capture too", async () => {
  const tree = fixture()
  try {
    await assert.rejects(
      () =>
        align(
          workspaceOf(tree),
          { nodeId: "1:9" },
          { diagnose: async () => assert.fail("no capture") },
        ),
      /1:9 has no registry target with a story/,
    )
  } finally {
    tree.dispose()
  }
})

test("the storybook probe runs in the same invocation, and a silent one stops the run", async () => {
  const tree = fixture()
  try {
    const answered = await align(
      workspaceOf(tree),
      { nodeId: "1:1" },
      {
        storybookUrl: "http://localhost:6006",
        storybook: async () => true,
        diagnose: diagnoseWith(tree),
      },
    )
    assert.deepEqual(answered.storybook, { url: "http://localhost:6006" })
    assert.match(answered.out.join("\n"), /storybook http:\/\/localhost:6006 answers/)

    let captured = false
    await assert.rejects(
      () =>
        align(
          workspaceOf(tree),
          { nodeId: "1:1" },
          {
            storybookUrl: "http://localhost:6006",
            storybook: async () => false,
            diagnose: async () => {
              captured = true
              assert.fail("unreachable")
            },
          },
        ),
      /localhost:6006 does not answer — start Storybook, then rerun align/,
    )
    assert.equal(captured, false, "a silent Storybook costs a message, not a browser session")
  } finally {
    tree.dispose()
  }
})

test("the diagnostic captures through the capture align was given", async () => {
  const tree = fixture()
  try {
    const capture = async () => probe(tree)
    let received
    const result = await align(
      workspaceOf(tree),
      { nodeId: "1:1" },
      {
        capture,
        diagnose: (workspace, options, deps) => {
          received = deps?.capture
          return check(workspace, options, deps)
        },
      },
    )
    assert.equal(received, capture, "the capture reaches the diagnostic, not the default URL")
    assert.equal(result.code, 0, result.out.join("\n"))
  } finally {
    tree.dispose()
  }
})

test("the registry's capture scope shows in the plan the run prints", async () => {
  const tree = fixture()
  try {
    const registryPath = `${tree.root}/src/catalog/figma/registry.json`
    const registry = JSON.parse(readFileSync(registryPath, "utf8"))
    registry.entries["1:1"].target.capture = { storyExport: "Playground", root: "#storybook-root" }
    writeFileSync(registryPath, JSON.stringify(registry))
    const result = await align(
      workspaceOf(tree),
      { nodeId: "1:1" },
      { diagnose: diagnoseWith(tree) },
    )
    assert.equal(result.plan.root, "#storybook-root")
    assert.match(
      result.out.join("\n"),
      /story fixture--playground · Fixture · root #storybook-root/,
    )
  } finally {
    tree.dispose()
  }
})

test("the command is one positional node and reports a usage error for anything else", async () => {
  const tree = fixture()
  try {
    const help = await runCli(["align", "--help"], { root: tree.root })
    assert.equal(help.status, 0)
    assert.match(help.stdout, /Preflight, capture and diagnose one node/)
    for (const flag of ["--story", "--export", "--device", "--all-devices", "--notes", "--json"])
      assert.match(help.stdout, new RegExp(flag))

    const missing = await runCli(["align"], { root: tree.root })
    assert.equal(missing.status, 2, missing.stdout + missing.stderr)

    const unknown = await runCli(["align", "9:9"], { root: tree.root })
    assert.equal(unknown.status, 2, unknown.stdout)
    assert.match(unknown.stderr, /9:9 is not in the inventory/)
  } finally {
    tree.dispose()
  }
})

// A second declared device turns one `align` call into one run per device: the
// session reads a verdict for each without asking twice.
function withSecondDevice(tree) {
  const policyPath = `${tree.root}/src/catalog/figma/device-policy.json`
  const policy = JSON.parse(readFileSync(policyPath, "utf8"))
  policy.devices.mobile = {
    aliases: ["Mobile"],
    canonicalWidth: 320,
    defaultLayoutScope: "viewport",
  }
  writeFileSync(policyPath, JSON.stringify(policy))
  const inventoryPath = `${tree.root}/src/catalog/figma/inventory.json`
  const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"))
  inventory.components[0].variants.push({
    nodeId: "1:4",
    name: "Mobile",
    device: "mobile",
    designFingerprint: "b".repeat(64),
  })
  writeFileSync(inventoryPath, JSON.stringify(inventory))
}

test("align compares every declared device in one run, and --device narrows it", async () => {
  const tree = fixture()
  try {
    withSecondDevice(tree)
    const all = await align(workspaceOf(tree), { nodeId: "1:1" }, { diagnose: diagnoseWith(tree) })
    const out = all.out.join("\n")
    assert.equal(all.code, 0, out)
    assert.deepEqual(all.plan.devices, ["desktop", "mobile"])
    assert.deepEqual(all.plan.runs, ["desktop", "mobile"])
    assert.match(out, /devices desktop, mobile \(2 declared\)/)
    assert.doesNotMatch(out, /^runs /m)
    assert.equal(all.diagnostic.data.runs.length, 2)
    assert.deepEqual(
      all.diagnostic.data.runs.map((run) => run.report.device),
      ["desktop", "mobile"],
    )
    assert.match(out, /devices desktop verified · mobile verified/)

    const one = await align(
      workspaceOf(tree),
      { nodeId: "1:1", device: ["mobile"] },
      { diagnose: diagnoseWith(tree) },
    )
    assert.equal(one.diagnostic.data.report.device, "mobile")
    assert.match(one.out.join("\n"), /runs mobile/)
    assert.doesNotMatch(one.out.join("\n"), /devices desktop verified/)

    const repeated = await align(
      workspaceOf(tree),
      { nodeId: "1:1", device: ["desktop", "mobile"] },
      { diagnose: diagnoseWith(tree) },
    )
    assert.deepEqual(repeated.plan.runs, ["desktop", "mobile"])
  } finally {
    tree.dispose()
  }
})

test("device selection defaults to every declared device, and --screenshot needs one", async () => {
  const tree = fixture()
  try {
    withSecondDevice(tree)
    const workspace = workspaceOf(tree)
    assert.deepEqual(requestedDevices(workspace, { nodeId: "1:1" }), ["desktop", "mobile"])
    assert.equal(requestedDevices(workspace, { nodeId: "1:1", variant: "1:1" }), undefined)
    assert.deepEqual(
      requestedDevices(workspace, { nodeId: "1:1", variant: "1:1", device: "mobile" }),
      ["mobile"],
    )
    assert.throws(
      () =>
        requestedDevices(workspace, {
          nodeId: "1:1",
          variant: "1:1",
          device: ["desktop", "mobile"],
        }),
      /--variant picks one variant: pass at most one --device/,
    )
    assert.throws(
      () => requestedDevices(workspace, { nodeId: "1:1", screenshot: "out.png" }),
      /--screenshot captures one device: pass --device <name>/,
    )

    const all = await check(workspace, { nodeId: "1:1" }, { capture: async () => probe(tree) })
    assert.deepEqual(
      all.data.runs.map((run) => run.report.device),
      ["desktop", "mobile"],
    )

    await assert.rejects(
      () =>
        check(
          workspace,
          { nodeId: "1:1", screenshot: "out.png" },
          { capture: async () => assert.fail("no capture") },
        ),
      /--screenshot captures one device: pass --device <name>/,
    )
    const washed = await check(
      workspace,
      { nodeId: "1:1", variant: "1:1", screenshot: "out.png" },
      { capture: async () => probe(tree) },
    )
    assert.equal(washed.data.report.variant, "1:1")

    const one = await check(
      workspace,
      { nodeId: "1:1", device: "mobile", screenshot: "out.png" },
      { capture: async () => probe(tree) },
    )
    assert.equal(one.data.report.device, "mobile")
  } finally {
    tree.dispose()
  }
})

test("a multi-device run keeps the residue verdict when every run only has residues", async () => {
  const tree = fixture()
  try {
    withSecondDevice(tree)
    const result = await align(
      workspaceOf(tree),
      {
        nodeId: "1:1",
        residues: [{ path: "field.padding.top", reason: "fixture residue with its reason" }],
      },
      {
        diagnose: diagnoseWith(tree, (render) => ({
          ...render,
          padding: [0, ...render.padding.slice(1)],
        })),
      },
    )
    const out = result.out.join("\n")
    assert.equal(result.code, 0, out)
    assert.equal(result.diagnostic.data.verdict, "verified-with-residues")
    assert.match(out, /devices desktop verified-with-residues · mobile verified-with-residues/)
  } finally {
    tree.dispose()
  }
})

test("an unknown device fails at the preflight, naming the declared ones", async () => {
  const tree = fixture()
  try {
    withSecondDevice(tree)
    await assert.rejects(
      () =>
        align(
          workspaceOf(tree),
          { nodeId: "1:1", device: "watch" },
          { diagnose: async () => assert.fail("no capture") },
        ),
      /1:1 declares desktop, mobile: "watch" is not among them/,
    )
    await assert.rejects(
      () =>
        align(
          workspaceOf(tree),
          { nodeId: "1:1", device: "desktop", allDevices: true },
          { diagnose: async () => assert.fail("no capture") },
        ),
      /--all-devices covers every declared device: drop --device/,
    )
    await assert.rejects(
      () =>
        align(
          workspaceOf(tree),
          { nodeId: "1:1", variant: "1:3", allDevices: true },
          { diagnose: async () => assert.fail("no capture") },
        ),
      /--variant picks one variant: drop --all-devices/,
    )
  } finally {
    tree.dispose()
  }
})
