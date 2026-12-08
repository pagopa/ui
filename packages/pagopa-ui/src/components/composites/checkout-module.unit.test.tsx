import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { CheckoutModule } from "./checkout-module"

describe("CheckoutModule text contract", () => {
  it("renders caller-owned copy without adding a brand", () => {
    const html = renderToStaticMarkup(
      <CheckoutModule
        title="Riepilogo del pagamento"
        suggestion="Paga con il metodo salvato"
        actionLabel="Vai al pagamento"
        onAction={() => undefined}
      />,
    )

    expect(html).toContain("Riepilogo del pagamento")
    expect(html).toContain("Paga con il metodo salvato")
    expect(html).toContain("Vai al pagamento")
    expect(html).not.toContain('data-slot="checkout-brand"')
  })

  it("does not render an unnamed action", () => {
    const html = renderToStaticMarkup(
      <CheckoutModule title="Riepilogo del pagamento" onAction={() => undefined} />,
    )

    expect(html).not.toContain("<button")
  })
})
