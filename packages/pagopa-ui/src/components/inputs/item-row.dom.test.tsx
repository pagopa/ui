// The rich row has two source anatomies: the Select and Autocomplete panel row
// keeps its chip beside the label (68px, `602:9417`), while the DropDown panel
// row stacks it under the description (94px, `610:35534`). Which one a row got
// is a nesting question, and the markup answers it without a browser.
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { ItemRow, type ItemRowContent } from "@/components/inputs/item-row"

function row(
  params: Omit<ItemRowContent, "label" | "description"> & {
    multiple?: boolean
    chipPlacement?: "trailing" | "stacked"
  },
) {
  const markup = renderToStaticMarkup(
    <ItemRow
      label="Erogatore"
      description="Descrizione dell'erogatore"
      chip="Attivo"
      render={(attributes) => <div {...attributes} />}
      {...params}
    />,
  )
  const host = document.createElement("div")
  host.innerHTML = markup
  const cell = host.firstElementChild
  if (!(cell instanceof HTMLElement)) throw new Error("Expected the rendered row")
  return cell
}

test("keeps a single-choice row's chip beside the label by default", () => {
  const cell = row({ multiple: false })
  const description = cell.querySelector('[data-slot="item-row-description"]')
  const chip = cell.querySelector('[data-slot="item-row-chip"]')

  expect(chip).not.toBeNull()
  expect(description?.contains(chip)).toBe(false)
  expect(chip?.parentElement?.contains(description ?? null)).toBe(true)
})

test("stacks the DropDown row's chip under the description", () => {
  const cell = row({ multiple: false, chipPlacement: "stacked" })
  const description = cell.querySelector('[data-slot="item-row-description"]')
  const chip = cell.querySelector('[data-slot="item-row-chip"]')

  expect(chip).not.toBeNull()
  expect(chip?.previousElementSibling).toBe(description)
})

test("keeps a multiple row's chip in the checkbox column, under the description", () => {
  const cell = row({ multiple: true, chipPlacement: "stacked", leading: <span /> })
  const description = cell.querySelector('[data-slot="item-row-description"]')
  const chip = cell.querySelector('[data-slot="item-row-chip"]')

  expect(chip).not.toBeNull()
  expect(description?.contains(chip)).toBe(false)
  expect(chip?.previousElementSibling?.querySelector('[data-slot="item-row-description"]')).toBe(
    description,
  )
})
