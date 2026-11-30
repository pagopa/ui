<!-- component-rules:start -->

## Component Rules

- Choose the text colour from the background's accessible pair; the background decides which text colours pass contrast.
- Prefer tone-on-tone colour pairings for a fresher look.
- Order every palette from the darkest step to the lightest.
- Name a colour by its hue and saturation step, never by the feature it serves.
- Express a colour's function through a design token, not through its name.
- Reserve the 32px shadow for modals and drawers.
- Tie the corner radius to the element's elevation, not to its width or content.

<!-- component-rules:end -->

## Tokens

Colours, typography, radius and elevation come from the Figma Variables and are
consumed as tokens: components use them and never hardcoded hex values, including
interactive states (hover/active) and the brand colours.

- **Radius**: only the foundation steps 8, 16 and 24, with no interpolated values.
- **Colour**: primary is `#0B3EE3`, and the solid status colours come from the
  source `Color/Icon/*` variables. The pressed and pointer steps the source does
  not publish (`--pui-primary-active`, `--pui-destructive-hover`) are derived
  between the two steps that bound them, per §2 of the design defaults, and stay
  debt until the source publishes them. The remaining brand and avatar values
  (`--pui-navy`, `--pui-navy-deep`, `--pui-brand-cyan`, `--pui-avatar-frame` and
  `--pui-avatar-icon-surface`) are documented extensions, not pending work.
- **Type scale**: `text-title-*` (xxl to xs, mobile variants included),
  `text-body*`, `text-mono`, `text-handwriting`, `text-label*`, `text-caption*`
  and `text-button`. The library's retired `Headings/*` styles (Hero, H3, H4) are
  gone: the headings that used them now draw from the `Heading/*` ramp, so a
  section header is `text-title-xs` and a page title `text-title-md` or larger.
- **Font**: Titillio, the source family, shipped unmodified (OFL 1.1) with the
  library. The mono face of the source is DM Mono, which does not ship: the
  contract publishes `--pui-font-mono` with DM Mono first and the platform's
  monospace faces behind it, so a host that loads the file gets the design and a
  host that does not still gets a readable mono (ADR-0013 RD6). The handwritten
  face of the source, Caveat (`Body/Handwriting`), does not ship either and is
  published on the same terms as `--pui-font-handwriting`; the type utility sets
  the size, so a host pairs it with the family utility (ADR-0013 RD6). The bundle has no 500 face: the source style `Titillio/500` is the
  Semibold face (CSS 600, `font-semibold`, `text-*-sb`) and `Titillio/600` is the
  Bold face (CSS 700, `font-bold`), so `font-medium` renders the Regular face.

## Interaction and accessibility

- **Focus**: an immediately painted, opaque 2px solid perimeter, drawn with the
  system foreground colours under forced colours.
- **Targets**: interactive targets reach at least 44px. A source-sized visual box
  stays source-sized: the pointer target grows through an invisible expansion,
  never by inflating the visible row, chip or text action. Keep horizontal
  expansion out of scroll containers.
- **Motion**: transitions are disabled under `prefers-reduced-motion`, and static
  controls never acquire an invented transition. Decorative rotation is opt-in
  through `motion-safe`; the functional loading animations follow a bounded
  reduced-motion policy.
- **Theme**: the supported application theme is light only. The dark pictogram
  variant is artwork for a dark surface, not dark application support.

The component pages document reviewed source compositions with explicit
accessibility adaptations, so the bundled source font does not make them a
pixel-identical certification of the Figma frames.
