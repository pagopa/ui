import assert from "node:assert/strict"
import { test } from "node:test"

import { noteLengthFindings } from "../../src/figma/catalogue/validation.ts"
import {
  NOTE_LENGTH_CEILING,
  NOTE_LENGTH_LIMIT,
  RegistrySchema,
} from "../../src/schemas/catalogue.ts"

// The fixtures hold the notes only: the registry schema owns the shape, so the
// report is tested against a registry a person could commit.
function registry(notes) {
  return RegistrySchema.parse({
    entries: Object.fromEntries(
      notes.map((note, index) => [`1:${index + 1}`, { status: "pending", note }]),
    ),
  })
}

const short = "one residue: the source insets 28px"
const long = "x".repeat(NOTE_LENGTH_LIMIT + 1)
const atCeiling = Array.from({ length: NOTE_LENGTH_CEILING }, () => long)

test("a registry within the limit has nothing to refuse, and says the ceiling can drop", () => {
  const { errors, warnings } = noteLengthFindings(registry([short]))
  assert.deepEqual(errors, [])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /no registry note exceeds 600 characters; lower NOTE_LENGTH_CEILING/)
})

// The limit is a writer guard and the ceiling is a file guard: the notes already
// past the limit are counted on the report, and a count over the ceiling stops
// the branch.
test("the notes at the ceiling are reported once with their count, and held", () => {
  const { errors, warnings } = noteLengthFindings(registry([short, ...atCeiling]))
  assert.deepEqual(errors, [])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], new RegExp(`${NOTE_LENGTH_CEILING} of \\d+ registry notes exceed 600`))
  assert.match(warnings[0], /pnpm ui-cli record/)
  assert.doesNotMatch(warnings[0], /lower NOTE_LENGTH_CEILING/)
})

test("one note past the ceiling is an error naming the gate", () => {
  const { errors } = noteLengthFindings(registry([...atCeiling, long]))
  assert.equal(errors.length, 1)
  assert.match(
    errors[0],
    new RegExp(`${NOTE_LENGTH_CEILING + 1} of \\d+ registry notes exceed 600`),
  )
  assert.match(errors[0], /the ceiling is \d+/)
  assert.match(errors[0], /pnpm nx run pagopa-ui:check:catalogue/)
})

test("fewer long notes than the ceiling ask for the ceiling to be lowered", () => {
  const { errors, warnings } = noteLengthFindings(registry([short, long, long]))
  assert.deepEqual(errors, [])
  assert.match(warnings[0], /2 of 3 registry notes exceed 600 characters/)
  assert.match(
    warnings[0],
    new RegExp(`lower NOTE_LENGTH_CEILING from ${NOTE_LENGTH_CEILING} to 2`),
  )
})

test("a note of exactly the limit is not over it", () => {
  const { warnings } = noteLengthFindings(registry(["y".repeat(NOTE_LENGTH_LIMIT)]))
  assert.match(warnings[0], /^no registry note exceeds/)
})

test("a rule note counts like an entry note", () => {
  const withRule = RegistrySchema.parse({
    entries: { "1:1": { status: "pending", note: short } },
    bulkRules: [{ pageId: "1:0", note: long }],
  })
  const { warnings } = noteLengthFindings(withRule)
  assert.match(warnings[0], /1 of 2 registry notes exceed 600 characters/)
})
