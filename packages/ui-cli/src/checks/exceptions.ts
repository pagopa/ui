// Both gates that keep a name-keyed waiver list in the package source share the
// same bookkeeping: a finding is waived by component and rule, a waiver that
// nothing uses breaks the gate, and a waiver written twice is a mistake in the
// list rather than in the code. The list is the only thing that shrinks, so a
// stale entry is an error rather than a warning.

export interface WaivableFinding {
  readonly component: string
  readonly rule: string
  readonly problem: string
}

export interface Waiver {
  readonly component: string
  readonly rule: string
  readonly reason: string
}

export interface Waived {
  /** The findings no waiver covers, then the defects found in the list itself. */
  readonly problems: string[]
  /** One line per waiver the findings used, carrying its reason. */
  readonly warnings: string[]
  /** The `component|rule` keys the findings used: a stale waiver is one they did not. */
  readonly waived: Set<string>
}

export function applyExceptions(
  findings: readonly WaivableFinding[],
  exceptions: readonly Waiver[],
  options: { file: string; knownRules?: readonly string[] },
): Waived {
  const errors: string[] = []
  const registered = new Map<string, string>()
  for (const exception of exceptions) {
    const key = `${exception.component}|${exception.rule}`
    if (options.knownRules && !options.knownRules.includes(exception.rule)) {
      errors.push(
        `${options.file}: exception ${key} names no rule (${options.knownRules.join(", ")})`,
      )
      continue
    }
    if (registered.has(key)) errors.push(`${options.file}: duplicate exception ${key}`)
    registered.set(key, exception.reason)
  }

  const problems: string[] = []
  const warnings: string[] = []
  const waived = new Set<string>()
  for (const finding of findings) {
    const key = `${finding.component}|${finding.rule}`
    const reason = registered.get(key)
    if (reason === undefined) {
      problems.push(finding.problem)
      continue
    }
    if (waived.has(key)) continue
    waived.add(key)
    warnings.push(`${finding.component}: ${finding.rule}: ${reason}`)
  }
  for (const key of registered.keys()) {
    if (!waived.has(key)) errors.push(`${options.file}: stale exception ${key}, the contract holds`)
  }

  return { problems: [...problems, ...errors], warnings, waived }
}
