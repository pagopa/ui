<!-- component-rules:start -->

## Component Rules

- On desktop place the drawer on the right at the fixed panel width — 416px in code, a 1px residue against the 417px source.
- On mobile compose a full-width bottom sheet anchored to the bottom edge; keep 24px of empty space at its top and let the body scroll inside the viewport.
- At the SM breakpoint keep the desktop placement and width, with the title on the mobile type scale.
- Use the drawer for additional details about an object, or to select and insert elements that affect the main page, such as adding from a library.
- Choose where the actions sit by what they do. An operational drawer, whose action confirms or changes something (for example "Applica filtri"), keeps the action row anchored to the bottom of the panel at every breakpoint: only the content scrolls, the action stays visible — `footerPlacement="pinned"`, the default. An editorial or informative drawer, whose action closes or acknowledges ("Chiudi", "Ho capito"), places the actions after the content, reached at the end of the scroll — `footerPlacement="flow"`.

<!-- component-rules:end -->

`Drawer` is built on Base UI's `Drawer`. Base UI has no `direction`: the library
prop (`"top" | "right" | "bottom" | "left"`, default `"right"`) maps to the
dismiss gesture plus the panel geometry of that edge. Focus trap, Escape, scroll
lock, outside press, focus restoration to the trigger, the slide from the panel's
edge and the backdrop fade come from the Dialog core. The slide and fade follow
the swipe without a transition while dragging, and are removed under reduced
motion.

The title is the drawer's accessible name. The optional header `icon` is
decorative, `description` is associated supporting copy, and `footer` holds the
actions (full width when stacked, intrinsic and end-aligned from `sm`). The close
button is a native icon button whose accessible name is `closeLabel`. The title
keeps the mobile type scale through the tablet range and switches to the desktop
title scale from the `tablet-md` device step.

`direction` stays caller-owned: the component does not choose a bottom sheet on
mobile. The drag-handle pill appears only when the drawer opens from the bottom
edge and is decorative.

## Text

Every announced string is consumer-owned. `title` names the panel, and
`closeLabel` names the close button (default `messages.drawer.closeLabel`), so
`UIProvider` can also set it once for the whole application. `description`
and the `footer` actions are your content, and a `DrawerClose` you place carries
its own label.

```tsx
// Per instance.
<Drawer trigger={<Button>Apri</Button>} title="Filtri" closeLabel="Chiudi i filtri" />

// Once for every drawer in the tree.
<UIProvider messages={{ drawer: { closeLabel: "Chiudi il pannello" } }}>
  <AppContent />
</UIProvider>
```

## Controlling the panel

`open` with `onOpenChange` makes the drawer controlled; `defaultOpen` opens it
initially when `open` is omitted. Both modes share one lifecycle: `onOpenChange`
runs whenever the drawer asks to open or close, so a single handler answers the
trigger, an outside press, Escape, the close button and a `DrawerClose`.

`trigger` is optional. Omit it to open the panel from the caller's own state — an
async handler that resolves before opening, a selection that fills the panel, a
route. With no trigger there is no element to return focus to, so the drawer
gives focus back to the element focused before it opened.

`DrawerClose` is a button that closes the panel it sits in. Use it for the
drawer's own actions, such as a cancel action in `footer`, where wiring the same
`onOpenChange` by hand would repeat the close path.

`ref`, `className` and the standard `div` attributes land on the panel, so the
panel can be measured, styled and marked by the caller. `className` is merged
with the panel's own classes; `direction` still owns the geometry of the edge.
