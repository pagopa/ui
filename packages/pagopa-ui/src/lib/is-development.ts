// The one environment probe of the shipped source.
//
// Two probes answer "is this a development build": a consumer bundler replaces
// the `process.env.NODE_ENV` token at build time, which is the form that
// survives the library build, and `import.meta.env` is the Vite spelling of the
// same question — resolved by the library's own build, so that probe answers for
// a consumer that compiles the source (Storybook) and not for the shipped
// bundle. A plain browser bundle has neither — no `process` shim, no Vite graph
// — and a bare read there throws before the diagnostic it guards ever runs,
// which is why the probes stay behind this module and out of the components.
declare const process: { env: { NODE_ENV?: string } }

/**
 * Whether the shipped code runs in development, or `false` when the bundle
 * makes no claim: a diagnostic is worth a little accuracy, never a throw.
 */
function isDevelopment() {
  // Each probe is spelled as the expression a bundler replaces —
  // `process.env.NODE_ENV`, never `env.NODE_ENV` behind a variable a bundler
  // cannot see — and every read sits in `try`, because the object it starts
  // from may be missing: a browser bundle without a `process` shim throws a
  // `ReferenceError`, and a shim without `env` a `TypeError`. Either throw is
  // the answer "this bundle makes no claim", and the next probe asks.
  try {
    const nodeEnv = process.env.NODE_ENV
    if (nodeEnv !== undefined) return nodeEnv !== "production"
  } catch {
    // No `process`, or one without `env`.
  }
  try {
    return import.meta.env?.DEV === true
  } catch {
    // A module graph that leaves `import.meta` unreadable is not a development
    // Vite one, and the diagnostic still has to survive it.
    return false
  }
}

export { isDevelopment }
