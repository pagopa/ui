import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DatePicker } from "./date-picker"

function markup() {
  return renderToStaticMarkup(
    <DatePicker
      label="Seleziona una data"
      onCancel={() => undefined}
      onConfirm={() => undefined}
    />,
  )
}

describe("DatePicker server render", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("renders the same markup whatever the clock says", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 15))
    const server = markup()
    // A server and a client can sit on either side of midnight, in two time
    // zones: the first render must not bake either clock into the tree.
    vi.setSystemTime(new Date(2026, 3, 20))

    expect(markup()).toBe(server)
  })

  it("pins the month the caller states, clock or not", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 3, 20))

    const html = renderToStaticMarkup(
      <DatePicker
        label="Seleziona una data"
        value={new Date(2026, 4, 14)}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    )

    expect(html).toContain("maggio 2026")
  })
})
