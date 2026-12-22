import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react"
import { Add } from "./sections/add"
import { Header, Footer } from "./sections/frame"
import { Hero } from "./sections/hero"
import { HowItWorks } from "./sections/how-it-works"
import { Match } from "./sections/match"
import { Questions } from "./sections/questions"

const LiveComments = lazy(() => import("./live-comments"))

/** If the tool can't load (a blocker, a lost connection), the page stays without it. */
class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

export function App() {
  // The tool only runs in a browser, and loads after the page so the page shows first.
  const [live, setLive] = useState(false)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("comments") !== "off") setLive(true)
  }, [])
  return (
    <>
      <a
        href="#main"
        className="sr-only focus-ring focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-10 focus:bg-background focus:p-4"
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <HowItWorks />
        <Match />
        <Add />
        <Questions />
      </main>
      <Footer />
      {live ? (
        <Optional>
          <Suspense fallback={null}>
            <LiveComments />
          </Suspense>
        </Optional>
      ) : null}
    </>
  )
}
