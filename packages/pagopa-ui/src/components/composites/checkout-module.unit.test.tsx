import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { CheckoutModule } from "./checkout-module"

const markup = () =>
  renderToStaticMarkup(
    <CheckoutModule
      amount="12,00 €"
      noticeCode="3020123456789"
      amountLabel="Totale dovuto"
      noticeCodeLabel="Numero avviso"
      legacyTitle="Riepilogo del pagamento"
      continueLabel="Vai al pagamento"
      onContinue={() => undefined}
    />,
  )

describe("CheckoutModule text contract", () => {
  it("renders the caller's row labels instead of the dictionary defaults", () => {
    const html = markup()

    expect(html).toContain("Totale dovuto")
    expect(html).toContain("Numero avviso")
    expect(html).not.toContain("Importo")
    expect(html).not.toContain("Codice avviso")
  })

  it("renders the caller's legacy title and action text", () => {
    const html = markup()

    expect(html).toContain("Riepilogo del pagamento")
    expect(html).toContain("Vai al pagamento")
    expect(html).not.toContain("Dati di pagamento")
  })
})
