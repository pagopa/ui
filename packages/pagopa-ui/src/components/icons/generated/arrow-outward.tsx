// Generated from pinned source geometry by packages/ui-cli/src/figma/icons.ts; do not edit.
import type { SVGProps } from "react"

import { Icon, type GlyphProps } from "../icon"
import type { IconVariantComponents } from "./types"

// `arrow_outward` as inline SVG: one component per pinned variant, so a bundle
// that imports one of them carries no other icon artwork.
/** The `17712:4501` drawing, in the source coordinate space. */
function DefaultGlyph(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" data-figma-node-id="17712:4501" {...props}><g transform="matrix(1 0 0 1 5.424999713897705 5)" opacity="1"><path d="M10.575 3.4L1.675 12.3C1.49167 12.4833 1.25833 12.575 0.975 12.575C0.691667 12.575 0.458333 12.4833 0.275 12.3C0.0916667 12.1167 0 11.8833 0 11.6C0 11.3167 0.0916667 11.0833 0.275 10.9L9.175 2L1.575 2C1.29167 2 1.05417 1.90417 0.8625 1.7125C0.670833 1.52083 0.575 1.28333 0.575 1C0.575 0.716667 0.670833 0.479167 0.8625 0.2875C1.05417 0.0958333 1.29167 0 1.575 0L11.575 0C11.8583 0 12.0958 0.0958333 12.2875 0.2875C12.4792 0.479167 12.575 0.716667 12.575 1L12.575 11C12.575 11.2833 12.4792 11.5208 12.2875 11.7125C12.0958 11.9042 11.8583 12 11.575 12C11.2917 12 11.0542 11.9042 10.8625 11.7125C10.6708 11.5208 10.575 11.2833 10.575 11L10.575 3.4Z" fill="currentColor" fillOpacity="1" fillRule="nonzero" /></g></svg>
  )
}

/** `arrow_outward`: the default variant, in the shared icon box. */
export function Default(props: GlyphProps) {
  return <Icon {...props} source={DefaultGlyph} />
}

/**
 * Every pinned variant of `arrow_outward`, keyed by source node id. The registry
 * resolves a runtime name to one of these drawings, which `Icon` owns the box
 * for; the exports above are the same drawings with that box already applied.
 */
export const variants: IconVariantComponents = {
  "17712:4501": DefaultGlyph,
}

export default Default
