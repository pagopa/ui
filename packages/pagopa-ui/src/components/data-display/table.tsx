"use client"

import * as React from "react"
import { cn } from "@/lib/cn"
import { useMessages } from "@/lib/ui-provider"

import { PictogramFigure } from "@/components/icons/pictogram-figure"
import { Checkbox } from "@/components/primitives/checkbox"
import { Heading, type HeadingTag } from "@/components/primitives/heading"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/primitives/empty"
import {
  Table as TablePrimitive,
  TableBody,
  TableCaption,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/primitives/table"
import { Tooltip } from "@/components/overlays/tooltip"

import { TableHeaderField, type TableSort } from "./table-header-field"
import { TableListField } from "./table-list-field"
import { message } from "pagopa-ui-artwork/pictograms/message"

export interface TableColumn<Row> {
  key: keyof Row & string
  label: string
  sort?: TableSort
  render?: (value: Row[keyof Row], row: Row) => React.ReactNode
  /**
   * Truncates the cell value with an ellipsis and exposes the full value in a
   * tooltip on hover and keyboard focus. The source asks the designer to choose
   * which columns truncate (thread 1664533717).
   */
  truncate?: boolean
  /** Maximum width of a truncated cell, as a CSS length. @default "16rem" */
  maxWidth?: string
  /** Renders the cell value in the source monospace face (DM Mono) for numeric data such as amounts, codes, IDs and quantities. */
  mono?: boolean
}

const defaultTruncatedWidth = "16rem"

export interface TableProps<Row extends { id: React.Key }> extends Omit<
  React.ComponentProps<"section">,
  "children"
> {
  caption: string
  captionHidden?: boolean
  title?: string
  /** Heading tag of the title. @default "h2" */
  titleAs?: HeadingTag
  description?: string
  actions?: React.ReactNode
  columns: TableColumn<Row>[]
  rows: Row[]
  rowActions?: (row: Row) => React.ReactNode
  /** Adds the select-all header checkbox and one checkbox per row. @default false */
  selectable?: boolean
  /** Controlled selection, by row id. */
  selected?: React.Key[]
  /** Initial selection for the uncontrolled table. */
  defaultSelected?: React.Key[]
  /** Called with the next selection, in row order. */
  onSelectionChange?: (selected: React.Key[]) => void
  /** Accessible name of the select-all checkbox. @default messages.table.selectionLabel */
  selectionLabel?: string
  /** Accessible name of a row checkbox, from the row. @default messages.table.rowLabel on the first cell */
  selectionRowLabel?: (row: Row) => string
  /** Marks a row with the source notification dot after its checkbox. */
  notification?: (row: Row) => boolean
  /** Accessible name of the notification dot. @default messages.table.notificationLabel */
  notificationLabel?: string
  /** Announced name of the row-actions column. @default messages.table.actionsLabel */
  actionsLabel?: string
  /** Announced text of an empty state with no visible copy. @default messages.table.emptyLabel */
  emptyLabel?: string
  pagination?: React.ReactNode
  /** Visible copy of the empty state. @default messages.table.emptyStateTitle */
  emptyState?: {
    title?: string
    description?: string
    actions?: React.ReactNode
  }
}

function Table<Row extends { id: React.Key }>({
  caption,
  captionHidden = false,
  title,
  titleAs = "h2",
  description,
  actions,
  columns,
  rows,
  rowActions,
  selectable = false,
  selected,
  defaultSelected,
  onSelectionChange,
  selectionLabel: selectionLabelProp,
  selectionRowLabel,
  notification,
  notificationLabel: notificationLabelProp,
  pagination,
  actionsLabel: actionsLabelProp,
  emptyLabel: emptyLabelProp,
  emptyState: emptyStateProp,
  className,
  ref,
  ...props
}: TableProps<Row>) {
  const t = useMessages("table")
  const selectionLabel = selectionLabelProp ?? t.selectionLabel
  const notificationLabel = notificationLabelProp ?? t.notificationLabel
  const actionsLabel = actionsLabelProp ?? t.actionsLabel
  const emptyLabel = emptyLabelProp ?? t.emptyLabel
  const emptyState = emptyStateProp ?? { title: t.emptyStateTitle }

  const descriptionId = React.useId()
  const tableId = React.useId()
  const [internalSelected, setInternalSelected] = React.useState<React.Key[]>(defaultSelected ?? [])
  const hasSorting = columns.some((column) => column.sort)
  const selectedIds = selected ?? internalSelected
  const selectedSet = new Set(selectedIds)
  const allSelected = rows.length > 0 && rows.every((row) => selectedSet.has(row.id))
  const someSelected = rows.some((row) => selectedSet.has(row.id))
  const showHeaderOnMobile = hasSorting || selectable

  const updateSelection = (next: React.Key[]) => {
    const rowOrder = new Map(rows.map((row, index) => [row.id, index]))
    const ordered = [...new Set(next)].sort(
      (a, b) =>
        (rowOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (rowOrder.get(b) ?? Number.MAX_SAFE_INTEGER),
    )
    if (selected === undefined) setInternalSelected(ordered)
    onSelectionChange?.(ordered)
  }

  const rowLabel = (row: Row) => {
    if (selectionRowLabel) return selectionRowLabel(row)
    const first = columns[0] ? row[columns[0].key] : undefined
    return t.rowLabel(first == null ? "" : String(first))
  }

  return (
    <section
      ref={ref}
      data-slot="table"
      aria-label={caption}
      className={cn(
        "pui:@container/table pui:flex pui:min-w-0 pui:flex-col pui:gap-2 pui:rounded-lg pui:bg-secondary pui:p-2",
        className,
      )}
      {...props}
    >
      {title || description || actions ? (
        <header className="pui:flex pui:flex-wrap pui:items-start pui:justify-between pui:gap-4">
          {title || description ? (
            <div className="pui:min-w-0">
              {title ? (
                <Heading
                  as={titleAs}
                  className="pui:text-title-xs-mobile pui:tablet-md:text-title-xs"
                >
                  {title}
                </Heading>
              ) : null}
              {description ? (
                <p id={descriptionId} className="pui:text-caption pui:text-muted-foreground">
                  {description}
                </p>
              ) : null}
            </div>
          ) : null}
          {actions}
        </header>
      ) : null}
      {!rows.length ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia aria-hidden="true">
              <PictogramFigure asset={message} size={56} />
            </EmptyMedia>
            {emptyState.title || emptyState.description ? (
              <div className="pui:flex pui:w-full pui:flex-col pui:gap-0.5">
                {emptyState.title ? (
                  <EmptyTitle className="pui:text-muted-soft">{emptyState.title}</EmptyTitle>
                ) : null}
                {emptyState.description ? (
                  <EmptyDescription>{emptyState.description}</EmptyDescription>
                ) : null}
              </div>
            ) : (
              <span className="pui:sr-only">{emptyLabel}</span>
            )}
          </EmptyHeader>
          {emptyState.actions ? <EmptyContent>{emptyState.actions}</EmptyContent> : null}
        </Empty>
      ) : (
        // Explicit roles preserve table semantics when mobile CSS changes display.
        <TablePrimitive
          role="table"
          variant="data"
          aria-label={caption}
          aria-describedby={description ? descriptionId : undefined}
          className="pui:@max-narrow/table:block"
        >
          <TableCaption className={cn(captionHidden && "pui:sr-only")}>{caption}</TableCaption>
          <TableHeader
            role="rowgroup"
            className={cn(
              showHeaderOnMobile ? "pui:@max-narrow/table:block" : "pui:@max-narrow/table:sr-only",
            )}
          >
            <TableRow
              role="row"
              className={cn(
                showHeaderOnMobile && "pui:@max-narrow/table:flex pui:@max-narrow/table:flex-wrap",
              )}
            >
              {selectable ? (
                <TableHeaderField
                  id={`${tableId}-selection`}
                  role="columnheader"
                  scope="col"
                  className="pui:pr-0"
                >
                  <Checkbox
                    checked={allSelected}
                    indeterminate={someSelected && !allSelected}
                    onCheckedChange={(checked) =>
                      updateSelection(checked ? rows.map((row) => row.id) : [])
                    }
                    aria-label={selectionLabel}
                  />
                </TableHeaderField>
              ) : null}
              {columns.map((column, index) => (
                <TableHeaderField
                  key={column.key}
                  id={`${tableId}-column-${index}`}
                  role="columnheader"
                  scope="col"
                  aria-label={column.label}
                  sort={column.sort}
                  className={cn(
                    !column.sort && (hasSorting || selectable) && "pui:@max-narrow/table:sr-only",
                  )}
                >
                  {column.label}
                </TableHeaderField>
              ))}
              {rowActions ? (
                <TableHeaderField
                  id={`${tableId}-actions`}
                  role="columnheader"
                  scope="col"
                  className="pui:@max-narrow/table:sr-only"
                >
                  <span className="pui:sr-only">{actionsLabel}</span>
                </TableHeaderField>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody role="rowgroup" className="pui:@max-narrow/table:block">
            {rows.map((row) => {
              const isSelected = selectedSet.has(row.id)
              return (
                <TableRow
                  key={row.id}
                  role="row"
                  aria-selected={selectable ? isSelected : undefined}
                  data-state={isSelected ? "selected" : undefined}
                  className="pui:@max-narrow/table:flex pui:@max-narrow/table:flex-col pui:@max-narrow/table:gap-0 pui:@max-narrow/table:py-2"
                >
                  {selectable ? (
                    <TableCell
                      role="cell"
                      className="pui:@max-narrow/table:block pui:@max-narrow/table:pb-2"
                      headers={`${tableId}-selection`}
                    >
                      <div className="pui:flex pui:items-center pui:gap-2">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={(checked) =>
                            updateSelection(
                              checked
                                ? [...selectedIds, row.id]
                                : selectedIds.filter((id) => id !== row.id),
                            )
                          }
                          aria-label={rowLabel(row)}
                        />
                        {notification?.(row) ? (
                          <span
                            role="img"
                            aria-label={notificationLabel}
                            className="pui:size-2 pui:shrink-0 pui:rounded-full pui:bg-primary"
                          />
                        ) : null}
                      </div>
                    </TableCell>
                  ) : null}
                  {columns.map((column, index) => {
                    const value = column.render
                      ? column.render(row[column.key], row)
                      : String(row[column.key])
                    return (
                      <TableListField
                        key={column.key}
                        data-slot="table-cell"
                        headers={`${tableId}-column-${index}`}
                        role="cell"
                        label={column.label}
                        className={cn(
                          "pui:@max-narrow/table:block",
                          column.mono && "pui:font-mono pui:text-mono",
                        )}
                      >
                        {column.truncate ? (
                          <Tooltip
                            showClose={false}
                            trigger={
                              // The truncated value is the tooltip trigger, so
                              // it must take keyboard focus to reveal the full
                              // text; otherwise the affordance is mouse-only.
                              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focus reveals the full value
                              <span
                                tabIndex={0}
                                className="pui:block pui:truncate pui:outline-none pui:focus-visible:outline-2 pui:focus-visible:outline-offset-2 pui:focus-visible:outline-ring"
                                style={{ maxWidth: column.maxWidth ?? defaultTruncatedWidth }}
                              >
                                {value}
                              </span>
                            }
                          >
                            {value}
                          </Tooltip>
                        ) : (
                          value
                        )}
                      </TableListField>
                    )
                  })}
                  {rowActions ? (
                    <TableCell
                      role="cell"
                      data-actions
                      headers={`${tableId}-actions`}
                      className="pui:@max-narrow/table:mt-2 pui:@max-narrow/table:block"
                    >
                      <div className="pui:flex pui:items-center pui:justify-end pui:gap-2">
                        {rowActions(row)}
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              )
            })}
          </TableBody>
        </TablePrimitive>
      )}
      {rows.length && pagination ? <div>{pagination}</div> : null}
    </section>
  )
}

export { Table }
