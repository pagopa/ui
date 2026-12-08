import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test"

import { expectFocusContrast, focusWithKeyboard } from "./support/a11y-contract"

import { MultiSelectField } from "@/components/inputs/multi-select-field"
import { Default as AccountBalanceIcon } from "@/components/icons/generated/account-balance"

const serviceOptions = [
  { value: "tributi", label: "Tributi locali" },
  { value: "scuola", label: "Servizi scolastici" },
  { value: "mobilita", label: "Mobilità" },
  { value: "anagrafe", label: "Servizi anagrafici" },
]

import selectGuide from "./guides/select-choices.md?raw"

const meta = {
  title: "Components/Inputs/MultiSelectField",
  component: MultiSelectField,
  args: {
    label: "Servizi di interesse",
    options: serviceOptions,
    defaultValue: ["tributi", "scuola"],
    description: "Puoi scegliere più opzioni.",
  },
  argTypes: {
    options: { control: false },
    action: { control: false },
    onValueChange: { control: false },
  },
  parameters: {
    docs: {
      description: {
        component: `Multi-select with a listbox whose selection is announced: the trigger summarises the chosen labels, the arrows and Home/End move focus, Enter toggles the option.

${selectGuide}`,
      },
    },
  },
} satisfies Meta<typeof MultiSelectField>

export default meta
type Story = StoryObj<typeof meta>

// Source frame: 274x48 (`617:19990`). The story carries the source width.
export const Playground: Story = {
  args: { leadingIcon: <AccountBalanceIcon size={24} /> },
  // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
  parameters: { a11yContract: { reflow: false } },
  render: (args) => (
    <div className="pui:w-68 pui:max-w-full">
      <MultiSelectField {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const categories = canvas.getByRole("combobox", { name: /Servizi di interesse/ })
    await userEvent.click(categories)
    const listbox = await screen.findByRole("listbox", { name: "Servizi di interesse" })
    const firstOption = within(listbox).getByRole("option", { name: "Tributi locali" })
    await expect(firstOption).toHaveAttribute("aria-selected", "true")
    await userEvent.keyboard("{Home}")
    await waitFor(() => expect(firstOption).toHaveFocus())
    await userEvent.keyboard("{Enter}")
    await expect(firstOption).toHaveAttribute("aria-selected", "false")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument())
  },
}

const keyboardSelect = fn()

// The chip control is a pointer removal, so the keyboard removes the last
// selection from the trigger instead: the source has one button per field and a
// nested button would not be reachable by assistive technology anyway.
export const ChipKeyboardRemoval: Story = {
  args: {
    defaultValue: ["tributi", "scuola", "mobilita"],
    onValueChange: keyboardSelect,
  },
  render: (args) => (
    <div className="pui:w-68 pui:max-w-full">
      <MultiSelectField {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole("combobox", { name: /Servizi di interesse/ })
    const chips = () => trigger.querySelectorAll('[data-slot="multi-select-chip"]')
    const texts = (nodes: NodeListOf<Element>) => [...nodes].map((chip) => chip.textContent)

    await expect(chips()).toHaveLength(3)
    await expect(texts(chips())).toEqual(["Tributi locali", "Servizi scolastici", "Mobilità"])
    // Reached, operated and left with the keyboard alone.
    await focusWithKeyboard(trigger)
    await expectFocusContrast(trigger)
    await userEvent.keyboard("{Backspace}")
    await waitFor(() => expect(chips()).toHaveLength(2))
    await expect(keyboardSelect).toHaveBeenLastCalledWith(["tributi", "scuola"])
    await expect(texts(chips())).toEqual(["Tributi locali", "Servizi scolastici"])
    // Delete is the same removal, so a keyboard without Backspace is covered.
    await userEvent.keyboard("{Delete}")
    await waitFor(() => expect(chips()).toHaveLength(1))
    await expect(keyboardSelect).toHaveBeenLastCalledWith(["tributi"])
    await userEvent.tab()
    await expect(trigger).not.toHaveFocus()
  },
}

// The field's three frame states. The invalid one is the destructive stroke,
// and opening the listbox thickens the frame without taking the error's colour
// away: the reader keeps seeing what is wrong while choosing the value that
// clears it.
export const InvalidFrame: Story = {
  // It asserts the destructive stroke itself, which forced colours replaces.
  tags: ["color-pinned"],
  args: { defaultValue: [], description: undefined },
  render: ({ label, options }) => (
    <div className="pui:grid pui:w-68 pui:max-w-full pui:gap-6">
      <MultiSelectField label={label} options={options} />
      <MultiSelectField
        label={label}
        options={options}
        error="Seleziona almeno un servizio per continuare."
      />
      <MultiSelectField label={label} options={options} disabled />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const [plain, invalid] = canvas.getAllByRole("combobox", { name: /Servizi di interesse/ })
    const stroke = (element: HTMLElement) => getComputedStyle(element).borderTopColor
    const invalidStroke = stroke(invalid)
    await expect(invalidStroke).not.toBe(stroke(plain))

    await userEvent.click(invalid)
    await screen.findByRole("listbox", { name: "Servizi di interesse" })
    const open = getComputedStyle(invalid)
    // The error survives the open state, which only states the width.
    await expect(open.borderTopColor).toBe(invalidStroke)
    await expect(open.borderTopWidth).toBe("2px")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument())
  },
}

function FocusableMultiSelectField() {
  const ref = React.useRef<HTMLButtonElement>(null)
  return (
    <div className="pui:grid pui:w-68 pui:max-w-full pui:gap-2">
      <p id="servizi-note">Puoi selezionare più di un servizio.</p>
      <MultiSelectField
        ref={ref}
        className="pui:min-w-0"
        data-testid="servizi"
        aria-describedby="servizi-note"
        label="Servizi di interesse"
        options={serviceOptions}
      />
      <button type="button" onClick={() => ref.current?.focus()}>
        Vai al campo
      </button>
    </div>
  )
}

export const HostAttributes: Story = {
  render: () => <FocusableMultiSelectField />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId("servizi")).toHaveClass("pui:min-w-0")
    const trigger = canvas.getByRole("combobox", { name: /Servizi di interesse/ })
    // The caller's description joins the field's own, on the control.
    await expect(trigger).toHaveAttribute("aria-describedby", expect.stringMatching(/servizi-note/))
    await userEvent.click(canvas.getByRole("button", { name: "Vai al campo" }))
    await expect(trigger).toHaveFocus()
  },
}
