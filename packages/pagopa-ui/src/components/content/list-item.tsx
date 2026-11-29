"use client"

import * as React from "react"
import { cn } from "@/lib/cn"
import { useLinkComponent } from "@/lib/ui-provider"

import { Default as ChevronRightIcon } from "@/components/icons/generated/chevron"
import { Default as HowToRegIcon } from "@/components/icons/generated/how-to-reg"
import { Button } from "@/components/primitives/button"
import { Skeleton } from "@/components/primitives/skeleton"

interface ListItemSuggestion {
  label: string
  icon?: React.ReactNode
}

// The row renders an anchor the provider supplies, a button or a div — three
// element kinds, so the contract it can meet is the attribute one.
interface ListItemProps extends Omit<React.HTMLAttributes<HTMLElement>, "children"> {
  /** Source composition of the row. */
  variant?:
    | "informative"
    | "link"
    | "actionable"
    | "transactional"
    | "amount"
    | "error"
    | "skeleton"
  /** Artwork slot at the start of the row: icon, avatar or card. */
  leading?: React.ReactNode
  /** Supporting line of the row. */
  description?: string
  /** Main line of the row; emphasized in link and actionable rows. */
  value?: string
  /** Optional chip (source Chip Type=Default). */
  chip?: React.ReactNode
  /** Transactional row: recommendation line. */
  suggestion?: ListItemSuggestion
  /** Transactional row: primary amount. */
  amount?: string
  /** Error row: helper message. */
  helperText?: string
  /** Informative + CTA rows: text action. */
  action?: { label: string; onPress?: () => void }
  /** Actionable/Error rows: artwork, e.g. the copy or report glyph. */
  trailingIcon?: React.ReactNode
  /** Link row: the value becomes a native anchor. */
  href?: string
  /** Interactive rows render a native button. */
  onPress?: () => void
  /** Shows the chevron affordance; default: interactive rows except plain link rows. */
  chevron?: boolean
  /** Skeleton state of the row. */
  loading?: boolean
}

function ListItem({
  variant = "informative",
  leading,
  description,
  value,
  chip,
  suggestion,
  amount,
  helperText,
  action,
  trailingIcon,
  href,
  onPress,
  chevron,
  loading = false,
  className,
  onClick,
  ...props
}: ListItemProps) {
  const Link = useLinkComponent()
  // A caller's own `onClick` makes the row interactive too: the row keeps one
  // keyboard path (the button) instead of a clickable element without a role.
  const interactive = Boolean(href || onPress || onClick)
  const showChevron = chevron ?? (interactive && variant !== "link")
  const valueClassName = cn(
    variant === "amount" ? "pui:text-title-md-mobile" : "pui:text-body-sb",
    (variant === "link" || variant === "actionable") && "pui:text-primary",
  )
  // Source Content stacks: Informative/Link/Actionable gap 6, Amount/Transactional
  // gap 2 and Error gap 0.
  const contentClassName = cn(
    "pui:grid pui:min-w-0 pui:flex-1",
    variant === "error"
      ? "pui:gap-0"
      : variant === "amount" || variant === "transactional"
        ? "pui:gap-0.5"
        : "pui:gap-1.5",
  )
  // The source Description+value block is a 0px stack (Amount/Transactional use 2).
  const pairClassName = cn(
    "pui:grid",
    variant === "amount" || variant === "transactional" ? "pui:gap-0.5" : "pui:gap-0",
  )
  // Transactional rows put the value above the grey description in the source.
  const stackValueFirst = variant === "transactional"
  const descriptionLine = description ? (
    <span className="pui:text-label-mini pui:text-muted-foreground">{description}</span>
  ) : null
  const valueLine = value ? <span className={valueClassName}>{value}</span> : null

  const classes = cn(
    // Source row: 12px block padding, no inline padding — the row is
    // edge-to-edge and the container owns the horizontal inset.
    "pui:flex pui:w-full pui:items-center pui:gap-3 pui:py-3 pui:text-left",
    interactive &&
      "pui:outline-none pui:transition-colors pui:hover:bg-muted pui:focus-visible:outline-2 pui:focus-visible:outline-solid pui:focus-visible:-outline-offset-2 pui:focus-visible:outline-ring",
    className,
  )

  if (loading) {
    return (
      <div data-slot="list-item" aria-busy="true" className={classes} {...props}>
        <Skeleton className="pui:size-6" />
        <span className="pui:grid pui:flex-1 pui:gap-1.5">
          <Skeleton className="pui:h-5.5 pui:w-25" />
          <Skeleton className="pui:h-4 pui:w-50 pui:rounded-lg" />
        </span>
      </div>
    )
  }

  const row = (
    <>
      {leading ? (
        <span
          aria-hidden="true"
          className="pui:pointer-events-none pui:inline-flex pui:shrink-0 pui:items-center pui:[&_svg:not(.pagopa-icon)]:size-6"
        >
          {leading}
        </span>
      ) : null}
      <span className={contentClassName}>
        {descriptionLine || valueLine ? (
          <span className={pairClassName}>
            {stackValueFirst ? (
              <>
                {valueLine}
                {descriptionLine}
              </>
            ) : (
              <>
                {descriptionLine}
                {valueLine}
              </>
            )}
          </span>
        ) : null}
        {chip ? <span className="pui:w-fit">{chip}</span> : null}
        {suggestion ? (
          <span className="pui:flex pui:items-center pui:gap-1 pui:text-label-mini pui:text-han-purple">
            <span aria-hidden="true" className="pui:shrink-0">
              {suggestion.icon ?? <HowToRegIcon size={16} />}
            </span>
            {suggestion.label}
          </span>
        ) : null}
        {helperText ? (
          <span className="pui:text-label-mini pui:text-destructive">{helperText}</span>
        ) : null}
      </span>
      {amount ? (
        <span className="pui:shrink-0 pui:text-body-sb pui:text-primary">{amount}</span>
      ) : null}
      {action ? (
        <Button
          type="button"
          variant="ghost"
          // Source CTA: a 16/22 text action 22px tall, not a 48px control.
          // The pointer target comes from the invisible ::after expansion.
          className="pui:relative pui:min-h-0 pui:shrink-0 pui:border-0 pui:px-0 pui:py-0 pui:text-primary pui:after:absolute pui:after:-inset-y-3"
          onClick={action.onPress}
        >
          {action.label}
        </Button>
      ) : null}
      {trailingIcon ? (
        <span
          aria-hidden="true"
          className="pui:pointer-events-none pui:shrink-0 pui:text-primary pui:[&_svg:not(.pagopa-icon)]:size-6"
        >
          {trailingIcon}
        </span>
      ) : null}
      {showChevron ? (
        <ChevronRightIcon className="pui:size-6 pui:shrink-0 pui:text-primary" aria-hidden="true" />
      ) : null}
    </>
  )

  if (href) {
    return (
      <Link data-slot="list-item" href={href} className={classes} onClick={onClick} {...props}>
        {row}
      </Link>
    )
  }

  if (onPress || onClick) {
    return (
      <button
        data-slot="list-item"
        type="button"
        className={classes}
        // `onPress` is the row's own contract: the caller's handler runs with it
        // rather than in place of it.
        onClick={(event) => {
          onClick?.(event)
          if (!event.defaultPrevented) onPress?.()
        }}
        {...props}
      >
        {row}
      </button>
    )
  }

  return (
    <div data-slot="list-item" className={classes} {...props}>
      {row}
    </div>
  )
}

export { ListItem }
export type { ListItemProps, ListItemSuggestion }
