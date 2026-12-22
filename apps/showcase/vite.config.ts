import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Port 5179. A made-up product for the docs' screenshots and clips; every route falls back to index.html.
export default defineConfig({
  plugins: [react()],
  server: { port: 5179, strictPort: true },
  preview: { port: 5179, strictPort: true },
})
