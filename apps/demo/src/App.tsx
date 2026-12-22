import { ReviewComments } from "open-website-feedback"
import { useEffect, useState, type MouseEvent } from "react"
import { demo, resetDemo } from "./adapter.js"

/*
 * A stand-in website with two pages, to try pins on real layout: cards,
 * a table, text that reflows when the window narrows. Generic content only.
 */
const PAGES = [
  { path: "/", label: "Overview" },
  { path: "/reports", label: "Reports" },
] as const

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
  }
  return { path, go }
}

export function App() {
  const { path, go } = usePath()
  return (
    <>
      <header className="demo-header">
        <strong>Acme Analytics</strong>
        <nav aria-label="Main">
          {PAGES.map((p) => (
            <a key={p.path} href={p.path} aria-current={path === p.path ? "page" : undefined} onClick={go(p.path)}>
              {p.label}
            </a>
          ))}
        </nav>
        {demo.mode === "memory" ? (
          <button type="button" className="demo-reset" onClick={resetDemo}>
            Clear demo comments
          </button>
        ) : null}
      </header>
      <main className="demo-main">{path === "/reports" ? <Reports /> : <Overview />}</main>
      <ReviewComments adapter={demo.adapter} transport={demo.transport} />
    </>
  )
}

function Overview() {
  return (
    <>
      <h1>Overview</h1>
      <p className="demo-lead">
        This is a demo page for <code>open-website-feedback</code>. Choose the comment button at the bottom right, then
        click anywhere on the page to leave a comment. Pins stay attached to the part of the page you clicked, even when
        the window is resized.
      </p>
      <div className="demo-cards">
        {[
          ["Visitors", "12,480", "Last 30 days"],
          ["Sign-ups", "1,032", "Last 30 days"],
          ["Conversion", "8.3%", "Sign-ups per visitor"],
        ].map(([title, value, note]) => (
          <section key={title} className="demo-card" data-comment-target={`card-${String(title).toLowerCase()}`}>
            <h2>{title}</h2>
            <p className="demo-value">{value}</p>
            <p className="demo-note">{note}</p>
          </section>
        ))}
      </div>
      <section className="demo-panel">
        <h2>About this page</h2>
        <p>
          Lorem ipsum dolor sit amet, consectetur adipiscing elit. Integer posuere erat a ante venenatis dapibus. Donec
          ullamcorper nulla non metus auctor fringilla. Cras mattis consectetur purus sit amet fermentum. Maecenas sed
          diam eget risus varius blandit sit amet non magna.
        </p>
        <p>
          Nullam quis risus eget urna mollis ornare vel eu leo. Vivamus sagittis lacus vel augue laoreet rutrum faucibus
          dolor auctor. Aenean lacinia bibendum nulla sed consectetur.
        </p>
      </section>
    </>
  )
}

function Reports() {
  const rows = [
    ["Weekly summary", "Mon 1 Dec", "Ready"],
    ["Campaign results", "Fri 28 Nov", "Ready"],
    ["Quarterly review", "Tue 2 Dec", "Draft"],
  ]
  return (
    <>
      <h1>Reports</h1>
      <p className="demo-lead">A second page: comments here are kept apart from the Overview page.</p>
      <table className="demo-table">
        <caption className="demo-sr">Reports</caption>
        <thead>
          <tr>
            <th scope="col">Report</th>
            <th scope="col">Updated</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, date, status]) => (
            <tr key={name} data-testid={`report-${String(name).toLowerCase().replace(/\s+/g, "-")}`}>
              <td>{name}</td>
              <td>{date}</td>
              <td>{status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
