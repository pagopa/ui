"use client"

import * as React from "react"
import { Separator as SeparatorPrimitive } from "@base-ui/react/separator"
import { cn } from "@/lib/cn"

import { type ElementProps } from "./props"

const verticalPaddingClasses = {
  16: "pui:py-4",
  24: "pui:py-6",
  32: "pui:py-8",
} as const

const horizontalInsetClasses = {
  16: "pui:w-4",
  24: "pui:w-6",
  32: "pui:w-8",
} as const

/** Props of the `Separator`. */
export type SeparatorProps = ElementProps<"div"> & {
  /** Direction of the line. @default "horizontal" */
  orientation?: "horizontal" | "vertical"
  /** Optional label; renders the source "With text" divider. */
  label?: React.ReactNode
  /** Source spacing steps; `0` keeps the plain line. @default 0 */
  padding?: 0 | 16 | 24 | 32
}

function Separator({
  className,
  orientation = "horizontal",
  label,
  padding = 0,
  ...props
}: SeparatorProps) {
  if (label !== undefined) {
    return (
      <div
        data-slot="separator"
        data-separator-variant="with-text"
        className={cn(
          "pui:flex pui:w-full pui:items-center pui:gap-2 pui:text-label-mini pui:text-muted-foreground",
          padding === 0 ? undefined : verticalPaddingClasses[padding],
          className,
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          data-separator-segment=""
          data-slot="separator-line-before"
          className="pui:h-px pui:flex-1 pui:bg-border"
        />
        <span data-separator-segment="" data-slot="separator-label">
          {label}
        </span>
        <span
          aria-hidden="true"
          data-separator-segment=""
          data-slot="separator-line-after"
          className="pui:h-px pui:flex-1 pui:bg-border"
        />
      </div>
    )
  }

  const lineClassName = cn(
    "pui:shrink-0 pui:bg-border pui:data-horizontal:h-px pui:data-horizontal:w-full pui:data-vertical:w-px pui:data-vertical:self-stretch",
    padding === 0 && className,
  )

  // The padded variants wrap the line, so the wrapper is the root: it carries
  // `data-slot="separator"` and the caller's attributes, and the line inside is
  // a part of it rather than a second root.
  if (padding === 0) {
    return (
      <SeparatorPrimitive
        data-slot="separator"
        orientation={orientation}
        className={lineClassName}
        {...props}
      />
    )
  }
  if (orientation === "vertical") {
    return (
      <div
        data-slot="separator"
        className={cn(verticalPaddingClasses[padding], className)}
        {...props}
      >
        <SeparatorPrimitive
          data-slot="separator-line"
          orientation={orientation}
          className={lineClassName}
        />
      </div>
    )
  }
  return (
    <div
      data-slot="separator"
      className={cn("pui:flex pui:w-full pui:items-center", className)}
      {...props}
    >
      <span
        aria-hidden="true"
        data-separator-segment=""
        className={cn("pui:h-px pui:shrink-0", horizontalInsetClasses[padding])}
      />
      <SeparatorPrimitive
        data-slot="separator-line"
        data-separator-segment=""
        orientation={orientation}
        className="pui:min-w-0 pui:flex-1 pui:bg-border pui:data-horizontal:h-px"
      />
      <span
        aria-hidden="true"
        data-separator-segment=""
        className={cn("pui:h-px pui:shrink-0", horizontalInsetClasses[padding])}
      />
    </div>
  )
}

export { Separator }
