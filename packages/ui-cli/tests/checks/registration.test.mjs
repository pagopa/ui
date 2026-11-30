import assert from "node:assert/strict"
import { test } from "node:test"

import { checkRegistration } from "../../src/checks/registration.ts"
import { fixtureTree, workspaceAt } from "../helpers/cli.mjs"

// The parity contract between the barrel and the lists a person edits by hand.
// A fixture publishes two components and registers both; every case below
// desynchronises one list, so a problem names the file it came from.
const SURFACE = `export function Button(): null {
  return null
}

export const UIProvider = null
`

const API_EXCEPTIONS = {
  modulePatterns: {},
  exports: { Button: "drawn elsewhere" },
}

const CONFORMANCE = {
  types: ["Button"],
  components: {
    Button: { type: "Button" },
    UIProvider: { type: null, reason: "renders no UI" },
  },
}

const consumerDx = (component) => ({
  schemaVersion: 1,
  exceptions: [{ component, rule: "ref", reason: "no single element type" }],
})

const dataSlots = (component) => ({
  schemaVersion: 1,
  exceptions: [{ component, rule: "slot-name", reason: "two roots by design" }],
})

const tree = (files = {}) => ({
  "src/pagopa-ui.ts": SURFACE,
  "src/catalog/figma/api-exceptions.json": API_EXCEPTIONS,
  "apps/storybook/src/a11y/conformance.json": CONFORMANCE,
  "src/consumer-dx-exceptions.json": consumerDx("Button"),
  "src/data-slot-exceptions.json": dataSlots("UIProvider"),
  ...files,
})

function check(files) {
  const fixture = fixtureTree(files, "registration-")
  try {
    return checkRegistration(workspaceAt(fixture.root))
  } finally {
    fixture.dispose()
  }
}

test("lists that name published exports pass", () => {
  const result = check(tree())
  assert.deepEqual(result.problems, [])
  assert.equal(result.summary, "2 public exports, 5 registered names")
})

test("an exception the barrel no longer publishes fails", () => {
  const result = check(tree({ "src/consumer-dx-exceptions.json": consumerDx("Dialog") }))
  assert.deepEqual(result.problems, [
    'src/consumer-dx-exceptions.json: "Dialog" is not published by src/pagopa-ui.ts',
  ])
})

test("a conformance entry the barrel no longer publishes fails", () => {
  const result = check(
    tree({
      "apps/storybook/src/a11y/conformance.json": {
        ...CONFORMANCE,
        components: { ...CONFORMANCE.components, Dialog: { type: "Dialog" } },
      },
    }),
  )
  assert.deepEqual(result.problems, [
    'apps/storybook/src/a11y/conformance.json: "Dialog" is not published by src/pagopa-ui.ts',
  ])
})

test("every diverging list is reported, once per name", () => {
  const result = check(
    tree({
      "src/catalog/figma/api-exceptions.json": { modulePatterns: {}, exports: { Dialog: "x" } },
      "src/data-slot-exceptions.json": dataSlots("Sheet"),
    }),
  )
  assert.deepEqual(result.problems, [
    'src/catalog/figma/api-exceptions.json: "Dialog" is not published by src/pagopa-ui.ts',
    'src/data-slot-exceptions.json: "Sheet" is not published by src/pagopa-ui.ts',
  ])
})

test("a missing list is a problem, not a silent pass", () => {
  const files = tree()
  delete files["src/data-slot-exceptions.json"]
  const result = check(files)
  assert.deepEqual(result.problems, ["src/data-slot-exceptions.json: missing"])
})
