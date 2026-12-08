import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { Avatar } from "@/components/content/avatar"
import { CorrectionTag } from "@/components/content/correction-tag"
import { Tag } from "@/components/content/tag"
import { ErrorState } from "@/components/feedback/error-state"
import { ScrollToBottom } from "@/components/feedback/scroll-to-bottom"
import { SuccessState } from "@/components/feedback/success-state"
import { WaitingState } from "@/components/feedback/waiting-state"
import { ProductModule } from "@/components/composites/product-module"
import { SideNav } from "@/components/navigation/side-nav"
import { CheckboxField } from "@/components/inputs/checkbox-field"
import { CheckboxGroup } from "@/components/inputs/checkbox-group"
import { RadioField } from "@/components/inputs/radio-field"
import { RadioGroup } from "@/components/inputs/radio-group"
import { SwitchField } from "@/components/inputs/switch-field"
import { DatePicker } from "@/components/inputs/date-picker"
import { Separator } from "@/components/primitives/separator"

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element)
}

test("keeps the caller's attributes on the avatar root instead of dropping them", () => {
  const html = render(
    <Avatar
      alt="Comune di Milano"
      initials="CM"
      id="avatar-1"
      data-testid="avatar"
      tabIndex={-1}
    />,
  )
  const root = html.slice(0, html.indexOf(">"))

  expect(root).toContain('data-slot="avatar-identity"')
  expect(root).toContain('id="avatar-1"')
  expect(root).toContain('data-testid="avatar"')
  expect(root).toContain('tabindex="-1"')
  // The identity props belong to the painted face; the host span keeps the rest.
  expect(root).not.toContain("alt=")
})

test("keeps the caller's attributes on the avatar pair root", () => {
  const html = render(
    <Avatar
      alt="Comune di Milano"
      initials="CM"
      secondary={{ alt: "Regione Lombardia", initials: "RL" }}
      id="pair-1"
    />,
  )
  const root = html.slice(0, html.indexOf(">"))

  expect(root).toContain('data-slot="avatar-pair"')
  expect(root).toContain('id="pair-1"')
})

test("does not leak the date picker panel props onto the fieldset", () => {
  const html = render(
    <DatePicker
      value={new Date(2026, 4, 1)}
      onConfirm={() => undefined}
      onCancel={() => undefined}
      id="picker"
    />,
  )
  const fieldset = html.slice(0, html.indexOf(">"))

  expect(fieldset).toContain('data-slot="date-picker"')
  expect(fieldset).toContain('id="picker"')
  expect(fieldset).not.toContain("onconfirm")
  expect(fieldset).not.toContain("value=")
  expect(fieldset).not.toContain("mode=")
  expect(html).not.toContain("[object Object]")
})

test("lets the caller's data-slot win over the wrapper primitive", () => {
  const error = render(<ErrorState title="Richiesta non riuscita" />)
  const success = render(<SuccessState title="Operazione completata" />)
  const waiting = render(<WaitingState title="Attendere" />)

  expect(error).toContain('data-slot="error-state"')
  expect(error).not.toContain('data-slot="state-panel"')
  expect(success).toContain('data-slot="success-state"')
  expect(success).not.toContain('data-slot="state-panel"')
  expect(waiting).toContain('data-slot="waiting-state"')
  expect(waiting).not.toContain('data-slot="state-panel"')
})

test("keeps the correction tag slot readable under the tag primitive", () => {
  const html = render(<CorrectionTag status="valid" />)

  expect(html).toContain('data-slot="correction-tag"')
  expect(html).not.toContain('data-slot="tag"')
})

test("lets the caller override the tag slot", () => {
  const html = render(<Tag data-slot="payment-tag">Pagamento</Tag>)

  expect(html).toContain('data-slot="payment-tag"')
  expect(html).not.toContain('data-slot="tag"')
})

test("spreads the caller's attributes on the labelled separator root", () => {
  const html = render(<Separator label="oppure" id="sep-1" aria-orientation="horizontal" />)

  expect(html).toContain('data-slot="separator"')
  expect(html).toContain('id="sep-1"')
  expect(html).toContain('aria-orientation="horizontal"')
  expect(html).toContain('data-slot="separator-label"')
  expect(html).not.toContain('data-slot="separator-line"')
})

test("stamps the separator root once when the padding wrapper draws the line", () => {
  const html = render(<Separator padding={16} id="sep-2" />)
  const slots = html.match(/data-slot="separator"/g) ?? []

  expect(slots).toHaveLength(1)
  expect(html).toContain('id="sep-2"')
  expect(html).toContain('data-slot="separator-line"')
})

test("lands the caller's className on the product module root in every variant", () => {
  const variants = [
    <ProductModule key="action" title="Carta" action={{ label: "Attiva" }} className="probe" />,
    <ProductModule key="radio" title="Carta" onSelect={() => undefined} className="probe" />,
    <ProductModule key="read-only" title="Carta" className="probe" />,
  ]

  for (const element of variants) {
    const html = render(element)
    const root = html.slice(0, html.indexOf(">"))

    expect(root).toContain('data-slot="product-module"')
    expect(root).toContain("probe")
    expect(html.match(/probe/g)).toHaveLength(1)
  }
})

test("keeps the caller's button type and accessible name on the scroll control", () => {
  const html = render(<ScrollToBottom type="submit" aria-label="Torna in fondo" />)

  const button = html.slice(0, html.indexOf(">"))
  expect(button).toContain('type="submit"')
  expect(button).toContain('aria-label="Torna in fondo"')
})

test("keeps the mobile disclosure readable when the rail is condensed", () => {
  const html = render(<SideNav condensed items={[{ label: "Pagamenti", href: "/pagamenti" }]} />)

  const disclosure = html.slice(html.indexOf("<details"), html.indexOf("</details>"))
  expect(disclosure).toContain("Pagamenti")
  expect(disclosure).not.toContain("pui:sr-only")

  // The desktop rail still hides its labels until it expands.
  expect(html.slice(html.indexOf('data-slot="side-nav-panel"'))).toContain("pui:sr-only")
})

const callerSuffix = "(campo obbligatorio qui)"

const requiredSuffixCases: [string, React.ReactElement][] = [
  ["checkbox field", <CheckboxField label="Novità" required requiredLabel={callerSuffix} />],
  [
    "checkbox group",
    <CheckboxGroup legend="Canali" required requiredLabel={callerSuffix}>
      <CheckboxField label="Email" />
    </CheckboxGroup>,
  ],
  ["radio field", <RadioField label="Sì" value="yes" required requiredLabel={callerSuffix} />],
  [
    "radio group",
    <RadioGroup legend="Recapito" required requiredLabel={callerSuffix}>
      <RadioField label="Sì" value="yes" />
    </RadioGroup>,
  ],
  ["switch field", <SwitchField label="Notifiche" required requiredLabel={callerSuffix} />],
]

test.each(requiredSuffixCases)(
  "renders the caller's required suffix on the %s",
  (_name, element) => {
    const html = render(element)

    expect(html).toContain(callerSuffix)
    expect(html).not.toContain("(obbligatorio)")
  },
)
