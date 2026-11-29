import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import {
  IdentityProviderPicker,
  IdentityProviderPickerRow,
  type IdentityProviderPickerOption,
} from "@/components/composites/identity-provider-picker"
import { UIProvider } from "@/lib/ui-provider"

const providers: readonly IdentityProviderPickerOption[] = [
  { id: "poste-id", label: "POSTE ID", logo: <img alt="" src="/poste.svg" />, href: "#poste-id" },
]

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element)
}

test("publishes the picker and its row as flat exports, with no Provider alias", () => {
  expect(IdentityProviderPicker).toBeTypeOf("function")
  expect(IdentityProviderPickerRow).toBeTypeOf("function")
  expect((IdentityProviderPicker as unknown as Record<string, unknown>).Provider).toBeUndefined()
})

test("reads the close label from the dictionary and lets the caller replace it", () => {
  const fallback = render(
    <UIProvider>
      <IdentityProviderPicker onClose={() => {}} providers={providers} title="Scegli il tuo SPID" />
    </UIProvider>,
  )
  expect(fallback).toContain('aria-label="Chiudi"')

  const fromDictionary = render(
    <UIProvider messages={{ identityProviderPicker: { closeLabel: "Chiudi il selettore" } }}>
      <IdentityProviderPicker onClose={() => {}} providers={providers} title="Scegli il tuo SPID" />
    </UIProvider>,
  )
  expect(fromDictionary).toContain('aria-label="Chiudi il selettore"')

  const fromProp = render(
    <UIProvider>
      <IdentityProviderPicker
        closeLabel="Esci dal selettore"
        onClose={() => {}}
        providers={providers}
        title="Scegli il tuo SPID"
      />
    </UIProvider>,
  )
  expect(fromProp).toContain('aria-label="Esci dal selettore"')
})

test("switches the module build on its own box instead of a device prop", () => {
  const html = render(
    <UIProvider>
      <IdentityProviderPicker onClose={() => {}} providers={providers} title="Scegli il tuo SPID" />
    </UIProvider>,
  )
  const root = html.slice(html.indexOf("data-id-module"))

  expect(html).toContain("pui:@container/id-module")
  expect(root).toContain("pui:@min-narrow/id-module:")
  expect(html).not.toContain("data-device")
})
