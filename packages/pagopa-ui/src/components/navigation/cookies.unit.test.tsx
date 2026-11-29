import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { Cookies } from "./cookies"

const markup = () =>
  renderToStaticMarkup(
    <Cookies
      onAccept={() => undefined}
      onReject={() => undefined}
      onLearnMore={() => undefined}
      onDismiss={() => undefined}
      label="Scelte sui cookie"
      closeLabel="Chiudi le scelte"
      learnMoreLabel="Leggi l'informativa"
      rejectLabel="Solo i necessari"
      acceptLabel="Va bene tutto"
    >
      Usiamo cookie tecnici.
    </Cookies>,
  )

describe("Cookies text contract", () => {
  it("renders the caller's action texts instead of the dictionary defaults", () => {
    const html = markup()

    expect(html).toContain("Leggi l&#x27;informativa")
    expect(html).toContain("Solo i necessari")
    expect(html).toContain("Va bene tutto")
    expect(html).not.toContain("Scopri di più")
    expect(html).not.toContain("Rifiuta tutti")
    expect(html).not.toContain("Accetta tutti")
  })

  it("names the bar and the close control with the caller's labels", () => {
    const html = markup()

    expect(html).toContain('aria-label="Scelte sui cookie"')
    expect(html).toContain('aria-label="Chiudi le scelte"')
  })
})
