import {
  AmbientLight,
  BufferGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PerspectiveCamera,
  Scene,
  Shape,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three"

/*
 * The hero's doughnut in 3D (together.tsx), loaded only when the scene plays.
 * It has the flat drawing's measurements and colours, so squashed flat and
 * seen from the front it looks the same as the drawing. That's how one turns
 * into the other: they swap while it's flat, then it rises.
 */

/** The drawing: 800 x 640, with the doughnut in the middle. */
const VIEW = { width: 800, height: 640 }
/** From the middle to the centre of the ring, and the ring's own radius. */
const RING = 155
const TUBE = 83
const GLAZE = 5
/** Almost flat: enough to keep the glaze above the dough. */
const FLAT = 0.04
const CAMERA = 2200

export interface Look {
  dough: string
  glaze: string
  /** How far the glaze reaches at each angle, from the middle. */
  glazeEdge: (angle: number) => number
  stars: { x: number; y: number; turn: number; fill: string }[]
  /** How far the drawing is turned when they swap, in degrees. */
  turned: number
}

/** "rise": it stands up, facing you. "spin": it leans back and turns slowly, for as long as it likes. "flat": back to the drawing. */
export type Pose = "rise" | "spin" | "flat"

export interface Solid {
  pose: (pose: Pose) => void
  pause: () => void
  dispose: () => void
}

/** Angles follow the drawing, where y goes down; in 3D it goes up. */
function onRing(angle: number, up: number, radius: number) {
  const r = RING + Math.cos(up) * radius
  return new Vector3(Math.cos(angle) * r, -Math.sin(angle) * r, Math.sin(up) * radius)
}

function glazeGeometry(edge: Look["glazeEdge"]) {
  const around = 180
  const across = 28
  const points: number[] = []
  const faces: number[] = []
  for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2
    const outer = Math.acos((edge(a) - RING) / (TUBE + GLAZE))
    const inner = Math.PI * 0.97
    for (let j = 0; j <= across; j++) {
      const t = j / across
      // Full thickness in the middle, rounded down into the dough at both edges.
      const thick = Math.sqrt(Math.min(1, Math.sin(Math.PI * t) * 4))
      const p = onRing(a, outer + (inner - outer) * t, TUBE - 1 + (GLAZE + 1) * thick)
      points.push(p.x, p.y, p.z)
      if (j === across) continue
      const here = i * (across + 1) + j
      const next = ((i + 1) % around) * (across + 1) + j
      faces.push(here, here + 1, next, next, here + 1, next + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute("position", new Float32BufferAttribute(points, 3))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

/** The same star as in the drawing (STAR in together.tsx), with some body. */
function starGeometry() {
  const s = new Shape()
  s.moveTo(0, 27)
  s.quadraticCurveTo(5, 5, 27, 0)
  s.quadraticCurveTo(5, -5, 0, -27)
  s.quadraticCurveTo(-5, -5, -27, 0)
  s.quadraticCurveTo(-5, 5, 0, 27)
  return new ExtrudeGeometry(s, { depth: 6, bevelThickness: 3, bevelSize: 1, bevelSegments: 2, curveSegments: 8 })
}

/** Throws without WebGL; the scene then stays a drawing. */
export function makeSolid(canvas: HTMLCanvasElement, look: Look): Solid {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  const scene = new Scene()
  const camera = new PerspectiveCamera(
    (Math.atan(VIEW.height / 2 / CAMERA) * 360) / Math.PI,
    VIEW.width / VIEW.height,
    CAMERA - 500,
    CAMERA + 500
  )
  camera.position.z = CAMERA

  // Light from the upper left. A side that faces you gets exactly its own colour, as in the drawing.
  const from = new Vector3(-0.45, 0.65, 0.8).normalize()
  const key = new DirectionalLight("#ffffff", (Math.PI * 0.5) / from.z)
  key.position.copy(from)
  scene.add(new AmbientLight("#ffffff", Math.PI * 0.5), key)

  const doughnut = new Group()
  const glaze = new MeshPhongMaterial({ color: look.glaze, shininess: 45, specular: "#000000" })
  doughnut.add(
    new Mesh(new TorusGeometry(RING, TUBE, 40, 120), new MeshLambertMaterial({ color: look.dough })),
    new Mesh(glazeGeometry(look.glazeEdge), glaze)
  )
  const star = starGeometry()
  for (const s of look.stars) {
    const angle = Math.atan2(s.y, s.x)
    const up = Math.acos((Math.hypot(s.x, s.y) - RING) / (TUBE + GLAZE))
    const mesh = new Mesh(star, new MeshLambertMaterial({ color: s.fill }))
    mesh.position.copy(onRing(angle, up, TUBE + GLAZE))
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), onRing(angle, up, 1).sub(onRing(angle, up, 0)))
    mesh.rotateZ((-s.turn * Math.PI) / 180)
    doughnut.add(mesh)
  }
  // Squashed along the viewer's line first, then leaned: two groups, so the two don't mix.
  const leaning = new Group()
  leaning.add(doughnut)
  scene.add(leaning)

  const start = (-look.turned * Math.PI) / 180
  let pose: Pose = "flat"
  let depth = FLAT
  let rising = 0
  let lean = 0
  let sway = 0
  let size = 1
  let spin = start
  let speed = 0
  let clock = 0
  let last = 0
  let frame = 0

  function draw() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const ratio = Math.min(window.devicePixelRatio, 2)
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
    }
    doughnut.scale.z = Math.max(FLAT, depth)
    doughnut.rotation.z = spin
    leaning.rotation.set(lean, sway, 0)
    leaning.scale.setScalar(size)
    // The shine comes with the height, so the swap doesn't flash.
    glaze.specular.setScalar(0.07 * Math.min(1, Math.max(0, depth)))
    renderer.render(scene, camera)
  }

  function step(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    // The sway slows down with everything else at the end.
    clock += dt * (pose === "spin" ? 0.6 : 1.6)
    /** Moves towards a value, quickly at first; the same at any frame rate. */
    const ease = (value: number, target: number, rate: number) => value + (target - value) * (1 - Math.exp(-dt * rate))
    if (pose === "flat") {
      depth = ease(depth, FLAT, 7)
      rising = 0
      // On to the next full turn, to end as the drawing is.
      const turns = Math.ceil((start - spin) / (Math.PI * 2) - 0.25)
      spin = ease(spin, start - turns * Math.PI * 2, 7)
      speed = 0
    } else {
      // A soft spring: it rises like dough, a little too far, and settles.
      rising += ((1 - depth) * 60 - rising * 8) * dt
      depth += rising * dt
      speed = ease(speed, pose === "spin" ? 0.5 : 0, 1.5)
      spin -= speed * dt
    }
    lean = ease(lean, pose === "spin" ? -0.85 : pose === "rise" ? -0.3 : 0, pose === "flat" ? 7 : pose === "spin" ? 1.8 : 3)
    sway = ease(sway, pose === "flat" ? 0 : Math.sin(clock) * (pose === "spin" ? 0.1 : 0.22), pose === "flat" ? 7 : pose === "spin" ? 1.5 : 4)
    size = ease(size, pose === "spin" ? 1.12 : 1, pose === "flat" ? 7 : 2.5)
    draw()
    frame = requestAnimationFrame(step)
  }

  const pause = () => {
    cancelAnimationFrame(frame)
    frame = 0
  }

  // Everything is ready before it's needed, so the swap doesn't stutter.
  draw()

  return {
    pose(next) {
      pose = next
      if (next === "rise") {
        depth = FLAT
        rising = lean = sway = speed = clock = 0
        size = 1
        spin = start
        draw()
      }
      if (frame) return
      last = performance.now()
      frame = requestAnimationFrame(step)
    },
    pause,
    dispose() {
      pause()
      renderer.dispose()
    },
  }
}
