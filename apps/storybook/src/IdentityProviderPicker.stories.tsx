import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, userEvent, within } from "storybook/test"

import {
  IdentityProviderPicker,
  IdentityProviderPickerRow,
  type IdentityProviderPickerOption,
} from "@/components/composites/identity-provider-picker"
import { figmaEmbedUrl } from "@/catalog/figma/file"

import arubaLogo from "./assets/idp-logos/aruba-id.png"
import etnaLogo from "./assets/idp-logos/etna-id.png"
import infocertLogo from "./assets/idp-logos/infocert-id.png"
import infoCameraLogo from "./assets/idp-logos/info-camera.png"
import intesiLogo from "./assets/idp-logos/intesi-group.png"
import lepidaLogo from "./assets/idp-logos/lepida-id.png"
import namirialLogo from "./assets/idp-logos/namirial-id.png"
import posteLogo from "./assets/idp-logos/poste-id.png"
import sielteLogo from "./assets/idp-logos/sielte-id.png"
import spidItaliaLogo from "./assets/idp-logos/spid-italia.png"
import teamsystemLogo from "./assets/idp-logos/teamsystem-id.png"
import timLogo from "./assets/idp-logos/tim-id.png"
import idModuleGuide from "./guides/id-module.md?raw"

const providerOptions: readonly IdentityProviderPickerOption[] = [
  { id: "poste-id", label: "POSTE ID", logo: sourceLogo(posteLogo), href: "#poste-id" },
  { id: "infocert-id", label: "INFOCERT ID", logo: sourceLogo(infocertLogo), href: "#infocert-id" },
  { id: "aruba-id", label: "ARUBA ID", logo: sourceLogo(arubaLogo), href: "#aruba-id" },
  { id: "lepida-id", label: "LEPIDA ID", logo: sourceLogo(lepidaLogo), href: "#lepida-id" },
  { id: "sielte-id", label: "SIELTE ID", logo: sourceLogo(sielteLogo), href: "#sielte-id" },
  {
    id: "namirial-id",
    label: "NAMIRIAL ID",
    logo: sourceLogo(namirialLogo),
    href: "#namirial-id",
  },
  { id: "tim-id", label: "TIM ID", logo: sourceLogo(timLogo), href: "#tim-id" },
  {
    id: "spid-italia",
    label: "SPID ITALIA",
    logo: sourceLogo(spidItaliaLogo),
    href: "#spid-italia",
  },
  { id: "etna-id", label: "ETNA ID", logo: sourceLogo(etnaLogo), href: "#etna-id" },
  {
    id: "info-camera",
    label: "ID INFOCAMERA",
    logo: sourceLogo(infoCameraLogo),
    href: "#info-camera",
  },
  {
    id: "intesi-group",
    label: "INTESI GROUP",
    logo: sourceLogo(intesiLogo),
    href: "#intesi-group",
  },
  {
    id: "teamsystem-id",
    label: "TEAMSYSTEM ID",
    logo: sourceLogo(teamsystemLogo),
    href: "#teamsystem-id",
  },
]

function sourceLogo(src: string) {
  return (
    <img
      alt=""
      className="pui:block pui:max-h-full pui:max-w-full pui:object-contain"
      height={28}
      src={src}
      width={115}
    />
  )
}

const meta = {
  title: "Components/Composites/IdentityProviderPicker",
  component: IdentityProviderPicker,
  args: {
    title: "Scegli il tuo SPID",
    onClose: fn(),
    providers: providerOptions,
  },
  argTypes: {
    closeLabel: { control: "text" },
    onClose: { control: false },
    providers: { control: false },
  },
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    docs: {
      description: {
        component: idModuleGuide,
      },
      subtitle: "Figma: IDModule",
    },
  },
} satisfies Meta<typeof IdentityProviderPicker>

export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {
  parameters: {
    // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
    a11yContract: { reflow: false },
    design: { type: "figma", url: figmaEmbedUrl("731:20386") },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    const closeButton = canvas.getByRole("button", { name: "Chiudi" })
    const firstProvider = canvas.getByRole("link", { name: "POSTE ID" })

    await userEvent.tab()
    await expect(closeButton).toHaveFocus()
    await userEvent.keyboard("{Enter}")
    await expect(args.onClose).toHaveBeenCalledTimes(1)
    await userEvent.tab()
    await expect(firstProvider).toHaveFocus()
    await expect(firstProvider).toHaveAttribute("href", "#poste-id")
    firstProvider.blur()
    await expect(firstProvider).not.toHaveFocus()
  },
}

// The module measures its own box: the same two columns render the two builds
// with no device prop and no viewport of their own. Each column names its
// landmark differently, so the two modules stay distinguishable.
export const ContainerResponsive: Story = {
  parameters: {
    // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
    a11yContract: { reflow: false },
    design: { type: "figma", url: figmaEmbedUrl("731:20386") },
  },
  render: (args) => (
    <div className="pui:flex pui:flex-col pui:gap-6">
      <div className="pui:w-(--container-compact)" data-column="narrow">
        <IdentityProviderPicker {...args} />
      </div>
      <div className="pui:w-(--container-narrow)" data-column="wide">
        <IdentityProviderPicker {...args} title="Scegli un altro SPID" />
      </div>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const build = (column: string) => {
      const module = canvasElement.querySelector<HTMLElement>(
        `[data-column="${column}"] [data-id-module]`,
      )
      const header = module?.querySelector<HTMLElement>("[data-id-module-header]")
      const title = module?.querySelector<HTMLElement>("[data-id-module-title]")
      if (!module || !header || !title) throw new Error(`Expected the ${column} module`)
      return {
        width: Math.round(module.getBoundingClientRect().width),
        header: Math.round(header.getBoundingClientRect().height),
        titleSize: getComputedStyle(title).fontSize,
      }
    }

    // The viewport is wide here and the narrow column is not: the build has to
    // follow the box, so the module fills the 448 column and keeps the narrow
    // header instead of taking the 410 desktop width off the viewport.
    const narrow = build("narrow")
    const wide = build("wide")

    await expect(narrow.width).toBe(448)
    await expect(wide.width).toBe(410)
    await expect(wide.header).toBeGreaterThan(narrow.header)
    await expect(wide.titleSize).not.toBe(narrow.titleSize)

    // Narrowing the viewport below both columns must not change either build:
    // the same two boxes land on the same two widths.
    const page = await viewportController()
    if (!page) return
    const previous = { width: window.innerWidth, height: window.innerHeight }
    try {
      await applyViewport(400, 900)
      await expect(build("narrow").width).toBe(448)
      await expect(build("wide").width).toBe(410)
    } finally {
      await applyViewport(previous.width, previous.height)
    }
  },
}

export const SingleProvider: Story = {
  parameters: {
    // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
    a11yContract: { reflow: false },
    design: { type: "figma", url: figmaEmbedUrl("731:20386") },
  },
  render: () => (
    <div className="pui:w-80 pui:px-1">
      <IdentityProviderPickerRow {...providerOptions[0]} />
    </div>
  ),
}

export const ConfigurableHeading: Story = {
  // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
  parameters: { a11yContract: { reflow: false } },
  args: { titleAs: "h3" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The caller owns the outline: the module title renders at the requested
    // level instead of a fixed h2.
    await expect(canvas.getByRole("heading", { level: 3 })).toBeVisible()
    await expect(canvas.queryByRole("heading", { level: 2 })).not.toBeInTheDocument()
  },
}

// The browser provider resizes the page inside the test runner only; the
// interactive Storybook has no page controller and the check is skipped there.
async function viewportController() {
  const module = await import("@vitest/browser/context").catch(() => undefined)
  return module?.page
}

async function applyViewport(width: number, height: number) {
  const page = await viewportController()
  await page?.viewport(width, height)
  for (let frame = 0; frame < 60; frame += 1) {
    if (window.innerWidth === width && window.innerHeight === height) break
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
  }
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
  )
}

// The module fills its box below the narrow container step and keeps the
// source's 410px above it, whatever the viewport is.
export const ResponsiveWidth: Story = {
  parameters: {
    layout: "fullscreen",
    // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
    a11yContract: { reflow: false },
  },
  play: async ({ canvasElement }) => {
    const module = canvasElement.querySelector<HTMLElement>("[data-id-module]")
    if (!module) throw new Error("Expected the ID module")
    const page = await viewportController()
    if (!page) return
    const previous = { width: window.innerWidth, height: window.innerHeight }
    const measured = () => Math.round(module.getBoundingClientRect().width)
    const available = () => Math.round(canvasElement.getBoundingClientRect().width)
    try {
      for (const width of [320, 500, 600]) {
        await applyViewport(width, 900)
        await expect(measured()).toBe(available())
      }
      for (const width of [700, 900, 1200, 1440]) {
        await applyViewport(width, 900)
        await expect(measured()).toBe(410)
      }
    } finally {
      await applyViewport(previous.width, previous.height)
    }
  },
}
