"use client"

import { useRef, useState, type ComponentProps } from "react"
import { cn } from "@/lib/cn"
import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect"
import { useLocale, useMessages } from "@/lib/ui-provider"
import type { CalendarLocale, DateRange } from "@/components/primitives/calendar"

import { Button } from "@/components/primitives/button"
import { Calendar } from "@/components/primitives/calendar"
import { Separator } from "@/components/primitives/separator"
import { FieldMessages } from "./field"
import { useFieldIds } from "./field-utils"

interface DatePickerRange {
  from: Date
  to: Date
}

type DatePickerProps = Omit<ComponentProps<"fieldset">, "children"> & {
  /** Panel label. @default messages.datePicker.label */
  label?: string
  onCancel: () => void
  today?: Date
  className?: string
  /** BCP 47 locale of the panel's own formatting (weekday names, footer, caption). @default the provider locale, "it-IT" at the root */
  locale?: string
  /** Day-grid locale of the shared Calendar (a react-day-picker `Locale`). @default the provider calendar locale, which follows the provider locale */
  calendarLocale?: CalendarLocale
  /**
   * Complete footer line of the panel, from the formatted date: the caller
   * owns the phrase. @default messages.datePicker.selectionText
   */
  selectionText?: (formattedDate: string) => string
  /** Footer line with nothing selected. @default messages.datePicker.emptySelectionText */
  emptySelectionText?: string
  /** Validation message of a single date confirmed empty. @default messages.datePicker.missingDateError */
  missingDateError?: string
  /** Validation message of an unfinished range. @default messages.datePicker.missingEndDateError */
  missingEndDateError?: string
  /** Panel cancel action text. @default messages.datePicker.cancelLabel */
  cancelLabel?: string
  /** Panel confirm action text. @default messages.datePicker.confirmLabel */
  confirmLabel?: string
} & (
    | { mode?: "single"; value?: Date; onConfirm: (value: Date) => void }
    | { mode: "range"; value?: DatePickerRange; onConfirm: (value: DatePickerRange) => void }
  )

function formatSelectedRange(
  dateFormat: Intl.DateTimeFormat,
  range: DateRange | undefined,
  rangeMode: boolean,
) {
  const from = range?.from
  const to = range?.to
  if (!from) return undefined
  return rangeMode && to
    ? `${dateFormat.format(from)} - ${dateFormat.format(to)}`
    : dateFormat.format(from)
}

// The caption of the month holding the selected day repeats the selection, the
// way the source does; every other month names itself.
function formatCaption(
  month: Date,
  locale: string,
  from: Date | undefined,
  formattedDate: string | undefined,
) {
  const sameMonth =
    from && from.getMonth() === month.getMonth() && from.getFullYear() === month.getFullYear()
  return sameMonth && formattedDate
    ? formattedDate
    : month.toLocaleDateString(locale, { month: "long", year: "numeric" })
}

function DatePicker(props: DatePickerProps) {
  const {
    label: labelProp,
    onCancel,
    today,
    className,
    locale: localeProp,
    calendarLocale: calendarLocaleProp,
    selectionText: selectionTextProp,
    emptySelectionText: emptySelectionTextProp,
    missingDateError: missingDateErrorProp,
    missingEndDateError: missingEndDateErrorProp,
    cancelLabel: cancelLabelProp,
    confirmLabel: confirmLabelProp,
    // The panel's own contract, taken out of `props` so `...rest` holds only
    // attributes a `<fieldset>` accepts: `onConfirm` is an event-like prop and
    // `value` an object, both of which React would reject on the element.
    mode,
    value: valueProp,
    onConfirm,
    ref,
    ...rest
  } = props
  const t = useMessages("datePicker")
  const { locale: providerLocale, calendarLocale: providerCalendarLocale } = useLocale()
  const label = labelProp ?? t.label
  const locale = localeProp ?? providerLocale
  const calendarLocale = calendarLocaleProp ?? providerCalendarLocale
  const selectionText = selectionTextProp ?? t.selectionText
  const emptySelectionText = emptySelectionTextProp ?? t.emptySelectionText
  const missingDateError = missingDateErrorProp ?? t.missingDateError
  const missingEndDateError = missingEndDateErrorProp ?? t.missingEndDateError
  const cancelLabel = cancelLabelProp ?? t.cancelLabel
  const confirmLabel = confirmLabelProp ?? t.confirmLabel
  const ids = useFieldIds()
  const root = useRef<HTMLFieldSetElement>(null)
  const setRoot = (node: HTMLFieldSetElement | null) => {
    root.current = node
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }
  const value: DatePickerRange | undefined =
    valueProp instanceof Date ? { from: valueProp, to: valueProp } : valueProp
  const valueKey = `${mode ?? "single"}:${value?.from.getTime()}:${value?.to.getTime()}`
  // The clock is not available on the server: the month starts from what the
  // caller pinned (`value`, `today`) and settles to the current one after
  // mount, so the server and the first client render agree. An unpinned
  // calendar is therefore absent from the server's HTML — no `month` resolves
  // there — and the layout effect of the hydration is what paints it.
  const [mountedMonth, setMountedMonth] = useState<Date>()
  useIsomorphicLayoutEffect(() => {
    setMountedMonth(new Date())
  }, [])
  const [selection, setSelection] = useState<{
    key: string
    range: DateRange | undefined
    month: Date | undefined
    error: string
  }>(() => ({
    key: valueKey,
    range: value,
    month: value?.from ?? today,
    error: "",
  }))
  const current =
    selection.key === valueKey
      ? selection
      : { key: valueKey, range: value, month: value?.from ?? today, error: "" }
  if (selection.key !== valueKey) setSelection(current)
  // A month the caller or the reader chose wins; otherwise the current one,
  // which only exists once mounted.
  const month = current.month ?? mountedMonth
  const { error } = current
  const dateFormat = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  const from = current.range?.from
  const to = current.range?.to
  const formattedDate = formatSelectedRange(dateFormat, current.range, mode === "range")

  function selectRange(range: DateRange | undefined) {
    setSelection({ ...current, range, error: "" })
  }

  const calendarProps = {
    month,
    today,
    locale: calendarLocale,
    onMonthChange: (month: Date) => setSelection({ ...current, month }),
    formatters: {
      formatCaption: (month: Date) => formatCaption(month, locale, from, formattedDate),
    },
    footer: formattedDate ? selectionText(formattedDate) : emptySelectionText,
  }

  function reportError(message: string) {
    setSelection({ ...current, error: message })
    root.current?.querySelector<HTMLButtonElement>('[role="grid"] button[tabindex="0"]')?.focus()
  }

  return (
    <fieldset
      data-slot="date-picker"
      ref={setRoot}
      aria-invalid={Boolean(error) || undefined}
      aria-describedby={error ? ids.errorId : undefined}
      aria-labelledby={`${ids.controlId}-label`}
      className={cn(
        "pui:flex pui:min-w-0 pui:w-full pui:max-w-85 pui:flex-col pui:gap-2 pui:rounded-2xl pui:bg-card pui:shadow-32",
        className,
      )}
      {...rest}
    >
      {/* The source header stacks its label row and its month row directly (8049:39382,
          8258:45660), then a full-bleed divider. The stack gap buys the label row's
          8px bottom inset so the month row starts at the source's 44. The label is a
          plain child, not the fieldset's rendered legend, so it stays inside the card
          in every engine. */}
      <div
        id={`${ids.controlId}-label`}
        className="pui:px-4 pui:pt-4 pui:text-label-mini pui:text-muted-foreground"
      >
        {label}
      </div>
      <div className="pui:flex pui:flex-col pui:gap-2">
        {month ? (
          mode === "range" ? (
            <Calendar
              {...calendarProps}
              mode="range"
              required
              resetOnSelect
              selected={current.range}
              onSelect={selectRange}
            />
          ) : (
            <Calendar
              {...calendarProps}
              mode="single"
              required
              selected={from}
              onSelect={(date) => selectRange({ from: date, to: date })}
            />
          )
        ) : null}
        {error ? (
          <div className="pui:px-4">
            <FieldMessages ids={ids} error={error} />
          </div>
        ) : null}
      </div>
      <Separator />
      <div className="pui:flex pui:items-center pui:justify-end pui:gap-6 pui:px-4 pui:pt-2 pui:pb-4">
        <Button
          type="button"
          variant="ghost"
          // Source action: a 16/22 text action 22px tall, not a 48px control.
          // The pointer target comes from the invisible ::after expansion.
          className="pui:relative pui:min-h-0 pui:border-0 pui:px-0 pui:py-0 pui:after:absolute pui:after:inset-x-0 pui:after:-inset-y-3"
          onClick={() => {
            setSelection({
              key: valueKey,
              range: value,
              month: value?.from ?? today ?? new Date(),
              error: "",
            })
            onCancel()
          }}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="pui:relative pui:min-h-0 pui:border-0 pui:px-0 pui:py-0 pui:after:absolute pui:after:inset-x-0 pui:after:-inset-y-3"
          onClick={() => {
            if (!from) {
              reportError(missingDateError)
              return
            }
            if (mode === "range") {
              if (!to) {
                reportError(missingEndDateError)
                return
              }
              onConfirm({ from, to })
              return
            }
            onConfirm(from)
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </fieldset>
  )
}

export { DatePicker, type DatePickerProps, type DatePickerRange }
