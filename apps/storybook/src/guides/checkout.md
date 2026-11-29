## Text

The row renders two shapes. With a `title` it is the payment-method row: the
caller supplies `title`, `description`, an optional `suggestion` and
`actionLabel`, and the trailing control comes from `onAction`. Without a `title`
it is the compatibility payment-data composition, whose labels are the
dictionary keys of `messages.checkoutModule`:

| Prop                | Default key                        | Rendered as                                                  |
| ------------------- | ---------------------------------- | ------------------------------------------------------------ |
| `legacyTitle`       | `checkoutModule.legacyTitle`       | Heading of the payment-data block                            |
| `legacyDescription` | `checkoutModule.legacyDescription` | Supporting copy, when `description` and `creditor` are unset |
| `legacySuggestion`  | `checkoutModule.legacySuggestion`  | Recommendation line                                          |
| `amountLabel`       | `checkoutModule.amountLabel`       | Label of the amount row                                      |
| `noticeCodeLabel`   | `checkoutModule.noticeCodeLabel`   | Label of the notice-code row                                 |
| `continueLabel`     | `checkoutModule.continueLabel`     | Text of the legacy continue action                           |
| `editLabel`         | `checkoutModule.editLabel`         | Accessible name of the legacy edit action                    |

```tsx
<CheckoutModule
  amount="45,00 €"
  creditor="Comune di Roma"
  noticeCode="3020 1234 5678 9012 34"
  amountLabel="Totale dovuto"
  noticeCodeLabel="Codice avviso pagoPA"
  continueLabel="Prosegui"
  editLabel="Correggi i dati"
  onEdit={edit}
  onContinue={pay}
/>
```

Each prop replaces its default rather than joining it, so an app that already
localizes its own labels passes all of them and needs no message override. The
labelled rows stay associated with their values: the label is a definition term,
not a placeholder that disappears once the value is filled.
