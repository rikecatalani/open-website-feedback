import * as React from "react"
import { cn } from "cn"

/*
 * Spot illustrations. A 64-unit grid built from 16-unit modules with 8-unit gaps, 3-unit strokes,
 * colours from the surface: foreground for black, brand-art-from (magenta) and
 * brand-art-to (orange) for the accents. Decoration only.
 */

type IllustrationProps = Omit<React.ComponentProps<"svg">, "viewBox"> & {
  /** Give a label only when the drawing carries meaning the text doesn't. */
  label?: string
  /** Stop the drawing's loop, for places where it sits beside reading. */
  still?: boolean
}

function Illustration({
  className,
  label,
  still,
  children,
  ...props
}: IllustrationProps) {
  return (
    <svg
      data-slot="illustration"
      viewBox="0 0 64 64"
      fill="none"
      strokeWidth="3"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-still={still || undefined}
      className={cn("size-16 shrink-0", className)}
      {...props}
    >
      {children}
    </svg>
  )
}

/*
 * The comment tool in three steps, each a moment of the real feature on an
 * app's screen, drawn from the same parts so each can turn into the next
 * (CommentStory morphs them in a loop):
 * 0 open a comment: the pointer clicks a pin and its comment pops up (no
 *   screen here, so the comment has room);
 * 1 collaborate: two pins sit on the screen and a third is dragged in beside
 *   them, swinging from its point like the real pin;
 * 2 resolve: the pointer clicks the one pin and a check draws into its head.
 * The pins are the comment tool's own: a square head, a thin stem and a small
 * square point that sits on the spot; the pin turns
 * about that point, where the pointer's tip is while it's carried.
 */
type CommentStep = 0 | 1 | 2

// The screen (steps 1 and 2): a window with a title bar.
const commentScreen = "M1.5 8.5h61v52h-61ZM1.5 17.5h61"
/** A pin whose point (the small square) is centred on cx, py. */
const pinAt = (cx: number, py = 46) =>
  `M${String(cx - 6)} ${String(py - 18)}h12v12h-5v3h2v6h-6v-6h2v-3h-5Z`
// The pointer, its tip at 0,0; placed with translate.
const pointer = "M0 0v13l3.5-3.2 2.6 5.4 2.6-1.2-2.6-5.4H11Z"

// Where the magenta pin's point is: low left in step 0, with room for its comment; beside the others in step 1; alone in the middle in step 2.
const point = [
  { x: 10, y: 54 },
  { x: 50, y: 46 },
  { x: 32, y: 44 },
] as const

/** The real pin's border: a thin ring in the page colour, drawn under the fill, so a pin reads against what's behind it. */
const ring: React.CSSProperties = {
  strokeWidth: 3,
  paintOrder: "stroke",
  strokeLinejoin: "miter",
}

/** A part whose path can morph (CSS `d`, globals.css). Browsers without it switch instantly. */
function morph(d: string): React.CSSProperties {
  return { d: `path("${d}")` } as React.CSSProperties
}

/** Shown, or shrunk into its point (pins) or its origin (the rest). */
function presence(shown: boolean): React.CSSProperties {
  return { scale: shown ? "1" : "0" }
}

/** One step of the comment story. `loop` plays the step's own moment (off in the morphing story). */
function CommentScene({
  step,
  loop = true,
  ...props
}: IllustrationProps & { step: CommentStep; loop?: boolean }) {
  const play = (name: string) => (loop ? name : undefined)
  const p = point[step]
  const pin = pinAt(p.x, p.y)
  return (
    <Illustration {...props}>
      <g style={presence(step !== 0)} data-morph="screen">
        <path d={commentScreen} className="stroke-foreground" />
      </g>

      {/* Two pins already there: they only show in step 1. */}
      <path
        d={pinAt(14)}
        style={{ ...presence(step === 1), ...ring }}
        className="fill-foreground stroke-background"
        data-morph="pin"
      />
      <path
        d={pinAt(32)}
        style={{ ...presence(step === 1), ...ring }}
        className="fill-brand-art-to stroke-background"
        data-morph="pin"
      />

      {/* The comment that pops up when the pin is clicked (step 0): initials, a name, two lines of text. */}
      <g style={presence(step === 0)} data-morph="popover">
        <g data-loop={step === 0 ? play("comment-pop") : undefined}>
          <path
            d="M20.5 4.5h42v38h-42Z"
            className="fill-background stroke-foreground"
          />
          <path d="M26 10h8v8h-8Z" className="fill-brand-art-to" />
          <path d="M38 14h16" className="stroke-foreground" />
          <path d="M26 26h30M26 34h20" className="stroke-foreground" />
        </g>
      </g>

      {/* The magenta pin, in every step: clicked (0), carried in (1), resolved (2). It turns and presses on its point, as the real pin does. */}
      <g
        style={{
          transformBox: "view-box",
          transformOrigin: `${String(p.x)}px ${String(p.y)}px`,
        }}
        data-loop={
          step === 1
            ? play("comment-drag")
            : step === 0
              ? play("comment-press")
              : play("comment-resolve")
        }
      >
        <path
          d={pin}
          style={{ ...morph(pin), ...ring }}
          className="fill-brand-art-from stroke-background"
          data-morph
        />
        {/* The check fills most of the head so it reads at small sizes. */}
        <path
          d={`M${String(p.x - 4)} ${String(p.y - 12)}l3 3 6-6`}
          strokeWidth="2.5"
          style={presence(step === 2)}
          className="stroke-background"
          data-morph
          data-loop={step === 2 ? play("comment-check") : undefined}
        />
        {/* While carried, the pointer's tip is on the pin's point: the pin turns about it. */}
        <path
          d={pointer}
          transform="translate(50 46)"
          style={{ opacity: 0, ...ring, strokeWidth: 2 }}
          className="fill-foreground stroke-background"
          data-loop={step === 1 ? play("comment-hold") : undefined}
        />
      </g>

      {/* Step 2's ending: a small "resolved" bar rises at the foot of the window once the pin has gone. */}
      <g
        style={{
          transformBox: "view-box",
          transformOrigin: "32px 56px",
          scale: "0",
        }}
        data-loop={step === 2 ? play("comment-toast") : undefined}
      >
        <path
          d="M12 47.5h40v9h-40Z"
          className="fill-background stroke-foreground"
        />
        <path
          d="M16.5 52l2 2 4-4"
          strokeWidth="2.5"
          className="stroke-foreground"
        />
        <path d="M27 52h20" className="stroke-foreground" />
      </g>

      {/* The pointer that clicks the pin's head: beside it in step 0, on its top corner in step 2 so the stem and point stay clear. */}
      <g
        style={{
          translate:
            step === 2
              ? `${String(p.x + 5)}px ${String(p.y - 17)}px`
              : `${String(p.x + 2)}px ${String(p.y - 10)}px`,
        }}
        data-morph
      >
        <path
          d={pointer}
          style={{ ...presence(step !== 1), ...ring, strokeWidth: 2 }}
          className="fill-foreground stroke-background"
          data-morph
          data-loop={
            step === 0
              ? play("comment-point")
              : step === 2
                ? play("comment-point-resolve")
                : undefined
          }
        />
      </g>
    </Illustration>
  )
}

export { CommentScene, type CommentStep, type IllustrationProps }
