// The one environment probe of the shipped source.
//
// Two probes answer "is this a development build": a consumer bundler replaces
// the `process.env.NODE_ENV` token at build time, which is the form that
// survives the library build, and `import.meta.env` is the Vite spelling of the
// same question. A plain browser bundle has neither — no `process` shim, no
// Vite graph — and a bare read there throws before the diagnostic it guards
// ever runs, which is why the probes stay behind this module and out of the
// components.
declare const process: { env?: { NODE_ENV?: string } } | undefined

/**
 * Whether the shipped code runs in development, or `false` when the bundle
 * makes no claim: a diagnostic is worth a little accuracy, never a throw.
 */
function isDevelopment() {
  const env = typeof process === "undefined" ? undefined : process.env
  const nodeEnv = env ? env.NODE_ENV : undefined
  if (nodeEnv !== undefined) return nodeEnv !== "production"
  try {
    return import.meta.env?.DEV === true
  } catch {
    // A module graph that leaves `import.meta` unreadable is not a development
    // Vite one, and the diagnostic still has to survive it.
    return false
  }
}

export { isDevelopment }
