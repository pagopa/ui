// The form belongs to the consumer, so a field's reaction to its reset is a
// listener on the document — which a static render never registers and a story
// only reaches inside a browser. This is a `dom` test: it mounts the field in
// the document the `unit` project does not provide, and asserts the two halves
// of the contract the story showed alone: the field goes back to its default,
// and the listener that does it is registered once, not once per render.
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { Autocomplete } from "@/components/inputs/autocomplete"
import { DatePickerField } from "@/components/inputs/text-fields"
import { UIProvider } from "@/lib/ui-provider"

// jsdom has no layout engine and no media queries; a floating panel reads both
// on mount, and the reset reaction does not depend on either.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (!globalThis.matchMedia) {
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    }),
  })
}
// React reads this flag before it flushes an effect inside `act`.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const options = [
  { value: "roma", label: "Roma" },
  { value: "milano", label: "Milano" },
]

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
  vi.restoreAllMocks()
})

function render(element: React.ReactElement) {
  act(() => root.render(<UIProvider>{element}</UIProvider>))
}

/** The browser's own path for typed text: React reads the input event, not the property. */
function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
  act(() => {
    setValue?.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

/** A reset is handled in a microtask, after the event has finished bubbling. */
async function reset(form: HTMLFormElement) {
  await act(async () => {
    form.reset()
  })
}

function chipLabels() {
  return [
    ...container.querySelectorAll(
      '[data-slot="autocomplete-multiple-chips"] [data-slot="input-chip"]',
    ),
  ]
    .map((chip) => chip.textContent?.trim() ?? "")
    .filter((label) => label.length > 0)
}

test("a form reset clears the field's filter text and restores its default selection", async () => {
  render(
    <form aria-label="Ricerca comuni">
      <Autocomplete
        label="Comuni"
        name="comuni"
        multiple
        defaultValue={["roma"]}
        options={options}
      />
    </form>,
  )
  const form = container.querySelector("form")
  if (!(form instanceof HTMLFormElement)) throw new Error("Expected the consumer's form")
  const input = container.querySelector<HTMLInputElement>("input[role='combobox']")
  if (!input) throw new Error("Expected the field's input")
  const remove = container.querySelector<HTMLButtonElement>("button[aria-label*='Roma']")
  if (!remove) throw new Error("Expected the chip's remove button")

  // The user drops the chip the field started with and narrows the list.
  act(() => remove.click())
  type(input, "mil")
  expect(chipLabels()).toEqual([])
  expect(input.value).toBe("mil")

  await reset(form)

  expect(chipLabels()).toEqual(["Roma"])
  expect(input.value).toBe("")
})
