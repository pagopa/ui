/**
 * The accuracy the Figma read and the manifest agree on. Figma reports
 * sub-pixel floats (16.800001) where the style means 16.8: rounding to the
 * hundredth keeps a live read equal to the value it was pinned from.
 */
export function round2(value: number): number {
  return Math.round(value * 100) / 100
}
