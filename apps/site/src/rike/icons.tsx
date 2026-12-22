import * as React from "react"
import { cn } from "cn"

/*
 * Rike's own icons, from the portfolio originals in assets/portfolio.
 * They draw in currentColor, so they take the text colour around them.
 * Decorative by default; pass label when an icon stands alone.
 */

type IconProps = React.ComponentProps<"svg"> & { label?: string }

function iconProps(label: string | undefined, className: string | undefined) {
  return {
    role: label ? "img" : undefined,
    "aria-label": label,
    "aria-hidden": label ? undefined : true,
    fill: "currentColor",
    className: cn("size-5 shrink-0", className),
  } as const
}

/*
 * The set below follows the originals: a 16-unit grid, filled shapes rather
 * than strokes, 2-unit bars with square ends and sharp corners, and arrows
 * with a single barb. Names follow the lucide icons shadcn/ui components use,
 * so a lucide import can be swapped for the Rike one.
 */
function Glyph({
  label,
  className,
  children,
  viewBox = "0 0 16 16",
  ...props
}: IconProps) {
  return (
    <svg
      data-slot="icon"
      viewBox={viewBox}
      {...iconProps(label, className)}
      {...props}
    >
      {children}
    </svg>
  )
}

/** Checkbox, selected item, done. */
const harpoon = "9 7.5 9 2.29674259 15.1742206 9.5 0 9.5 0 7.5"

function CheckIcon(props: IconProps) {
  return (
    <Glyph data-icon="check" {...props}>
      <path d="M1.5 8.4 3 6.9l3 3 7-7 1.5 1.5L6 12.9Z" />
    </Glyph>
  )
}

/** Copy to clipboard. */
function CopyIcon(props: IconProps) {
  return (
    <Glyph data-icon="copy" {...props}>
      <path fillRule="evenodd" d="M5 5h10v10H5Zm2 2v6h6V7Z" />
      <path d="M1 1h10v2H3v8H1Z" />
    </Glyph>
  )
}

/** A spring that ends in an arrow, pointing down: scroll for more. */
function SpringDownIcon({ label, className, ...props }: IconProps) {
  return (
    <svg
      data-slot="icon"
      data-icon="spring-down"
      viewBox="0 0 40 40"
      {...iconProps(label, className)}
      {...props}
    >
      <path d="M8,4.5 L8,6 C8,10.5495817 11.6596922,15.9373375 16.6395921,18.4864965 L16.893,18.612 L16.9131672,18.4041618 C17.366825,13.9977217 18.6154545,10.6016592 20.6908428,8.21429905 L20.8942688,7.98641306 C26.9529025,1.37699452 36.5,5.5684032 36.5,13.5 C36.5,20.2123336 28.0002152,24.3371765 19.7965329,22.7230586 L19.719,22.707 L19.7218606,22.983156 C19.7435992,24.8254782 19.8759417,26.8309795 20.1209414,28.9995517 L25.3571429,29 L18.9285714,38 L12.5,29 L17.1022566,28.9981616 C16.828722,26.4811389 16.7005162,24.154295 16.7202307,22.0174933 L16.723,21.817 L16.5772586,21.759229 C10.0576782,19.0696921 5.16537337,12.3375333 5.00410754,6.30605821 L5,6 L5,4.5 L8,4.5 Z M23.1057312,10.0135869 C21.2633053,12.0235062 20.1567716,15.1931828 19.8249048,19.5205735 L19.815,19.657 L19.9866338,19.6978015 C26.5931381,21.1776252 33.2968353,18.1072207 33.495474,13.7011831 L33.5,13.5 C33.5,8.22427973 27.2579671,5.48387505 23.1057312,10.0135869 Z" />
    </svg>
  )
}

/** Opens somewhere else. */
function ExternalLinkIcon(props: IconProps) {
  return (
    <Glyph data-icon="external-link" {...props}>
      <polygon points={harpoon} transform="rotate(-45 8 8)" />
    </Glyph>
  )
}

/** Play. */
function PlayIcon(props: IconProps) {
  return (
    <Glyph data-icon="play" {...props}>
      <path d="M4 2l10 6-10 6Z" />
    </Glyph>
  )
}

/** Pause. */
function PauseIcon(props: IconProps) {
  return (
    <Glyph data-icon="pause" {...props}>
      <path d="M3 2h3.5v12H3Zm6.5 0H13v12H9.5Z" />
    </Glyph>
  )
}

/** Start again. */
function RefreshIcon(props: IconProps) {
  return (
    <Glyph data-icon="refresh" {...props}>
      <path d="M8 1a7 7 0 1 1-7 7h2a5 5 0 1 0 5-5Z" />
      <path d="M8 0v5.5L3.6 2.8Z" />
    </Glyph>
  )
}

export { RefreshIcon, CheckIcon, CopyIcon, SpringDownIcon, ExternalLinkIcon, PlayIcon, PauseIcon, type IconProps }
