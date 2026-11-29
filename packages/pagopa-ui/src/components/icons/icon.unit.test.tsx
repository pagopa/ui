import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import type { FigmaIconName } from "pagopa-ui-artwork"

import mailErrorSource from "./generated/mail-error.tsx?raw"

import * as add from "./generated/add"
import * as mailError from "./generated/mail-error"
import { Icon } from "./icon"
import { PagoPAIcon } from "./PagoPAIcon"

function Glyph(props: React.SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" {...props} />
}

const markup = (element: React.ReactElement) => renderToStaticMarkup(element)

describe("Icon sizing", () => {
  it("paints `size` in the presentation attributes, never an inline style", () => {
    const html = markup(<Icon source={Glyph} size={16} />)
    expect(html).toContain('width="16"')
    expect(html).toContain('height="16"')
    expect(html).not.toContain("style=")
  })

  it("lets className size the glyph past the default box", () => {
    const html = markup(<Icon source={Glyph} className="pui:size-3.5" />)
    expect(html).toContain("pui:size-3.5")
    // A class beats a presentation attribute, so no inline style may pin 24px.
    expect(html).not.toContain("style=")
  })

  it("hands the caller style through as written", () => {
    const html = markup(<Icon source={Glyph} style={{ pointerEvents: "none" }} />)
    expect(html).toContain("pointer-events:none")
    expect(html).not.toContain("width:24px")
  })
})

describe("PagoPAIcon host contract", () => {
  const name: FigmaIconName = "check"

  it("forwards style and svg attributes to the rendered glyph", () => {
    const html = markup(
      <PagoPAIcon
        name={name}
        data-testid="glyph"
        style={{ pointerEvents: "none" }}
        className="probe"
      />,
    )
    expect(html).toContain('data-testid="glyph"')
    expect(html).toContain("pointer-events:none")
    expect(html).toContain("probe")
  })
})

describe("PagoPAIcon unknown input", () => {
  const withWarning = (render: () => string) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const html = render()
    // `mockRestore` drops the recorded calls, so read them before restoring.
    const messages = warn.mock.calls.map(([message]) => String(message))
    warn.mockRestore()
    return { html, messages }
  }

  it("renders nothing and warns when the name misses the catalogue", () => {
    const { html, messages } = withWarning(() =>
      markup(
        // A name built at runtime reaches the component as a plain string.
        // @ts-expect-error — the public union cannot express it.
        <PagoPAIcon name="not-a-published-icon" />,
      ),
    )
    expect(html).toBe("")
    expect(messages.some((message) => message.includes("not-a-published-icon"))).toBe(true)
  })

  it("throws when the variant is not published, as the packed check pins", () => {
    expect(() =>
      markup(
        // @ts-expect-error — the public union cannot express a runtime variant.
        <PagoPAIcon name="check" variant="missing" />,
      ),
    ).toThrow(/has no source asset for variant "missing"/)
  })
})

describe("Published glyph contract", () => {
  // `@pagopa/ui/icons/<slug>` resolves to the module the registry reads, so the
  // component a consumer imports has to be the drawing *inside* the shell: the
  // same box, decoration default and `pagopa-icon` hook `Icon` owns.
  it("carries the shell on a subpath import", () => {
    const html = markup(<add.Default className="probe" size={16} data-testid="glyph" />)
    expect(html).toContain("pagopa-icon")
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('width="16"')
    expect(html).toContain('height="16"')
    expect(html).toContain("probe")
    expect(html).toContain('data-testid="glyph"')
  })

  it("renders what `PagoPAIcon` renders for the same source variant", () => {
    // Each published root keeps its own slot name, so the comparison drops the
    // one attribute that is meant to differ and pins both values instead.
    const drawing = (html: string) => html.replace(/ data-slot="[^"]*"/, "")
    expect(drawing(markup(<add.Default />))).toBe(drawing(markup(<PagoPAIcon name="add" />)))
    expect(drawing(markup(<add.Small />))).toBe(
      drawing(markup(<PagoPAIcon name="add" variant="small" />)),
    )
    expect(markup(<add.Default />)).toContain('data-slot="icon"')
    expect(markup(<PagoPAIcon name="add" />)).toContain('data-slot="pago-pa-icon"')
  })

  it("announces the glyph through `label` when the caller gives it one", () => {
    const html = markup(<add.Default decorative={false} label="Aggiungi" />)
    expect(html).toContain('aria-label="Aggiungi"')
    expect(html).toContain('role="img"')
    expect(html).not.toContain("aria-hidden")
  })
})

describe("Generated artwork", () => {
  it("keeps a glyph's definition ids inside its own instance", () => {
    const html = markup(
      <>
        <mailError.Default />
        <mailError.Default />
      </>,
    )
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)
    // `mail_error` is the one glyph whose artwork keeps a clip path, so it is
    // the only one that can collide at all.
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    const references = [...html.matchAll(/clip-path="url\(#([^)]+)\)"/g)].map(([, id]) => id)
    // Each instance points at its own definition, in order.
    expect(references).toEqual(ids)
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]+$/)
  })

  it("sanitises the id React hands a client render", () => {
    // A server render already yields `_R_0_`; a browser render yields «r0», and
    // `url(#…)` cannot resolve an id carrying the guillemets. The generated
    // binding, not the renderer, has to strip them.
    expect(mailErrorSource).toContain('const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")')
  })

  it("ships no mask, and no identity wrapper around the paint", () => {
    for (const Variant of Object.values(add.variants)) {
      const html = markup(<Variant />)
      expect(html).not.toContain("<mask")
      expect(html).not.toContain("matrix(1 0 0 1 0 0)")
      // No definition at all, so nothing to namespace (`data-figma-node-id` is
      // attributed, not a DOM id).
      expect(html).not.toMatch(/ id="/)
    }
  })
})
