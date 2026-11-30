"use client"

import { cn } from "@/lib/cn"
import { useMessages } from "@/lib/ui-provider"
import { Progress } from "@/components/primitives/progress"

/** Props of {@link ProgressLoader}. */
interface ProgressLoaderProps extends Omit<React.ComponentProps<"div">, "children"> {
  /**
   * Current progress (0–100, values outside the range are clamped); omit for
   * the indeterminate animation.
   */
  value?: number
  /** Visible label of the bar; also its accessible name. @default messages.progressLoader.label */
  label?: string
  /** Renders the label row above the bar. @default true */
  showLabel?: boolean
  /** Renders the `%` readout in the label row; only meaningful while `showLabel` is true. @default true */
  showValue?: boolean
  /**
   * Announced in place of the value while the task has no measurable progress.
   * @default messages.progressLoader.indeterminateLabel
   */
  indeterminateLabel?: string
  className?: string
}

function ProgressLoader({
  value,
  label: labelProp,
  showLabel = true,
  showValue = true,
  indeterminateLabel: indeterminateLabelProp,
  className,
  ref,
  ...props
}: ProgressLoaderProps) {
  const t = useMessages("progressLoader")
  const label = labelProp ?? t.label
  const indeterminateLabel = indeterminateLabelProp ?? t.indeterminateLabel

  const normalized = value === undefined ? undefined : Math.min(100, Math.max(0, value))
  return (
    <div
      data-slot="progress-loader"
      ref={ref}
      {...props}
      className={cn(showLabel ? "pui:w-full" : "pui:w-full pui:px-6 pui:py-5", className)}
    >
      {showLabel && (
        <div className="pui:mb-2 pui:flex pui:items-center pui:justify-between pui:gap-4 pui:text-label-mini">
          <span className="pui:text-label-mini-sb">{label}</span>
          {showValue && normalized !== undefined && <span>{normalized}%</span>}
        </div>
      )}
      <Progress
        value={normalized ?? null}
        aria-label={label}
        aria-valuetext={normalized === undefined ? indeterminateLabel : `${normalized}%`}
        className="pui:h-1 pui:rounded-l"
      />
    </div>
  )
}

export { ProgressLoader, type ProgressLoaderProps }
