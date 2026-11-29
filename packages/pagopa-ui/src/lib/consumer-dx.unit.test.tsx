import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { Avatar } from "@/components/content/avatar"
import { CorrectionTag } from "@/components/content/correction-tag"
import { Tag } from "@/components/content/tag"
import { ErrorState } from "@/components/feedback/error-state"
import { SuccessState } from "@/components/feedback/success-state"
import { WaitingState } from "@/components/feedback/waiting-state"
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
