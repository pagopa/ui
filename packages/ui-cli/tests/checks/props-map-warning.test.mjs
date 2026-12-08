import assert from "node:assert/strict"
import { test } from "node:test"

import { propsMapWarnings } from "../../src/figma/catalogue/validation.ts"
import { RegistrySchema } from "../../src/schemas/catalogue.ts"

const policy = {
  axes: ["Device"],
  any: ["any"],
  devices: {
    desktop: { aliases: ["Desktop"], canonicalWidth: 1024, defaultLayoutScope: "viewport" },
    mobile: { aliases: ["Mobile"], canonicalWidth: 390, defaultLayoutScope: "viewport" },
  },
}

function variant(options) {
  return { type: "VARIANT", defaultValue: options[0], variantOptions: options }
}

function set(nodeId, properties) {
  return {
    nodeId,
    name: `Set ${nodeId}`,
    type: "COMPONENT_SET",
    pageId: "1:0",
    pageName: "Components",
    properties,
  }
}

function registryOf(entries) {
  return RegistrySchema.parse({
    entries: Object.fromEntries(
      Object.entries(entries).map(([nodeId, target]) => [
        nodeId,
        {
          status: "implemented",
          target: { module: "src/a.tsx", export: "A", ...(target && { props: target }) },
        },
      ]),
    ),
  })
}

const nodes = [
  set("1:1", { Size: variant(["Small", "Large"]) }),
  set("1:2", { Size: variant(["Small", "Large"]) }),
  set("1:3", { Size: variant(["Small", "Large"]) }),
  set("1:4", { Device: variant(["Desktop", "Mobile"]) }),
  set("1:5", { Size: variant(["Only"]) }),
]

test("a set with a variant axis and no prop map is counted, the others are not", () => {
  const registry = registryOf({
    "1:1": { Size: { prop: "size" } },
    "1:2": undefined,
    "1:3": {},
    "1:4": undefined,
    "1:5": undefined,
  })
  const warnings = propsMapWarnings(nodes, registry, policy)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /^1 of 3 implemented sets with a variant axis record no prop map/)
  assert.match(warnings[0], /first: 1:2\)/)
  assert.match(warnings[0], /--props '\{\}'/)
})

test("a registry whose axes are all mapped has nothing to report", () => {
  const registry = registryOf({
    "1:1": {},
    "1:2": {},
    "1:3": {},
    "1:4": undefined,
    "1:5": undefined,
  })
  assert.deepEqual(propsMapWarnings(nodes, registry, policy), [])
})
