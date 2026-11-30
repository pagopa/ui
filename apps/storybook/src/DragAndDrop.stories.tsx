import type { Meta, StoryObj } from "@storybook/react-vite"
import * as React from "react"
import { expect, fn, userEvent, within } from "storybook/test"

import { Avatar } from "@/components/content/avatar"
import { DragAndDrop } from "@/components/inputs/drag-and-drop"

const meta = {
  title: "Components/Inputs/DragAndDrop",
  component: DragAndDrop,
  args: {
    label: "Allega la ricevuta",
    accept: "application/pdf,image/*",
    description: "PDF o immagine.",
  },
  argTypes: {
    accept: { control: "text" },
    multiple: { control: "boolean" },
    defaultFiles: { control: false },
    files: { control: false },
    onFilesChange: { control: false },
    onCancel: { control: false },
    onRetry: { control: false },
    preview: { control: false },
  },
  parameters: {
    docs: {
      description: {
        component:
          "File upload with a drag-and-drop area: a native input with an associated label, the source Processing and Failed states with their actions, uploaded files with removal, and an Avatar variant for the logo with a caller-owned preview.",
      },
    },
  },
} satisfies Meta<typeof DragAndDrop>

export default meta
type Story = StoryObj<typeof meta>

// Source dropzone frame: 272x236 with a 24px-inset helper (`760:7433`).
const narrow = (args: React.ComponentProps<typeof DragAndDrop>) => (
  <div className="pui:w-68 pui:max-w-full">
    <DragAndDrop {...args} />
  </div>
)

// The native list is the form's payload, so the controlled stories read it.
const fileInput = (canvasElement: HTMLElement) => {
  const input = canvasElement.querySelector('input[type="file"]')
  if (!(input instanceof HTMLInputElement)) throw new Error("Expected the file input")
  return input
}

export const Playground: Story = {
  render: narrow,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // Source dropzone anatomy: instruction + support copy and one contained
    // "Carica il file" action. The action is decorative — the native file input
    // stays the only interactive control of the surface.
    await expect(canvas.getByText("Trascina qui i file o selezionali")).toBeVisible()
    await expect(canvas.getByText("Seleziona un file")).toBeVisible()
    const upload = canvas.getByText("Carica il file")
    await expect(upload).toBeVisible()
    await expect(upload.closest("button")).toBeNull()
    const receipt = new File(["ricevuta"], "ricevuta.pdf", { type: "application/pdf" })
    await userEvent.upload(canvas.getByLabelText(/Allega la ricevuta/), receipt)
    await expect(canvas.getByText("ricevuta.pdf")).toBeInTheDocument()
    await userEvent.click(canvas.getByRole("button", { name: "Rimuovi ricevuta.pdf" }))
    await expect(canvas.queryByText("ricevuta.pdf")).not.toBeInTheDocument()
  },
}

export const Multiple: Story = {
  args: { multiple: true, label: "Documenti", accept: ".pdf,.png,.jpg,.jpeg" },
}

const pdfFile = (name = "ricevuta.pdf") => new File(["ricevuta"], name, { type: "application/pdf" })

export const DefaultFiles: Story = {
  args: { multiple: true, defaultFiles: [pdfFile()], onFilesChange: fn() },
  render: narrow,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    // The seed is the field's starting list: it renders before any interaction,
    // and a removal the component owns reports the list it settled on.
    await expect(canvas.getByText("ricevuta.pdf")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Rimuovi ricevuta.pdf" }))
    await expect(canvas.queryByText("ricevuta.pdf")).not.toBeInTheDocument()
    await expect(args.onFilesChange).toHaveBeenLastCalledWith([])
  },
}

// A parent holding the list: the field renders what it is given and reports
// every change, so the story can drive both directions.
function ControlledFilesField(args: React.ComponentProps<typeof DragAndDrop>) {
  const [files, setFiles] = React.useState(args.files ?? [])
  return narrow({
    ...args,
    files,
    onFilesChange: (next) => {
      setFiles(next)
      args.onFilesChange?.(next)
    },
  })
}

export const ControlledFiles: Story = {
  args: { multiple: true, files: [], onFilesChange: fn() },
  render: ControlledFilesField,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const input = fileInput(canvasElement)
    // A controlled list is the caller's: a pick and a removal are reported as
    // the next list, and the rendered files follow what comes back.
    await expect(canvas.queryByText("fattura.pdf")).not.toBeInTheDocument()
    await userEvent.upload(input, pdfFile("fattura.pdf"))
    await expect(args.onFilesChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ name: "fattura.pdf" }),
    ])
    await expect(canvas.getByText("fattura.pdf")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Rimuovi fattura.pdf" }))
    await expect(args.onFilesChange).toHaveBeenLastCalledWith([])
    await expect(canvas.queryByText("fattura.pdf")).not.toBeInTheDocument()
    // The native list is the form's payload, so an accepted removal empties it.
    await expect(input.files).toHaveLength(0)
  },
}

export const ControlledByParent: Story = {
  args: { files: [pdfFile()], onFilesChange: fn() },
  render: narrow,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    const input = fileInput(canvasElement)
    // Without a parent applying the reported list the field never diverges from
    // it: the same rule a controlled input follows.
    await userEvent.click(canvas.getByRole("button", { name: "Rimuovi ricevuta.pdf" }))
    await expect(args.onFilesChange).toHaveBeenLastCalledWith([])
    await expect(canvas.getByText("ricevuta.pdf")).toBeVisible()
    // The input carries the list the field renders, not the removal the caller
    // declined: the form would otherwise submit nothing for a file on screen.
    await expect(input.files).toHaveLength(1)
  },
}

export const Processing: Story = {
  // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
  parameters: { a11yContract: { reflow: false } },
  args: { loading: true, onCancel: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText("Caricamento in corso...")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Annulla" }))
    await expect(args.onCancel).toHaveBeenCalledTimes(1)
  },
}

export const Failed: Story = {
  // Reflow exemption debt, tracked in https://github.com/pagopa/ui/issues/192.
  parameters: { a11yContract: { reflow: false } },
  args: {
    failed: true,
    error: "Il caricamento non è andato a buon fine.",
    onRetry: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText("Caricamento fallito")).toBeVisible()
    await userEvent.click(canvas.getByRole("button", { name: "Riprova" }))
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
  },
}

export const AvatarVariant: Story = {
  args: {
    label: "Logo dell'ente",
    variant: "avatar",
    helper: "Dimensione massima 300 x 300px. Formato .jpg o .png.",
    preview: <Avatar alt="Comune di Milano" initials="CM" size="large" />,
  },
}
