import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Port 5180. One page, prerendered by scripts/prerender.mjs after the build.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    dedupe: ["react", "react-dom"],
  },
  // The clips and the font live elsewhere in the repository.
  server: { port: 5180, strictPort: true, fs: { allow: ["../.."] } },
  preview: { port: 5180, strictPort: true },
})
