import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"

import { checkFoundation, measureFoundation, RULES } from "../../src/checks/foundation.ts"
import { fixtureTree, runCli, workspaceAt } from "../helpers/cli.mjs"
import { STYLE_RULES } from "../../src/checks/foundation-styles.ts"

function zeroCounts() {
  return Object.fromEntries(Object.keys(RULES).map((rule) => [rule, 0]))
}

function stylesheetDeclarations(stylesheet) {
  return JSON.stringify({ schemaVersion: 1, entries: {}, stylesheet })
}

function fixture(run, { files = {}, baseline, exceptions } = {}) {
  const sources = {
    "pnpm-workspace.yaml": "packages: []\n",
    "src/manifest.json": JSON.stringify({
      schemaVersion: 2,
      foundations: {
        "spacing-4": {
          category: "spacing",
          value: 4,
          cssName: "figma-spacing-4",
          theme: { namespace: "spacing", key: "1" },
        },
        "spacing-8": { category: "spacing", value: 8, theme: { namespace: "spacing", key: "2" } },
        "spacing-12": { category: "spacing", value: 12, theme: { namespace: "spacing", key: "3" } },
        "spacing-16": { category: "spacing", value: 16, theme: { namespace: "spacing", key: "4" } },
      },
    }),
    "src/foundation-baseline.json": JSON.stringify(
      baseline ?? { schemaVersion: 1, counts: zeroCounts() },
    ),
    "src/foundation-exceptions.json": JSON.stringify(
      exceptions ?? { schemaVersion: 1, exceptions: [] },
    ),
    "src/components/clean.tsx":
      'export const clean = <p className="text-body text-primary p-4" />\n',
    ...files,
  }
  const tree = fixtureTree(sources, "foundation-fixture-")
  const workspace = workspaceAt(tree.root, { PAGOPA_UI_TOKENS_ROOT: tree.root })
  try {
    return run({
      root: tree.root,
      run: (...args) =>
        args.includes("--measure") ? measureFoundation(workspace) : checkFoundation(workspace),
      read: (file) => fs.readFileSync(path.join(tree.root, file), "utf8"),
    })
  } finally {
    tree.dispose()
  }
}

test("a component tree that consumes the scale passes", () => {
  fixture(({ run }) => {
    const result = run()
    assert.deepEqual(result.problems, [])
  })
})

test("a value above the ceiling fails with the rule", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      // A migrated rule names the fix and the command that applies it, on the
      // one diagnostic that raised it: a bare command would pass for any error.
      assert.match(
        result.problems.join("\n"),
        /tailwind-text-size: 1 occurrences, the ceiling is 0 — use a foundation token, or register an exception with its node and reason in .*then run `pnpm nx run pagopa-ui:foundation:check`/,
      )
    },
    { files: { "src/components/bad.tsx": 'export const bad = <p className="text-sm" />\n' } },
  )
})

test("a count below the ceiling asks to lower it", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(
        result.problems.join("\n"),
        /tailwind-text-size: 0 occurrences, the ceiling is 1 — lower the ceiling to 0 in the foundation baseline and run `pnpm nx run pagopa-ui:foundation:check`/,
      )
    },
    {
      baseline: { schemaVersion: 1, counts: { ...zeroCounts(), "tailwind-text-size": 1 } },
    },
  )
})

test("a registered exception is exempt and reported", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
      assert.match(result.summary, /1 registered exceptions/)
      const measure = run("--measure")
      const measured = measure
      assert.equal(measured.counts["tailwind-text-size"], 0)
      assert.equal(measured.raw["tailwind-text-size"], 1)
    },
    {
      files: { "src/components/bad.tsx": 'export const bad = <p className="text-sm" />\n' },
      exceptions: {
        schemaVersion: 1,
        exceptions: [
          {
            rule: "tailwind-text-size",
            file: "src/components/bad.tsx",
            match: "text-sm",
            nodeId: "1:2",
            reason: "registered for the test",
          },
        ],
      },
    },
  )
})

test("the Storybook page templates are scanned too", () => {
  fixture(
    ({ run }) => {
      const result = run("--measure")
      const measured = result
      assert.equal(measured.raw["hex-color"], 1)
      assert.equal(measured.raw["tailwind-text-size"], 1)
    },
    {
      files: {
        "apps/storybook/src/templates/Demo.tsx":
          'export const demo = <p className="text-sm" style={{ color: "#ffffff" }} />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run("--measure")
      const measured = result
      assert.equal(measured.counts["hex-color"], 0)
      assert.equal(measured.raw["hex-color"], 1)
      const check = run()
      assert.deepEqual(check.problems, [])
    },
    {
      files: {
        "apps/storybook/src/templates/Demo.tsx":
          'export const demo = <p className="text-body" style={{ color: "#ffffff" }} />\n',
      },
      exceptions: {
        schemaVersion: 1,
        exceptions: [
          {
            rule: "hex-color",
            file: "apps/storybook/src/templates/Demo.tsx",
            match: "#ffffff",
            nodeId: "1:2",
            reason: "registered for the test",
          },
        ],
      },
    },
  )
})

test("a stale exception fails", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /stale exception/)
    },
    {
      exceptions: {
        schemaVersion: 1,
        exceptions: [
          {
            rule: "tailwind-text-size",
            file: "src/components/clean.tsx",
            match: "text-sm",
            nodeId: "1:2",
            reason: "no longer present",
          },
        ],
      },
    },
  )
})

test("an exception without a node or a reason fails", () => {
  fixture(
    ({ run }) => {
      assert.throws(() => run(), /nodeId and reason are required/)
    },
    {
      files: { "src/components/bad.tsx": 'export const bad = <p className="text-sm" />\n' },
      exceptions: {
        schemaVersion: 1,
        exceptions: [
          { rule: "tailwind-text-size", file: "src/components/bad.tsx", match: "text-sm" },
        ],
      },
    },
  )
})

test("comments and prose do not count", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/prose.tsx": [
          "// text-sm and #ffffff stay in prose",
          "/* border-red-500 is documentation, not a class */",
          'export const prose = <p className="text-body" />',
          "",
        ].join("\n"),
      },
    },
  )
})

test("spacing steps backed by a foundation token are allowed", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/tokens.tsx":
          'export const token = <div className="p-3 gap-3 px-3 py-3" />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /off-scale-spacing: 1 occurrences/)
      assert.match(result.problems.join("\n"), /mt-7/)
    },
    {
      files: {
        "src/components/off.tsx": 'export const off = <div className="mt-7" />\n',
      },
    },
  )
})

test("sizing utilities backed by a foundation token are allowed", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/sized.tsx":
          'export const sized = <div className="w-1 size-3 h-4 min-h-2" />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.match(result.problems.join("\n"), /off-scale-sizing: 4 occurrences/)
      // A named container width is declared in rem, so it is compared in px
      // against the manifest spacing: `max-w-xs` is 320, not 80.
      for (const token of ["w-89", "max-w-7xl", "max-w-xs", "h-8.5"]) {
        assert.match(result.problems.join("\n"), new RegExp(token.replace(".", "\\.")))
      }
    },
    {
      files: {
        "src/components/off.tsx":
          'export const off = <div className="w-89 max-w-7xl max-w-xs h-8.5" />\n',
      },
    },
  )
})

test("template literal class strings count", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /tailwind-text-size: 1 occurrences/)
    },
    {
      files: {
        "src/components/conditional.tsx": [
          "export const conditional = (on: boolean) => (",
          "  <p className={`text-sm ${on ? 'text-primary' : 'text-muted'}`} />",
          ")",
          "",
        ].join("\n"),
      },
    },
  )
})

test("a Tailwind shadow counts, a token shadow does not", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /shadow-scale: 1 occurrences, the ceiling is 0/)
      assert.match(result.problems.join("\n"), /shadow-md/)
    },
    {
      files: {
        "src/components/elevated.tsx":
          'export const elevated = <div className="rounded-xl bg-card shadow-md" />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/token-shadow.tsx":
          'export const tokenShadow = <div className="rounded-xl bg-card shadow-elevation" />\n',
      },
    },
  )
})

test("a Tailwind breakpoint variant counts, the Figma ones do not", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(
        result.problems.join("\n"),
        /default-breakpoint: 6 occurrences, the ceiling is 0/,
      )
      assert.match(result.problems.join("\n"), /2xl:/)
    },
    {
      files: {
        "src/components/responsive.tsx":
          'export const responsive = <div className="sm:flex md:grid lg:p-4 xl:mt-2 2xl:flex max-lg:hidden" />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      // `@min-compact/alert:` is a container query: it proves the breakpoint
      // rule's lookbehind.
      files: {
        "src/components/figma.tsx": [
          'export const figma = <div className="tablet:flex max-w-screen-sm" />',
          'export const container = <div className="@min-compact/alert:flex" />',
          'export const state = <div className="data-[state=open]:flex" />',
          "",
        ].join("\n"),
      },
    },
  )
})

test("the published mobile typography tokens are token usage, the scale classes are not", () => {
  // The `Heading/* • Mobile` styles are published text tokens, so a component
  // reads them like any other type token. The rule retired with the tokens.
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/titles.tsx":
          'export const titles = <h2 className="text-title-lg-mobile text-title-md-mobile" />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(
        result.problems.join("\n"),
        /tailwind-text-size: 1 occurrences, the ceiling is 0/,
      )
      assert.match(result.problems.join("\n"), /text-lg/)
    },
    {
      files: { "src/components/titles.tsx": 'export const titles = <h2 className="text-lg" />\n' },
    },
  )
})

test("a container query reads its published step, the declaration alone passes", () => {
  // Every step these queries read is a `container` foundation entry, so a
  // container variant is token usage; the rule retired with the tokens.
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/containers.tsx":
          'export const containers = <div className="@container @min-compact/alert:grid @min-wide/footer:grid" />\n',
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/containers.tsx":
          'export const containers = <div className="@container tablet:flex" />\n',
      },
    },
  )
})

test("a centred scroll container counts, the safe and split forms do not", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /center-overflow: 2 occurrences, the ceiling is 0/)
    },
    {
      files: {
        "src/components/centred.tsx": [
          'export const centred = <ul className="flex justify-center overflow-y-auto" />',
          'export const reversed = <ul className="flex overflow-x-scroll justify-center" />',
          "",
        ].join("\n"),
      },
    },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/safe.tsx": [
          'export const safe = <ul className="flex justify-center-safe overflow-y-auto" />',
          'export const split = <ul className="justify-center"><li className="overflow-y-auto" /></ul>',
          "",
        ].join("\n"),
      },
    },
  )
})

test("library CSS declarations cannot add visual constants behind a clean utility baseline", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /visual-constant: 6 occurrences, the ceiling is 0/)
      assert.match(result.problems.join("\n"), /src\/components\/defaults.css:3: padding: 13px/)
    },
    {
      files: {
        "src/components/defaults.css": [
          "/* padding: 999px; color: #badbad; */",
          ".owned {",
          "  padding: 13px;",
          "  border-radius: .75rem;",
          "  background: rgb(10 20 30);",
          "  color: rebeccapurple;",
          "  transition-duration: .2s;",
          "  --owned-size: calc(100% - 5px);",
          "}",
        ].join("\n"),
      },
    },
  )
})

test("inline numeric/string defaults, local style bindings and token fallbacks are checked", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /visual-constant: 7 occurrences, the ceiling is 0/)
      assert.match(result.problems.join("\n"), /maxWidth: 271/)
      assert.match(result.problems.join("\n"), /padding: var\(--space, 9px\)/)
    },
    {
      files: {
        "src/components/inline.tsx": [
          'const radius = "13px"',
          "const owned = { borderRadius: radius, fontWeight: 600 } satisfies React.CSSProperties",
          "export const demo = ({ width, percentage }) => (",
          '  <div style={{ ...owned, maxWidth: width ?? 271, padding: "var(--space, 9px)", margin: -17, opacity: 0.7, color: "rgb(1 2 3)", height: `${percentage}%` }} />',
          ")",
        ].join("\n"),
      },
    },
  )
})

test("a caller prop or another component's local never resolves to an unrelated constant", () => {
  fixture(
    ({ run }) => {
      const measured = run("--measure")
      // The caller prop resolves to nothing; the local and the module constant
      // are each charged once. The old whole-file resolver returned zero.
      assert.equal(measured.raw["visual-constant"], 3)
    },
    {
      files: {
        "src/components/scopes.tsx": [
          'const width = "271px"',
          "export const Caller = ({ width }) => <div style={{ width }} />",
          "export const Local = () => {",
          '  const width = "13px"',
          "  return <span style={{ width }} />",
          "}",
          "export const Module = () => <div style={{ width }} />",
          "export const Other = () => {",
          "  const width = 9",
          "  return <span style={{ width }} />",
          "}",
        ].join("\n"),
      },
    },
  )
})

test("consumer inputs, computed percentages, resets and accessibility system colours remain valid", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
    },
    {
      files: {
        "src/components/data.tsx": [
          "export const demo = ({ size, x, percentage, colour, opacity, style }) => (",
          '  <div style={{ ...style, width: size, height: `${percentage}%`, left: `${x}%`, color: colour, backgroundColor: "currentColor", forcedColorAdjust: "preserve-parent-color", margin: 0, opacity, "--steps": 4 }} />',
          ")",
        ].join("\n"),
        "src/components/data.css": [
          ".owned { width: 100%; min-height: 100vh; padding: 0; color: CanvasText; color-scheme: light; border-color: var(--ring); gap: var(--figma-spacing-4); }",
          '@font-face { font-family: "Titillio"; font-weight: 600; src: url("font.woff2"); }',
        ].join("\n"),
      },
    },
  )
})

test("unknown foundations fail even when the declaration has no literal value", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(
        result.problems.join("\n"),
        /unknown-foundation: 1 occurrences, the ceiling is 0/,
      )
      assert.match(result.problems.join("\n"), /--figma-spacing-missing/)
    },
    { files: { "src/index.css": ":root { --gap: var(--figma-spacing-missing); }" } },
  )
})

test("the caller-overridable table fallback is a registered exception, not a code special case", () => {
  const table = (width) =>
    [
      `const defaultTruncatedWidth = "${width}"`,
      "export const demo = ({ column }) => <div style={{ maxWidth: column.maxWidth ?? defaultTruncatedWidth }} />",
    ].join("\n")
  const waiver = (width) => ({
    schemaVersion: 1,
    exceptions: [
      {
        rule: "visual-constant",
        file: "src/components/data-display/table.tsx",
        match: `maxWidth: ${width}`,
        nodeId: "1349:22020",
        reason: "fixture",
      },
    ],
  })
  // Without the entry the value fails: the gate owns the waiver, not the
  // checker, so the same literal cannot be copied into a second component.
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.match(result.problems.join("\n"), /visual-constant: 1 occurrences/)
    },
    { files: { "src/components/data-display/table.tsx": table("16rem") } },
  )
  fixture(
    ({ run }) => {
      assert.deepEqual(run().problems, [])
    },
    {
      files: { "src/components/data-display/table.tsx": table("16rem") },
      exceptions: waiver("16rem"),
    },
  )
  // A registered width does not license another value, another file, or a
  // second occurrence of the same value elsewhere.
  for (const files of [
    { "src/components/data-display/table.tsx": table("17rem") },
    { "src/components/copy.tsx": table("16rem") },
  ]) {
    fixture(
      ({ run }) => {
        const result = run()
        assert.ok(result.problems.length > 0)
        assert.match(result.problems.join("\n"), /visual-constant: 1 occurrences/)
      },
      { files: files, exceptions: waiver("16rem") },
    )
  }
})

test("the escape behind a length cannot slip past the arbitrary rule", () => {
  // `\b` never matches between `px` and `_`; these pairs used to pass.
  fixture(
    ({ run }) => {
      const text = run().problems.join("\n")
      assert.match(text, /arbitrary-sizing: 1 occurrences/)
      assert.match(text, /w-\[6px_8px\]/)
      assert.match(text, /arbitrary-length: 1 occurrences/)
      assert.match(text, /\[2rem_1rem\]/)
    },
    {
      files: {
        "src/components/bad.tsx":
          'export const bad = <div className="w-[6px_8px] p-[2rem_1rem]" />\n',
      },
    },
  )
})

test("a rule that owns a slice of the scale names its replacement", () => {
  fixture(
    ({ run }) => {
      const text = run().problems.join("\n")
      // One region, one diagnostic: the specific rule claims the token the
      // catch-all would otherwise report a second time.
      assert.doesNotMatch(text, /arbitrary-length/)
      assert.match(
        text,
        /arbitrary-sizing: 1 occurrences, the ceiling is 0 — take the size from the spacing scale or from the surface's own container token .*register an exception/,
      )
      assert.match(
        text,
        /arbitrary-depth: 1 occurrences, the ceiling is 0 — takes its index from the surface's place in the stacking order/,
      )
      assert.match(text, /arbitrary-shadow: 1 occurrences/)
      assert.match(text, /arbitrary-leading: 1 occurrences/)
      assert.match(text, /arbitrary-animation: 1 occurrences/)
      assert.match(text, /functional-color: 1 occurrences/)
      const { counts } = run("--measure")
      assert.deepEqual(counts, {
        "arbitrary-sizing": 1,
        "arbitrary-depth": 1,
        "arbitrary-shadow": 1,
        "arbitrary-leading": 1,
        "arbitrary-animation": 1,
        "functional-color": 1,
        "arbitrary-length": 0,
        "tailwind-text-size": 0,
        "font-weight": 0,
        "raw-figma-variable": 0,
        "hex-color": 0,
        "palette-color": 0,
        "off-scale-spacing": 0,
        "off-scale-sizing": 0,
        "shadow-scale": 0,
        "center-overflow": 0,
        "default-breakpoint": 0,
        "visual-constant": 0,
        "unknown-foundation": 0,
      })
    },
    {
      files: {
        "src/components/bad.tsx": [
          'export const one = <div className="max-w-[240px] z-[999] shadow-[0_0_0_6px_rgb(1_2_3/0.4)]" />',
          'export const two = <p className="leading-[1.9] animate-[spin_2s_linear_infinite] text-[oklch(0.5_0.1_200)]" />',
        ].join("\n"),
      },
    },
  )
})

test("the token-first forms of the new rules pass", () => {
  fixture(
    ({ run }) => {
      assert.deepEqual(run().problems, [])
    },
    {
      files: {
        "src/components/good.tsx":
          'export const good = <div className="size-3 z-50 shadow-32 text-body leading-snug bg-primary p-4" />\n',
      },
    },
  )
})

test("the semantic stylesheet fails on a hardcoded colour and an unbacked dimension", () => {
  fixture(
    ({ run }) => {
      const text = run().problems.join("\n")
      assert.match(text, /visual-constant: 2 occurrences/)
      assert.match(text, /src\/index\.css:1: --navy: #061b49/)
      assert.match(text, /src\/index\.css:1: --dialog-width: 601px/)
    },
    {
      files: {
        "src/index.css": ":root { --navy: #061b49; } .pagopa-ui-root { --dialog-width: 601px; }",
      },
    },
  )
})

test("a semantic-stylesheet literal the foundations manifest declares passes", () => {
  const stylesheet = ":root { --navy: #061b49; } .pagopa-ui-root { --dialog-width: 601px; }"
  fixture(
    ({ run }) => {
      assert.deepEqual(run().problems, [])
      // A declared value is backed, so it is not a measured occurrence either.
      assert.equal(run("--measure").raw["visual-constant"], 0)
    },
    {
      files: {
        "src/index.css": stylesheet,
        "src/foundations.json": stylesheetDeclarations([
          { declaration: "--navy: #061b49", reason: "brand navy outside the collections" },
          { declaration: "--dialog-width: 601px", reason: "Dialog desktop frame width" },
        ]),
      },
    },
  )
  fixture(
    ({ run }) => {
      const text = run().problems.join("\n")
      assert.match(text, /visual-constant: 1 occurrences/)
      assert.match(text, /--brand-cyan: #00a7e1/)
    },
    {
      files: {
        "src/index.css": ":root { --navy: #061b49; --brand-cyan: #00a7e1; }",
        "src/foundations.json": stylesheetDeclarations([
          { declaration: "--navy: #061b49", reason: "brand navy outside the collections" },
        ]),
      },
    },
  )
})

test("a stylesheet declaration backs one exact value of the semantic stylesheet only", () => {
  const navy = { declaration: "--navy: #061b49", reason: "brand navy outside the collections" }
  fixture(
    ({ run }) => {
      const text = run().problems.join("\n")
      assert.match(text, /visual-constant: 1 occurrences/)
      assert.match(text, /--navy: #ffffff/)
      assert.match(text, /stale stylesheet declaration "--navy: #061b49"/)
    },
    {
      files: {
        "src/index.css": ":root { --navy: #ffffff; }",
        "src/foundations.json": stylesheetDeclarations([navy]),
      },
    },
  )
  fixture(
    ({ run }) => {
      const text = run().problems.join("\n")
      assert.match(text, /visual-constant: 1 occurrences/)
      assert.match(text, /src\/components\/copied\.css:1: --navy: #061b49/)
    },
    {
      files: {
        "src/index.css": ":root { --navy: #061b49; }",
        "src/components/copied.css": ":root { --navy: #061b49; }",
        "src/foundations.json": stylesheetDeclarations([navy]),
      },
    },
  )
})

test("new declaration rules are zero-ceiling gates and support existing reasoned exception machinery", () => {
  fixture(
    ({ run }) => {
      const result = run()
      assert.ok(result.problems.length > 0)
      assert.equal(
        result.problems.join("\n").match(/the "visual-constant" ceiling must be zero/g)?.length,
        1,
      )
    },
    { baseline: { schemaVersion: 1, counts: { ...zeroCounts(), "visual-constant": 1 } } },
  )
  fixture(
    ({ run }) => {
      const result = run()
      assert.deepEqual(result.problems, [])
      const measured = run("--measure")
      assert.equal(measured.raw["visual-constant"], 1)
      for (const rule of STYLE_RULES) assert.equal(measured.counts[rule], 0)
    },
    {
      files: { "src/components/owned.css": ".owned { padding: 13px; }" },
      exceptions: {
        schemaVersion: 1,
        exceptions: [
          {
            rule: "visual-constant",
            file: "src/components/owned.css",
            match: "padding: 13px",
            nodeId: "1:2",
            reason: "Source geometry; retire when the source publishes its spacing token",
          },
        ],
      },
    },
  )
})

test("check foundation --measure prints counts without enforcing the baseline", async () => {
  const tree = fixtureTree({
    "src/manifest.json": JSON.stringify({ schemaVersion: 2, foundations: {} }),
    "src/foundation-baseline.json": JSON.stringify({ schemaVersion: 1, counts: zeroCounts() }),
    "src/foundation-exceptions.json": JSON.stringify({ schemaVersion: 1, exceptions: [] }),
    "src/components/bad.tsx": 'export const bad = <p className="text-sm" />\n',
  })
  try {
    const result = await runCli(["check", "foundation", "--measure"], {
      root: tree.root,
      env: { PAGOPA_UI_TOKENS_ROOT: tree.root },
    })
    assert.equal(result.status, 0)
    assert.ok(JSON.parse(result.stdout).raw["tailwind-text-size"] > 0)
  } finally {
    tree.dispose()
  }
})
