import * as React from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, screen, userEvent, waitFor, within } from "storybook/test"

import { figmaEmbedUrl } from "@/catalog/figma/file"
import { Default as AccountBalanceIcon } from "@/components/icons/generated/account-balance"
import { Autocomplete } from "@/components/inputs/autocomplete"
import { DatePickerField } from "@/components/inputs/text-fields"
import { MultiSelectField } from "@/components/inputs/multi-select-field"
import { SelectField } from "@/components/inputs/select-field"

const municipalities = [
  { value: "roma", label: "Roma" },
  { value: "milano", label: "Milano" },
  { value: "napoli", label: "Napoli" },
  { value: "torino", label: "Torino" },
  { value: "palermo", label: "Palermo" },
]

const serviceOptions = [
  { value: "tributi", label: "Tributi locali" },
  { value: "scuola", label: "Servizi scolastici" },
  { value: "mobilita", label: "Mobilità" },
  { value: "anagrafe", label: "Servizi anagrafici" },
]

import selectGuide from "./guides/select-choices.md?raw"

const meta = {
  title: "Components/Inputs/SelectField",
  component: SelectField,
  args: {
    label: "Provincia",
    options: [
      { value: "rm", label: "Roma" },
      { value: "mi", label: "Milano" },
      { value: "to", label: "Torino" },
    ],
  },
  argTypes: {
    options: { control: false },
    action: { control: false },
    onValueChange: { control: false },
  },
  parameters: {
    design: { type: "figma", url: figmaEmbedUrl("602:9417") },
    docs: {
      description: {
        component: `Single-select field with an associated label, validation state and native trigger; the option shows a label and rich content, and the value stays controlled by the application.

${selectGuide}`,
      },
    },
  },
} satisfies Meta<typeof SelectField>

export default meta
type Story = StoryObj<typeof meta>

// Source frame: 274x48 (`602:9418`). The story carries the source width.
export const Playground: Story = {
  render: (args) => (
    <div className="pui:w-68 pui:max-w-full">
      <SelectField {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const typology = canvas.getByRole("combobox", { name: /Provincia/ })
    await userEvent.click(typology)
    await userEvent.click(await screen.findByRole("option", { name: "Milano" }))
    await expect(typology).toHaveTextContent("Milano")
  },
}

export const WithValidation: Story = {
  args: { error: "Seleziona una provincia per continuare.", required: true },
}

// The axe pass runs after `play`, so the overlay is scanned only if the story
// ends with it open. This one does: the listbox, its options and the group
// labels are the surface the closed trigger never shows.
export const OpenListboxAudit: Story = {
  render: (args) => (
    <div className="pui:w-68 pui:max-w-full">
      <SelectField {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const typology = within(canvasElement).getByRole("combobox", { name: /Provincia/ })
    await userEvent.click(typology)
    await expect(await screen.findByRole("option", { name: "Torino" })).toBeVisible()
  },
}

export const SelectionControls: Story = {
  render: () => (
    <div className="pui:grid pui:max-w-xl pui:grid-cols-[minmax(0,1fr)] pui:gap-6">
      <Autocomplete label="Comune di residenza" options={municipalities} />
      <SelectField label="Tipologia" options={serviceOptions} />
      <MultiSelectField label="Categorie" options={serviceOptions} defaultValue={["mobilita"]} />
      <DatePickerField label="Data di nascita" name="birth-date" defaultValue="1990-01-01" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)

    // Autocomplete: type, keyboard-select.
    const city = canvas.getByRole("combobox", { name: /Comune di residenza/ })
    await userEvent.click(city)
    await userEvent.type(city, "mil")
    await userEvent.keyboard("{ArrowDown}{Enter}")
    await expect(city).toHaveValue("Milano")

    // SelectField: pick with the pointer, verify the trigger label.
    const typology = canvas.getByRole("combobox", { name: /Tipologia/ })
    await userEvent.click(typology)
    const typologyPopup = (await screen.findByRole("listbox", { name: /Tipologia/ })).closest(
      '[data-slot="select-content"]',
    )
    if (!(typologyPopup instanceof HTMLElement)) throw new Error("Expected the select popup")
    // The chooser opens right below the trigger (the 4px side offset) instead
    // of overlapping the selected option like a menu.
    await expect(
      Math.abs(
        typologyPopup.getBoundingClientRect().top - typology.getBoundingClientRect().bottom - 4,
      ),
    ).toBeLessThanOrEqual(1)
    await userEvent.click(await screen.findByRole("option", { name: "Tributi locali" }))
    await expect(typology).toHaveTextContent("Tributi locali")

    // MultiSelectField: listbox keyboard navigation and toggling.
    const categories = canvas.getByRole("combobox", { name: /Categorie/ })
    await userEvent.click(categories)
    const listbox = await screen.findByRole("listbox", { name: "Categorie" })
    const firstOption = within(listbox).getByRole("option", { name: "Tributi locali" })
    await waitFor(() =>
      expect(within(listbox).getByRole("option", { name: "Mobilità" })).toHaveFocus(),
    )
    await userEvent.keyboard("{Home}")
    await waitFor(() => expect(firstOption).toHaveFocus())
    await userEvent.keyboard("{Enter}")
    await expect(firstOption).toHaveAttribute("aria-selected", "true")
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument())
    await expect(categories).toHaveTextContent(/Tributi locali/)

    // DatePickerField: the custom calendar panel replaces the browser picker.
    const birthDate = canvas.getByRole("button", { name: "Data di nascita" })
    await expect(birthDate).toHaveTextContent("1 gen 1990")
    await userEvent.click(birthDate)
    const panel = within(canvasElement.ownerDocument.body).getByRole("group", {
      name: "Seleziona data",
    })
    await userEvent.click(within(panel).getByRole("button", { name: /15 gennaio 1990/i }))
    await userEvent.click(within(panel).getByRole("button", { name: "Salva" }))
    await expect(birthDate).toHaveTextContent("15 gen 1990")
    const submitted = canvasElement.querySelector<HTMLInputElement>('input[name="birth-date"]')
    if (!submitted) throw new Error("Expected the named form control")
    await expect(submitted.value).toBe("1990-01-15")
  },
}

// Source frame 274px (`602:9418`). The published set `602:9417` has two real
// implementations, so this export renders both and carries the design panel and
// the registry `storyExports` evidence. The empty state keeps the source
// decorative leading icon (`account_balance`, 24px) and its chevron.
export const SourceFrame: Story = {
  render: () => (
    <div className="pui:grid pui:w-68 pui:max-w-full pui:gap-6">
      <SelectField
        id="source-select"
        label="Label text"
        leadingIcon={<AccountBalanceIcon />}
        options={[{ value: "value", label: "Value" }]}
        required
      />
      <MultiSelectField
        id="source-select-multiple"
        label="Label text"
        leadingIcon={<AccountBalanceIcon />}
        options={[
          { value: "first", label: "Value" },
          { value: "second", label: "Value" },
        ]}
        defaultValue={["first", "second"]}
        required
      />
    </div>
  ),
}

// The source states at the source width: enabled empty and filled, disabled and
// error (`602:9413`–`602:9430`). They stay one export: the parity pass captures
// the state it needs from this fixture instead of one story per variant.
export const SourceStates: Story = {
  render: () => (
    <div className="pui:grid pui:w-68 pui:max-w-full pui:gap-6">
      <SelectField
        id="source-states-empty"
        label="Label text"
        leadingIcon={<AccountBalanceIcon />}
        options={[{ value: "value", label: "Value" }]}
        required
      />
      <SelectField
        id="source-states-filled"
        label="Label text"
        leadingIcon={<AccountBalanceIcon />}
        options={[{ value: "value", label: "Value" }]}
        defaultValue="value"
        required
      />
      <SelectField
        id="source-states-disabled"
        label="Label text"
        leadingIcon={<AccountBalanceIcon />}
        options={[{ value: "value", label: "Value" }]}
        disabled
      />
      <SelectField
        id="source-states-error"
        label="Label text"
        leadingIcon={<AccountBalanceIcon />}
        options={[{ value: "value", label: "Value" }]}
        defaultValue="value"
        error="Some details error"
      />
    </div>
  ),
}

function FocusableSelectField() {
  const ref = React.useRef<HTMLButtonElement>(null)
  return (
    <div className="pui:grid pui:w-68 pui:max-w-full pui:gap-2">
      <p id="provincia-note">La provincia di residenza, non quella di nascita.</p>
      <SelectField
        ref={ref}
        className="pui:min-w-0"
        data-testid="provincia"
        aria-describedby="provincia-note"
        label="Provincia"
        options={[
          { value: "rm", label: "Roma" },
          { value: "mi", label: "Milano" },
        ]}
      />
      <button type="button" onClick={() => ref.current?.focus()}>
        Vai al campo
      </button>
    </div>
  )
}

export const HostAttributes: Story = {
  render: () => <FocusableSelectField />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId("provincia")).toHaveClass("pui:min-w-0")
    const trigger = canvas.getByRole("combobox", { name: /Provincia/ })
    // The caller's description joins the field's own, on the control.
    await expect(trigger).toHaveAttribute(
      "aria-describedby",
      expect.stringMatching(/provincia-note/),
    )
    await userEvent.click(canvas.getByRole("button", { name: "Vai al campo" }))
    await expect(trigger).toHaveFocus()
  },
}
