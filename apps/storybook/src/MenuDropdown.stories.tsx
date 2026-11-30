import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import { Default as CancelIcon } from "@/components/icons/generated/cancel"

import { figmaEmbedUrl } from "@/catalog/figma/file"
import { expectFocusContrast, focusWithKeyboard } from "./support/a11y-contract"
import { MenuDropdown } from "@/components/inputs/menus"

const notifyMenuItem = fn()
const documentsMenuItem = fn()
const deleteMenuItem = fn()

const meta = {
  title: "Components/Inputs/MenuDropdown",
  component: MenuDropdown,
  args: {
    accessibleLabel: "Altre opzioni",
    // Source 3262:40787: text rows carry the 16/22 blue label and the full-bleed
    // 1px dividers, and the panel closes with the destructive row that leads with
    // its 24px `cancel` artwork.
    items: [
      { id: "notify", label: "Notifiche", onSelect: notifyMenuItem },
      { id: "documents", label: "Documenti", onSelect: documentsMenuItem },
      {
        id: "delete",
        label: "Elimina",
        icon: CancelIcon,
        destructive: true,
        onSelect: deleteMenuItem,
      },
    ],
  },
  argTypes: {
    items: { control: false },
    accessibleLabel: { control: "text" },
  },
  parameters: {
    design: { type: "figma", url: figmaEmbedUrl("3262:40787") },
    docs: {
      description: {
        component:
          "Icon menu for secondary actions: the control has a dedicated accessible name and does not depend on the visible text.",
      },
      subtitle: "Figma: MenuDropDown",
    },
  },
} satisfies Meta<typeof MenuDropdown>

export default meta
type Story = StoryObj<typeof meta>

// The source panel (`3262:40787`): six text rows with the full-bleed 1px
// dividers, closed by the destructive row that leads with its 24px `cancel`
// artwork. The mockup repeats one row; the fixture keeps the count so the panel
// is the source's content-driven sample.
const sourceItems = ["first", "second", "third", "fourth", "fifth", "sixth"].map((id) => ({
  id,
  label: "Value",
  onSelect: () => undefined,
}))

export const SourcePanel: Story = {
  tags: ["color-pinned"],
  args: {
    items: [
      ...sourceItems,
      {
        id: "cancel",
        label: "Value",
        // Source row: the destructive action leads with the 24px `cancel`
        // artwork, so the fixture uses the design system's own icon; the public
        // `icon` prop paints any component it receives with the destructive
        // colour.
        leading: <CancelIcon size={24} />,
        destructive: true,
        onSelect: () => undefined,
      },
    ],
  },
  render: (args) => (
    <div className="pui:w-[274px] pui:max-w-full">
      <MenuDropdown {...args} />
    </div>
  ),
}

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole("button", { name: "Altre opzioni" })
    await userEvent.click(trigger)
    const menu = await screen.findByRole("menu")
    await userEvent.click(within(menu).getByRole("menuitem", { name: /Notifiche/ }))
    await expect(notifyMenuItem).toHaveBeenCalled()
    await expect(deleteMenuItem).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(document.querySelector("[data-aria-hidden]")).not.toBeInTheDocument(),
    )
    // The source MenuDropdown (3262:40787) is the open panel: leave the preview
    // in that state so the primary story shows the menu, not just the trigger.
    await userEvent.click(trigger)
    await screen.findByRole("menu")
  },
}

// Forced colours drops the tinted highlight, so the row the keyboard is on has
// to be painted with the system Highlight. A no-op in the default pass and a
// real check in the forced-colours one, which is where the class has to hold.
function expectHighlightPaint(item: HTMLElement, popup: HTMLElement) {
  if (!window.matchMedia("(forced-colors: active)").matches) return
  const own = getComputedStyle(item).backgroundColor
  const around = getComputedStyle(popup).backgroundColor
  expect(own, "the highlighted row keeps no paint of its own in forced colors").not.toBe(around)
  expect(own, "the highlighted row is transparent in forced colors").not.toBe("rgba(0, 0, 0, 0)")
}

// The menu is reachable, drivable and dismissible from the keyboard alone: the
// trigger is in the tab order with a visible focus cue, the popup announces the
// `menu`/`menuitem` pair the rows render, arrows move the highlight, Enter runs
// the highlighted action and Escape closes and hands focus back to the trigger.
const keyboardSelect = fn()

export const KeyboardOnly: Story = {
  args: {
    items: [
      { id: "notify", label: "Notifiche", onSelect: () => keyboardSelect("notify") },
      { id: "documents", label: "Documenti", onSelect: () => keyboardSelect("documents") },
    ],
  },
  play: async ({ canvasElement }) => {
    keyboardSelect.mockClear()
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole("button", { name: "Altre opzioni" })

    await focusWithKeyboard(trigger)
    await expectFocusContrast(trigger)

    await userEvent.keyboard("{Enter}")
    const menu = await screen.findByRole("menu")
    const rows = within(menu).getAllByRole("menuitem")
    await expect(rows).toHaveLength(2)
    // Opening from the keyboard puts the user on the first row, so the whole
    // path is arrows and Enter, never a pointer.
    await waitFor(() => expect(rows[0]).toHaveFocus())
    expectHighlightPaint(rows[0], menu)
    await userEvent.keyboard("{ArrowDown}")
    await waitFor(() => expect(rows[1]).toHaveFocus())
    await userEvent.keyboard("{ArrowUp}")
    await waitFor(() => expect(rows[0]).toHaveFocus())
    await userEvent.keyboard("{ArrowDown}")

    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(keyboardSelect).toHaveBeenCalledWith("documents"))
    await expect(keyboardSelect).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())

    await userEvent.keyboard("{ArrowDown}")
    await screen.findByRole("menu")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  },
}
