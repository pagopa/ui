import assert from "node:assert/strict"
import { test } from "node:test"

import { exportTarget } from "../../src/lib/export-map.ts"

// The bundled packages (`pagopa-ui-artwork`, `pagopa-ui-tokens`) are not
// dependencies of the published artifact: a declaration that names one of their
// subpaths resolves through their own export map, so the matching has to hold
// for every shape a map can take.

test("a literal key resolves to its own target", () => {
  assert.equal(
    exportTarget(
      { ".": "./dist/index.js", "./pictograms": { types: "./dist/pictograms.d.ts" } },
      "pictograms",
    ),
    "./dist/pictograms.d.ts",
  )
})

test("a prefix and suffix wildcard substitutes the matched segment", () => {
  assert.equal(
    exportTarget({ "./pictograms/*": "./dist/pictograms/*.d.ts" }, "pictograms/message"),
    "./dist/pictograms/message.d.ts",
  )
})

test("a trailing wildcard keeps the whole remainder", () => {
  // `-suffix.length` is `-0` for a trailing wildcard, which slices to nothing:
  // the regression this case pins.
  assert.equal(exportTarget({ "./*": "./dist/*" }, "icons/arrow"), "./dist/icons/arrow")
})

test("a string target and a types object resolve the same file", () => {
  const target = "./dist/tokens.css.d.ts"
  assert.equal(exportTarget({ "./tokens.css": target }, "tokens.css"), target)
  assert.equal(exportTarget({ "./tokens.css": { types: target } }, "tokens.css"), target)
})

test("an unmatched subpath or a target without types resolves to nothing", () => {
  assert.equal(
    exportTarget({ "./pictograms/*": "./dist/pictograms/*.d.ts" }, "icons/arrow"),
    undefined,
  )
  assert.equal(exportTarget({ "./pictograms/*": {} }, "pictograms/message"), undefined)
  assert.equal(exportTarget(undefined, "pictograms/message"), undefined)
})
