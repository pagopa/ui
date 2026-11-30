"use client"

import * as React from "react"

/**
 * Hands focus back when a dismissible surface unmounts. The dismiss control
 * lives inside the surface, so the removal would otherwise drop focus on
 * `<body>` and restart Tab at the top of the page: the element the user came
 * from is where a keyboard dismissal returns them. A pointer dismissal leaves
 * focus alone, because focus was never in the surface.
 */
function useDismissFocusRestore() {
  const returnTo = React.useRef<HTMLElement | null>(null)
  return {
    // `focusin` bubbles: the target sits inside the surface and `relatedTarget`
    // is where focus came from. A hop between two controls of the same surface
    // is not a return point — they unmount with the surface.
    rememberReturnTarget(event: React.FocusEvent<HTMLElement>) {
      const previous = event.relatedTarget
      if (!(previous instanceof HTMLElement)) return
      if (event.currentTarget.contains(previous)) return
      returnTo.current = previous
    },
    restoreFocus(control: HTMLElement) {
      if (!control.contains(document.activeElement)) return
      const target = returnTo.current
      if (target?.isConnected) target.focus()
    },
  }
}

export { useDismissFocusRestore }
