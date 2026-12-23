import { StrictMode } from "react"
import { renderToString } from "react-dom/server"
import { App } from "./App"
import { GUIDES, guidePath, type GuideSlug } from "./guide-list"
import { Guide } from "./guides"
import { QUESTIONS } from "./sections/questions"

export const html = (guide?: GuideSlug) => renderToString(<StrictMode>{guide ? <Guide slug={guide} /> : <App />}</StrictMode>)

export { GUIDES, guidePath, QUESTIONS }
