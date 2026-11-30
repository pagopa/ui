import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { Autocomplete } from "@/components/inputs/autocomplete"
import { UIProvider } from "@/lib/ui-provider"

const options = [
  { value: "roma", label: "Roma" },
  { value: "milano", label: "Milano" },
]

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
