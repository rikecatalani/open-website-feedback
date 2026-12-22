import { StrictMode } from "react"
import { renderToString } from "react-dom/server"
import { App } from "./App"
import { QUESTIONS } from "./sections/questions"

export const html = () =>
  renderToString(
    <StrictMode>
      <App />
    </StrictMode>
  )

export { QUESTIONS }
