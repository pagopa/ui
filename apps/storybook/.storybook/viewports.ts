// Chromatic captures one viewport per story unless the story says otherwise:
// a component that never switches its own layout renders the same pixels at
// every width, so the extra snapshots are cost with no finding behind it
// (pagopa/ui#210).
//
// The components that do switch — a device breakpoint from the ratified scale
// (ADR-0004) or a container from docs/design-defaults.md §4.2 — spread
// `RESPONSIVE_VIEWPORTS` into their meta parameters, so the widths they switch
// at stay covered.
export const REFERENCE_VIEWPORTS = [1200]

// The two breakpoints the responsive contract states, plus the desktop
// reference: 320 px is the WCAG 1.4.10 reflow width (design-defaults.md §4.3)
// and 600 px the first step of the device scale.
export const RESPONSIVE_VIEWPORTS = [320, 600, 1200]
