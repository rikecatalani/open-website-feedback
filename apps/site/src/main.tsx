import "./site.css"
import { StrictMode } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import { guideAt } from "./guide-list"

const root = document.getElementById("root")
if (!root) throw new Error("No #root element")
const guide = guideAt(window.location.pathname)

// Each kind of page loads only its own code.
async function page() {
  if (guide) {
    const { Guide } = await import("./guides")
    return <Guide slug={guide} />
  }
  const { App } = await import("./App")
  return <App />
}

async function start(at: HTMLElement) {
  const app = <StrictMode>{await page()}</StrictMode>
  // The built page arrives with its content; the dev server's doesn't.
  if (at.firstElementChild) hydrateRoot(at, app)
  else createRoot(at).render(app)
}
void start(root)
