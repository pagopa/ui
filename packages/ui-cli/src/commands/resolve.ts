// Resolves `ui-cli` argument tokens against the command tree without running
// anything: the docs gate uses it so a guide or a skill cannot name a
// subcommand or a flag the CLI does not have.
import type { ArgsDef, CommandDef } from "citty"
import { acceptsOptionalValue } from "./args.ts"

// A lazy (function or promise) node cannot be read statically: it passes.
type Resolvable<T> = T | Promise<T> | (() => T) | (() => Promise<T>)
function readable<T extends object>(value: Resolvable<T> | undefined): T | undefined {
  if (value === undefined || typeof value === "function" || value instanceof Promise)
    return undefined
  return value
}

// `--no-x` negates a boolean `x` only.
function declaredFlag(args: ArgsDef, token: string): ArgsDef[string] | undefined {
  const name = token.replace(/^--?/, "").split("=")[0]
  const find = (wanted: string) =>
    Object.entries(args).find(
      ([key, arg]) => key === wanted || ("alias" in arg && [arg.alias].flat().includes(wanted)),
    )?.[1]
  const direct = find(name)
  if (direct || !name.startsWith("no-")) return direct
  const negated = find(name.slice(3))
  return negated?.type === "boolean" ? negated : undefined
}

// A retired node stays in the tree so the old spelling can point at the new
// one: a guide, a workflow or a printed hint that still names it is exactly what
// this gate is for, so the retired node reads as unresolved rather than as a
// command that works.
const RETIRED = /^Retired: use (.+)$/

function retirement(command: CommandDef, path: readonly string[]): string | null {
  const description = readable(command.meta)?.description
  const match = typeof description === "string" ? RETIRED.exec(description) : null
  return match
    ? `retired ui-cli command "${["ui-cli", ...path].join(" ")}" — use ${match[1]}`
    : null
}

// A flag consumes the token after it when the flag declares a value and the
// token is one: `--flag=value` already carries its value, and a following
// `--other` is a flag, never a value.
function consumesValue(
  declared: NonNullable<ReturnType<typeof declaredFlag>>,
  token: string,
  next: string | undefined,
): boolean {
  if (next === undefined || token.includes("=")) return false
  return declared.type === "string" ? !next.startsWith("--") : acceptsOptionalValue(declared, next)
}

export function unresolvedCliTokens(root: CommandDef, tokens: readonly string[]): string | null {
  let command = root
  const path: string[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const args: ArgsDef = readable(command.args) ?? {}
    if (token === "--help" || token === "-h") return null
    if (token.startsWith("-")) {
      const declared = declaredFlag(args, token)
      if (!declared) return `unknown ui-cli flag ${token} for "${["ui-cli", ...path].join(" ")}"`
      const retiredFlag = RETIRED.exec(declared.description ?? "")
      if (retiredFlag) return `retired ui-cli flag ${token} — use ${retiredFlag[1]}`
      if (consumesValue(declared, token, tokens[index + 1])) index += 1
      continue
    }
    const subCommands = readable(command.subCommands)
    if (subCommands) {
      const next = subCommands[token]
      if (next === undefined)
        return `unknown ui-cli command "${["ui-cli", ...path, token].join(" ")}"`
      const resolved = readable<CommandDef>(next)
      if (!resolved) return null
      command = resolved
      path.push(token)
      const retired = retirement(resolved, path)
      if (retired) return retired
      continue
    }
    if (!Object.values(args).some((arg) => arg.type === "positional"))
      return `unexpected argument ${token} for "${["ui-cli", ...path].join(" ")}"`
  }
  return null
}
