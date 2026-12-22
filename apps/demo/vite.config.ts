import { resolve } from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Port 5178. /hosts/*.html are the host test pages; the SPA test page's
// client-side routes (/hosts/spa/…) fall back to spa.html.
export default defineConfig({
  plugins: [
    react(),
    {
      name: "spa-host-fallback",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url?.startsWith("/hosts/spa/")) req.url = "/hosts/spa.html"
          next()
        })
      },
    },
  ],
  server: { port: 5178, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        hosts: resolve(__dirname, "hosts/index.html"),
      },
    },
  },
})
