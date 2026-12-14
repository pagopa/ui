import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fixtureTree, workspaceAt } from "../helpers/cli.mjs"
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  cssWeight,
  documentIndex,
  formatSpecTree,
  hexOf,
  loadExport,
  namedLeaves,
  nodeSpec,
  pickVariant,
  stateDeclared,
  variantMatches,
  sourceNode,
  variantsOf,
} from "../../src/parity/source.ts"
import { TOOLING_ROOT } from "../../src/adapters/workspace.ts"
import { readSource } from "../../src/parity/read-source.ts"

const workspace = workspaceAt(path.resolve(import.meta.dirname, "../../../pagopa-ui"))
const FIXTURE = path.join(TOOLING_ROOT, "tests/fixtures/figma-parity/snapshot-slice.json")

test("the pinned slice loads through the shared live normalizer", () => {
  const project = loadExport(workspace, FIXTURE)
  assert.deepEqual(project.catalogue.map((node) => node.nodeId).sort(), [
    "529:6110",
    "529:6123",
    "749:5867",
  ])
  assert.equal(documentIndex(project).size, 61)
})

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

test("--png writes the artwork it asked for and refuses a payload that is not a PNG", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pagopa-ui-png-"))
  const kept = path.join(directory, "source.png")
  const refused = path.join(directory, "refused.png")
  const images = (payload) => async () => new Map([["749:5865", payload]])
  try {
    const art = Buffer.concat([PNG_SIGNATURE, Buffer.from("art")])
    const written = await readSource(
      workspace,
      { nodeId: "749-5865", input: FIXTURE, png: kept },
      images(art),
    )
    assert.equal(written.code, 0, written.err.join("\n"))
    assert.deepEqual(fs.readFileSync(kept), art)

    await assert.rejects(
      readSource(
        workspace,
        { nodeId: "749-5865", input: FIXTURE, png: refused },
        images(Buffer.from("<html>not art</html>")),
      ),
      /without a PNG payload/,
    )
    assert.equal(fs.existsSync(refused), false, "nothing lands in the tree")
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test("the source spec carries the geometry, layout and type a diff needs", () => {
  const project = loadExport(workspace, FIXTURE)
  const variant = sourceNode(project, "749:5865")
  const spec = nodeSpec(variant, { depth: 3 })
  assert.equal(spec.box.width, 320)
  assert.equal(spec.box.height, 488)
  assert.deepEqual(spec.layout, {
    mode: "VERTICAL",
    gap: 24,
    padding: [64, 24, 64, 24],
    align: "CENTER",
    counterAlign: "CENTER",
  })
  assert.equal(spec.fills[0], "#f4f5f8")
  const titles = namedLeaves(spec, "Title")
  assert.equal(titles.length, 1)
  assert.equal(titles[0].text.fontSize, 24)
  assert.equal(titles[0].text.lineHeight, 36)
  assert.equal(titles[0].text.cssWeight, 700)
  assert.equal(titles[0].text.styleName, "Titillio-Bold")
  assert.equal(titles[0].text.color, "#0e0f13")
})

// A paint is a hex and the variable a designer bound it to. The value-only
// spec drops the second half; a spec read with a namer keeps it, per paint and
// aligned with the index the diff compares.
test("a bound paint carries the variable the token snapshot names", () => {
  const project = loadExport(workspace, FIXTURE)
  const names = new Map([
    ["VariableID:60:3367", "Color/Surface/Surface subtle"],
    ["VariableID:61:3105", "Color/Icon/Action"],
    ["VariableID:61:3093", "Color/Text/Heading"],
  ])
  const variableName = (id) => names.get(id)
  const spec = nodeSpec(sourceNode(project, "749:5865"), { depth: 3, variableName })
  assert.equal(spec.fills[0], "#f4f5f8")
  assert.equal(spec.bound.fills[0], "Color/Surface/Surface subtle")
  const button = namedLeaves(spec, "Button")[0]
  assert.equal(button.bound.fills[0], "Color/Icon/Action")
  const title = namedLeaves(spec, "Title")[0]
  assert.equal(title.bound.color, "Color/Text/Heading")
})

test("a spec read without a namer is the spec the comparison always produced", () => {
  const project = loadExport(workspace, FIXTURE)
  const plain = nodeSpec(sourceNode(project, "749:5865"), { depth: 3 })
  assert.equal("bound" in plain, false)
  assert.equal("bound" in plain.children[0], false)
})

// The two forms Figma writes a binding in: on the paint, and on the node's list
// by position. A hidden paint before a visible one must not shift the index.
test("a binding is read from the paint, from the node list, and stays aligned", () => {
  const alias = (id) => ({ type: "VARIABLE_ALIAS", id })
  const node = {
    id: "1:1",
    name: "Probe",
    type: "FRAME",
    fills: [
      { type: "SOLID", visible: false, color: { r: 1, g: 0, b: 0 } },
      {
        type: "SOLID",
        color: { r: 0, g: 0, b: 1 },
        boundVariables: { color: alias("VariableID:1:2") },
      },
    ],
    strokes: [{ type: "SOLID", color: { r: 0, g: 0, b: 0 } }],
    boundVariables: { strokes: [alias("VariableID:1:3")] },
  }
  const names = new Map([
    ["VariableID:1:2", "Color/Icon/Action"],
    ["VariableID:1:3", "Color/Neutrals/Black"],
  ])
  const spec = nodeSpec(node, { depth: 0, variableName: (id) => names.get(id) })
  assert.deepEqual(spec.fills, ["#0000ff"])
  assert.deepEqual(spec.bound.fills, ["Color/Icon/Action"])
  assert.deepEqual(spec.bound.strokes, ["Color/Neutrals/Black"])
})

// A number is a pixel and the variable a designer bound it to, read per property
// and aligned with the order the spec keeps.
test("a bound number carries the variable the token snapshot names", () => {
  const alias = (id) => ({ type: "VARIABLE_ALIAS", id })
  const node = {
    id: "1:4",
    name: "Probe",
    type: "FRAME",
    itemSpacing: 8,
    paddingTop: 8,
    paddingRight: 16,
    paddingBottom: 8,
    paddingLeft: 16,
    boundVariables: {
      size: { x: alias("VariableID:size:width") },
      itemSpacing: alias("VariableID:space:gap"),
      paddingTop: alias("VariableID:space:y"),
      paddingRight: alias("VariableID:space:x"),
      paddingBottom: alias("VariableID:space:y"),
      paddingLeft: alias("VariableID:space:x"),
    },
  }
  const names = new Map([
    ["VariableID:size:width", "Size/Field width"],
    ["VariableID:space:gap", "Spacing/Item"],
    ["VariableID:space:x", "Spacing/Inset x"],
    ["VariableID:space:y", "Spacing/Inset y"],
  ])
  const spec = nodeSpec(node, { depth: 0, variableName: (id) => names.get(id) })
  assert.deepEqual(spec.bound.box, { width: "Size/Field width" })
  assert.equal(spec.bound.gap, "Spacing/Item")
  // Top, right, bottom, left: the padding binding keeps the spec's own order.
  assert.deepEqual(spec.bound.padding, [
    "Spacing/Inset y",
    "Spacing/Inset x",
    "Spacing/Inset y",
    "Spacing/Inset x",
  ])
  assert.equal("radius" in spec.bound, false)

  // The spec compares one radius, so the four corners name it only when they
  // share a variable; a mixed corner set leaves the radius unbound.
  const corners = (first, second) => ({
    ...node,
    boundVariables: {
      rectangleCornerRadii: {
        RECTANGLE_TOP_LEFT_CORNER_RADIUS: alias(first),
        RECTANGLE_TOP_RIGHT_CORNER_RADIUS: alias(second),
        RECTANGLE_BOTTOM_LEFT_CORNER_RADIUS: alias(first),
        RECTANGLE_BOTTOM_RIGHT_CORNER_RADIUS: alias(first),
      },
    },
  })
  const one = new Map([
    ["VariableID:radius", "Radius/Small"],
    ["VariableID:other", "Radius/Pill"],
  ])
  const shared = nodeSpec(corners("VariableID:radius", "VariableID:radius"), {
    depth: 0,
    variableName: (id) => one.get(id),
  })
  assert.equal(shared.bound.radius, "Radius/Small")
  // Corners that disagree leave the radius unnamed, so no binding is written.
  const mixed = nodeSpec(corners("VariableID:radius", "VariableID:other"), {
    depth: 0,
    variableName: (id) => one.get(id),
  })
  assert.equal(mixed.bound, undefined)

  // A real Drawer binds two corners: a partial corner set is not a radius
  // binding either, because the spec compares one radius and the binding would
  // say four.
  const drawer = nodeSpec(
    {
      ...node,
      boundVariables: {
        rectangleCornerRadii: {
          RECTANGLE_TOP_LEFT_CORNER_RADIUS: alias("VariableID:radius"),
          RECTANGLE_TOP_RIGHT_CORNER_RADIUS: alias("VariableID:radius"),
        },
      },
    },
    { depth: 0, variableName: (id) => one.get(id) },
  )
  assert.equal(drawer.bound, undefined)
})

// Figma REST writes `null` for a binding field it has no value for. The parser
// normalizes them like every other optional field, so a legitimate export still
// loads and the unbound corners stay unbound.
test("the nulls around a binding parse as the absence of one", () => {
  const tree = fixtureTree({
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
            name: "Probe",
            type: "COMPONENT",
            containing_frame: { pageId: "1:0", pageName: "Page" },
          },
        ],
        component_sets: [],
      },
      nodes: {
        "1:1": {
          document: {
            id: "1:1",
            name: "Probe",
            type: "FRAME",
            fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 1 }, boundVariables: null }],
            boundVariables: {
              size: { x: { type: "VARIABLE_ALIAS", id: "VariableID:width" }, y: null },
              rectangleCornerRadii: {
                RECTANGLE_TOP_LEFT_CORNER_RADIUS: {
                  type: "VARIABLE_ALIAS",
                  id: "VariableID:radius",
                },
                RECTANGLE_TOP_RIGHT_CORNER_RADIUS: {
                  type: "VARIABLE_ALIAS",
                  id: "VariableID:radius",
                },
                RECTANGLE_BOTTOM_LEFT_CORNER_RADIUS: {
                  type: "VARIABLE_ALIAS",
                  id: "VariableID:radius",
                },
                RECTANGLE_BOTTOM_RIGHT_CORNER_RADIUS: null,
              },
            },
          },
        },
      },
    },
  })
  try {
    const project = loadExport(workspaceAt(tree.root))
    const spec = nodeSpec(sourceNode(project, "1:1"), {
      depth: 0,
      variableName: (id) => ({ "VariableID:width": "Size/Field width" })[id],
    })
    assert.deepEqual(spec.fills, ["#0000ff"])
    assert.deepEqual(spec.bound.box, { width: "Size/Field width" })
    // A null corner is an unbound corner: the radius stays unnamed, like a
    // corner that disagrees.
    assert.equal("radius" in spec.bound, false)
  } finally {
    tree.dispose()
  }
})

// The fixture's own variant set binds each device's width and its button's
// corners, so the reader is exercised against the shape Figma writes.
test("a bound size and radius are read from the pinned slice", () => {
  const project = loadExport(workspace, FIXTURE)
  const names = new Map([
    ["VariableID:c67bcb5209f2161488e6cecc9a28826d6d356bd8/12253:13", "Radius/Small"],
    ["VariableID:a25d835636459e42b9205d09fb87b2374a75f668/14332:12", "Size/Mobile width"],
  ])
  const spec = nodeSpec(sourceNode(project, "749:5867"), {
    depth: 2,
    variableName: (id) => names.get(id),
  })
  assert.deepEqual(spec.children[0].bound.box, { width: "Size/Mobile width" })
  assert.equal(namedLeaves(spec, "Button")[0].bound.radius, "Radius/Small")
  // The same spec read without a namer carries no binding at all.
  const plain = nodeSpec(sourceNode(project, "749:5867"), { depth: 2 })
  assert.equal("bound" in plain.children[0], false)
})

// The two review-only facts the diff skips: a hidden layer the tree still
// lists, and the hug/fill sizing of each axis.
test("the spec carries visibility and per-axis sizing", () => {
  const project = loadExport(workspace, FIXTURE)
  const variant = nodeSpec(sourceNode(project, "749:5865"), { depth: 1 })
  assert.deepEqual(variant.sizing, { horizontal: "FIXED", vertical: "HUG" })
  assert.equal(variant.visible, undefined)
  const hidden = nodeSpec(sourceNode(project, "529:6130"), { depth: 0 })
  assert.equal(hidden.visible, false)
})

// `--compact`: one line per node, derived from the same spec the diff reads.
test("the compact tree prints the anatomy a review reads", () => {
  const project = loadExport(workspace, FIXTURE)
  const lines = formatSpecTree(nodeSpec(sourceNode(project, "749:5865"), { depth: 1 }))
  assert.equal(
    lines[0],
    '- 749:5865 | COMPONENT | "Device=Mobile" | fill=#f4f5f8 | 320x488 | @0,0 | VERTICAL gap=24 pad=64/24/64/24 align=CENTER/CENTER sizing=FIXED/HUG',
  )
  assert.match(lines[1], /^ {2}- 749:5829 \| FRAME \| "Content" \| 272x240 \| @24,64 \|/)
  const hidden = formatSpecTree(nodeSpec(sourceNode(project, "529:6130"), { depth: 0 }))[0]
  assert.match(hidden, /\| hidden$/)
  assert.match(hidden, /sizing=FIXED\/HUG/)
})

test("the variant picker resolves by id and by declared state", () => {
  const project = loadExport(workspace, FIXTURE)
  const set = sourceNode(project, "749:5867")
  assert.equal(variantsOf(set).length, 2)
  assert.equal(pickVariant(set, { state: "desktop" }).nodeId, "749:5866")
  assert.equal(pickVariant(set, { variant: "749:5865" }).nodeId, "749:5865")
  assert.equal(pickVariant(set, {}).nodeId, "749:5865")
  assert.throws(() => pickVariant(set, { variant: "1:1" }), /not a variant/)
})

// The list, not the first item: a caller that must not choose silently reads it
// to name the candidates instead of comparing the variant that happens to be
// declared first.
test("the variant matcher returns every variant a query leaves", () => {
  const project = loadExport(workspace, FIXTURE)
  const set = sourceNode(project, "749:5867")
  assert.deepEqual(
    variantMatches(set, {}).map((item) => item.nodeId),
    ["749:5865", "749:5866"],
  )
  assert.deepEqual(
    variantMatches(set, { state: "desktop" }).map((item) => item.nodeId),
    ["749:5866"],
  )
  assert.deepEqual(
    variantMatches(set, { state: "mobile" }).map((item) => item.nodeId),
    ["749:5865"],
  )
})

// A published node without variants (a plain `COMPONENT`) is its own single
// variant: the review compares the node against itself, so `--state` only names
// the case and `--variant` has to be the node.
test("the variant picker accepts a node without variants as its own variant", () => {
  const project = loadExport(workspace, FIXTURE)
  const component = sourceNode(project, "529:6123")
  assert.equal(variantsOf(component).length, 0)
  const picked = pickVariant(component, { state: "Panel" })
  assert.equal(picked.nodeId, "529:6123")
  assert.equal(picked.name, "Status=Enabled, Filled=False, * Required=True")
  assert.deepEqual(picked.state, {})
  assert.deepEqual(picked.box, { width: 274, height: 48 })
  assert.equal(pickVariant(component, { variant: "529:6123" }).nodeId, "529:6123")
  assert.equal(pickVariant(component, {}).nodeId, "529:6123")
  assert.throws(() => pickVariant(component, { variant: "1:1" }), /no variants/)
})

test("the weight law and the paint reader stay in one place", () => {
  assert.equal(cssWeight(500), 600)
  assert.equal(cssWeight(600), 700)
  assert.equal(cssWeight(400), 400)
  assert.equal(
    hexOf({
      type: "SOLID",
      color: { r: 0.043137254901960784, g: 0.24313725490196078, b: 0.8901960784313725 },
    }),
    "#0b3ee3",
  )
  assert.equal(
    hexOf({
      type: "SOLID",
      color: { r: 14 / 255, g: 15 / 255, b: 19 / 255, a: 0.35 },
    }),
    "#0e0f1359",
  )
  assert.equal(
    hexOf({
      type: "SOLID",
      opacity: 0.35,
      color: { r: 14 / 255, g: 15 / 255, b: 19 / 255 },
    }),
    "#0e0f1359",
  )
  assert.equal(hexOf({ type: "IMAGE" }), undefined)
})

test("the mapping gaps name the padded frames a root-only case does not compare", async () => {
  const { mappingGaps } = await import("../../src/parity/evaluate.ts")
  const tree = {
    nodeId: "1:1",
    name: "Root",
    type: "COMPONENT",
    layout: { mode: "VERTICAL", gap: 8, padding: [0, 0, 0, 0] },
    children: [
      {
        nodeId: "1:2",
        name: "Header",
        type: "FRAME",
        layout: { mode: "VERTICAL", gap: 0, padding: [0, 0, 0, 0] },
        children: [
          {
            nodeId: "1:3",
            name: "Row",
            type: "FRAME",
            layout: { mode: "HORIZONTAL", gap: 0, padding: [16, 16, 8, 16] },
          },
        ],
      },
      {
        nodeId: "1:4",
        name: "Dates",
        type: "FRAME",
        layout: { mode: "VERTICAL", gap: 2, padding: [8, 8, 8, 8] },
      },
      {
        nodeId: "1:5",
        name: "Calendar",
        type: "FRAME",
        layout: { mode: "VERTICAL", gap: 8, padding: [0, 0, 0, 0] },
      },
      { nodeId: "1:6", name: "Divider", type: "INSTANCE" },
    ],
  }
  assert.deepEqual(mappingGaps(tree, []), ["Row (1:3)", "Dates (1:4)"])
  assert.deepEqual(mappingGaps(tree, ["Dates"]), ["Row (1:3)"])
})

test("textOf converts lineHeightPercentFontSize to pixels and ignores hidden solid fills", () => {
  const spec = nodeSpec({
    id: "9:1",
    name: "Label",
    type: "TEXT",
    characters: "Hello",
    style: {
      fontSize: 16,
      lineHeightPercentFontSize: 150,
      fontWeight: 500,
    },
    fills: [
      { type: "SOLID", visible: false, color: { r: 1, g: 0, b: 0 } },
      { type: "SOLID", visible: true, color: { r: 0, g: 0, b: 1 } },
    ],
  })
  assert.equal(spec.text.lineHeight, 24)
  assert.equal(spec.text.color, "#0000ff")
})

test("an exact state value wins over a partial match and still counts as declared", () => {
  const component = (id, name) => ({
    id,
    name,
    type: "COMPONENT",
    absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 48 },
  })
  const set = {
    id: "20:1",
    name: "Sizes",
    type: "COMPONENT_SET",
    children: [component("20:2", "Device=Desktop Large"), component("20:3", "Device=Desktop")],
  }
  assert.deepEqual(
    variantMatches(set, { state: "desktop" }).map((item) => item.nodeId),
    ["20:3"],
  )
  assert.equal(stateDeclared(variantsOf(set), "desktop"), true)
})
