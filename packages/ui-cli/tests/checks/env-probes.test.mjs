import assert from "node:assert/strict"
import { test } from "node:test"

import { checkEnvironmentProbes } from "../../src/checks/env-probes.ts"
import { fixtureTree, runCli, workspaceAt } from "../helpers/cli.mjs"

// The one module allowed to read the environment: the guarded helper the rest
// of the shipped source calls.
const GUARD = `// The one environment probe of the shipped source.
declare const process: { env?: { NODE_ENV?: string } } | undefined

function isDevelopment() {
  const env = typeof process === "undefined" ? undefined : process.env
  const nodeEnv = env ? env.NODE_ENV : undefined
  if (nodeEnv !== undefined) return nodeEnv !== "production"
  try {
    return import.meta.env?.DEV === true
  } catch {
    return false
  }
}

export { isDevelopment }
`

const BARE_PROCESS = `function warn(message: string) {
  if (process.env.NODE_ENV !== "production") console.warn(message)
}

export { warn }
`

const BARE_VITE = `function warn(message: string) {
  if (import.meta.env.DEV) console.warn(message)
}

export { warn }
`

const QUOTED = `// A comment that explains why the guard exists: process.env.NODE_ENV is the
// form a bundler replaces, and import.meta.env is the Vite spelling of it.
const note = "development only"

export { note }
`

const GUARDED = `import { isDevelopment } from "@/lib/is-development"

export function warn(message: string) {
  if (isDevelopment()) console.warn(message)
}
`

function check(files) {
  const tree = fixtureTree(files)
  try {
    return checkEnvironmentProbes(workspaceAt(tree.root))
  } finally {
    tree.dispose()
  }
}

test("a bare process.env in shipped source is a problem and names its file and line", () => {
  const result = check({
    "src/lib/is-development.ts": GUARD,
    "src/components/icons/icon.tsx": BARE_PROCESS,
  })
  assert.deepEqual(result.problems, [
    'src/components/icons/icon.tsx:2: bare "process.env" in shipped source (read it through isDevelopment() in src/lib/is-development.ts)',
  ])
})

test("a bare import.meta.env is the same problem in its Vite spelling", () => {
  const result = check({
    "src/lib/is-development.ts": GUARD,
    "src/components/icons/icon.tsx": BARE_VITE,
  })
  assert.deepEqual(result.problems, [
    'src/components/icons/icon.tsx:2: bare "import.meta.env" in shipped source (read it through isDevelopment() in src/lib/is-development.ts)',
  ])
})

test("the guarded helper and a probe quoted in a comment are not problems", () => {
  const result = check({
    "src/lib/is-development.ts": GUARD,
    "src/components/icons/icon.tsx": GUARDED,
    "src/lib/note.ts": QUOTED,
  })
  assert.deepEqual(result.problems, [])
})

// The parser reports UTF-16 code-unit offsets. A file may hold an astral
// character before the comment that quotes the probes, and blanking by code
// point then lands short of the range: the leading text of the comment survives
// into the scan and a quoted probe is reported as a bare one.
const ASTRAL_QUOTED = `const marks = "🎯🎯🎯🎯🎯🎯🎯🎯🎯🎯🎯🎯🎯🎯"

// process.env is the probe the guard wraps; import.meta.env the Vite spelling.
export function warn(message: string) {
  if (process.env.NODE_ENV !== "production") console.warn(message)
}
`

test("an astral character before a quoted probe does not shift the comment range", () => {
  const result = check({
    "src/lib/is-development.ts": GUARD,
    "src/components/icons/icon.tsx": ASTRAL_QUOTED,
  })
  assert.deepEqual(result.problems, [
    'src/components/icons/icon.tsx:5: bare "process.env" in shipped source (read it through isDevelopment() in src/lib/is-development.ts)',
  ])
})

test("a test or a story may read the environment: neither ships", () => {
  const result = check({
    "src/lib/is-development.ts": GUARD,
    "src/lib/probe.unit.test.ts": BARE_PROCESS,
    "src/components/icons/icon.stories.tsx": BARE_VITE,
  })
  assert.deepEqual(result.problems, [])
})

test("the check is a gate: the CLI fails on a bare probe and passes without one", async () => {
  const tree = fixtureTree({
    "src/lib/is-development.ts": GUARD,
    "src/components/icons/icon.tsx": BARE_VITE,
  })
  try {
    const failing = await runCli(["check", "env-probes"], { root: tree.root })
    assert.equal(failing.status, 1)
    assert.match(failing.stderr, /environment probes: 1 problem\(s\)/)
    assert.match(failing.stderr, /bare "import\.meta\.env"/)

    tree.write({ "src/components/icons/icon.tsx": GUARDED })
    const passing = await runCli(["check", "env-probes"], { root: tree.root })
    assert.equal(passing.status, 0)
    assert.match(passing.stdout, /^environment probes: OK — /m)
  } finally {
    tree.dispose()
  }
})
