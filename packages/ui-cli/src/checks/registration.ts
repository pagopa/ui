// `ui-cli check registration`: the lists a person edits by hand name public
// components, and the barrel is the source of truth for what is public. A
// rename, a removal or a flattening that misses one of them fails here, before
// it reaches a consumer as a map entry or a conformance claim nothing publishes.
// Each file keeps its own schema and its own rule gate; this one only asks
// whether the names recorded in it still exist. The Figma registry is not one of
// these lists: a target names the module that declares it, and the catalogue
// gate resolves that pair there, so a registry entry never claims a barrel name
// the barrel does not publish.
import fs from "node:fs"
import { z } from "zod"

import type { Workspace } from "../adapters/workspace.ts"
import { readJson } from "../lib/json.ts"
import { createSourceModules } from "../lib/source-modules.ts"
import { ApiExceptionsSchema } from "../schemas/catalogue.ts"
import { ConsumerDxExceptionsSchema, DataSlotExceptionsSchema } from "../schemas/checks.ts"
import { JsonRecordSchema } from "../schemas/common.ts"
import { report, type CheckReport } from "./report.ts"

const ENTRY = "src/pagopa-ui.ts"

// The accessibility map carries a `types` table the a11y gate reads; the names
// this gate needs are the components it keys.
const ConformanceSchema = z.strictObject({
  types: z.array(z.string()),
  components: JsonRecordSchema,
})

interface RegisteredList {
  readonly file: string
  readonly names: (absolute: string) => string[]
}

// Each list reads its own file through its own schema, so the name extractor is
// typed by that schema instead of widening to a shared record.
const list = (file: string, names: (absolute: string) => string[]): RegisteredList => ({
  file,
  names,
})

const LISTS: readonly RegisteredList[] = [
  list("src/catalog/figma/api-exceptions.json", (absolute) =>
    Object.keys(readJson(absolute, ApiExceptionsSchema).exports),
  ),
  list("apps/storybook/src/a11y/conformance.json", (absolute) =>
    Object.keys(readJson(absolute, ConformanceSchema).components),
  ),
  list("src/consumer-dx-exceptions.json", (absolute) =>
    readJson(absolute, ConsumerDxExceptionsSchema).exceptions.map((entry) => entry.component),
  ),
  list("src/data-slot-exceptions.json", (absolute) =>
    readJson(absolute, DataSlotExceptionsSchema).exceptions.map((entry) => entry.component),
  ),
]

export function checkRegistration(workspace: Workspace): CheckReport {
  const published = new Set(createSourceModules(workspace).runtimeExports(ENTRY).keys())
  const problems: string[] = []
  let recorded = 0
  for (const { file, names } of LISTS) {
    const absolute = workspace.path(file)
    if (!fs.existsSync(absolute)) {
      problems.push(`${file}: missing`)
      continue
    }
    for (const name of names(absolute)) {
      recorded += 1
      if (!published.has(name)) problems.push(`${file}: "${name}" is not published by ${ENTRY}`)
    }
  }
  return report(
    "registration parity",
    `${published.size} public exports, ${recorded} registered names`,
    problems,
  )
}
