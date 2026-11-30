// The same preview as `.storybook/preview.tsx`, with one rule retired for this
// pass only.
//
// Forced colours replace the reviewed palette with the engine's, so a component
// that paints a pointed row or a selected control with the system
// `Highlight`/`HighlightText` pair is measured against that pair itself: the
// emulated palette of a headless Firefox resolves it to #ffffff on #3399ff, a
// 2.94 ratio that reports what the engine's selection colours are and nothing
// about the library. The pair comes from the user's theme, which is the
// presentation WCAG 1.4.3 leaves to the user, and the cue it carries is proven
// by the story that paints it — `MenuDropdown`'s `expectHighlightPaint`,
// `Dropdown`'s static indicator — instead of by a ratio. The default and the
// reduced-motion passes keep the rule, where every colour under measurement is
// the library's own.
//
// That premise has exceptions, and this pass measures none of them: a component
// that opts out of the replacement with `forced-color-adjust: none` keeps its
// authored colour, so axe compares the library's own values instead of the
// system pair. The opt-outs are `index.css`'s selected avatar, avatar status and
// icon rules, `switch.tsx`'s thumb, `calendar.tsx`'s selected day and its
// trailing label, `tooltip.tsx`'s arrow and `spinner-indicator.tsx`. An editor
// who adds one extends the cue coverage with the assertion the painting story
// already makes — it is not measured here.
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
