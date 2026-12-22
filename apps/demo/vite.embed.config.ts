import { resolve } from "node:path"
import { defineConfig } from "vite"

/** The script-tag build: one IIFE file with React and the overlay inside (Preact later). */
export default defineConfig({
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: "dist-embed",
    emptyOutDir: true,
    lib: { entry: resolve(__dirname, "src/embed-entry.ts"), name: "ReviewComments", formats: ["iife"], fileName: () => "open-website-feedback.js" },
  },
})
