import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Port 5180. The main page and the guides, prerendered by scripts/prerender.mjs after the build.
// SITE_URL can have a folder, as on GitHub Pages (https://name.github.io/repo).
const folder = process.env.SITE_URL ? new URL(process.env.SITE_URL).pathname.replace(/\/*$/, "/") : "/"

export default defineConfig({
  base: folder,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: ["react", "react-dom"],
  },
  // The clips and the font live elsewhere in the repository.
  server: { port: 5180, strictPort: true, fs: { allow: ["../.."] } },
  preview: { port: 5180, strictPort: true },
})
