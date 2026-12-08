"use client"

import * as React from "react"
import { Default as CachedIcon } from "@/components/icons/generated/cached"
import { Button } from "@/components/primitives/button"
import { RadioGroup, RadioGroupItem } from "@/components/primitives/radio-group"
import { cn } from "@/lib/cn"

interface ProductAction {
  label: string
  icon?: React.ReactNode
  onClick?: () => void
}

type ProductModuleProps = Omit<
  React.ComponentProps<"div">,
  "defaultChecked" | "defaultValue" | "onSelect" | "title"
> & {
  /** Row title. */
  title: string
  /** Optional artwork. */
  avatar?: React.ReactNode
  /** Optional status chips. */
  chips?: React.ReactNode
  /** Optional supporting copy. */
  description?: string
  /** Standalone radio selection. @default false */
  selected?: boolean
  /** Radio change handler; selects the standalone radio form. */
  onSelect?: (selected: boolean) => void
  /** Name of the native radio input. */
  selectName?: string
  /** Optional action of the `action` variant. */
  action?: ProductAction
  /** Radio value when used inside a caller-owned RadioGroup. */
  value?: string
  /** Overrides the composition: `radio` or `action`. */
  variant?: "radio" | "action"
  /** Disables the action or the standalone radio. */
  disabled?: boolean
}

function ProductModule({
  avatar,
  title,
  chips,
  description,
  selected = false,
  onSelect,
  selectName,
  action,
  value,
  variant: requestedVariant,
  disabled,
  className,
  ...props
}: ProductModuleProps) {
  const titleId = React.useId()
  const statusId = React.useId()
  const descriptionId = React.useId()
  const variant = onSelect ? "radio" : (requestedVariant ?? (action ? "action" : undefined))
  const labelledBy = chips ? `${titleId} ${statusId}` : titleId
  const radioValue = onSelect ? "selected" : value

  const content = (
    <div
      data-slot="product-module-content"
      className="pui:flex pui:w-full pui:min-w-0 pui:flex-1 pui:items-center pui:gap-3"
    >
      {avatar ? (
        <span data-slot="product-module-avatar" className="pui:inline-flex pui:shrink-0">
          {avatar}
        </span>
      ) : null}
      <div
        data-slot="product-module-copy"
        className="pui:flex pui:min-w-0 pui:flex-1 pui:flex-col pui:gap-1 pui:@min-compact/product-module:gap-0.5"
      >
        <div className="pui:flex pui:flex-col pui:items-start pui:gap-1 pui:@min-compact/product-module:flex-row pui:@min-compact/product-module:items-center pui:@min-compact/product-module:gap-2">
          <span
            id={titleId}
            data-slot="product-module-title"
            className="pui:min-w-0 pui:max-w-full pui:break-words pui:text-body-sb pui:text-foreground"
          >
            {title}
          </span>
          {chips ? (
            <span
              id={statusId}
              data-slot="product-module-status"
              className="pui:inline-flex pui:max-w-full pui:min-w-0"
            >
              {chips}
            </span>
          ) : null}
        </div>
        {description ? (
          <p
            id={descriptionId}
            data-slot="product-module-description"
            className="pui:min-w-0 pui:break-words pui:text-label-mini pui:text-muted-foreground"
          >
            {description}
          </p>
        ) : null}
      </div>
    </div>
  )

  if (variant !== "radio") {
    return (
      <div
        data-slot="product-module"
        className={cn("pui:@container/product-module pui:w-full pui:min-w-0", className)}
        {...props}
      >
        <div
          data-slot="product-module-card"
          data-variant={variant}
          className="pui:flex pui:w-full pui:min-w-0 pui:flex-col pui:items-start pui:gap-4 pui:rounded-lg pui:border pui:border-border pui:bg-card pui:p-4 pui:@min-compact/product-module:flex-row pui:@min-compact/product-module:items-center"
        >
          {content}
          {variant === "action" && action ? (
            <Button
              data-product-module-action
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={action.onClick}
              // Source action is a 24px hug: the visible box stays 24px and the
              // >=44px pointer target comes from the invisible ::after expansion.
              className="pui:relative pui:min-h-0 pui:gap-2 pui:px-0 pui:after:absolute pui:after:inset-x-0 pui:after:-inset-y-2.5"
            >
              <span data-product-module-action-label>{action.label}</span>
              <span
                data-product-module-action-icon
                aria-hidden="true"
                className="pui:inline-flex pui:size-6 pui:shrink-0 pui:items-center pui:justify-center"
              >
                {action.icon ?? <CachedIcon size={24} />}
              </span>
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  const row = (
    <label
      data-slot="product-module-row"
      data-variant="radio"
      className={cn(
        "pui:flex pui:w-full pui:min-w-0 pui:items-center pui:gap-4 pui:rounded-lg pui:border pui:border-border pui:bg-card pui:p-4",
        disabled ? "pui:cursor-not-allowed" : "pui:cursor-pointer",
      )}
    >
      {content}
      {radioValue === undefined ? null : (
        <RadioGroupItem
          value={radioValue}
          disabled={disabled}
          aria-labelledby={labelledBy}
          aria-describedby={description ? descriptionId : undefined}
        />
      )}
    </label>
  )

  if (onSelect) {
    return (
      <RadioGroup
        data-slot="product-module"
        value={selected ? "selected" : null}
        onValueChange={() => onSelect(true)}
        name={selectName}
        disabled={disabled}
        className={cn("pui:@container/product-module pui:w-full pui:min-w-0", className)}
        {...props}
      >
        {row}
      </RadioGroup>
    )
  }

  return (
    <div
      data-slot="product-module"
      className={cn("pui:@container/product-module pui:w-full pui:min-w-0", className)}
      {...props}
    >
      {row}
    </div>
  )
}

export { ProductModule }
export type { ProductAction, ProductModuleProps }
