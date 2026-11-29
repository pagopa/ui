// The seams a consumer meets only outside the workspace: the shipped reset on a
// page without Tailwind, one id-scoped glyph drawn twice (the first hidden), the
// `.pagopa-icon` hook, a theme scope reaching a portal, and the two message
// dictionaries with no language leaking into the other.
import assert from "node:assert/strict"
import { test } from "@playwright/test"
import { consumerUse, openConsumer } from "./support.mjs"

test.use(consumerUse)

test("seams: the packed artifact keeps its reset, its glyph ids, its icons, its theme scope and its two languages", async ({
  page,
}) => {
  const { errors } = await openConsumer(page)

  // The shipped stylesheet starts with a scoped reset, so the components keep
  // their anatomy on a host page that ships no preflight at all: a footer list
  // draws no markers and no indentation, and a field input keeps the shipped
  // border and the host font instead of the user-agent control paint.
  const footerList = page.locator('[data-testid="consumer-chrome"] [data-slot="footer"] ul').first()
  await footerList.waitFor()
  const footer = await footerList.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      listStyleType: style.listStyleType,
      margin: style.margin,
      paddingInlineStart: style.paddingInlineStart,
    }
  })
  assert.equal(footer.listStyleType, "none", "the packed footer list lost its marker reset")
  assert.equal(footer.margin, "0px", "the packed footer list lost its margin reset")
  assert.equal(footer.paddingInlineStart, "0px", "the packed footer list kept a UA indent")

  const fieldInput = page.locator('[data-slot="input"]').first()
  await fieldInput.waitFor()
  const field = await fieldInput.evaluate((element) => {
    const style = getComputedStyle(element)
    const host = element.parentElement ?? element
    return {
      borderStyle: style.borderStyle,
      borderWidth: style.borderWidth,
      fontFamily: style.fontFamily,
      hostFont: getComputedStyle(host).fontFamily,
    }
  })
  assert.equal(field.borderStyle, "solid", "the packed field input fell back to the UA border")
  assert.equal(field.borderWidth, "1px", "the packed field input lost its border width")
  assert.equal(field.fontFamily, field.hostFont, "the packed field input did not inherit its font")

  // One glyph drawn twice: the clip path is scoped per instance, so the copy the
  // reader sees resolves its own defs and not the ink of the hidden first copy,
  // and both ids stay unique in the document.
  const ids = await page.evaluate(() => {
    const read = (testId) =>
      document
        .querySelector(`[data-testid="${testId}"] svg`)
        ?.querySelector("clipPath")
        ?.getAttribute("id") ?? null
    const hidden = read("consumer-duplicate-icon-hidden")
    const visible = read("consumer-duplicate-icon-visible")
    const visibleClip = document
      .querySelector('[data-testid="consumer-duplicate-icon-visible"] svg')
      ?.getAttribute("clip-path")
    return {
      hidden,
      visible,
      visibleClip,
      hiddenIds: hidden === null ? -1 : document.querySelectorAll(`[id="${hidden}"]`).length,
      visibleIds: visible === null ? -1 : document.querySelectorAll(`[id="${visible}"]`).length,
    }
  })
  assert.ok(ids.hidden, "the packed glyph lost its scoped clip path")
  assert.ok(ids.visible, "the packed glyph lost its scoped clip path")
  assert.notEqual(ids.hidden, ids.visible, "two instances of one glyph share a clip id")
  assert.equal(ids.visibleIds, 1, "the visible glyph resolves a duplicated clip id")

  // `.pagopa-icon` is the hook that keeps library glyphs out of a host's own
  // `svg:not(.pagopa-icon)` defaults, and a decorative glyph announces nothing.
  const iconShells = page.getByRole("region", { name: "Icone locali" }).locator("svg.pagopa-icon")
  assert.ok((await iconShells.count()) >= 2, "the packed glyphs lost the pagopa-icon hook")
  for (const index of [0, 1]) {
    const shell = iconShells.nth(index)
    assert.equal(await shell.getAttribute("aria-hidden"), "true")
    assert.equal(await shell.getAttribute("role"), null)
    assert.equal(await shell.getAttribute("data-slot"), "icon")
  }

  // The dictionary is what a component renders, and each scope renders its own
  // alone: the English provider shows the English phrase and no Italian word of
  // it, next to the Italian provider that keeps the default.
  const italianTag = page.getByTestId("consumer-locale-it")
  const englishTag = page.getByTestId("consumer-locale-en")
  assert.equal((await italianTag.textContent())?.trim(), "EVENTO RETTIFICATO")
  assert.equal((await englishTag.textContent())?.trim(), "RECTIFIED EVENT")
  assert.doesNotMatch(await englishTag.textContent(), /rettificato/i)

  // A theme scope reaches a portalled dialog: the custom property and the class
  // the provider was given land on the shared portal root, so the content the
  // dialog portals paints with them instead of with the page's defaults.
  await page.getByTestId("consumer-theme-inline").waitFor()
  assert.equal(
    await page
      .getByTestId("consumer-theme-inline")
      .evaluate((element) => getComputedStyle(element).color),
    "rgb(0, 90, 212)",
  )
  await page.getByRole("button", { name: "Apri dialogo a tema" }).click()
  const portal = page.getByTestId("consumer-theme-portal")
  await portal.waitFor()
  const portalled = await portal.evaluate((element) => {
    const host = element.closest("[data-pagopa-ui-portal-root]")
    return {
      property: getComputedStyle(element).getPropertyValue("--pui-primary").trim(),
      scoped: host?.classList.contains("consumer-theme-scope") ?? false,
    }
  })
  assert.equal(portalled.scoped, true, "the provider class did not reach the portal root")
  assert.equal(
    portalled.property,
    "rgb(0, 90, 212)",
    "the provider theme did not reach the portalled dialog",
  )
  await page.keyboard.press("Escape")

  // The day grid stays the library's dependency: the imported runtime locales
  // carry their own code, so a consumer themes a calendar without adding
  // `react-day-picker` to its own manifest.
  assert.equal((await page.getByTestId("consumer-calendar-locale-it").textContent())?.trim(), "it")
  assert.equal(
    (await page.getByTestId("consumer-calendar-locale-en").textContent())?.trim(),
    "en-US",
  )

  assert.deepEqual(errors, [], `the consumer page reported errors: ${errors.join("; ")}`)
})
