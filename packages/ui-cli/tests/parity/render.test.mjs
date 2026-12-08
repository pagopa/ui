import assert from "node:assert/strict"
import { test } from "node:test"

import {
  captureChecks,
  DISABLE_MOTION_CSS,
  formatProbeTree,
  rgbToHex,
  SCHEMA_VERSION,
} from "../../src/parity/render.ts"
import { probeScript } from "../../src/adapters/dom-probe.ts"

// The preflight is the A1 contract: a capture that is scaled, does not carry the
// forced width or is not in the declared state is missing evidence (exit 2), not
// a delta list. The checks are pure, so they run without a browser.
const passing = { dpr: 1, rulerWidth: 100, rootWidth: 274, state: { state: "filled", ok: true } }

test("a clean capture passes the preflight", () => {
  assert.deepEqual(captureChecks({ probe: passing, expectedWidth: 274 }), [])
})

test("a device scale factor other than 1 is a capture mismatch", () => {
  const failures = captureChecks({ probe: { ...passing, dpr: 2 }, expectedWidth: 274 })
  assert.equal(failures.length, 1)
  assert.equal(failures[0].code, "capture-mismatch")
  assert.match(failures[0].message, /devicePixelRatio is 2/)
})

test("a scaled preview canvas is caught by the ruler, not by the requested width", () => {
  const failures = captureChecks({
    probe: { ...passing, rulerWidth: 84.5, rootWidth: 232 },
    expectedWidth: 274,
  })
  assert.equal(failures.length, 2)
  assert.deepEqual(
    failures.map((failure) => failure.code),
    ["capture-mismatch", "capture-mismatch"],
  )
  assert.match(failures[0].message, /ruler measures 84.5px/)
})

test("a forced width that did not land is a capture mismatch within two pixels", () => {
  assert.deepEqual(captureChecks({ probe: { ...passing, rootWidth: 276 }, expectedWidth: 274 }), [])
  const failures = captureChecks({ probe: { ...passing, rootWidth: 320 }, expectedWidth: 274 })
  assert.equal(failures.length, 1)
  assert.match(failures[0].message, /forced root measures 320px against the requested 274px/)
})

test("a state the story does not show is missing evidence", () => {
  const failures = captureChecks({
    probe: {
      ...passing,
      state: { state: "filled", ok: false, detail: "no value or selection inside the story root" },
    },
    expectedWidth: 274,
  })
  assert.equal(failures.length, 1)
  assert.equal(failures[0].code, "state-mismatch")
  assert.match(failures[0].message, /no value or selection/)
})

test("a capture that forces the mapped root skips the story-root width check", () => {
  // The scope probe (RA5) forces the element the case maps as its root while the
  // story root keeps its own width: the ruler and the device scale still gate,
  // the width comparison does not.
  assert.deepEqual(
    captureChecks({ probe: { ...passing, rootWidth: 900 }, expectedWidth: 274, checkWidth: false }),
    [],
  )
  const failures = captureChecks({
    probe: { ...passing, rootWidth: 900 },
    expectedWidth: 274,
  })
  assert.equal(failures.length, 1)
  assert.match(failures[0].message, /forced root measures 900px/)
})

test("the module keeps a single probe schema version and the motion guard", () => {
  assert.equal(SCHEMA_VERSION, 1)
  // The guard is the article's: an animation or a transition still running moves
  // pixels between two runs of the same case.
  assert.match(DISABLE_MOTION_CSS, /animation: none !important/)
  assert.match(DISABLE_MOTION_CSS, /transition: none !important/)
  assert.match(DISABLE_MOTION_CSS, /caret-color: transparent !important/)
})

test("the tree formatter prints one readable line per element", () => {
  const lines = formatProbeTree([
    {
      depth: 0,
      tag: "fieldset",
      className: "flex gap-2",
      box: { width: 310, height: 448 },
      at: { x: 0, y: 0 },
      padding: [0, 0, 0, 0],
      gap: 8,
    },
    {
      depth: 1,
      tag: "div",
      className: "",
      box: { width: 310, height: 43 },
      at: { x: 0, y: 44 },
      padding: [8, 88, 8, 16],
      gap: 0,
    },
  ])
  assert.equal(
    lines,
    [
      "fieldset.flex.gap-2 310x448 @0,0 pad=0/0/0/0 gap=8",
      "  div 310x43 @0,44 pad=8/88/8/16 gap=0",
    ].join("\n"),
  )
})

test("rgbToHex parses legacy comma-separated and CSS Color 4 syntax while preserving alpha", () => {
  assert.equal(rgbToHex("rgb(11, 62, 227)"), "#0b3ee3")
  assert.equal(rgbToHex("rgba(11, 62, 227, 1)"), "#0b3ee3")
  assert.equal(rgbToHex("rgba(11, 62, 227, 0.5)"), "#0b3ee380")
  assert.equal(rgbToHex("rgb(11 62 227)"), "#0b3ee3")
  assert.equal(rgbToHex("rgb(11 62 227 / 0.5)"), "#0b3ee380")
  assert.equal(rgbToHex("rgb(14 15 19 / 35%)"), "#0e0f1359")
})

test("rgbToHex parses decimal and percentage channels of the CSS Color 4 form", () => {
  assert.equal(rgbToHex("rgb(10.5 20.4 30.6)"), "#0b141f")
  assert.equal(rgbToHex("rgb(50% 25% 0%)"), "#804000")
  assert.equal(rgbToHex("rgb(11 62 227 / 62.5%)"), "#0b3ee39f")
  assert.equal(rgbToHex("rgb(11 62 227 / 0)"), "#0b3ee300")
  assert.equal(rgbToHex("rgb(4.3% 24.3% 89%)"), "#0b3ee3")
})

test("probeScript bundles SVG className, multi-side border and decoupled truncation helpers", () => {
  const script = probeScript()
  assert.match(script, /function classNameOf/)
  assert.match(script, /function borderOf/)
  assert.match(script, /function recordTruncation/)
  // The portal scan runs in the page: it has to travel with the bundle, and the
  // zero-area guard keeps a 0×0 portal host out of the escape list.
  assert.match(script, /function portalledOutside/)
  assert.match(script, /function visibleIn/)
  assert.match(script, /box\.width <= 0 \|\| box\.height <= 0/)
  assert.match(script, /overflowX === "clip" \|\|\s+overflowY === "clip"/)
  // Verify the serialized bundle parses cleanly and its helpers handle edge cases.
  const helpers = new Function(`${script}; return { classNameOf, borderOf };`)()
  assert.equal(
    helpers.classNameOf({
      className: { baseVal: "icon-svg" },
      getAttribute: (name) => (name === "class" ? "icon-svg" : null),
    }),
    "icon-svg",
  )
  assert.deepEqual(
    helpers.borderOf({
      borderTopWidth: "0px",
      borderTopColor: "rgb(0, 0, 0)",
      borderBottomWidth: "1px",
      borderBottomColor: "rgb(200, 200, 200)",
      borderLeftWidth: "0px",
      borderLeftColor: "rgb(0, 0, 0)",
      borderRightWidth: "0px",
      borderRightColor: "rgb(0, 0, 0)",
    }),
    { width: 1, color: "rgb(200, 200, 200)" },
  )
})

// The portal scan is a DOM-subtree question: a panel the story mounts beside the
// root stays portalled even when its pixels sit inside the root's box, because
// the root's scan never reaches it.
test("a sibling that paints is portalled even when its box fits inside the root", () => {
  const script = probeScript()
  const { portalledOutside } = new Function(`${script}; return { portalledOutside };`)()
  const view = { getComputedStyle: (element) => element.computed }
  const plain = {
    display: "block",
    visibility: "visible",
    backgroundImage: "none",
    backgroundColor: "rgba(0, 0, 0, 0)",
    borderTopWidth: "0px",
    borderBottomWidth: "0px",
    borderLeftWidth: "0px",
    borderRightWidth: "0px",
    borderTopColor: "rgb(0, 0, 0)",
  }
  const element = ({
    tagName = "DIV",
    className = "",
    box: [left, top, width, height] = [0, 0, 0, 0],
    role,
    text = "",
    children = [],
    computed = plain,
  }) => ({
    tagName,
    className,
    textContent: text,
    children,
    ownerDocument: { defaultView: view },
    computed,
    getAttribute: (name) => (name === "role" ? (role ?? null) : null),
    getBoundingClientRect: () => ({
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
    }),
  })

  const root = element({ box: [0, 0, 320, 600] })
  const hidden = element({
    box: [0, 0, 320, 100],
    text: "hidden",
    computed: { ...plain, display: "none" },
  })
  const panel = element({
    className: "panel",
    box: [24, 40, 272, 533],
    role: "menu",
    text: "Il tuo profilo",
    computed: { ...plain, backgroundColor: "rgb(255, 255, 255)" },
  })
  const host = element({ box: [24, 40, 0, 0], children: [panel] })
  const parent = element({ children: [root, host, hidden] })
  root.parentElement = parent
  host.parentElement = parent
  hidden.parentElement = parent

  assert.deepEqual(portalledOutside(root), [
    { selector: "div.panel", role: "menu", text: "Il tuo profilo" },
  ])
})
