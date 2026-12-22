import { ReviewComments } from "open-website-feedback"
import { useEffect, useState, type MouseEvent } from "react"
import { Donut, LiveDonut, type DonutLook } from "./art.js"
import { DOUGHS, GLAZES, SIGNATURES, TOPPINGS, euro, type Option } from "./data.js"
import { resetShowcase, showcase } from "./store.js"

/*
 * Hole Story: a made-up "make your own donut" bakery, used for the docs'
 * screenshots and clips. Three screens tell the story: the shop, the donut
 * builder and the bag. Comments stay in this browser and start with a few
 * examples (store.ts). Not part of the package.
 */

function usePath() {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const onPop = () => {
      setPath(window.location.pathname)
    }
    window.addEventListener("popstate", onPop)
    return () => {
      window.removeEventListener("popstate", onPop)
    }
  }, [])
  const go = (to: string) => (e: MouseEvent) => {
    e.preventDefault()
    window.history.pushState(null, "", to)
    setPath(to)
    window.scrollTo(0, 0)
  }
  return { path, go }
}

type Go = (to: string) => (e: MouseEvent) => void

export interface Build {
  dough: string
  glaze: string
  toppings: string[]
  quantity: number
}

const START: Build = { dough: "classic", glaze: "strawberry", toppings: ["sprinkles"], quantity: 2 }

function pick(list: Option[], id: string): Option {
  return list.find((o) => o.id === id) ?? (list[0] as Option)
}

function lookOf(b: Build): DonutLook {
  return { dough: pick(DOUGHS, b.dough).colour ?? "#e0a96d", glaze: pick(GLAZES, b.glaze).colour, toppings: b.toppings }
}

function unitPrice(b: Build): number {
  return (
    pick(DOUGHS, b.dough).price +
    pick(GLAZES, b.glaze).price +
    b.toppings.reduce((sum, t) => sum + pick(TOPPINGS, t).price, 0)
  )
}

const NAV = [
  { path: "/", label: "Menu" },
  { path: "/build", label: "Build your own" },
] as const

/** The share picture's donut: Rike's brand colours, cel-shaded and outlined like Rike's illustrations. */
const SHARE_LOOK: DonutLook = { dough: "#cf4800", glaze: "#da0097", toppings: ["sprinkles"], shade: "toon" }

/** A bare page for the share picture (/share): the donut alone on white, with the team's pins on it. */
function Share() {
  return (
    <>
      <main className="hv-share">
        <div className="hv-share-donut" data-comment-target="share-donut">
          <Donut look={SHARE_LOOK} size={320} angle={0.4} />
        </div>
      </main>
      <ReviewComments adapter={showcase.adapter} transport={showcase.transport} />
    </>
  )
}

export function App() {
  const { path, go } = usePath()
  if (path === "/share") return <Share />
  const [build, setBuild] = useState<Build>(START)
  const bagCount = build.quantity + 1
  return (
    <>
      <a className="hv-skip" href="#main">
        Skip to content
      </a>
      <header className="hv-header">
        <nav aria-label="Main">
          {NAV.map((n) => (
            <a key={n.path} href={n.path} aria-current={path === n.path ? "page" : undefined} onClick={go(n.path)}>
              {n.label}
            </a>
          ))}
        </nav>
        <a href="/" className="hv-logo" onClick={go("/")}>
          hole story
        </a>
        <a
          href="/bag"
          className="hv-bag"
          aria-current={path === "/bag" ? "page" : undefined}
          onClick={go("/bag")}
          data-comment-target="bag-link"
        >
          Bag <span className="hv-count">{bagCount}</span>
        </a>
      </header>
      <main id="main" className="hv-main">
        {path === "/build" ? (
          <Builder build={build} setBuild={setBuild} go={go} />
        ) : path === "/bag" ? (
          <Bag build={build} go={go} />
        ) : (
          <Shop go={go} />
        )}
      </main>
      <footer className="hv-footer">
        <span>Hole Story is a made-up bakery for trying Open Website Feedback.</span>
        <button type="button" onClick={resetShowcase}>
          Reset example comments
        </button>
      </footer>
      <ReviewComments adapter={showcase.adapter} transport={showcase.transport} />
    </>
  )
}

function Shop({ go }: { go: Go }) {
  return (
    <>
      <section className="hv-hero" data-comment-target="hero">
        <div className="hv-hero-copy">
          <span className="hv-chip">Fresh from 7am</span>
          <h1>Make your own donut</h1>
          <p className="hv-lead">Pick a dough, a glaze and two toppings. We fry it to order, ready in 15 minutes.</p>
          <a href="/build" className="hv-button" onClick={go("/build")} data-comment-target="hero-cta">
            Build your donut
          </a>
        </div>
        <div className="hv-hero-art" aria-hidden="true">
          {SIGNATURES.map((s, i) => (
            <Donut key={s.slug} look={s.look} size={[200, 140, 160][i] ?? 140} angle={i * 1.3} className={`hv-float hv-float-${i}`} />
          ))}
        </div>
      </section>
      <div className="hv-section-head">
        <h2>This week's favourites</h2>
        <span className="hv-chip">15–21 Dec</span>
      </div>
      <ul className="hv-grid">
        {SIGNATURES.map((s) => (
          <li key={s.slug} className="hv-card" data-comment-target={`signature-${s.slug}`}>
            <span className="hv-card-art">
              <Donut look={s.look} size={120} />
            </span>
            <span className="hv-card-body">
              <strong>{s.name}</strong>
              <span className="hv-muted">{s.note}</span>
              <span className="hv-card-foot">
                <span data-comment-target={`price-${s.slug}`}>{euro(s.price)}</span>
                <button type="button" className="hv-button hv-small-button">
                  Add
                </button>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

function Builder({ build, setBuild, go }: { build: Build; setBuild: (b: Build) => void; go: Go }) {
  const unit = unitPrice(build)
  const look = lookOf(build)
  const full = build.toppings.length >= 2
  const toggle = (id: string) => {
    const has = build.toppings.includes(id)
    if (!has && full) return
    setBuild({ ...build, toppings: has ? build.toppings.filter((t) => t !== id) : [...build.toppings, id] })
  }
  return (
    <div className="hv-builder">
      <div className="hv-panel">
        <div className="hv-panel-scroll">
          <h1>Your donut</h1>
          <p className="hv-muted" data-comment-target="builder-summary">
            {euro(unit)} each · {pick(DOUGHS, build.dough).name}
            {build.glaze !== "none" ? `, ${pick(GLAZES, build.glaze).name.toLowerCase()}` : ""}
            {build.toppings.length ? `, ${build.toppings.map((t) => pick(TOPPINGS, t).name.toLowerCase()).join(", ")}` : ""}
          </p>
          <fieldset data-comment-target="step-dough">
            <legend>Dough</legend>
            <div className="hv-tiles">
              {DOUGHS.map((d) => (
                <label key={d.id} className="hv-tile">
                  <input
                    type="radio"
                    name="dough"
                    className="hv-sr"
                    checked={build.dough === d.id}
                    onChange={() => {
                      setBuild({ ...build, dough: d.id })
                    }}
                  />
                  <span>{d.name}</span>
                  <Donut look={{ dough: d.colour ?? "#e0a96d", glaze: null, toppings: [] }} size={56} />
                  <span className="hv-muted">{euro(d.price)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset data-comment-target="step-glaze">
            <legend>Glaze</legend>
            <div className="hv-tiles">
              {GLAZES.map((g) => (
                <label key={g.id} className="hv-tile">
                  <input
                    type="radio"
                    name="glaze"
                    className="hv-sr"
                    checked={build.glaze === g.id}
                    onChange={() => {
                      setBuild({ ...build, glaze: g.id })
                    }}
                  />
                  <span>{g.name}</span>
                  <Donut look={{ dough: look.dough, glaze: g.colour, toppings: [] }} size={56} />
                  <span className="hv-muted">{g.price ? `+${euro(g.price)}` : "Free"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset data-comment-target="step-toppings">
            <legend>
              Toppings <span className="hv-muted">{full ? "· 2 of 2: remove one to swap" : "· up to 2"}</span>
            </legend>
            <div className="hv-tiles">
              {TOPPINGS.map((t) => {
                const on = build.toppings.includes(t.id)
                return (
                  <label key={t.id} className="hv-tile">
                    <input
                      type="checkbox"
                      className="hv-sr"
                      checked={on}
                      disabled={!on && full}
                      onChange={() => {
                        toggle(t.id)
                      }}
                    />
                    <span>{t.name}</span>
                    <Donut look={{ dough: "#e0a96d", glaze: "#fbefd9", toppings: [t.id] }} size={56} />
                    <span className="hv-muted">+{euro(t.price)}</span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        </div>
        <div className="hv-add" data-comment-target="add-to-bag">
          <label className="hv-qty">
            <span className="hv-sr">How many</span>
            <select
              value={build.quantity}
              onChange={(e) => {
                setBuild({ ...build, quantity: Number(e.target.value) })
              }}
            >
              {[1, 2, 3, 4, 6, 12].map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </label>
          <a href="/bag" className="hv-button" onClick={go("/bag")}>
            Add to bag · {euro(unit * build.quantity)}
          </a>
        </div>
      </div>
      <div className="hv-preview" data-comment-target="preview">
        <LiveDonut look={look} className="hv-live" />
      </div>
    </div>
  )
}

function Bag({ build, go }: { build: Build; go: Go }) {
  const party = SIGNATURES[0]
  const custom = unitPrice(build) * build.quantity
  const total = custom + (party?.price ?? 0)
  return (
    <>
      <p className="hv-back">
        <a href="/build" onClick={go("/build")}>
          ← Keep building
        </a>
      </p>
      <h1>Your bag</h1>
      <div className="hv-bag-layout">
        <ul className="hv-lines" data-comment-target="bag-lines">
          <li>
            <Donut look={lookOf(build)} size={72} />
            <span>
              <strong>Your donut</strong>
              <span className="hv-muted">
                {pick(DOUGHS, build.dough).name}, {pick(GLAZES, build.glaze).name.toLowerCase()}
                {build.toppings.length ? `, ${build.toppings.map((t) => pick(TOPPINGS, t).name.toLowerCase()).join(", ")}` : ""}
              </span>
            </span>
            <span>× {build.quantity}</span>
            <strong>{euro(custom)}</strong>
          </li>
          {party ? (
            <li>
              <Donut look={party.look} size={72} />
              <span>
                <strong>{party.name}</strong>
                <span className="hv-muted">{party.note}</span>
              </span>
              <span>× 1</span>
              <strong>{euro(party.price)}</strong>
            </li>
          ) : null}
        </ul>
        <aside className="hv-summary" aria-label="Order summary" data-comment-target="summary">
          <fieldset className="hv-pickup" data-comment-target="pickup">
            <legend>Pick up</legend>
            {["Today, 10:30", "Today, 11:00", "Tomorrow, 8:00"].map((t, i) => (
              <label key={t} className="hv-option">
                <input type="radio" name="pickup" defaultChecked={i === 0} /> {t}
              </label>
            ))}
          </fieldset>
          <p className="hv-total">
            <span>Total</span>
            <strong>{euro(total)}</strong>
          </p>
          <button type="button" className="hv-button hv-wide" data-comment-target="pay">
            Pay {euro(total)}
          </button>
          <p className="hv-muted hv-small">Ready 15 minutes after you pay.</p>
        </aside>
      </div>
    </>
  )
}
