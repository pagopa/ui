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
