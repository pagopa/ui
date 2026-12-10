import assert from "node:assert/strict"
import { test } from "node:test"

import { fetchLocalTokens, fetchLocalVariables } from "../../src/figma/rest.ts"
import { compareTokenDrift, formatTokenDrift, foundationEvidence } from "../../src/figma/tokens.ts"

async function withFigmaFetch(implementation, callback, token = "fixture-token") {
  const originalFetch = globalThis.fetch
  const previousToken = process.env.FIGMA_TOKEN
  process.env.FIGMA_TOKEN = token
  globalThis.fetch = implementation
  try {
    return await callback()
  } finally {
    globalThis.fetch = originalFetch
    if (previousToken === undefined) delete process.env.FIGMA_TOKEN
    else process.env.FIGMA_TOKEN = previousToken
  }
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), { status })
}

// One read answers three endpoints, so the stub routes on the path instead of
// assuming every request wants the same document.
function figmaRoutes({ variables, styles = [], nodes = {}, seen = [] }) {
  return async (url) => {
    const request = new URL(url)
    if (request.pathname.endsWith("/variables/local")) return jsonResponse(variables)
    if (request.pathname.endsWith("/styles")) {
      return jsonResponse({ status: 200, error: false, meta: { styles } })
    }
    if (request.pathname.endsWith("/nodes")) {
      const ids = (request.searchParams.get("ids") ?? "").split(",").filter(Boolean)
      seen.push(...ids)
      return jsonResponse({
        status: 200,
        error: false,
        nodes: Object.fromEntries(ids.map((id) => [id, { document: nodes[id] ?? undefined }])),
      })
    }
    throw new Error(`the drift read asked for ${request.pathname}`)
  }
}

const collections = {
  "VariableCollectionId:1": {
    id: "VariableCollectionId:1",
    name: "MUI Italia Next",
    key: "collection-key",
    modes: [{ modeId: "1:0", name: "Default" }],
    defaultModeId: "1:0",
    remote: false,
  },
}

const variables = {
  "VariableID:1": {
    id: "VariableID:1",
    name: "Color/Icon/Primary",
    key: "published-primary-key",
    variableCollectionId: "VariableCollectionId:1",
    resolvedType: "COLOR",
    valuesByMode: { "1:0": { r: 0, g: 0.2, b: 1, a: 1 } },
  },
  "VariableID:2": {
    id: "VariableID:2",
    name: "Color/Icon/Alias",
    variableCollectionId: "VariableCollectionId:1",
    resolvedType: "COLOR",
    valuesByMode: { "1:0": { type: "VARIABLE_ALIAS", id: "VariableID:1" } },
  },
  "VariableID:3": {
    id: "VariableID:3",
    name: "Foundations/radius-4",
    variableCollectionId: "VariableCollectionId:1",
    resolvedType: "FLOAT",
    valuesByMode: { "1:0": 4 },
  },
  "VariableID:4": {
    id: "VariableID:4",
    name: "Color/Icon/Veil",
    variableCollectionId: "VariableCollectionId:1",
    resolvedType: "COLOR",
    valuesByMode: { "1:0": { r: 0, g: 0, b: 0, a: 0.5 } },
  },
  // Text and boolean variables are not design tokens: the manifest has no
  // value form for them, so the read leaves them out.
  "VariableID:5": {
    id: "VariableID:5",
    name: "Copy/Label",
    variableCollectionId: "VariableCollectionId:1",
    resolvedType: "STRING",
    valuesByMode: { "1:0": "Continue" },
  },
  "VariableID:6": {
    id: "VariableID:6",
    name: "Foundations/flag",
    variableCollectionId: "VariableCollectionId:1",
    resolvedType: "BOOLEAN",
    valuesByMode: { "1:0": true },
  },
}

test("the local variable read is the pinned snapshot the token manifest is compared with", async () => {
  await withFigmaFetch(
    async (url, options) => {
      const request = new URL(url)
      assert.equal(request.pathname, "/v1/files/fixture-file/variables/local")
      assert.equal(options.method, "GET")
      assert.equal(options.headers["X-Figma-Token"], "fixture-token")
      return jsonResponse({
        status: 200,
        error: false,
        meta: { variableCollections: collections, variables },
      })
    },
    async () => {
      assert.deepEqual(await fetchLocalVariables("fixture-file", "fixture-token"), {
        fileKey: "fixture-file",
        variables: {
          "Color/Icon/Alias": "#0033ff",
          "Color/Icon/Primary": "#0033ff",
          "Color/Icon/Veil": "#00000080",
          "Foundations/radius-4": "4",
        },
        ids: {
          // An unpublished variable has no published key: it keeps the local
          // identity the manifest already records for it.
          "Color/Icon/Alias": "local:Color/Icon/Alias",
          "Color/Icon/Primary": { key: "published-primary-key", kind: "variable" },
          "Color/Icon/Veil": "local:Color/Icon/Veil",
          "Foundations/radius-4": "local:Foundations/radius-4",
        },
        // The collection names travel with the read: they are the provenance
        // the pinned manifest records.
        libraries: ["MUI Italia Next"],
        // Every variable is named, published or not, string or boolean: a paint
        // can be bound to a draft the manifest does not carry, and naming that
        // binding is what the parity advisory is for.
        variableNames: {
          "VariableID:1": "Color/Icon/Primary",
          "VariableID:2": "Color/Icon/Alias",
          "VariableID:3": "Foundations/radius-4",
          "VariableID:4": "Color/Icon/Veil",
          "VariableID:5": "Copy/Label",
          "VariableID:6": "Foundations/flag",
        },
      })
    },
  )
})

// The file publishes a text and an effect style, a grid style, and the effect
// style a foundation already carries.
const publishedStyles = [
  { key: "style-text-key", name: "Body/Body", style_type: "TEXT", node_id: "1:1" },
  { key: "style-effect-key", name: "Shadow 32", style_type: "EFFECT", node_id: "1:2" },
  { key: "style-grid-key", name: "Grid/Desktop", style_type: "GRID", node_id: "1:3" },
]

const styleNodes = {
  "1:1": {
    style: {
      fontFamily: "Titillio",
      fontStyle: "Semibold",
      fontWeight: 500,
      fontSize: 14,
      // Figma measures an intrinsic line height from the ratio, so the read has
      // to carry the unit back to the manifest.
      lineHeightPx: 16.80000114440918,
      lineHeightUnit: "INTRINSIC_%",
      letterSpacing: 0,
    },
  },
  "1:2": {
    effects: [
      {
        type: "DROP_SHADOW",
        visible: true,
        color: { r: 14 / 255, g: 15 / 255, b: 19 / 255, a: 0.1 },
        offset: { x: 0, y: 4 },
        radius: 32,
      },
    ],
  },
}

const bodyValue =
  'Font( family: "Titillio", style: Semibold, size: 14, weight: 500, lineHeight: 120%, letterSpacing: 0 )'
const shadowValue =
  "Effect( type: DROP_SHADOW, color: #0e0f131a, offset: (0, 4), radius: 32, spread: 0 )"

// What the manifest holds for the same two styles: the read's text becomes a
// typed value, and the ratio survives as a multiplier instead of the pixels
// Figma measured it from.
const bodyEntry = {
  family: "Titillio",
  style: "Semibold",
  size: 14,
  weight: 500,
  lineHeight: 1.2,
  lineHeightUnit: "multiplier",
  letterSpacing: 0,
}
const shadowEntry = [
  { type: "DROP_SHADOW", color: "#0e0f131a", offset: { x: 0, y: 4 }, radius: 32, spread: 0 },
]

// A manifest whose entries are text and effect styles: the key it pins is the
// style key, which is what makes a rename visible and a retirement a removal.
const styleManifest = {
  schemaVersion: 2,
  fileKey: "fixture",
  syncedAt: "2025-01-01",
  source: { method: "fixture" },
  variables: {
    "style-text-key": {
      id: "style-text-key",
      idKind: "style",
      name: "Body/Body",
      type: "TYPOGRAPHY",
      value: bodyEntry,
      cssName: "body-body",
      alias: "body-body",
    },
    "style-effect-key": {
      id: "style-effect-key",
      idKind: "style",
      name: "Shadow 32",
      type: "EFFECT",
      value: shadowEntry,
      cssName: "shadow-32",
      alias: "shadow-32",
    },
  },
  foundations: {},
  excluded: {},
}

function styleRead(entries) {
  return {
    fileKey: "fixture",
    variables: Object.fromEntries(entries.map((entry) => [entry.name, entry.value])),
    ids: Object.fromEntries(
      entries.map((entry) => [entry.name, { key: entry.key, kind: "style" }]),
    ),
  }
}

const pinnedStyles = [
  { key: "style-text-key", name: "Body/Body", value: bodyValue },
  { key: "style-effect-key", name: "Shadow 32", value: shadowValue },
]

function localRead(entries) {
  return {
    status: 200,
    error: false,
    meta: { variableCollections: collections, variables: entries },
  }
}

test("a text and an effect style arrive in the vocabulary the manifest pins", async () => {
  const seen = []
  await withFigmaFetch(
    figmaRoutes({
      variables: localRead(variables),
      styles: publishedStyles,
      nodes: styleNodes,
      seen,
    }),
    async () => {
      const live = await fetchLocalTokens("fixture-file", "fixture-token")
      assert.equal(live.variables["Body/Body"], bodyValue)
      assert.deepEqual(live.ids["Body/Body"], { key: "style-text-key", kind: "style" })
      assert.equal(live.variables["Shadow 32"], shadowValue)
      assert.deepEqual(live.ids["Shadow 32"], { key: "style-effect-key", kind: "style" })
      // A grid style is a layout, not a token: it is not read, so its node
      // document is never requested.
      assert.equal(live.variables["Grid/Desktop"], undefined)
      assert.deepEqual(seen.sort(), ["1:1", "1:2"])
      // The variables keep their own entries and their own keys.
      assert.equal(live.variables["Color/Icon/Primary"], "#0033ff")
      assert.deepEqual(live.ids["Color/Icon/Primary"], {
        key: "published-primary-key",
        kind: "variable",
      })
      assert.deepEqual(live.libraries, ["MUI Italia Next"])
    },
  )
})

test("a style whose node carries no value fails the read instead of dropping the token", async () => {
  await withFigmaFetch(
    figmaRoutes({
      variables: localRead({}),
      styles: [{ key: "style-text-key", name: "Body/Body", style_type: "TEXT", node_id: "1:9" }],
    }),
    async () => {
      await assert.rejects(
        () => fetchLocalTokens("fixture-file", "fixture-token"),
        /Body\/Body \(1:9\) carries no value/,
      )
    },
  )
})

test("an unchanged style set is no drift, which is the weekly run the styles used to open", () => {
  const drift = compareTokenDrift(styleManifest, styleRead(pinnedStyles))
  assert.deepEqual(drift, {
    added: [],
    changed: [],
    renamed: [],
    removed: [],
    unmapped: [],
    unreadable: [],
  })
})

test("a style that leaves the file is a removal", () => {
  const drift = compareTokenDrift(
    styleManifest,
    styleRead(pinnedStyles.filter((entry) => entry.key !== "style-effect-key")),
  )
  assert.deepEqual(drift.removed, [{ id: "style-effect-key", name: "Shadow 32" }])
  assert.deepEqual(drift.changed, [])
})

test("a style renamed in Figma keeps its key and reads as a rename", () => {
  const drift = compareTokenDrift(
    styleManifest,
    styleRead(
      pinnedStyles.map((entry) =>
        entry.key === "style-text-key" ? { ...entry, name: "Body/Regular" } : entry,
      ),
    ),
  )
  assert.deepEqual(drift.renamed, [{ id: "style-text-key", from: "Body/Body", to: "Body/Regular" }])
  assert.deepEqual(drift.removed, [])
})

test("a style whose radius changes is a change of the value the key pins", () => {
  const drift = compareTokenDrift(
    styleManifest,
    styleRead(
      pinnedStyles.map((entry) =>
        entry.key === "style-effect-key"
          ? { ...entry, value: shadowValue.replace("radius: 32", "radius: 24") }
          : entry,
      ),
    ),
  )
  assert.deepEqual(drift.changed, [
    {
      id: "style-effect-key",
      name: "Shadow 32",
      from: shadowEntry,
      to: [{ ...shadowEntry[0], radius: 24 }],
    },
  ])
  assert.deepEqual(drift.removed, [])
})

test("a style a foundation already carries is not an arrival the run pins again", () => {
  const live = styleRead([
    ...pinnedStyles,
    { key: "style-shadow-24-key", name: "Shadow 24", value: shadowValue.replace("32", "24") },
  ])
  // Without the foundation's reference the arrival is real drift.
  assert.deepEqual(
    compareTokenDrift(styleManifest, live).added.map((entry) => entry.name),
    ["Shadow 24"],
  )
  // With it, the foundation file owns the name and the drift leaves it alone.
  assert.deepEqual(compareTokenDrift(styleManifest, live, ["style-shadow-24-key"]), {
    added: [],
    changed: [],
    renamed: [],
    removed: [],
    unmapped: [],
    unreadable: [],
  })
})

// A committed manifest of four curated variables; the live read that follows
// adds one, changes one, renames one, drops one, and brings a namespace the
// curation does not know.
const committedManifest = {
  schemaVersion: 2,
  fileKey: "fixture",
  syncedAt: "2025-01-01",
  source: { method: "fixture" },
  variables: {
    "key-primary": {
      id: "key-primary",
      idKind: "variable",
      name: "Color/Icon/Primary",
      type: "COLOR",
      value: "#0033ff",
      cssName: "figma-color-icon-primary",
    },
    "key-changed": {
      id: "key-changed",
      idKind: "variable",
      name: "Color/Icon/Changed",
      type: "COLOR",
      value: "#0033ff",
      cssName: "figma-color-icon-changed",
    },
    "key-renamed": {
      id: "key-renamed",
      idKind: "variable",
      name: "Color/Icon/Old",
      type: "COLOR",
      value: "#111111",
      cssName: "figma-color-icon-old",
    },
    "key-removed": {
      id: "key-removed",
      idKind: "variable",
      name: "Color/Icon/Gone",
      type: "COLOR",
      value: "#ff0000",
      cssName: "figma-color-icon-gone",
    },
  },
  foundations: {},
  excluded: {},
}

const liveVariables = {
  fileKey: "fixture",
  variables: {
    "Color/Icon/Primary": "#0033ff",
    "Color/Icon/Changed": "#000000",
    "Color/Icon/NewName": "#111111",
    "Color/Icon/New": "#00ff00",
    "Legacy/Whatever": "#123456",
    "Color/Icon/Broken": "not a colour",
  },
  ids: {
    "Color/Icon/Primary": { key: "key-primary", kind: "variable" },
    "Color/Icon/Changed": { key: "key-changed", kind: "variable" },
    "Color/Icon/NewName": { key: "key-renamed", kind: "variable" },
    "Color/Icon/New": { key: "key-new", kind: "variable" },
    "Legacy/Whatever": "local:Legacy/Whatever",
    "Color/Icon/Broken": "local:Color/Icon/Broken",
  },
}

test("a live read is reported against the committed manifest variable by variable", () => {
  const drift = compareTokenDrift(committedManifest, liveVariables)
  assert.deepEqual(
    drift.added.map((entry) => [entry.id, entry.name]),
    [["key-new", "Color/Icon/New"]],
  )
  assert.deepEqual(drift.changed, [
    { id: "key-changed", name: "Color/Icon/Changed", from: "#0033ff", to: "#000000" },
  ])
  // The id survives the rename, so the entry is a rename and not a removal
  // followed by an addition.
  assert.deepEqual(drift.renamed, [
    { id: "key-renamed", from: "Color/Icon/Old", to: "Color/Icon/NewName" },
  ])
  assert.deepEqual(drift.removed, [{ id: "key-removed", name: "Color/Icon/Gone" }])
  assert.deepEqual(drift.unmapped, ["Legacy/Whatever"])
  assert.match(drift.unreadable.join("\n"), /^Color\/Icon\/Broken: /)
})

test("a live read that matches the manifest is no drift at all", () => {
  const same = {
    fileKey: "fixture",
    variables: Object.fromEntries(
      Object.values(committedManifest.variables).map((entry) => [entry.name, entry.value]),
    ),
    ids: Object.fromEntries(
      Object.values(committedManifest.variables).map((entry) => [
        entry.name,
        { key: entry.id, kind: "variable" },
      ]),
    ),
  }
  assert.deepEqual(compareTokenDrift(committedManifest, same), {
    added: [],
    changed: [],
    renamed: [],
    removed: [],
    unmapped: [],
    unreadable: [],
  })
  assert.deepEqual(formatTokenDrift(compareTokenDrift(committedManifest, same)), [
    "token drift: none — the variables match the committed manifest",
  ])
})

test("the token drift report names every vector and its before and after", () => {
  const lines = formatTokenDrift(compareTokenDrift(committedManifest, liveVariables)).join("\n")
  assert.match(lines, /token drift: 1 added, 1 changed, 1 renamed, 1 removed/)
  assert.match(lines, /added Color\/Icon\/New \(key-new\) = #00ff00/)
  assert.match(lines, /changed Color\/Icon\/Changed: #0033ff -> #000000/)
  assert.match(lines, /renamed Color\/Icon\/Old -> Color\/Icon\/NewName \(key-renamed\)/)
  assert.match(lines, /removed Color\/Icon\/Gone \(key-removed\)/)
  assert.match(lines, /unmapped: Legacy\/Whatever/)
  assert.match(lines, /unreadable: Color\/Icon\/Broken/)
})

import fs from "node:fs"
import path from "node:path"

import { fixtureTree, workspaceAt } from "../helpers/cli.mjs"
import { syncCatalogue } from "../../src/figma/catalogue/index.ts"

const TOKEN_DRIFT_PATH = "docs/figma-drift/token-drift.json"

const devicePolicy = {
  axes: [],
  any: ["Any", "Default"],
  devices: {
    mobile: {
      canonicalWidth: 320,
      defaultLayoutScope: "viewport",
      aliases: ["Mobile", "XS Mobile", "XSMobile"],
    },
  },
}

// A catalogue with no component and no drift of its own: whatever the run
// reports here comes from the variables.
function catalogueFixture() {
  const tree = fixtureTree(
    {
      "src/catalog/figma/inventory.json": JSON.stringify({
        fileKey: "fixture",
        syncedAt: "2025-01-01",
        components: [],
      }),
      "src/catalog/figma/registry.json": JSON.stringify({ bulkRules: [], entries: {} }),
      "src/catalog/figma/file.ts": 'export const FIGMA_FILE_KEY = "fixture"\n',
      "src/catalog/figma/evidence-exceptions.json": '{"storyEvidence":{}}',
      "src/catalog/figma/api-exceptions.json": '{"modulePatterns":{},"exports":{}}',
      "src/catalog/figma/device-policy.json": JSON.stringify(devicePolicy),
      "src/catalog/figma/page-surface.json": JSON.stringify({
        fileKey: "fixture",
        readAt: "2025-01-01",
        note: "Fixture census: no page is censused here.",
        pages: [],
      }),
      "src/components/icons/figma-inventory.ts":
        "export const figmaIconNames = [] as const\nexport const figmaPictogramNames = [] as const",
      "src/stories/Fixture.stories.tsx": "export default { title: 'Fixture' }",
      "src/pagopa-ui.ts": "",
      "live.json": JSON.stringify([]),
      "packages/tokens/package.json": '{ "name": "pagopa-ui-tokens" }\n',
      "packages/tokens/src/manifest.json": JSON.stringify(committedManifest),
    },
    "pagopa-token-drift-",
  )
  const workspace = workspaceAt(tree.root, {
    PAGOPA_UI_TOKENS_ROOT: "packages/tokens",
    PAGOPA_UI_STORIES_ROOT: "src/stories",
  })
  return { tree, workspace }
}

function localVariables(entries) {
  return {
    status: 200,
    error: false,
    meta: {
      variableCollections: {
        "VariableCollectionId:1": { defaultModeId: "1:0" },
      },
      variables: Object.fromEntries(
        entries.map(({ id, name, key, color }) => [
          id,
          {
            id,
            name,
            ...(key ? { key } : {}),
            variableCollectionId: "VariableCollectionId:1",
            resolvedType: "COLOR",
            valuesByMode: { "1:0": color },
          },
        ]),
      ),
    },
  }
}

const blue = { r: 0, g: 0.2, b: 1, a: 1 }
const green = { r: 0, g: 1, b: 0, a: 1 }
const black = { r: 0, g: 0, b: 0, a: 1 }
// 0x11: the committed value of the renamed variable.
const darkGrey = { r: 0x11 / 255, g: 0x11 / 255, b: 0x11 / 255, a: 1 }
const red = { r: 1, g: 0, b: 0, a: 1 }

test("a run that finds only variable drift still opens the review change", async () => {
  const { tree, workspace } = catalogueFixture()
  try {
    const report = await withFigmaFetch(
      figmaRoutes({
        variables: localVariables([
          { id: "VariableID:1", name: "Color/Icon/Primary", key: "key-primary", color: blue },
          { id: "VariableID:2", name: "Color/Icon/Changed", key: "key-changed", color: black },
          { id: "VariableID:3", name: "Color/Icon/NewName", key: "key-renamed", color: darkGrey },
          { id: "VariableID:4", name: "Color/Icon/New", key: "key-new", color: green },
        ]),
      }),
      () =>
        syncCatalogue(workspace, {
          input: "live.json",
          token: "fixture-token",
          tokens: true,
          prBody: "pr-body.md",
          tokenDrift: TOKEN_DRIFT_PATH,
        }),
    )
    assert.equal(report.exitCode, 0, report.err.join("\n"))
    assert.match(report.out.join("\n"), /token drift: 1 added, 1 changed, 1 renamed, 1 removed/)
    const body = fs.readFileSync(path.join(tree.root, "pr-body.md"), "utf8")
    assert.match(body, /## Token drift/)
    assert.match(body, /- changed: `Color\/Icon\/Changed` #0033ff → #000000/)
    const record = JSON.parse(fs.readFileSync(path.join(tree.root, TOKEN_DRIFT_PATH), "utf8"))
    assert.deepEqual(record.counts, {
      added: 1,
      changed: 1,
      renamed: 1,
      removed: 1,
      unmapped: 0,
      unreadable: 0,
    })
    assert.deepEqual(
      record.added.map((entry) => entry.name),
      ["Color/Icon/New"],
    )
  } finally {
    tree.dispose()
  }
})

test("a read that matches the manifest leaves no review change behind", async () => {
  const { tree, workspace } = catalogueFixture()
  try {
    fs.mkdirSync(path.join(tree.root, "docs/figma-drift"), { recursive: true })
    fs.writeFileSync(path.join(tree.root, TOKEN_DRIFT_PATH), '{"stale":true}\n')
    const report = await withFigmaFetch(
      figmaRoutes({
        variables: localVariables([
          { id: "VariableID:1", name: "Color/Icon/Primary", key: "key-primary", color: blue },
          { id: "VariableID:2", name: "Color/Icon/Changed", key: "key-changed", color: blue },
          { id: "VariableID:3", name: "Color/Icon/Old", key: "key-renamed", color: darkGrey },
          { id: "VariableID:4", name: "Color/Icon/Gone", key: "key-removed", color: red },
        ]),
      }),
      () =>
        syncCatalogue(workspace, {
          input: "live.json",
          token: "fixture-token",
          tokens: true,
          prBody: "pr-body.md",
          tokenDrift: TOKEN_DRIFT_PATH,
        }),
    )
    assert.equal(report.exitCode, 0, report.err.join("\n"))
    assert.match(report.out.join("\n"), /token drift: none/)
    assert.equal(fs.existsSync(path.join(tree.root, "pr-body.md")), false)
    assert.equal(fs.existsSync(path.join(tree.root, TOKEN_DRIFT_PATH)), false)
  } finally {
    tree.dispose()
  }
})

// The deduced layer: a value the file carries under a name of its own. The
// drift re-validates the citations and reports the values the file now
// publishes; it never writes either.
const SHADOW = {
  type: "EFFECT",
  value: [
    { type: "DROP_SHADOW", color: "#0e0f131a", offset: { x: 0, y: 4 }, radius: 16, spread: 0 },
  ],
  category: "shadow",
  origin: "figma-asset",
  source: { kind: "style", ref: "style-shadow-16-key" },
}
const SHADOW_TEXT =
  "Effect( type: DROP_SHADOW, color: #0e0f131a, offset: (0, 4), radius: 16, spread: 0 )"

const DEDUCED = {
  "spacing-12": {
    name: "Foundations/spacing-12",
    type: "FLOAT",
    value: 12,
    category: "spacing",
    origin: "local-extension",
    source: { kind: "variable", ref: "key-padding" },
  },
  "spacing-16": {
    name: "Foundations/spacing-16",
    type: "FLOAT",
    value: 16,
    category: "spacing",
    origin: "local-extension",
    source: { kind: "node", ref: "123:4852" },
  },
  // A style the file publishes under a name of its own: re-validated by value
  // like a variable, because the file can move the shadow under the foundation.
  "shadow-16": { name: "Shadow 16", ...SHADOW },
}

function foundationsWorkspace(entries = DEDUCED) {
  const tree = fixtureTree(
    {
      "packages/tokens/src/foundations.json": JSON.stringify({ schemaVersion: 1, entries }),
    },
    "pagopa-foundations-",
  )
  return { tree, workspace: workspaceAt(tree.root, { PAGOPA_UI_TOKENS_ROOT: "packages/tokens" }) }
}

function shadowLive(text = SHADOW_TEXT) {
  return {
    variables: { "Shadow 16": text },
    ids: { "Shadow 16": { key: "style-shadow-16-key", kind: "style" } },
  }
}

test("the deduced layer reports a citation the file has moved past", () => {
  const { tree, workspace } = foundationsWorkspace()
  try {
    const lines = foundationEvidence(workspace, {
      ...shadowLive(),
      variables: {
        ...shadowLive().variables,
        "space/field-padding-x": "16",
        "space/container-inset": "16",
      },
      ids: {
        ...shadowLive().ids,
        "space/field-padding-x": { key: "key-padding", kind: "variable" },
        "space/container-inset": { key: "key-gap", kind: "variable" },
      },
    })
    assert.deepEqual(lines, [
      "foundations: 2 derived entries cite a Figma variable or style, 1 stale",
      "  stale: Foundations/spacing-12 cites space/field-padding-x, which now carries 16",
      "  report only, the file now publishes 1 derived value: Foundations/spacing-16 16 = space/container-inset",
    ])
  } finally {
    tree.dispose()
  }
})

test("a citation the file retired, and a value the file now publishes", () => {
  const { tree, workspace } = foundationsWorkspace()
  try {
    const lines = foundationEvidence(workspace, {
      variables: { "space/container-padding": "16" },
      ids: { "space/container-padding": { key: "key-unrelated", kind: "variable" } },
    })
    assert.deepEqual(lines, [
      "foundations: 2 derived entries cite a Figma variable or style, 2 stale",
      "  stale: Foundations/spacing-12 cites key-padding, which is no longer published",
      "  stale: Shadow 16 cites style-shadow-16-key, which is no longer published",
      "  report only, the file now publishes 1 derived value: Foundations/spacing-16 16 = space/container-padding",
    ])
  } finally {
    tree.dispose()
  }
})

test("agreement is the report: no stale line and no candidate", () => {
  const { tree, workspace } = foundationsWorkspace()
  try {
    const lines = foundationEvidence(workspace, {
      ...shadowLive(),
      variables: { ...shadowLive().variables, Shadow: "12", "space/field-padding-x": "12" },
      ids: {
        ...shadowLive().ids,
        "space/field-padding-x": { key: "key-padding", kind: "variable" },
      },
    })
    assert.deepEqual(lines, [
      "foundations: 2 derived entries cite a Figma variable or style, all still agreeing",
    ])
  } finally {
    tree.dispose()
  }
})

test("a cited style is compared on its value, not on the text it is written in", () => {
  const { tree, workspace } = foundationsWorkspace({
    "shadow-16": { name: "Shadow 16", ...SHADOW },
  })
  try {
    const moved = foundationEvidence(
      workspace,
      shadowLive(SHADOW_TEXT.replace("radius: 16", "radius: 24")),
    )
    assert.deepEqual(moved, [
      "foundations: 1 derived entry cites a Figma variable or style, 1 stale",
      `  stale: Shadow 16 cites Shadow 16, which now carries ${SHADOW_TEXT.replace("radius: 16", "radius: 24")}`,
    ])
  } finally {
    tree.dispose()
  }
})

// The 2026-11-30 drift left five foundations the file publishes and the pin
// never carried. Covering them silenced the arrival; re-validating them keeps a
// breakpoint that moved under the foundation from going unread.
test("a foundation the file also publishes is re-validated like any other", () => {
  const { tree, workspace } = foundationsWorkspace({
    "breakpoint-sm": {
      name: "Foundations/breakpoint-sm",
      type: "FLOAT",
      value: 600,
      category: "breakpoint",
      origin: "figma-asset",
      source: { kind: "variable", ref: "key-device-sm", note: "Device/SM Tablet 600" },
    },
  })
  try {
    const lines = foundationEvidence(workspace, {
      variables: { "Device/SM Tablet 600": "640", Depth: "1" },
      ids: {
        "Device/SM Tablet 600": { key: "key-device-sm", kind: "variable" },
        Depth: { key: "key-depth", kind: "variable" },
      },
    })
    assert.deepEqual(lines, [
      "foundations: 1 derived entry cites a Figma variable or style, 1 stale",
      "  stale: Foundations/breakpoint-sm cites Device/SM Tablet 600, which now carries 640",
    ])
  } finally {
    tree.dispose()
  }
})

test("a name the curation drops is not a candidate to promote", () => {
  const { tree, workspace } = foundationsWorkspace({
    "depth-1": {
      name: "Foundations/depth-1",
      type: "FLOAT",
      value: 1,
      category: "z-index",
      origin: "local-extension",
      source: { kind: "node", ref: "123:4852" },
    },
  })
  try {
    const lines = foundationEvidence(workspace, {
      variables: { "Depth/0": "1" },
      ids: { "Depth/0": { key: "key-depth-0", kind: "variable" } },
    })
    assert.deepEqual(lines, ["foundations: no derived entry cites a Figma variable or style yet"])
  } finally {
    tree.dispose()
  }
})

test("a tokens package with no deduced layer reports nothing", () => {
  const tree = fixtureTree({ "packages/tokens/src/manifest.json": "{}\n" }, "pagopa-nofoundations-")
  try {
    const workspace = workspaceAt(tree.root, { PAGOPA_UI_TOKENS_ROOT: "packages/tokens" })
    assert.deepEqual(foundationEvidence(workspace, { variables: {}, ids: {} }), [])
  } finally {
    tree.dispose()
  }
})
