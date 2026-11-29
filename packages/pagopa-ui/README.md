# @pagopa/ui

PagoPA's React design system, published through GitHub Packages at
`https://npm.pkg.github.com` (not the npm registry). The first package release
is pending.

## Install

The package is public and MIT licensed, and it is published through GitHub
Packages at `https://npm.pkg.github.com` (not the npm registry). GitHub Packages
still requires an authenticated request even for a public package: skipping the
`.npmrc` and token below makes the install fail with `401 Unauthorized`.

Configure the `@pagopa` scope in your `.npmrc` and authenticate with a GitHub
classic personal access token that has `read:packages`. Store the token in an
environment variable instead of committing it:

```ini
@pagopa:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

After a version is released, install the package alongside React and ReactDOM in
the supported peer range (`^19.0.0`):

```sh
pnpm add @pagopa/ui
```

Import the stylesheet once and wrap the component tree in `UIProvider`:

```tsx
import "@pagopa/ui/styles.css"
import { Button, UIProvider } from "@pagopa/ui"

export function App() {
  return (
    <UIProvider>
      <Button>Continua</Button>
    </UIProvider>
  )
}
```

The provider renders the root the token variables are published on; a component
tree outside it is unstyled. `className` and `style` land on that same root, and
a `--*` declaration or a theme class also reaches the overlays: dialogs,
popovers, drawers, tooltips, dropdown menus, selects and autocompletes mount in a
library-owned root appended to `document.body`, which repeats the innermost
provider's theme scope.

```tsx
<UIProvider className="brand-theme" style={{ "--pui-primary": "#0b3ee3" }}>
  {children}
</UIProvider>
```

The stylesheet encapsulates with CSS cascade layers
and `:where()` rather than `@scope`, so it needs nothing beyond layer support:
Chrome 99+, Safari 15.4+ or Firefox 97+.

React and ReactDOM are peer dependencies. The package ships compiled CSS,
fonts, artwork, and TypeScript declarations; consumers do not need Tailwind,
shadcn, or the repository's build aliases.

## Tailwind 4

`styles.css` is compiled: every utility the components spell ships in it,
declared once under the `pui:` prefix (`pui:inline-flex`, `pui:bg-primary`),
inside the `pagopa-ui.base` and `pagopa-ui.utilities` layers. An application
that imports it needs no Tailwind; a Tailwind 4 application that imports it
beside its own stylesheet needs no scan, because the prefix keeps the two
spellings apart and the host's layer order decides every tie on its own markup.

A `@source` is needed only by a Tailwind build that is itself what declares a
`pui:` utility. A class you type at the call site — `className="pui:bg-red-500"`
to refine a component without replacing its stylesheet — is in nothing the
package ships, so declare the variant and let your build scan your own sources:

```css
/* app/styles.css */
@import "tailwindcss";
@import "@pagopa/ui/styles.css";

/* The variant the package uses: it makes `pui:` a spelling of your own, one
   its unprefixed utilities cannot collide with. Without this line the build
   drops the candidate and the element renders without those declarations. */
@custom-variant pui (&);
```

Add the package's bundle to the scan only when your build must also declare the
utilities the components spell for themselves:

```css
@source "../node_modules/@pagopa/ui/dist";
```

Scanning `dist` finds the same candidates the artifact already carries — over a
thousand of them — and emits a second, host-layered copy of every one, so point
`@source` at the package when `styles.css` is not on the page, or when your
build replaces its utilities layer, and not as a habit. A build that replaces
`styles.css` altogether has no alternative: `dist` is the only place the
utilities the shipped components use are named.

## Tokens

The `--pui-*` custom properties in `styles.css` are the public token contract:
a section that renders beside the components reads the same colours, spacing,
radius and shadows. They are named for the design role, not for the Figma
variable behind them, so a rename upstream never moves them. The `--figma-*`
primitives a role resolves to are build-time only: the library build replaces
each one with its literal, so the stylesheet a consumer loads declares none.

`@pagopa/ui/tokens` exports the contract as typed data (`semanticTokens`),
`@pagopa/ui/tokens.css` ships the block alone for a page that does not load the
component stylesheet, and `@pagopa/ui/tokens.dtcg.json` is the same contract in
Design Tokens Community Group format, every `$value` the value the stylesheet
declares. The `--pui-*` properties are the override surface, and where you set
one decides what it reaches: on `UIProvider`'s `style` or `className` it themes
the provider and everything it portals, on an element inside the provider it
themes only that subtree, and on an ancestor above the provider it is shadowed
by the provider's own declaration and reaches nothing. A rename is a breaking
change listed in the changelog. See the
[tokens guide](../../apps/storybook/src/guides/tokens.md) for the loading
options and the two examples.

## Router links

Every navigation link renders as a plain `<a>` unless a provider supplies the
application's link component. With Next.js, define the adapter in a Client
Component: the provider value contains functions and cannot cross the
Server/Client boundary.

```tsx
// app/providers.tsx
"use client"

import * as React from "react"
import Link from "next/link"
import { UIProvider, type LinkComponentProps } from "@pagopa/ui"

const RouterLink = React.forwardRef<HTMLAnchorElement, LinkComponentProps>(function RouterLink(
  { href, ...props },
  ref,
) {
  return <Link {...props} href={href} ref={ref} />
})

export function Providers({ children }: { children: React.ReactNode }) {
  return <UIProvider linkComponent={RouterLink}>{children}</UIProvider>
}
```

The component receives `href`, the anchor attributes and a `ref`; keep it
forwarding all of them so client-side routing, open-in-new-tab and which-link
focus survive. In-page `#id` links stay plain anchors.

## Next.js (App Router)

The package ships one ES module per component, and each module that runs in the
browser carries its own `"use client"`. A Server Component imports the
components it needs directly and pulls no wrapper module of its own; a page
loads only the modules it imports, not the whole library. Import the stylesheet
once in the root layout and render the provider inside `<body>`, so every page
keeps the link component and the texts:

```tsx
// app/layout.tsx
import "@pagopa/ui/styles.css"
import type { ReactNode } from "react"
import { Providers } from "./providers"

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
```

Keep `locale` and `messages` in the same Client Component as `linkComponent`;
a dictionary can contain functions, such as the pagination labels.

## Languages and texts

The default dictionary is Italian. A text prop wins over the provider, and the
provider wins over the default dictionary. Switch a whole tree to English:

```tsx
import { UIProvider, enMessages } from "@pagopa/ui"

;<UIProvider locale="en-US" messages={enMessages}>
  {children}
</UIProvider>
```

`locale` is the BCP 47 code the components format with; `calendarLocale` takes
a day-grid locale, either a `react-day-picker` locale you already have or one of
the two the package ships. They are exported as values, so a strict install
never has to add `react-day-picker` to its own manifest:

```tsx
import { itCalendarLocale, enUSCalendarLocale } from "@pagopa/ui"

;<UIProvider locale="en-US" calendarLocale={enUSCalendarLocale}>
  {children}
</UIProvider>
```

Left out, `calendarLocale` follows `locale`: the Italian grid under an `it`
locale, the English one otherwise. Override a single label, leaving the rest
Italian:

```tsx
<UIProvider messages={{ pagination: { previousLabel: "Indietro" } }}>
```

A nested provider merges over the enclosing one. `itMessages` and `enMessages`
are exported whole; `Messages` types a complete dictionary.

## Figma handoff

`figma-map.json` ships with the package and answers which exports render a Figma
node. The `pagopa-ui-map` command that ships beside it reads one row at a time,
offline, so a forty-part layout costs forty lookups instead of a read of the
whole map:

```sh
pagopa-ui-map resolve 194:3654   # the exports that render this node, and its status
pagopa-ui-map search alert       # nodes by name, export, story id or node id
pagopa-ui-map export Switch      # the nodes one export renders
```

Every command accepts `--json`. Node 22.18 or later runs them.

The ids are the library's: the map indexes the component file, so `resolve` wants
the component an instance comes from, not the instance. A link to another Figma
file is refused for that reason — its ids belong to that file. A row whose `also`
line names a component without an import (`Checkbox`, a template) is drawn by
something the package keeps internal: render the public component the row names,
or build the part.

`plugin.json` makes the package an Agent Plugin. An agent that installs
`@pagopa/ui` therefore also installs the `figma-to-ui` skill, which is the
procedure that turns a layout into components: it says how a status is read, what
to do when a part has no row, and when a part is a gap in the design system
rather than something to build.

## Licence

`@pagopa/ui` is released under the [MIT licence](../../LICENSE), and the same
`LICENSE` file ships inside the published package.
