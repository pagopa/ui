import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ProgressLoader } from "@/components/feedback/progress-loader"

describe("ProgressLoader", () => {
  it("draws the indeterminate bar through Progress instead of a second progressbar", () => {
    const html = renderToStaticMarkup(<ProgressLoader label="Elaborazione" />)

    expect(html.match(/role="progressbar"/g)).toHaveLength(1)
    expect(html).toContain('data-indeterminate=""')
    expect(html).not.toContain("aria-valuenow")
    expect(html).toContain('data-slot="progress-track"')
    expect(html).toContain('data-slot="progress-indicator"')
    expect(html).not.toContain('data-slot="progress-track-leading"')
    expect(html).toMatch(/data-slot="progress-indicator"[^>]*animate-\[pulse/)
  })

  it("announces the dictionary text, never the primitive's English default", () => {
    const html = renderToStaticMarkup(
      <ProgressLoader label="Elaborazione" indeterminateLabel="In corso" />,
    )

    expect(html).toContain('aria-valuetext="In corso"')
    expect(html).not.toContain("indeterminate progress")
  })

  it("keeps the determinate bar and its readout", () => {
    const html = renderToStaticMarkup(<ProgressLoader value={68} label="Invio documenti" />)

    expect(html).toContain('aria-valuenow="68"')
    expect(html).toContain("68%")
    expect(html).not.toContain("data-indeterminate")
  })
})
