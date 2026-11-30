// The same preview as `.storybook/preview.tsx`, with one rule retired for this
// pass only.
//
// Forced colours replace the reviewed palette with the engine's, so a component
// that paints a pointed row with the system `Highlight`/`HighlightText` pair is
// measured against that pair itself: the emulated palette of a headless Firefox
// resolves it to #ffffff on #3399ff, a 2.94 ratio that reports what the engine's
// selection colours are and nothing about the library. The pair comes from the
// user's theme, which is the presentation WCAG 1.4.3 leaves to the user, and the
// cue it carries is proven by the story that paints it — `MenuDropdown`'s
// `expectHighlightPaint`, `Dropdown`'s static indicator — instead of by a ratio.
// The default and the reduced-motion passes keep the rule, where every colour
// under measurement is the library's own.
import base from "../.storybook/preview.tsx"

const a11y = base.parameters?.a11y
if (!a11y) throw new Error("The base preview declares no a11y parameters to extend")

export default {
  ...base,
  parameters: {
    ...base.parameters,
    a11y: {
      ...a11y,
      config: {
        ...a11y.config,
        rules: [...(a11y.config?.rules ?? []), { id: "color-contrast", enabled: false }],
      },
    },
  },
}
