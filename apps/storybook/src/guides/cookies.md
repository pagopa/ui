The banner never decides on its own: `onLearnMore`, `onReject`, `onAccept` and
`onDismiss` are the caller's, and omitting one removes its control instead of
leaving it inert.

## Text

Every visible string is the caller's. `label` names the region, `closeLabel`
names the dismiss control, and the three action texts are
`learnMoreLabel`, `rejectLabel` and `acceptLabel`, each with a dictionary
default in the page language:

```tsx
<Cookies
  label="Preferenze sui cookie"
  learnMoreLabel="Leggi l’informativa estesa"
  rejectLabel="Nega il consenso"
  acceptLabel="Dai il consenso"
  closeLabel="Chiudi il banner"
  onLearnMore={openPolicy}
  onReject={rejectAll}
  onAccept={acceptAll}
>
  Questo sito utilizza cookies tecnici e, con il tuo consenso, cookies facoltativi.
</Cookies>
```

A caller-supplied string replaces the default, never joins it, so an app that
already localizes its own actions passes all of them and needs no message
override.
