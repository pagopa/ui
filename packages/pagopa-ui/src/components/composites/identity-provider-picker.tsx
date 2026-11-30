"use client"

import { useId, type ComponentProps, type ReactNode } from "react"

import { Default as CloseIcon } from "@/components/icons/generated/close"
import { Button } from "@/components/primitives/button"
import { Heading, type HeadingTag } from "@/components/primitives/heading"
import { cn } from "@/lib/cn"
import { useLinkComponent, useMessages } from "@/lib/ui-provider"

export interface IdentityProviderPickerOption {
  id: string
  label: string
  logo: ReactNode
  href: string
  target?: ComponentProps<"a">["target"]
  rel?: string
  onClick?: ComponentProps<"a">["onClick"]
}

export interface IdentityProviderPickerProps extends Omit<
  React.ComponentProps<"section">,
  "children"
> {
  title: string
  /** Accessible name of the close button. @default messages.identityProviderPicker.closeLabel */
  closeLabel?: string
  onClose: () => void
  providers: readonly IdentityProviderPickerOption[]
  /** Heading tag of the module title. @default "h2" */
  titleAs?: HeadingTag
  className?: string
}

export type IdentityProviderPickerRowProps = IdentityProviderPickerOption &
  Omit<
    React.ComponentProps<"a">,
    "children" | "href" | "id" | "label" | "onClick" | "rel" | "target"
  >

function IdentityProviderPickerRow({
  id,
  label,
  logo,
  href,
  target,
  rel,
  onClick,
  className,
  ref,
  ...props
}: IdentityProviderPickerRowProps) {
  const Link = useLinkComponent()
  return (
    <Link
      ref={ref}
      data-slot="identity-provider-picker-row"
      className={cn(
        "pui:flex pui:min-h-15 pui:w-full pui:items-center pui:justify-between pui:gap-3 pui:rounded-lg pui:bg-background pui:p-4 pui:text-left pui:text-muted-foreground pui:ring-1 pui:ring-inset pui:ring-border pui:outline-none pui:focus-visible:outline-2 pui:focus-visible:outline-solid pui:focus-visible:outline-offset-2 pui:focus-visible:outline-ring pui:forced-colors:ring-0 pui:forced-colors:outline-1 pui:forced-colors:outline-solid pui:forced-colors:outline-[CanvasText]",
        className,
      )}
      data-id-module-provider={id}
      href={href}
      onClick={onClick}
      rel={rel ?? (target === "_blank" ? "noreferrer" : undefined)}
      target={target}
      {...props}
    >
      <span
        className="pui:min-w-0 pui:text-caption-sb pui:leading-4 pui:text-muted-foreground"
        data-id-module-provider-label="true"
      >
        {label}
      </span>
      <span
        aria-hidden="true"
        className="pui:flex pui:h-7 pui:w-29 pui:shrink-0 pui:items-center pui:justify-center"
        data-id-module-provider-logo="true"
      >
        {logo}
      </span>
    </Link>
  )
}

function IdentityProviderPicker({
  title,
  closeLabel: closeLabelProp,
  onClose,
  providers,
  titleAs = "h2",
  className,
  ref,
  ...props
}: IdentityProviderPickerProps) {
  const titleId = useId()
  const t = useMessages("identityProviderPicker")
  const closeLabel = closeLabelProp ?? t.closeLabel

  return (
    // The module owns the box it measures: the column it is placed in decides
    // the build, so a caller that renders it in a narrow slot gets the mobile
    // scale whatever the viewport is.
    <div
      className="pui:@container/id-module pui:w-full pui:min-w-0"
      data-slot="identity-provider-picker"
    >
      <section
        ref={ref}
        data-slot="identity-provider-picker-view"
        aria-labelledby={titleId}
        // The source draws the module 410 wide once it has room (731:20387) and
        // otherwise takes the available width. The room is the module's own box,
        // not the viewport: a wide page with a narrow column gets the narrow
        // build.
        className={cn(
          "pui:w-full pui:max-w-full pui:bg-background pui:text-foreground pui:@min-narrow/id-module:w-(--pui-id-module-width)",
          className,
        )}
        data-id-module="true"
        {...props}
      >
        <header
          className="pui:flex pui:min-h-19 pui:items-center pui:gap-6 pui:px-6 pui:py-4 pui:@min-narrow/id-module:min-h-20"
          data-id-module-header="true"
        >
          <Heading
            as={titleAs}
            className="pui:min-w-0 pui:flex-1 pui:text-title-xs-mobile pui:@min-narrow/id-module:text-title-xs"
            data-id-module-title="true"
            id={titleId}
          >
            {title}
          </Heading>
          <Button
            aria-label={closeLabel}
            className="pui:shrink-0 pui:justify-end pui:text-foreground pui:hover:bg-transparent pui:hover:text-foreground"
            data-id-module-close="true"
            onClick={onClose}
            size="icon"
            type="button"
            variant="ghost"
          >
            <CloseIcon size={24} />
          </Button>
        </header>
        <ul
          className="pui:m-0 pui:flex pui:w-full pui:list-none pui:flex-col pui:gap-2 pui:px-6 pui:pb-6"
          data-id-module-providers="true"
        >
          {providers.map((provider) => (
            <li className="pui:min-w-0" key={provider.id}>
              <IdentityProviderPickerRow {...provider} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/**
 * Provider chooser for digital identity sign-in: a labelled section listing the
 * caller's providers as links, with a close action. The module measures its own
 * box: below the `narrow` container step it fills the column at the mobile
 * scale, at or above it takes the source width and the desktop scale.
 *
 * Figma: IDModule (node 731:20386)
 */
export { IdentityProviderPicker, IdentityProviderPickerRow }
