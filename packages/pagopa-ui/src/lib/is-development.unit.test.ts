import { afterEach, describe, expect, it, vi } from "vitest"

import { isDevelopment } from "./is-development"

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("isDevelopment", () => {
  it("answers from the probe a consumer bundler replaces", () => {
    vi.stubGlobal("process", { env: { NODE_ENV: "production" } })
    expect(isDevelopment()).toBe(false)

    vi.stubGlobal("process", { env: { NODE_ENV: "development" } })
    expect(isDevelopment()).toBe(true)
  })

  it("does not throw when the bundle carries no process object at all", () => {
    vi.stubGlobal("process", undefined)

    expect(() => isDevelopment()).not.toThrow()
  })
})
