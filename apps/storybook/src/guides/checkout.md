`CheckoutModule` is a payment-method row. Pass a `title` and, if needed, a
`brand`, `description`, or `suggestion`. To render an action, supply both its
visible `actionLabel` and its `onAction` handler. `loading` replaces the row
with placeholders and keeps the region named after the title.

```tsx
<CheckoutModule
  title="Dati di pagamento"
  brand={<PaymentProviderLogos brand="paypal" />}
  description="Comune di Roma"
  suggestion="Suggerito perché sei già cliente"
  actionLabel="Prosegui"
  onAction={pay}
/>
```

When migrating an older row, move `legacyTitle`, `legacyDescription` (or
`creditor`), and `legacySuggestion` to the corresponding props above. Move
`onContinue` or `onEdit` and its label to `onAction` and `actionLabel`. Supply the
brand explicitly if needed. Render the amount and notice code as adjacent
payment details, for example in a `<dl>` with caller-owned labels. The old
`messages.checkoutModule` overrides become text props on the row or copy in
those adjacent details.
