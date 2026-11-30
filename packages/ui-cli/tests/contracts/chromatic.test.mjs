// The visual diff moved to Chromatic (ADR-0018): the workflow that runs it is
// opt-in through one secret, it compares what the event deserves and it reports
// rather than gates. These are the wiring properties a laptop cannot prove —
// that a missing token is green, that nothing spends the token before the probe
// read it, that the release pass covers the whole catalogue, and that the
// Playwright harness the decision retires is really gone.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { load } from "js-yaml"

const repository = fileURLToPath(new URL("../../../../", import.meta.url))
const read = (file) => fs.readFileSync(path.join(repository, file), "utf8")
const exists = (file) => fs.existsSync(path.join(repository, file))

const workflow = load(read(".github/workflows/chromatic.yml"))
const job = workflow.jobs.chromatic
const names = job.steps.map((candidate) => candidate.name)
const step = (name) => {
  const found = job.steps.find((candidate) => candidate.name === name)
  assert.ok(found, `no step named ${name}`)
  return found
}
const PROBE = "Check the project token"
const REPORT = "Report the Chromatic errors"
const UPLOAD = "Upload the Chromatic report"
// The steps that spend the token. The two report steps read the file the CLI
// wrote and never reach Chromatic, so they carry their own conditions below.
const gated = job.steps.filter((candidate) => ![PROBE, REPORT, UPLOAD].includes(candidate.name))

test("a missing token leaves the run green and says so", () => {
  const probe = step(PROBE)
  assert.match(probe.run, /CHROMATIC_PROJECT_TOKEN/)
  assert.match(probe.run, /present=false/)
  assert.match(probe.run, /::notice::/)
  // The token reaches the probe through the environment, never as an argument.
  assert.equal(probe.env.CHROMATIC_PROJECT_TOKEN, "${{ secrets.CHROMATIC_PROJECT_TOKEN }}")
  assert.doesNotMatch(probe.run, /--project-token/)
})

test("the probe runs first, and every step that spends the token waits for it", () => {
  assert.equal(names[0], PROBE, `the probe is not the first step: ${names.join(", ")}`)
  for (const candidate of gated) {
    // The timing upload still runs when the build failed; everything else is
    // plain conditional.
    assert.match(
      candidate.if,
      /^(always\(\) && )?steps\.token\.outputs\.present == 'true'$/,
      `${candidate.name} does not wait for the probe`,
    )
  }
  // The token is only ever handed to the CLI, and only from the environment:
  // an argument is a token in the process list and in the run log.
  const ui = step("Chromatic")
  assert.equal(ui.env.CHROMATIC_PROJECT_TOKEN, "${{ secrets.CHROMATIC_PROJECT_TOKEN }}")
  assert.doesNotMatch(ui.run, /--project-token/)
})

test("a failed build says why, and the report outlives the run", () => {
  const report = step(REPORT)
  // Only a red build reads the report, and only when the build was one the
  // token would have paid for: without the token there are no errors to read.
  assert.equal(report.if, "failure() && steps.token.outputs.present == 'true'")
  // The CLI prints the report's name, not its directory, so the step searches
  // the workspace instead of guessing the path the earlier attempts guessed at.
  assert.match(report.run, /find "\$GITHUB_WORKSPACE"/)
  assert.match(report.run, /-name 'chromatic-diagnostics\.json'/)
  assert.match(report.run, /-name node_modules -o -name \.git/)
  assert.match(report.run, /path=\$report.*>> "\$GITHUB_OUTPUT"/)
  assert.match(report.run, /cat "\$report"/)
  // A report the CLI did not write is a warning: the failure above it is
  // already the one that has to be read.
  assert.match(report.run, /::warning::/)
  assert.match(report.run, /exit 0/)

  const upload = step(UPLOAD)
  // `always()` because the report step only runs on a failed build, and the
  // artifact is what a later run is compared against.
  assert.equal(upload.if, "always() && steps.report.outputs.path != ''")
  assert.equal(upload.with.path, "${{ steps.report.outputs.path }}")
  assert.match(upload.with.name, /chromatic-report-/)
  // The report holds rendered output: it expires with the rest of the evidence.
  assert.equal(upload.with["retention-days"], 7)
  assert.ok(names.indexOf(REPORT) < names.indexOf(UPLOAD))
})

// The pull request is no longer the cadence: every pass that runs compares the
// whole catalogue, so the run carries no scope flag and nothing TurboSnap needs.
test("every pass compares the whole catalogue", () => {
  assert.equal(
    job.steps.some((candidate) => candidate.name === "Resolve the scope"),
    false,
    "a scope step survived the weekly cadence",
  )

  const ui = step("Chromatic")
  assert.match(ui.run, /chromatic -- --ci /)
  assert.doesNotMatch(ui.run, /--only-changed/, "the changed scope is retired")
  assert.doesNotMatch(ui.run, /flags\[@\]/, "a flag array survived the scope")
  // The build precedes the upload: Chromatic uploads, it does not build.
  assert.ok(names.indexOf("Build the Storybook") < names.indexOf("Chromatic"))
  // TurboSnap is what read the stats file, and it is not wired.
  const build = JSON.parse(read("apps/storybook/package.json")).scripts.build
  assert.match(build, /^storybook build\b/)
  assert.doesNotMatch(build, /--stats-json\b/, "the build still emits stats nothing reads")
})

test("the comparison reports, it does not gate", () => {
  // `exit-zero-on-changes` is pinned in the config the CLI reads, not passed by
  // the workflow, so a local run behaves like the CI one.
  const config = JSON.parse(read("apps/storybook/chromatic.config.json"))
  assert.equal(config.exitZeroOnChanges, true)
  assert.equal(config.storybookBuildDir, "dist")
  assert.equal(config.storybookBaseDir, "apps/storybook")
  const ui = step("Chromatic")
  assert.doesNotMatch(ui.run, /--exit-zero-on-changes/, "the flag is duplicated into the run")
  assert.doesNotMatch(ui.run, /--auto-accept-changes/)
})

test("the cadence is weekly, the release pull request and the manual run", () => {
  // `on` is a YAML 1.1 boolean: js-yaml may parse it under the boolean key.
  const on = workflow.on ?? workflow[true]
  assert.deepEqual(on.pull_request.types, ["opened", "synchronize", "reopened", "ready_for_review"])
  // Mondays, not every night: a capture surfaces within a week.
  assert.equal(on.schedule?.[0]?.cron, "0 4 * * 1")
  assert.ok("workflow_dispatch" in on)
  assert.equal(on.push, undefined, "a merge to main re-compares what the pull request did")
  // The trigger stays for the version pull request, and the condition is what
  // keeps an ordinary one out.
  assert.match(job.if, /startsWith\(github\.head_ref, 'nx-release\/'\)/)
})

test("no fork, no draft and no review branch reaches the token", () => {
  assert.match(job.if, /github\.event\.pull_request\.draft == false/)
  assert.match(job.if, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/)
  assert.match(job.if, /github\.head_ref != 'feedback\/previews'/)
  // Nothing computes a diff from the history any more, and the CLI still needs
  // it: it walks the branch history for the build it compares against and a
  // one-commit checkout is a hard failure in CI. The credentials still never
  // persist.
  assert.equal(step("Checkout").with["fetch-depth"], 0)
  assert.equal(step("Checkout").with["persist-credentials"], false)
})

test("the Storybook declares the widths Chromatic renders", () => {
  // One capture per story by default, and the widths are ADR-0004's
  // breakpoints rather than Chromatic's default set: a component that never
  // switches its own layout is the same pixels at every width (pagopa/ui#210).
  const widths = read("apps/storybook/.storybook/viewports.ts")
  assert.match(widths, /export const REFERENCE_VIEWPORTS = \[1200\]/)
  assert.match(widths, /export const RESPONSIVE_VIEWPORTS = \[320, 600, 1200\]/)
  assert.match(
    read("apps/storybook/.storybook/preview.tsx"),
    /viewports: REFERENCE_VIEWPORTS/,
    "the default is the single reference width",
  )

  // The components that do switch their own layout ask for every width back.
  const responsive = fs
    .readdirSync(path.join(repository, "apps/storybook/src"))
    .filter((file) => file.endsWith(".stories.tsx"))
    .filter((file) =>
      /chromatic: \{ viewports: RESPONSIVE_VIEWPORTS \}/.test(read(`apps/storybook/src/${file}`)),
    )
  assert.ok(
    responsive.length >= 20,
    `only ${responsive.length} story files keep the responsive widths`,
  )

  // A fixture that pins its own width captures only that width: the other two
  // are the same composition cropped, and a capture is what the plan bills.
  const pinned = read("apps/storybook/src/SideNav.stories.tsx")
  assert.match(
    pinned,
    /chromatic: \{ viewports: \[1200\] \}/,
    "the 1440 fixture captures three widths",
  )
  assert.match(
    pinned,
    /chromatic: \{ viewports: \[320\] \}/,
    "the 320 fixture captures three widths",
  )
})

test("the catalogues that change with everything else are exempted by parameter", () => {
  for (const file of [
    "apps/storybook/src/Foundations.stories.tsx",
    "apps/storybook/src/FigmaInventory.stories.tsx",
  ]) {
    assert.match(
      read(file),
      /chromatic: \{ disableSnapshot: true \}/,
      `${file} is still snapshotted`,
    )
  }
  // The tag the retired runner read is gone: leaving it would read as if a
  // story were exempted from something.
  const root = path.join(repository, "apps/storybook/src")
  for (const file of fs.readdirSync(root)) {
    if (!/\.stories\.tsx?$/.test(file)) continue
    assert.doesNotMatch(read(path.join("apps/storybook/src", file)), /no-visual/, file)
  }
})

test("the Playwright harness the decision retires is gone", () => {
  assert.equal(exists(".github/workflows/visual.yml"), false)
  assert.equal(exists("apps/storybook/visual"), false)
  for (const retired of [
    "packages/ui-cli/src/testing/visual.ts",
    "packages/ui-cli/src/testing/visual-baselines.ts",
    "packages/ui-cli/src/testing/visual-cases.ts",
    "packages/ui-cli/tests/testing/visual-scope.test.mjs",
    "packages/ui-cli/tests/testing/visual-baselines.test.mjs",
    "packages/ui-cli/tests/workflows/visual-baselines.test.mjs",
  ]) {
    assert.equal(exists(retired), false, `${retired} survived the decision`)
  }
  // No target keeps a runner alive.
  for (const manifest of [
    "apps/storybook/package.json",
    "apps/storybook/project.json",
    "packages/ui-cli/package.json",
  ]) {
    assert.doesNotMatch(read(manifest), /test:visual/, manifest)
  }
  // The Chromatic target builds first and never caches: a snapshot is a
  // comparison against a service, so a cache hit would report a diff that was
  // never computed.
  const project = JSON.parse(read("apps/storybook/project.json"))
  assert.deepEqual(project.targets.chromatic, { dependsOn: ["build"], cache: false })
})
