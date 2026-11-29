import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import {
  expectFocusContrast,
  expectFocusPaint,
  expectReflowConditions,
  focusWithKeyboard,
  isTestRun,
} from "./support/a11y-contract"

// A support surface, not a product page: it proves that the conditions of the
// accessibility contract can fail. A check that cannot fail is not a check, and
// these read the browser rather than the markup, so no unit test reaches them.
function ContractProof() {
  // Deliberately bare: the page itself has to clear the contract, and only the
  // fixture each story adds is meant to break it. What the proof is for lives in
  // the docs description, where a 200% zoom cannot overflow it.
  return (
    <main className="pui:p-6">
      <p className="pui:text-body">Prova.</p>
    </main>
  )
}

const meta = {
  title: "Components/Accessibility",
  component: ContractProof,
  parameters: {
    // A harness proof: it renders no product surface to compare over time.
    chromatic: { disableSnapshot: true },
    docs: {
      description: {
        component: `Negative tests for the browser conditions of the accessibility contract (\`apps/storybook/src/support/a11y-contract.ts\`).

The focus proofs focus a control that paints no cue, then a control whose cue is too faint, and assert \`expectFocusPaint\` and \`expectFocusContrast\` reject them. The reflow proofs widen the page past the viewport, then hide text in a fixed-height box, and assert \`expectReflowConditions\` rejects both — in a browser test run only, because the condition needs the page controller \`@vitest/browser/context\` provides.`,
      },
    },
  },
} satisfies Meta<typeof ContractProof>

export default meta
type Story = StoryObj<typeof meta>

/**
 * WCAG 1.4.11: a focused control must paint a measurable cue. This one is
 * stripped of outline, shadow and background, so the measurement finds nothing
 * to read and the condition has to say so.
 */
export const FocusPaintFailsOnACueLessControl: Story = {
  play: async ({ canvasElement }) => {
    const control = document.createElement("button")
    control.type = "button"
    control.textContent = "Senza indicatore di focus"
    control.style.cssText = "border:0;background:transparent;box-shadow:none;outline:none;padding:0"
    canvasElement.append(control)
    try {
      await focusWithKeyboard(control)
      await expect(expectFocusPaint(control)).rejects.toThrow(/paints no measurable cue/)
    } finally {
      control.blur()
      control.remove()
    }
  },
}

/**
 * WCAG 1.4.11 again, on the measurement rather than on the presence: an
 * outline that is there but too faint for its surface has to fail, or a
 * washed-out ring would count as a cue.
 */
export const FocusContrastFailsOnALowContrastRing: Story = {
  play: async ({ canvasElement }) => {
    // Forced colours replace every author colour with a system palette, so the
    // faint ring never paints and there is no ratio to measure: the proof runs
    // in the project that keeps author colours, and the forced-colours engine
    // is proven separately.
    if (window.matchMedia("(forced-colors: active)").matches) return
    const style = document.createElement("style")
    // #999999 against white sits at 2.85:1, under the 3:1 a focus indicator
    // needs: close enough to the threshold that only the ratio check catches it.
    style.textContent = ".contract-proof-ring:focus{outline:2px solid #999999;outline-offset:2px}"
    document.head.append(style)
    const control = document.createElement("button")
    control.type = "button"
    control.className = "contract-proof-ring"
    control.textContent = "Indicatore di focus a basso contrasto"
    control.style.cssText = "border:0;background:transparent;padding:0"
    canvasElement.append(control)
    try {
      await focusWithKeyboard(control)
      await expect(expectFocusContrast(control)).rejects.toThrow(/below the 3:1/)
    } finally {
      control.blur()
      control.remove()
      style.remove()
    }
  },
}

/**
 * WCAG 1.4.10: at 320px the page must not scroll horizontally. A box wider than
 * the viewport makes it scroll, and the condition has to report that instead of
 * measuring the viewport it expected.
 */
export const ReflowFailsOnAWiderThanViewportPage: Story = {
  play: async () => {
    if (!isTestRun()) return
    const overflow = document.createElement("div")
    overflow.style.cssText =
      "position:absolute;top:0;left:0;width:900px;height:2px;background:currentColor"
    document.body.append(overflow)
    try {
      await expect(expectReflowConditions("components-accessibility-reflow-proof")).rejects.toThrow(
        /scrolls horizontally/,
      )
    } finally {
      overflow.remove()
    }
  },
}

/**
 * WCAG 1.4.4 at 200%: text a box hides is text the reader cannot reach. The
 * clipping half of the reflow condition is vertical, horizontal and inherited
 * from a wrapper, so the proof hides its text inside a fixed-height box whose
 * own box is not the one that clips.
 */
export const ReflowFailsOnAClippedTextBox: Story = {
  play: async ({ canvasElement }) => {
    if (!isTestRun()) return
    const box = document.createElement("div")
    box.setAttribute("data-slot", "contract-proof")
    // No ellipsis, no line clamp and no scrollbar: the only way out is the
    // scrollHeight the condition reads.
    box.style.cssText = "height:16px;overflow:hidden;font-size:16px"
    box.textContent = "Testo che non entra nella scatola a altezza fissa."
    canvasElement.append(box)
    try {
      await expect(
        expectReflowConditions("components-accessibility-clipping-proof"),
      ).rejects.toThrow(/clips its own text/)
    } finally {
      box.remove()
    }
  },
}
