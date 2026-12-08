import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { Autocomplete } from "@/components/inputs/autocomplete"
import { MultiSelectField } from "@/components/inputs/multi-select-field"
import { SelectField } from "@/components/inputs/select-field"
import { UIProvider } from "@/lib/ui-provider"

const options = [
  { value: "roma", label: "Roma" },
  { value: "milano", label: "Milano" },
]

test.each([Autocomplete, SelectField, MultiSelectField])(
  "%p shows decorative leading artwork only when supplied",
  (Field) => {
    const plain = renderToStaticMarkup(<Field label="Comune" options={options} />)
    const decorated = renderToStaticMarkup(
      <Field label="Comune" options={options} leadingIcon={<svg data-probe="icon" />} />,
    )

    expect(plain).not.toContain('leading-icon"')
    expect(decorated).toMatch(
      /<span(?=[^>]*leading-icon")(?=[^>]*aria-hidden="true")[^>]*><svg data-probe="icon"/,
    )
  },
)

test("keeps the multiple field's own props out of the host attributes", () => {
  const markup = renderToStaticMarkup(
    <UIProvider>
      <Autocomplete
        multiple
        multipleDisplay="counter"
        selectAllLabel="Scegli tutti"
        defaultValue={["roma"]}
        label="Erogatori"
        options={options}
      />
    </UIProvider>,
  )

  expect(markup).not.toMatch(/multipledisplay/i)
  expect(markup).not.toMatch(/selectalllabel/i)
})
