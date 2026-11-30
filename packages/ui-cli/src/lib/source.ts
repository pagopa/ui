import { parseSync } from "oxc-parser"

// Blanking the prose out of a source before a check scans it: a comment that
// quotes the pattern a check looks for explains the rule, it does not break it.
//
// The ranges a parser reports are UTF-16 code units, so the replacement walks
// the same units — `split("")`, not `[...source]`. Splitting into code points
// collapses an astral character into one entry and shifts every later range by
// the number of astral characters before it: the leading text of the comment
// survives into the scan, and the code after it loses as many characters.
export function blankComments(
  source: string,
  comments: ReadonlyArray<{ start: number; end: number }>,
): string {
  const units = source.split("")
  for (const comment of comments) {
    for (let index = comment.start; index < comment.end; index += 1) {
      if (units[index] !== "\n") units[index] = " "
    }
  }
  return units.join("")
}

/** A module without its comments, for a scan that must read code alone. */
export function blankJsComments(file: string, source: string): string {
  const parsed = parseSync(file, source)
  if (parsed.errors.length) {
    throw new Error(`${file}: ${parsed.errors.map((error) => error.message).join("; ")}`)
  }
  return blankComments(source, parsed.comments)
}

// The ranges of a stylesheet's `/* … *\/` comments, which no parser in the
// toolchain reports: a quoted string may hold the pair, so the walk skips the
// strings it meets rather than searching for the delimiters alone.
function cssComments(source: string): Array<{ start: number; end: number }> {
  const comments: Array<{ start: number; end: number }> = []
  let quote = ""
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (quote) {
      if (character === "\\") index += 1
      else if (character === quote) quote = ""
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
      continue
    }
    if (character === "/" && source[index + 1] === "*") {
      const close = source.indexOf("*/", index + 2)
      const end = close === -1 ? source.length : close + 2
      comments.push({ start: index, end })
      index = end - 1
    }
  }
  return comments
}

/** A stylesheet without its comments, for a scan that must read code alone. */
export function blankCssComments(source: string): string {
  return blankComments(source, cssComments(source))
}
