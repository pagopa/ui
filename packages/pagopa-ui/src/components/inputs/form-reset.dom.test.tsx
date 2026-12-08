// The form belongs to the consumer, so a field's reaction to its reset is a
// listener on the document — which a static render never registers and a story
// only reaches inside a browser. This is a `dom` test: it mounts the field in
// the document the `unit` project does not provide, and asserts the halves of
// the contract the story showed alone: the field goes back to its default and
// drops what the reader left behind, and the listener that does it is
// registered once, not once per render.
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

test("a controlled autocomplete replaces a stale query without remounting the input", () => {
  const field = (value: string) => (
    <React.StrictMode>
      <Autocomplete label="Comune" value={value} options={options} />
    </React.StrictMode>
  )
  render(field("roma"))
  const input = container.querySelector<HTMLInputElement>("input[role='combobox']")
  if (!input) throw new Error("Expected the field's input")
  expect(input.value).toBe("Roma")

  type(input, "rom")
  render(field("roma"))
  expect(input.value).toBe("rom")

  render(field("milano"))
  expect(input.value).toBe("Milano")
  render(field("roma"))
  expect(input.value).toBe("Roma")
  expect(container.querySelector("input[role='combobox']")).toBe(input)
})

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

test("a field the consumer binds with the form attribute is reset from outside its form", async () => {
  // The field is not a descendant of the form it belongs to: the `form`
  // attribute is the whole association, and the reset event it hears arrives
  // from an ancestor the field never renders inside.
  render(
    <>
      <form id="ricerca-comuni" aria-label="Ricerca comuni" />
      <Autocomplete
        form="ricerca-comuni"
        label="Comuni"
        name="comuni"
        multiple
        defaultValue={["roma"]}
        options={options}
      />
    </>,
  )
  const form = container.querySelector("form")
  if (!(form instanceof HTMLFormElement)) throw new Error("Expected the consumer's form")
  const input = container.querySelector<HTMLInputElement>("input[role='combobox']")
  if (!input) throw new Error("Expected the field's input")
  expect(input.form).toBe(form)
  const remove = container.querySelector<HTMLButtonElement>("button[aria-label*='Roma']")
  if (!remove) throw new Error("Expected the chip's remove button")

  act(() => remove.click())
  type(input, "mil")
  expect(chipLabels()).toEqual([])
  expect(input.value).toBe("mil")

  await reset(form)

  expect(chipLabels()).toEqual(["Roma"])
  expect(input.value).toBe("")
})

test("a form reset clears a selection the user made when the field had no default", async () => {
  render(
    <form aria-label="Ricerca comuni">
      <Autocomplete label="Comuni" name="comuni" multiple options={options} />
    </form>,
  )
  const form = container.querySelector("form")
  if (!(form instanceof HTMLFormElement)) throw new Error("Expected the consumer's form")
  const input = container.querySelector<HTMLInputElement>("input[role='combobox']")
  if (!input) throw new Error("Expected the field's input")
  expect(chipLabels()).toEqual([])

  // The listbox opens on the press a reader makes, not on a synthetic click.
  act(() => {
    input.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
  })
  const option = document.querySelector<HTMLElement>("[role='option']")
  if (!option) throw new Error("Expected the listbox to open")
  act(() => {
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))
    option.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
  expect(chipLabels()).toEqual(["Roma"])

  await reset(form)

  // Nothing was chosen when the form was built, so the reset goes back to
  // empty instead of keeping the reader's own choice.
  expect(chipLabels()).toEqual([])
  expect(input.value).toBe("")
})

test("the reset listener stays registered across renders of a date field", () => {
  const added = vi.spyOn(document, "addEventListener")
  const removed = vi.spyOn(document, "removeEventListener")
  const registrations = () => added.mock.calls.filter(([type]) => type === "reset").length
  const removals = () => removed.mock.calls.filter(([type]) => type === "reset").length

  function Harness() {
    const [step, setStep] = React.useState(0)
    return (
      <form aria-label="Prenotazione">
        <DatePickerField label="Data" name="data" defaultValue="2024-05-01" />
        <button type="button" aria-label="Ridisegna" onClick={() => setStep(step + 1)}>
          Passo {step}
        </button>
      </form>
    )
  }

  render(<Harness />)
  const redraw = container.querySelector<HTMLButtonElement>("button[aria-label='Ridisegna']")
  if (!redraw) throw new Error("Expected the harness button")
  expect(registrations()).toBe(1)

  for (let render = 0; render < 3; render += 1) act(() => redraw.click())

  // A listener torn down and re-attached on every render is the dependency bug
  // #227 names: the control keeps one binding for the life of the field.
  expect(registrations()).toBe(1)
  expect(removals()).toBe(0)
})
