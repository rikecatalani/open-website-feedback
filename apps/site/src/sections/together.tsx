import "./together.css"
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { cn } from "cn"
import { Button } from "@/rike/components/button"
import { RefreshIcon } from "@/rike/icons"
import type { Solid } from "./doughnut-3d"

/*
 * The hero: three people make one doughnut better together. Each comment
 * changes it, they answer each other, and when it's right the pins leave.
 * Only the doughnut and the comments: flat shapes and the design system's
 * four-point star, in the colours of the doughnut shop in the clips below.
 * Pins look and move as in the tool: carried in by their point, the head
 * swinging behind. People keep the colours the tool gives them on this page.
 * The last wish, "Make it 3D!", needs WebGL (doughnut-3d.ts); without it the
 * scene goes straight from the stars to the end. It plays once and stays on
 * the last comment, the doughnut turning slowly, until someone replays it.
 */

/** What is there from each step on, and how long the step stays, in ms. */
const STEPS = [
  { name: "plain", ms: 700 },
  { name: "ana-comes", ms: 1700 },
  { name: "ana-comments", ms: 1200 },
  { name: "tom-answers", ms: 800 },
  { name: "pink", ms: 900 },
  { name: "mei-comes", ms: 1700 },
  { name: "mei-comments", ms: 1200 },
  { name: "ana-answers", ms: 800 },
  { name: "sprinkles", ms: 1200 },
  { name: "tom-comes", ms: 1700 },
  { name: "tom-comments", ms: 1400 },
  { name: "mei-answers", ms: 800 },
  { name: "stars", ms: 2800 },
  { name: "noor-comes", ms: 1700 },
  { name: "noor-comments", ms: 1300 },
  { name: "ana-dares", ms: 900 },
  { name: "3d", ms: 2800 },
  { name: "agreed", ms: 1000 },
  { name: "done", ms: 1800 },
  { name: "love-comes", ms: 1700 },
  // The end: it stays here.
  { name: "love", ms: null },
  // Only on the way to a replay.
  { name: "flat", ms: 1100 },
] as const
type StepName = (typeof STEPS)[number]["name"]
const at = (name: StepName) => STEPS.findIndex((s) => s.name === name)
/** The fullest moment: what shows before the scene plays, and with reduced motion. */
const REST = at("stars")

const PEOPLE = {
  ana: { initials: "AL", color: "var(--data-2)" },
  mei: { initials: "MC", color: "var(--data-4)" },
  tom: { initials: "TB", color: "var(--data-1)" },
  noor: { initials: "NK", color: "var(--data-3)" },
} as const
type Person = keyof typeof PEOPLE

const COMMENTS: {
  who: Person
  says: string
  /** The step the pin is carried in, and the one the comment opens. */
  comes: StepName
  from: StepName
  /** The edge of the screen the pin comes in from, and how high up. */
  side: "left" | "right"
  startY: number
  /** `width`: how wide the words are, so the check can follow them. */
  answer?: { who: Person; says: string; width: number; from: StepName }
  /** The step the comment closes, and the one its pin leaves. */
  closes: StepName
  leaves: StepName
  /** The spot on the doughnut. */
  x: number
  y: number
  /** Where the comment opens, from the spot. */
  box: { x: number; y: number; width: number }
}[] = [
  {
    who: "ana",
    says: "Pink, please",
    comes: "ana-comes",
    from: "ana-comments",
    side: "left",
    startY: 470,
    answer: { who: "tom", says: "On it", width: 64, from: "tom-answers" },
    x: 290,
    y: 190,
    box: { x: -247, y: -104, width: 199 },
    closes: "agreed",
    leaves: "done",
  },
  {
    who: "mei",
    says: "Sprinkles?",
    comes: "mei-comes",
    from: "mei-comments",
    side: "right",
    startY: 520,
    answer: { who: "ana", says: "Yes!", width: 52, from: "ana-answers" },
    x: 536,
    y: 236,
    box: { x: 46, y: -104, width: 179 },
    closes: "agreed",
    leaves: "done",
  },
  {
    who: "tom",
    says: "Make them stars!",
    comes: "tom-comes",
    from: "tom-comments",
    side: "right",
    startY: 640,
    answer: { who: "mei", says: "Ooh, yes", width: 113, from: "mei-answers" },
    x: 440,
    y: 520,
    box: { x: 46, y: -84, width: 269 },
    closes: "agreed",
    leaves: "done",
  },
  {
    who: "noor",
    says: "Make it 3D!",
    comes: "noor-comes",
    from: "noor-comments",
    side: "left",
    startY: 640,
    answer: { who: "ana", says: "Go on!", width: 85, from: "ana-dares" },
    x: 268,
    y: 462,
    box: { x: -239, y: -84, width: 191 },
    closes: "agreed",
    leaves: "done",
  },
  {
    who: "ana",
    says: "I love it!",
    comes: "love-comes",
    from: "love",
    side: "right",
    startY: 420,
    x: 500,
    y: 236,
    box: { x: 46, y: -104, width: 165 },
    closes: "flat",
    leaves: "flat",
  },
]

const round = (n: number) => Math.round(n * 10) / 10

/** Glaze with a soft, wavy edge: how far it reaches at each angle. */
const glazeEdge = (a: number) => 204 + 7 * Math.sin(9 * a + 0.6) + 4 * Math.sin(4 * a)
const GLAZE =
  Array.from({ length: 90 }, (_, i) => {
    const a = (i / 90) * Math.PI * 2
    const r = glazeEdge(a)
    return `${i ? "L" : "M"}${String(round(Math.cos(a) * r))} ${String(round(Math.sin(a) * r))}`
  }).join("") + "Z"

/** The design system's star: four points, softly curved sides. */
const STAR = "M0 -27Q5 -5 27 0Q5 5 0 27Q-5 5 -27 0Q-5 -5 0 -27Z"

/** Which colour each sprinkle has, so neighbours differ: the inner ring, then the outer. */
const COLOURS = [1, 3, 2, 4, 1, 5, 2, 4, 5, 1, 3, 5, 2, 3, 1, 4]

/** Two rings of sprinkles, the outer one fuller. */
const SPRINKLES = [
  ...Array.from({ length: 6 }, (_, i) => ({ a: (i / 6) * Math.PI * 2 + 0.2, r: 112 })),
  ...Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * Math.PI * 2, r: 169 })),
].map(({ a, r }, i) => ({
  x: round(Math.cos(a) * r),
  y: round(Math.sin(a) * r),
  turn: (i * 67) % 180,
  colour: `--sprinkle-${String(COLOURS[i] ?? 1)}`,
}))

const show = (shown: boolean): CSSProperties => ({ scale: shown ? "1" : "0" })

/** How far the doughnut is turned once it has its stars, in degrees. */
const STARRY_TURN = 40

function Doughnut({ step, hidden }: { step: number; hidden: boolean }) {
  // It turns a little with every change, and all the way round when it's done.
  // While the 3D one stands in for it, it waits as it was.
  const done = step >= at("done") && !hidden
  const turn = [at("stars"), at("sprinkles"), at("pink")].findIndex((s) => step >= s)
  const angle = ([STARRY_TURN, 24, 10][turn] ?? 0) + (done ? 360 : 0)
  const sprinkled = step >= at("sprinkles")
  const starry = step >= at("stars")
  return (
    <g transform="translate(400 320)" visibility={hidden ? "hidden" : undefined}>
      <g data-part="doughnut" style={{ rotate: `${String(angle)}deg`, scale: done ? "1.1" : "1" }}>
        <circle r="238" fill="var(--dough)" />
        {/* Starts hidden behind the hole and spreads out from it. */}
        <path
          d={GLAZE}
          data-part="glaze"
          style={{ scale: step >= at("pink") ? "1" : "0.3" }}
          fill="var(--glaze)"
        />
        {SPRINKLES.map((s, i) => (
          <g key={i} transform={`translate(${String(s.x)} ${String(s.y)}) rotate(${String(s.turn)})`}>
            <rect
              data-part="sprinkle"
              data-shown={sprinkled && !starry}
              style={{ ...show(sprinkled && !starry), "--i": i } as CSSProperties}
              x="-19"
              y="-7"
              width="38"
              height="14"
              fill={`var(${s.colour})`}
            />
            <path
              data-part="sprinkle"
              data-shown={starry}
              style={{ ...show(starry), rotate: starry ? "0deg" : "-180deg", "--i": i } as CSSProperties}
              d={STAR}
              fill={`var(${s.colour})`}
            />
          </g>
        ))}
        <circle r="72" className="fill-background" />
      </g>
    </g>
  )
}

function Says({ y, children }: { y: number; children: string }) {
  return (
    <text x="22" y={y + 37} fontSize="29" fontWeight="600" className="fill-foreground">
      {children}
    </text>
  )
}

function CommentOnIt({ comment, step }: { comment: (typeof COMMENTS)[number]; step: number }) {
  const { who, says, answer, box } = comment
  const open = step >= at(comment.from) && step < at(comment.closes)
  const answered = answer !== undefined && step >= at(answer.from)
  const height = answered ? 98 : 54
  return (
    <g transform={`translate(${String(comment.x)} ${String(comment.y)})`}>
      <g transform={`translate(${String(box.x)} ${String(box.y)})`}>
        {/* Opens from the side its pin is on. */}
        <g
          data-part="box"
          data-shown={open}
          style={{ ...show(open), transformOrigin: `${String(box.x < 0 ? box.width : 0)}px 30px` }}
        >
          <rect data-part="paper" x="8" y="8" width={box.width} style={{ height }} className="fill-foreground" />
          <rect
            data-part="paper"
            width={box.width}
            style={{ height }}
            strokeWidth="4"
            className="fill-background stroke-foreground"
          />
          <Says y={0}>{says}</Says>
          {answered ? (
            <>
              <Says y={44}>{answer.says}</Says>
              {/* Agreed: a check in the colour of the pin it answers. */}
              <path
                d={`M${String(22 + answer.width + 14)} 71l8 8 15 -17`}
                data-part="check"
                pathLength="1"
                fill="none"
                stroke={PEOPLE[who].color}
                strokeWidth="6"
              />
            </>
          ) : null}
        </g>
      </g>
    </g>
  )
}

/* The tool's own swing (useSwing in packages/react/src/Pins.tsx), so the pin hangs and settles the same way. */
const SWING_MAX = 22
const SWING_PER_SPEED = 30
/** How long a pin is carried, in ms. It settles in what's left of its step. */
const CARRY_MS = 1250

function Pin({ comment, step }: { comment: (typeof COMMENTS)[number]; step: number }) {
  const { who, side, startY, x, y } = comment
  const person = PEOPLE[who]
  const carried = useRef<SVGGElement>(null)
  const head = useRef<SVGGElement>(null)
  const there = step >= at(comment.comes) && step < at(comment.leaves)
  const coming = step === at(comment.comes)
  const agreed = comment.answer !== undefined && step >= at("agreed")

  useLayoutEffect(() => {
    if (!coming) return
    const svg = carried.current?.ownerSVGElement
    if (!svg) return
    // From the screen's own edge, so nothing appears out of thin air. Beside the headline
    // (wide screens) there's only one free side: the right.
    const box = svg.getBoundingClientRect()
    const unit = box.width / svg.viewBox.baseVal.width
    const screen = document.documentElement.clientWidth
    const fromLeft = side === "left" && box.left < screen * 0.3
    const start = { x: fromLeft ? -box.left / unit - 50 : (screen - box.left) / unit + 50, y: startY }
    const t0 = performance.now()
    let frame = 0
    let last = { x: start.x, t: t0 }
    let speed = 0
    let angle = 0
    let vel = 0
    const place = (px: number, py: number) =>
      carried.current?.setAttribute("transform", `translate(${px.toFixed(1)} ${py.toFixed(1)})`)
    const draw = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / CARRY_MS))
      const k = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2
      // A hand's path: across first, then up to the spot.
      const px = start.x + (x - start.x) * k
      const py = start.y + (y - start.y) * k ** 1.7
      place(px, py)
      const dt = Math.max(1, now - last.t)
      speed = (speed * 0.6 + ((px - last.x) / dt) * 0.4) * 0.85
      last = { x: px, t: now }
      const target = Math.max(-SWING_MAX, Math.min(SWING_MAX, -speed * SWING_PER_SPEED))
      vel = (vel + (target - angle) * 0.14) * 0.78
      angle += vel
      head.current?.setAttribute("transform", `rotate(${angle.toFixed(2)})`)
      frame = requestAnimationFrame(draw)
    }
    place(start.x, start.y)
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      place(x, y)
      head.current?.setAttribute("transform", "rotate(0)")
    }
  }, [coming, side, startY, x, y])

  return (
    <g ref={carried} transform={`translate(${String(x)} ${String(y)})`}>
      {/* Carried in at full size; once resolved, it sinks into its point. */}
      <g data-part="pin" data-carried={coming} style={show(there)}>
        <rect x="-7" y="-7" width="14" height="14" fill={person.color} strokeWidth="7" style={{ paintOrder: "stroke" }} className="stroke-background" />
        <g ref={head} transform="rotate(0)">
          <rect x="-26" y="-81" width="52" height="52" fill={person.color} strokeWidth="7" style={{ paintOrder: "stroke" }} className="stroke-background" />
          <path d="M0 -30v24" stroke={person.color} strokeWidth="4" />
          {agreed ? (
            <path d="M-13 -56l9 9 18 -19" fill="none" strokeWidth="7" className="stroke-background" />
          ) : (
            <text y="-46" fontSize="22" fontWeight="700" textAnchor="middle" className="fill-background">
              {person.initials}
            </text>
          )}
        </g>
      </g>
    </g>
  )
}

export function Together({ className }: { className?: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(REST)
  // Plays while it's on screen, and never with reduced motion.
  const [playing, setPlaying] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const solid = useRef<Solid | null>(null)
  // Whether this time round ends in 3D. Decided once a round, so nothing appears halfway.
  const [solidRound, setSolidRound] = useState(false)
  // Replay shows from the first end on, and stays, so it never disappears under someone's focus.
  const [ended, setEnded] = useState(false)

  useEffect(() => {
    const el = canvas.current
    if (!playing || !el || solid.current) return
    let gone = false
    const lost = () => {
      solid.current = null
      setSolidRound(false)
    }
    import("./doughnut-3d")
      .then(({ makeSolid }) => {
        if (gone || solid.current) return
        const colour = (name: string) => getComputedStyle(el).getPropertyValue(name).trim()
        solid.current = makeSolid(el, {
          dough: colour("--dough"),
          glaze: colour("--glaze"),
          glazeEdge,
          stars: SPRINKLES.map((s) => ({ ...s, fill: colour(s.colour) })),
          turned: STARRY_TURN,
        })
        el.addEventListener("webglcontextlost", lost, { once: true })
      })
      // No WebGL, or the file didn't load: the scene stays a drawing.
      .catch(() => undefined)
    return () => {
      gone = true
    }
  }, [playing])
  useEffect(
    () => () => {
      solid.current?.dispose()
      solid.current = null
    },
    []
  )

  useEffect(() => {
    const el = frame.current
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        setPlaying(Boolean(entry?.isIntersecting))
      },
      { threshold: 0.3 }
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    const ms = STEPS[step]?.ms
    if (!playing || ms == null) return
    const id = window.setTimeout(() => {
      if (step === at("stars")) {
        setSolidRound(solid.current !== null)
        setStep(at(solid.current ? "noor-comes" : "agreed"))
      } else {
        const next = (step + 1) % STEPS.length
        setStep(next)
        if (next === at("love")) setEnded(true)
      }
    }, ms)
    return () => {
      window.clearTimeout(id)
    }
  }, [playing, step])

  const inSpace = solidRound && step >= at("3d")
  const pose = !inSpace ? null : step >= at("flat") ? "flat" : step >= at("done") ? "spin" : "rise"
  // Before the browser paints, so the drawing and the 3D one swap in the same frame.
  useLayoutEffect(() => {
    if (pose && playing) solid.current?.pose(pose)
    else solid.current?.pause()
  }, [pose, playing])

  const replay = () => {
    // From 3D it goes flat first, so it turns back into the drawing.
    setStep(inSpace ? at("flat") : at("plain"))
  }

  const comments = COMMENTS.filter((c) => c.who !== "noor" || solidRound)
  return (
    <div className={cn("relative", className)}>
    <div
      ref={frame}
      role="img"
      aria-label="People comment on a plain doughnut and answer each other. Ana asks for pink, Mei asks for sprinkles, Tom says to make them stars and Noor wants it in 3D. The doughnut changes with every comment, and in the end Ana loves it."
      data-step={STEPS[step]?.name}
      className="together pointer-events-none relative font-sans"
    >
      <svg viewBox="0 0 800 640" className="block h-auto w-full overflow-visible">
        <Doughnut step={step} hidden={inSpace} />
      </svg>
      <canvas ref={canvas} className="absolute inset-0 size-full" style={{ visibility: inSpace ? "visible" : "hidden" }} />
      <svg viewBox="0 0 800 640" className="absolute inset-0 size-full overflow-visible">
        {comments.map((c) => (
          <CommentOnIt key={c.comes} comment={c} step={step} />
        ))}
        {comments.map((c) => (
          <Pin key={c.comes} comment={c} step={step} />
        ))}
      </svg>
    </div>
      {ended ? (
        <Button
          size="sm"
          variant="outline"
          aria-label="Replay the animation"
          className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/3"
          onClick={replay}
        >
          <RefreshIcon /> Replay
        </Button>
      ) : null}
    </div>
  )
}
