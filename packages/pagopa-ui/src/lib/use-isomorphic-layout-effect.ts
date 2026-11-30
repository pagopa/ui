"use client"

import { useEffect, useLayoutEffect } from "react"

// The layout variant warns when a server render runs it, and every effect this
// library needs it for — a ref that mirrors props, a portal host, a resolved
// today — has nothing to measure on the server. One definition, because the
// fields, the date picker and the provider must answer the same way.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

export { useIsomorphicLayoutEffect }
