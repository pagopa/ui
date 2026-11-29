// The shape every source SVG is read with: a tag with its attribute list, and
// one attribute inside that list. Both the stripper and the JSX emitter parse
// the same pinned markup, so the two patterns live here rather than being kept
// in step by hand.

export const ELEMENT = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[A-Za-z_][\w.:-]*="[^"]*")*)\s*(\/?)>/g
export const ATTRIBUTE = /([A-Za-z_][\w.:-]*)="([^"]*)"/g
