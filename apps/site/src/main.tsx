import "./site.css"
import { StrictMode } from "react"
import { createRoot, hydrateRoot } from "react-dom/client"
import { App } from "./App"

const root = document.getElementById("root")
if (!root) throw new Error("No #root element")
const app = (
  <StrictMode>
    <App />
  </StrictMode>
)
// The built page arrives with its content; the dev server's doesn't.
if (root.firstElementChild) hydrateRoot(root, app)
else createRoot(root).render(app)
