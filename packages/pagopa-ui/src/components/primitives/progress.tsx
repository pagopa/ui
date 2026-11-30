"use client"

import { Progress as ProgressPrimitive } from "@base-ui/react/progress"
import { cn } from "@/lib/cn"

function Progress({ className, value, ...props }: ProgressPrimitive.Root.Props) {
  // `value={null}` is the indeterminate task: the primitive drops
  // `aria-valuenow` and marks the root, and the bar becomes a sliding pulse
  // instead of a measured fill, so no component needs a bar of its own.
  const indeterminate = value === null || value === undefined
  return (
    <ProgressPrimitive.Root
      value={value}
      data-slot="progress"
      className={cn(
        "pui:relative pui:flex pui:h-1 pui:w-full pui:items-center pui:overflow-x-hidden pui:rounded-full pui:bg-secondary",
        className,
      )}
      {...props}
    >
      <ProgressTrack className={indeterminate ? "pui:ml-2.5" : undefined}>
        <ProgressIndicator
          className={
            indeterminate
              ? "pui:w-8 pui:rounded-full pui:animate-[pulse_1.4s_ease-in-out_infinite] pui:motion-reduce:animate-none"
              : undefined
          }
        />
      </ProgressTrack>
    </ProgressPrimitive.Root>
  )
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn("pui:h-full pui:w-full", className)}
      data-slot="progress-track"
      {...props}
    />
  )
}

function ProgressIndicator({ className, ...props }: ProgressPrimitive.Indicator.Props) {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn("pui:h-full pui:bg-primary pui:transition-all", className)}
      {...props}
    />
  )
}

export { Progress }
