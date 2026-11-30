// The week a day grid starts on is a locale question: the provider resolves the
// locale, the grid resolves its first day, and neither shows in a static render
// of the calendar. jsdom has no layout engine, so this is a `dom` test only
// because the grid needs a document to render into.
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, test } from "vitest"

import { Calendar } from "@/components/primitives/calendar"
import { UIProvider, type UIProviderProps } from "@/lib/ui-provider"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

// A fixed month keeps the assertions about the week, not about today.
const month = new Date(2026, 4, 11)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(element: React.ReactElement, providerProps: Partial<UIProviderProps> = {}) {
  act(() => root.render(<UIProvider {...providerProps}>{element}</UIProvider>))
}

/** The first day of the week is the first column header the reader hears. */
function firstWeekday() {
  return container.querySelector("thead th")?.textContent?.trim().toLowerCase() ?? ""
}

test("the day grid opens the week on Monday in the Italian default tree", () => {
  render(<Calendar defaultMonth={month} today={month} />)

  expect(firstWeekday()).toMatch(/^lun/)
})

test("the first day the consumer states wins over the one of the locale", () => {
  render(<Calendar defaultMonth={month} today={month} weekStartsOn={0} />)

  expect(firstWeekday()).toMatch(/^dom/)
})

test("an English tree opens the week on Sunday", () => {
  render(<Calendar defaultMonth={month} today={month} />, { locale: "en-US" })

  expect(firstWeekday()).toMatch(/^su/)
})
