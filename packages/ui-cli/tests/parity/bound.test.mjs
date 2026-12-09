import assert from "node:assert/strict"
import { test } from "node:test"

import { namingFor, variableNames } from "../../src/parity/bound.ts"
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
  assert.equal(variables.names.get("VariableID:61:3105"), "Color/Icon/Action")
  assert.equal(variables.names.get("VariableID:9:9"), undefined)
})

// A clone with no snapshot keeps comparing values; the missing map is a token
// concern, not a reason to fail a parity run, and not worth a line either.
test("a clone without a token snapshot names no binding and says nothing", () => {
  const fixture = fixtureTree({ "README.md": "# empty\n" })
  const naming = namingFor(workspaceAt(fixture.root))
  assert.equal(naming.variableName, undefined)
  assert.equal(naming.problem, undefined)
})

test("a snapshot that does not parse names no binding and reports why", () => {
  const fixture = fixtureTree({ ".figma/tokens.json": "{ not json" })
  const naming = namingFor(workspaceAt(fixture.root))
  assert.equal(naming.variableName, undefined)
  assert.match(naming.problem ?? "", /bound variables: .*tokens\.json does not parse$/)
})

// A snapshot written before the field existed names nothing, and is still a
// snapshot: the spec falls back to values alone, without a line about it.
test("a snapshot without the field is a snapshot without bindings", () => {
  const fixture = fixtureTree({
    ".figma/tokens.json": { fileKey: "pinned", variables: {} },
  })
  const workspace = workspaceAt(fixture.root)
  assert.equal(variableNames(workspace).names.size, 0)
  const naming = namingFor(workspace)
  assert.equal(naming.problem, undefined)
  assert.equal(naming.variableName?.("VariableID:61:3105"), undefined)
})
