"use client"

import * as React from "react"
import type { CalendarLocale } from "@/components/primitives/calendar"
import { cn } from "@/lib/cn"

import { enUSCalendarLocale, itCalendarLocale } from "./calendar-locales"
import { itMessages } from "./messages/it"
import { mergeMessages } from "./messages/merge"
import type { DeepPartial, Messages } from "./messages/types"

type LinkComponentProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string
  ref?: React.Ref<HTMLAnchorElement>
}

interface UIProviderProps {
  /** Component that renders every navigation link. @default "a" */
  linkComponent?: React.ElementType<LinkComponentProps>
  /** BCP 47 code of the tree, used by the formats that read it. @default "it-IT" */
  locale?: string
  /**
   * Dictionary merged over the one of the enclosing provider, or over the
   * Italian default at the root. A group keeps the keys it does not name.
   */
  messages?: DeepPartial<Messages>
  /**
   * Calendar locale of the tree. @default the locale matching `locale`: the
   * Italian grid under an `it` locale, the English one otherwise
   */
  calendarLocale?: CalendarLocale
  /**
   * Added to the provider root, and repeated on the portal root so a theme
   * class reaches overlays too. @default undefined
   */
  className?: string
  /**
   * Declared on the provider root. Custom properties (`--*`) are repeated on
   * the portal root, where they theme overlays; other declarations stay on the
   * provider element. A nested provider inherits what it does not override.
   * @default undefined
   */
  style?: React.CSSProperties & Partial<Record<`--${string}`, string | number>>
  children: React.ReactNode
}

interface UIContextValue {
  linkComponent: React.ElementType<LinkComponentProps>
  locale: string
  messages: Messages
  calendarLocale: CalendarLocale
  /** Nesting depth of the provider, so the innermost theme scope wins. */
  depth: number
  /**
   * Theme scopes from the outermost provider down to this one. An overlay reads
   * the chain of the provider it is rendered under, never of a sibling.
   */
  themeChain: readonly ThemeScope[]
  /** Portal root owned by this provider, or `undefined` on the server. */
  portalHost?: HTMLElement
}

const UIContext = React.createContext<UIContextValue>({
  linkComponent: "a",
  locale: "it-IT",
  messages: itMessages,
  calendarLocale: itCalendarLocale,
  depth: 0,
  themeChain: [],
})

// The day grid follows the language of the tree: the library ships one bundle
// per locale, so the two languages of the dictionary get one each and every
// other code reads the English one rather than Italian words it cannot render.
function calendarLocaleFor(locale: string): CalendarLocale {
  return locale.toLowerCase().startsWith("it") ? itCalendarLocale : enUSCalendarLocale
}

const HOST_CLASS = "pagopa-ui-root"

interface ThemeScope {
  className?: string
  style?: React.CSSProperties
}

/**
 * Repeats a provider chain on its own portal root, outermost first. The
 * overlays leave the provider's DOM branch, so without this a `--pui-*` value
 * or a theme class declared on the provider stops at the portal boundary.
 * Applying the scopes in nesting order is what makes the portal root inherit
 * the way the DOM does: a nested provider adds its class and overrides only the
 * variables it names, instead of replacing its ancestors' scope with its own.
 *
 * Only the root of the writing provider is touched, and only the properties
 * whose value changed, so a sibling tree cannot bleed into this one and an
 * inline `style` object rebuilt on every render costs no DOM churn.
 */
function applyPortalTheme(host: HTMLElement, chain: readonly ThemeScope[]) {
  let hostClass = HOST_CLASS
  const properties = new Map<string, string>()
  for (const scope of chain) {
    if (scope.className) hostClass = cn(hostClass, scope.className)
    for (const [name, value] of Object.entries(scope.style ?? {})) {
      // A custom property needs no unit and inherits into every portalled
      // subtree; any other declaration describes the provider element itself.
      if (!name.startsWith("--") || value == null) continue
      properties.set(name, String(value))
    }
  }
  if (host.className !== hostClass) host.className = hostClass
  for (let index = host.style.length - 1; index >= 0; index -= 1) {
    const name = host.style.item(index)
    if (name.startsWith("--") && !properties.has(name)) host.style.removeProperty(name)
  }
  for (const [name, value] of properties) {
    if (host.style.getPropertyValue(name) !== value) host.style.setProperty(name, value)
  }
}

/**
 * The provider's own overlay root. Creating the element is inert: it is
 * detached until the provider mounts, so rendering never writes to the document
 * and the server has nothing to emit.
 */
function createPortalHost(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined
  const host = document.createElement("div")
  host.className = HOST_CLASS
  host.setAttribute("data-pagopa-ui", "")
  host.setAttribute("data-pagopa-ui-portal-root", "")
  return host
}

/**
 * The container the overlays of this provider portal into: one root per
 * provider, appended after mount, so two sibling providers theme their own
 * overlays. The element identity is stable, so an overlay opened on its first
 * render already has its target and hydration sees the same tree the server
 * produced (no portal markup at all). A tree with no provider has none, and its
 * overlays fall back to the document body.
 */
function usePortalHost(): HTMLElement | undefined {
  return React.useContext(UIContext).portalHost
}

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect

/**
 * Provides component contexts and the root the library stylesheet is scoped
 * to. Without it, contexts use their defaults and inline components are
 * unstyled; overlays render in the portal root the nearest provider owns, which
 * carries that provider's theme chain and not a sibling's.
 */
function UIProvider({
  linkComponent,
  locale,
  messages,
  calendarLocale,
  className,
  style,
  children,
}: UIProviderProps) {
  const parent = React.useContext(UIContext)
  const themeChain = React.useMemo<readonly ThemeScope[]>(
    () =>
      className === undefined && style === undefined
        ? parent.themeChain
        : [...parent.themeChain, { className, style }],
    [parent.themeChain, className, style],
  )
  const [portalHost] = React.useState(createPortalHost)
  // A provider that names its own theme - or that has no ancestor provider to
  // inherit a root from - owns the root its overlays land in. One that adds no
  // scope repeats the chain of its ancestor, so it shares that ancestor's root
  // instead of appending an identical one, and a tree of plain wrappers still
  // has one root for all its overlays.
  const ownsPortalHost =
    portalHost !== undefined &&
    (themeChain !== parent.themeChain || parent.portalHost === undefined)
  const overlayRoot = ownsPortalHost ? portalHost : parent.portalHost
  // A layout effect, so the root joins the document before the first overlay
  // that reads it paints. Appending is its own effect: re-theming must not
  // detach a root a live overlay already portals into.
  useIsomorphicLayoutEffect(() => {
    if (!ownsPortalHost || !portalHost) return
    document.body.append(portalHost)
    return () => portalHost.remove()
  }, [ownsPortalHost, portalHost])
  useIsomorphicLayoutEffect(() => {
    if (ownsPortalHost && portalHost) applyPortalTheme(portalHost, themeChain)
  }, [ownsPortalHost, portalHost, themeChain])
  const value = React.useMemo<UIContextValue>(
    () => ({
      linkComponent: linkComponent ?? parent.linkComponent,
      locale: locale ?? parent.locale,
      messages: messages ? mergeMessages(parent.messages, messages) : parent.messages,
      // A provider that names a locale but no calendar locale takes the grid of
      // that locale; one that names neither keeps the grid of its parent, which
      // the root has already resolved from "it-IT".
      calendarLocale:
        calendarLocale ??
        (locale === undefined ? parent.calendarLocale : calendarLocaleFor(locale)),
      depth: parent.depth + 1,
      themeChain,
      portalHost: overlayRoot,
    }),
    [linkComponent, locale, messages, calendarLocale, parent, themeChain, overlayRoot],
  )
  return (
    <UIContext.Provider value={value}>
      <div
        className={cn(HOST_CLASS, className)}
        style={style}
        data-pagopa-ui=""
        data-pagopa-ui-root=""
      >
        {children}
      </div>
    </UIContext.Provider>
  )
}

/** The component a navigation link renders through. @default "a" */
function useLinkComponent() {
  return React.useContext(UIContext).linkComponent
}

/** The dictionary of one component, from the nearest provider. @default `itMessages` */
function useMessages<K extends keyof Messages>(key: K): Messages[K] {
  return React.useContext(UIContext).messages[key]
}

/** The locale of the tree, from the nearest provider. @default "it-IT" */
function useLocale(): { locale: string; calendarLocale: CalendarLocale } {
  const { locale, calendarLocale } = React.useContext(UIContext)
  return React.useMemo(() => ({ locale, calendarLocale }), [locale, calendarLocale])
}

export { UIProvider, useLinkComponent, useLocale, useMessages, usePortalHost }
export type { LinkComponentProps, UIProviderProps }
