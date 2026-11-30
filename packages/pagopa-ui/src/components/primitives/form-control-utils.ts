"use client"

import { useCallback, useEffect, useReducer, useRef, type Ref, type RefObject } from "react"

import { useIsomorphicLayoutEffect } from "@/lib/use-isomorphic-layout-effect"

/**
 * Merges the consumer's `ref` with the ref of the control the field owns, so
 * both point at the same element: an input, or the button trigger of a picker.
 */
function useInputRef<T extends HTMLElement = HTMLInputElement>(externalRef?: Ref<T>) {
  const inputRef = useRef<T>(null)
  const mergedInputRef = useCallback(
    (input: T | null) => {
      inputRef.current = input
      if (typeof externalRef === "function") {
        const cleanup = externalRef(input)
        if (typeof cleanup === "function")
          return () => {
            inputRef.current = null
            cleanup()
          }
      } else if (externalRef) externalRef.current = input
    },
    [externalRef],
  )
  return { inputRef, mergedInputRef }
}

function useFormReset(
  controlRef: RefObject<{ form: HTMLFormElement | null } | null>,
  reset?: () => void,
) {
  // The callback changes identity on every render, so a ref carries the latest
  // one and the reset listener attaches once for the life of the control. This
  // also works on React 19.0 and 19.1, where `useEffectEvent` does not exist.
  const resetRef = useRef(reset)
  useIsomorphicLayoutEffect(() => {
    resetRef.current = reset
  })
  const [, render] = useReducer((revision: number) => revision + 1, 0)
  useEffect(() => {
    // `reset` bubbles, so a listener on the document catches it even when the
    // field mounts before its form is in place. The control's own `form`
    // resolves a descendant and a control the caller attached with the `form`
    // attribute, and names the one form whose reset concerns it.
    function handleReset(event: Event) {
      const control = controlRef.current
      if (!control || control.form !== event.target) return
      queueMicrotask(() => {
        if (!event.defaultPrevented) {
          resetRef.current?.()
          // Native reset mutates inputs even when React's controlled value is unchanged.
          render()
        }
      })
    }
    document.addEventListener("reset", handleReset, true)
    return () => document.removeEventListener("reset", handleReset, true)
  }, [controlRef])
}

export { useFormReset, useInputRef }
