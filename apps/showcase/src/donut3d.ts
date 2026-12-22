import * as THREE from "three"
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import type { DonutLook } from "./art.js"

/*
 * Faceted 3D donuts, built in code with three.js: a jittered torus with flat
 * shading (polygonal, not crude low-poly), a glaze shell cut along a wavy drip
 * line, and toppings as small solids. One shared renderer turns a look into a
 * PNG for the still pictures; the builder runs one live scene.
 */

/** Small seeded random, so a look always draws the same. */
function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

const R = 1 // ring radius
const T = 0.54 // tube radius: chubby, with a small hole

/** A torus lying flat (hole facing the camera's up), its points nudged so the facets look hand-cut. */
function doughGeometry(rand: () => number, smooth = false): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, T, 22, 48)
  const pos = g.getAttribute("position") as THREE.BufferAttribute
  const v = new THREE.Vector3()
  // Same jitter for points that share a spot, so no cracks open.
  const seen = new Map<string, [number, number, number]>()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`
    let d = seen.get(key)
    if (!d) {
      d = [(rand() - 0.5) * 0.03, (rand() - 0.5) * 0.03, (rand() - 0.5) * 0.025]
      seen.set(key, d)
    }
    pos.setXYZ(i, v.x + d[0], v.y + d[1], v.z * 0.85 + d[2])
  }
  if (smooth) {
    g.computeVertexNormals()
    return g
  }
  const flat = g.toNonIndexed()
  flat.computeVertexNormals()
  return flat
}

/** The glaze: the top of a slightly larger torus, cut where a wavy line runs round the sides. */
function glazeGeometry(rand: () => number, smooth = false): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, T + 0.035, 22, 48).toNonIndexed()
  const pos = g.getAttribute("position") as THREE.BufferAttribute
  const waves = Array.from({ length: 4 }, () => [1 + Math.floor(rand() * 6), rand() * Math.PI * 2, 0.04 + rand() * 0.06])
  const edge = (x: number, y: number) => {
    const a = Math.atan2(y, x)
    return 0.04 + waves.reduce((s, [k = 1, p = 0, amp = 0]) => s + Math.sin(a * k + p) * amp, 0)
  }
  const keep: number[] = []
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    let ok = true
    for (let j = 0; j < 3; j++) {
      v.fromBufferAttribute(pos, i + j)
      if (v.z < edge(v.x, v.y)) ok = false
    }
    if (ok) for (let j = 0; j < 3; j++) keep.push(pos.getX(i + j), pos.getY(i + j), pos.getZ(i + j) * 0.85 + 0.01)
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3))
  if (smooth) {
    const merged = mergeVertices(out)
    merged.computeVertexNormals()
    return merged
  }
  out.computeVertexNormals()
  return out
}

/** A point on the glaze top (angle round the ring, angle round the tube) and the surface's up there. */
function onTop(a: number, b: number) {
  const c = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0)
  const n = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b))
  const p = c.clone().add(n.clone().multiplyScalar(T + 0.05))
  p.z *= 0.82
  return { p, n }
}

const SPRINKLES = ["#ff5c8a", "#ffd166", "#3cc0f0", "#70e08c", "#ffffff", "#b36bff"]
/** Rike's brand: white, black and the orange, on a magenta glaze. */
const BRAND_SPRINKLES = ["#ffffff", "#ffffff", "#cf4800", "#ffffff", "#000000", "#cf4800"]

/** Three flat tones (shadow, mid, light), so light falls in bands as in a drawing. */
let tones: THREE.DataTexture | undefined
function toonTones(): THREE.DataTexture {
  if (!tones) {
    tones = new THREE.DataTexture(new Uint8Array([110, 190, 255]), 3, 1, THREE.RedFormat)
    tones.minFilter = THREE.NearestFilter
    tones.magFilter = THREE.NearestFilter
    tones.needsUpdate = true
  }
  return tones
}

/** A black shell just outside the mesh, seen only from behind: the drawing's outline. */
function outline(mesh: THREE.Mesh, width: number): THREE.Mesh {
  const g = mesh.geometry.clone()
  if (!g.getAttribute("normal")) g.computeVertexNormals()
  const pos = g.getAttribute("position") as THREE.BufferAttribute
  const nor = g.getAttribute("normal") as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * width, pos.getY(i) + nor.getY(i) * width, pos.getZ(i) + nor.getZ(i) * width)
  }
  const shell = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: "#000000", side: THREE.BackSide }))
  shell.position.copy(mesh.position)
  shell.quaternion.copy(mesh.quaternion)
  shell.scale.copy(mesh.scale)
  return shell
}

function toppings(group: THREE.Group, look: DonutLook, rand: () => number) {
  const toon = look.shade === "toon"
  const flat = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.Material =>
    toon
      ? new THREE.MeshToonMaterial({ color, gradientMap: toonTones() })
      : new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.55, ...extra })
  const place = (mesh: THREE.Mesh, a: number, b: number, spin: number) => {
    const { p, n } = onTop(a, b)
    mesh.position.copy(p)
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)
    mesh.rotateZ(spin)
    group.add(mesh)
    if (toon) {
      mesh.scale.setScalar(0.72)
      group.add(outline(mesh, 0.016))
    }
  }
  const spots = (count: number, fn: (a: number, b: number, spin: number, i: number) => void) => {
    for (let i = 0; i < count; i++) fn(rand() * Math.PI * 2, 0.2 + rand() * 2.7, rand() * Math.PI, i)
  }
  if (look.toppings.includes("sprinkles")) {
    const geo = new THREE.CapsuleGeometry(0.065, 0.26, 3, 8)
    spots(30, (a, b, spin, i) => {
      const colours = toon ? BRAND_SPRINKLES : SPRINKLES
      const m = new THREE.Mesh(geo, flat(colours[i % colours.length] ?? "#fff", { roughness: 0.35 }))
      // A capsule runs along its Y axis, which place() leaves lying on the surface.
      place(m, a, b, spin)
    })
  }
  if (look.toppings.includes("chips")) {
    const geo = new THREE.TetrahedronGeometry(0.075, 0)
    spots(26, (a, b, spin) => place(new THREE.Mesh(geo, flat("#3b2216")), a, b, spin))
  }
  if (look.toppings.includes("pistachio")) {
    const geo = new THREE.DodecahedronGeometry(0.06, 0)
    geo.scale(1.3, 0.9, 0.6)
    spots(34, (a, b, spin, i) => place(new THREE.Mesh(geo, flat(i % 3 ? "#8db84a" : "#b9d36a")), a, b, spin))
  }
  if (look.toppings.includes("drizzle")) {
    for (let k = 0; k < 2; k++) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * Math.PI * 2
        const b = 0.65 + Math.sin(a * 9 + k * 1.7) * 0.55
        pts.push(onTop(a, b).p.add(new THREE.Vector3(0, 0, 0.012)))
      }
      const curve = new THREE.CatmullRomCurve3(pts, true)
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.028, 5, true), flat("#fff8ee", { roughness: 0.3 })))
    }
  }
}

/** The donut as a group, lying flat in the XY plane. */
export function buildDonut(look: DonutLook): THREE.Group {
  const rand = rng(hash(JSON.stringify(look)) || 7)
  const group = new THREE.Group()
  const toon = look.shade === "toon"
  const body = new THREE.Mesh(
    doughGeometry(rand, toon),
    toon
      ? new THREE.MeshToonMaterial({ color: look.dough, gradientMap: toonTones() })
      : new THREE.MeshStandardMaterial({ color: look.dough, flatShading: true, roughness: 0.85 })
  )
  group.add(body)
  if (toon) {
    // The outline: one smooth black ring just outside the glaze, seen from behind, so the silhouette is a clean line.
    const ring = new THREE.TorusGeometry(R, T + 0.035 + 0.045, 24, 64)
    ring.scale(1, 1, 0.85)
    group.add(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: "#000000", side: THREE.BackSide })))
  }
  if (look.glaze) {
    const glaze = new THREE.Mesh(
      glazeGeometry(rand, toon),
      toon
        ? new THREE.MeshToonMaterial({ color: look.glaze, gradientMap: toonTones() })
        : new THREE.MeshStandardMaterial({ color: look.glaze, flatShading: true, roughness: 0.3, metalness: 0.02 })
    )
    group.add(glaze)
  }
  toppings(group, look, rand)
  return group
}

/** Camera, lights and a donut tilted towards the viewer. */
export function makeScene(look: DonutLook): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; donut: THREE.Group } {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  camera.position.set(0, -2.5, 6.2)
  camera.lookAt(0, 0, 0)
  if (look.shade === "toon") {
    // Plain white light, so the tones keep the brand colours true.
    scene.add(new THREE.AmbientLight("#ffffff", 0.55))
    const key = new THREE.DirectionalLight("#ffffff", 1.9)
    // From the upper left and low, so the tones fall in bands across the ring.
    key.position.set(-5, 4, 2.5)
    scene.add(key)
  } else {
    scene.add(new THREE.HemisphereLight("#fff6ee", "#a06a50", 1.6))
    const key = new THREE.DirectionalLight("#fff1e0", 2.6)
    key.position.set(-3, -2, 6)
    scene.add(key)
    const rim = new THREE.DirectionalLight("#ffd0e0", 1.2)
    rim.position.set(4, 4, 2)
    scene.add(rim)
  }
  const donut = buildDonut(look)
  donut.rotation.x = -0.1
  scene.add(donut)
  return { scene, camera, donut }
}

export function dispose(object: THREE.Object3D) {
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose()
      const m = o.material as THREE.Material | THREE.Material[]
      for (const mat of Array.isArray(m) ? m : [m]) mat.dispose()
    }
  })
}

let shared: THREE.WebGLRenderer | null | undefined
const cache = new Map<string, string>()

/** A PNG of the look (transparent background), rendered once and cached. Null without WebGL. */
export function donutImage(look: DonutLook, px: number, angle = 0): string | null {
  const key = `${JSON.stringify(look)}@${px}@${angle}`
  const hit = cache.get(key)
  if (hit) return hit
  if (shared === undefined) {
    try {
      shared = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
      shared.outputColorSpace = THREE.SRGBColorSpace
    } catch {
      shared = null
    }
  }
  if (!shared) return null
  shared.setPixelRatio(1)
  shared.setSize(px, px, false)
  const { scene, camera, donut } = makeScene(look)
  donut.rotation.z = angle
  shared.setClearColor(0x000000, 0)
  shared.render(scene, camera)
  const url = shared.domElement.toDataURL("image/png")
  dispose(scene)
  cache.set(key, url)
  return url
}
