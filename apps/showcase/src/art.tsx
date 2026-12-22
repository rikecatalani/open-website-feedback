import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import { dispose, donutImage, makeScene } from "./donut3d.js"

/*
 * Donut pictures. Decorative: every use sits next to the donut's name or the
 * builder's choices. A faceted 3D render (donut3d.ts) when WebGL works; a flat
 * SVG drawing otherwise.
 */
export interface DonutLook {
  dough: string
  glaze: string | null
  toppings: string[]
  /** "facet" (default): flat-shaded facets. "toon": cel shading in three tones with a black outline, like Rike's illustrations. */
  shade?: "facet" | "toon"
}

/** Topping marks, scattered on the glaze ring at fixed spots so the drawing is stable. */
const SPOTS = [
  [62, 30, 20],
  [92, 42, -30],
  [104, 72, 60],
  [88, 104, 10],
  [56, 110, -50],
  [30, 92, 35],
  [24, 60, -15],
  [40, 34, 75],
  [76, 24, -60],
  [108, 98, 40],
  [74, 114, 80],
  [20, 78, -70],
] as const

const SPRINKLE_COLOURS = ["#ff6b9a", "#ffd166", "#4cc9f0", "#80ed99", "#ffffff", "#c77dff"]

function DonutSvg({ look, className, size = 140 }: { look: DonutLook; className?: string; size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 140 140" aria-hidden="true">
      <circle cx="70" cy="74" r="58" fill="rgb(60 30 20 / 0.12)" />
      <circle cx="70" cy="70" r="58" fill={look.dough} />
      <circle cx="70" cy="70" r="58" fill="none" stroke="rgb(60 30 20 / 0.18)" strokeWidth="2" />
      {look.glaze ? (
        <path
          d="M70 18c16 0 24 6 32 10s16 12 16 26c0 8 4 14 4 22 0 16-14 32-30 36-8 2-14-2-22 0s-16 4-26-2C28 104 18 92 18 76c0-8 2-12 2-20 0-14 10-24 22-30 8-4 16-8 28-8z"
          fill={look.glaze}
        />
      ) : null}
      {look.toppings.includes("sprinkles")
        ? SPOTS.map(([x, y, r], i) => (
            <rect
              key={`s${i}`}
              x={x - 5}
              y={y - 1.6}
              width="10"
              height="3.2"
              rx="1.6"
              fill={SPRINKLE_COLOURS[i % SPRINKLE_COLOURS.length]}
              transform={`rotate(${r} ${x} ${y})`}
            />
          ))
        : null}
      {look.toppings.includes("chips")
        ? SPOTS.filter((_, i) => i % 2 === 0).map(([x, y], i) => (
            <path key={`c${i}`} d={`M${x - 4} ${y + 3}l4-8 4 8z`} fill="#4a2c1d" />
          ))
        : null}
      {look.toppings.includes("pistachio")
        ? SPOTS.filter((_, i) => i % 2 === 1).map(([x, y, r], i) => (
            <ellipse key={`p${i}`} cx={x} cy={y} rx="4" ry="2.6" fill="#9cbf5a" transform={`rotate(${r} ${x} ${y})`} />
          ))
        : null}
      {look.toppings.includes("drizzle") ? (
        <path
          d="M28 52c10 8 18-6 28 2s16-8 26 0 16-6 30 2M26 84c12 8 20-6 30 2s18-8 28 0 18-4 30 2"
          fill="none"
          stroke="#fff7ec"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      ) : null}
      <circle cx="70" cy="70" r="17" fill="var(--hv-hole, #fff6ee)" />
      <circle cx="70" cy="70" r="17" fill="none" stroke="rgb(60 30 20 / 0.15)" strokeWidth="2" />
    </svg>
  )
}

/** A still picture of the donut: a 3D render at twice the size for sharp screens. */
export function Donut({
  look,
  className,
  size = 140,
  angle = 0,
}: {
  look: DonutLook
  className?: string
  size?: number
  /** Turn on the plate, in radians, so a row of donuts doesn't look stamped. */
  angle?: number
}) {
  const src = useMemo(() => donutImage(look, size * 2, angle), [look, size, angle])
  if (!src) return <DonutSvg look={look} className={className} size={size} />
  return <img className={className} src={src} width={size} height={size} alt="" draggable={false} />
}

/** The builder's donut: live, turning slowly; still with reduced motion. */
export function LiveDonut({ look, className }: { look: DonutLook; className?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; donut: THREE.Group } | null>(null)
  const key = JSON.stringify(look)

  useEffect(() => {
    const el = host.current
    if (!el) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      return
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    el.appendChild(renderer.domElement)
    const { scene, camera, donut } = makeScene(JSON.parse(key) as DonutLook)
    state.current = { renderer, scene, donut }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let frame = 0
    const resize = () => {
      const s = Math.min(el.clientWidth, el.clientHeight)
      renderer.setSize(s, s)
      camera.aspect = 1
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    const tick = (t: number) => {
      const d = state.current?.donut
      if (d && !still) {
        d.rotation.z = t / 6000
        d.position.z = Math.sin(t / 900) * 0.04
      }
      renderer.render(scene, camera)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      dispose(scene)
      renderer.dispose()
      renderer.domElement.remove()
      state.current = null
    }
    // The scene is made once; look changes swap only the donut (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const s = state.current
    if (!s) return
    const fresh = makeScene(JSON.parse(key) as DonutLook)
    const next = fresh.donut
    fresh.scene.remove(next)
    dispose(fresh.scene)
    next.rotation.copy(s.donut.rotation)
    s.scene.remove(s.donut)
    dispose(s.donut)
    s.scene.add(next)
    s.donut = next
    // A small hop when something changes, so the choice is felt.
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t0 = performance.now()
      const hop = (t: number) => {
        const k = Math.min(1, (t - t0) / 380)
        next.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.06)
        if (k < 1) requestAnimationFrame(hop)
      }
      requestAnimationFrame(hop)
    }
  }, [key])

  return <div ref={host} className={className} aria-hidden="true" />
}
