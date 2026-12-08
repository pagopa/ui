import assert from "node:assert/strict"
import { test } from "node:test"

import { boundName, variableNames } from "../../src/parity/bound.ts"
import { fixtureTree, workspaceAt } from "../helpers/cli.mjs"

const SNAPSHOT = {
  fileKey: "pinned",
  variables: {},
  variableNames: {
    "VariableID:61:3105": "Color/Icon/Action",
    "VariableID:60:3367": "Color/Surface/Surface subtle",
  },
}

test("the token snapshot names the ids a paint carries", () => {
  const fixture = fixtureTree({ ".figma/tokens.json": SNAPSHOT })
  const variables = variableNames(workspaceAt(fixture.root))
  assert.equal(variables.names.size, 2)
  assert.match(variables.file, /\.figma\/tokens\.json$/)
  assert.equal(boundName(variables, "VariableID:61:3105"), "Color/Icon/Action")
  assert.equal(boundName(variables, "VariableID:9:9"), undefined)
  assert.equal(boundName(variables, undefined), undefined)
})

// A clone with no snapshot keeps comparing values; the missing map is a token
// concern, not a reason to fail a parity run.
test("a clone without a token snapshot names no binding", () => {
  const fixture = fixtureTree({ "README.md": "# empty\n" })
  const variables = variableNames(workspaceAt(fixture.root))
  assert.equal(variables.file, undefined)
  assert.equal(variables.names.size, 0)
  assert.equal(boundName(variables, "VariableID:61:3105"), undefined)
})

test("a snapshot that does not parse names no binding instead of throwing", () => {
  const fixture = fixtureTree({ ".figma/tokens.json": "{ not json" })
  const variables = variableNames(workspaceAt(fixture.root))
  assert.equal(variables.names.size, 0)
})

// A snapshot written before the field existed is still a valid snapshot.
test("a snapshot without the field is a snapshot without bindings", () => {
  const fixture = fixtureTree({
    ".figma/tokens.json": { fileKey: "pinned", variables: {} },
  })
  const variables = variableNames(workspaceAt(fixture.root))
  assert.equal(variables.names.size, 0)
  assert.match(variables.file, /\.figma\/tokens\.json$/)
})
