import * as React from "react"
import { cn } from "@/lib/cn"

/** Props of the page surface; every `section` attribute passes through. */
export type PageSurfaceProps = React.ComponentProps<"section">

/**
 * Page surface: the full-width background a page body sits on, growing with its
 * content.
 *
 * Figma: White Template (node 50:1700)
 */
function PageSurface({ className, ...props }: PageSurfaceProps) {
  return (
    <section
      data-slot="page-surface"
      className={cn(
        // The node hugs its content with a 650px floor (`minHeight` on every
        // breakpoint), so the surface grows past the drawn height and never
        // shrinks under it. One frame's geometry rather than a scale step a
        // host reuses: it stays here, with the exception that records the node,
        // and not in the token contract.
        "pui:min-h-[650px] pui:bg-background pui:text-foreground",
        className,
      )}
      {...props}
    />
  )
}

export { PageSurface }
