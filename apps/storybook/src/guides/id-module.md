<!-- component-rules:start -->

## Component Rules

- Keep 8px between modules and 24px at the sides.
- The modal keeps a uniform 410px width from 600px to 1440px.

<!-- component-rules:end -->

`IdentityProviderPicker` renders a provider chooser for digital identity sign-in.
The caller owns the provider labels, logos, destinations and close behaviour:

```tsx
<IdentityProviderPicker
  title="Scegli il tuo SPID"
  closeLabel="Chiudi"
  onClose={closeChooser}
  providers={[
    {
      id: "poste-id",
      label: "POSTE ID",
      logo: <img src="/logos/poste-id.svg" alt="" />,
      href="/auth/spid/poste",
    },
  ]}
/>
```

The module reads its own box instead of a device prop: below the `narrow` container
step it fills the column at the mobile scale, at or above it takes the source width
and the desktop scale, so a caller that renders it in a narrow slot gets the mobile
build whatever the viewport is. The width follows the same box — the 410px applies
once the module's column reaches the `narrow` step, and below it the module fills the
available width capped by `max-w-full`.

The close control is named by `messages.identityProviderPicker.closeLabel`, and
`closeLabel` replaces it for one instance:

```tsx
<UIProvider messages={{ identityProviderPicker: { closeLabel: "Esci" } }}>
  <IdentityProviderPicker title="Scegli il tuo SPID" onClose={closeChooser} providers={[]} />
</UIProvider>
```

`IdentityProviderPickerRow` is also available for a single, caller-configured
provider row.

## Accessibility and composition

- Providers are native links; do not nest buttons or other interactive elements
  inside them. Supply real destinations and meaningful visible labels.
- Logos are decorative to assistive technology. The visible provider label names
  its link, while the logo is passed in as caller-owned `ReactNode` artwork.
- The close action is a native `type="button"` with an accessible label and an
  enlarged target. The picker is a labelled section, not a modal dialog: a parent
  that presents it as a dialog owns dialog semantics, focus management, Escape and
  focus restoration.
- Focus outlines remain explicit in forced-colours mode. The component adds no
  transitions, so reduced-motion preferences do not introduce animation.
