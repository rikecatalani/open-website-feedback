import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

// jsdom has no layout: give elements a box so anchoring has something to measure.
if (!document.elementsFromPoint) {
  document.elementsFromPoint = () => []
}

// jsdom has no scrolling.
window.scrollTo = () => undefined

// jsdom's Blob has no arrayBuffer() (pictures read their bytes with it): read through FileReader.
if (typeof Blob.prototype.arrayBuffer !== "function") {
  Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        resolve(reader.result as ArrayBuffer)
      }
      reader.onerror = () => {
        reject(reader.error ?? new Error("Couldn't read the file"))
      }
      reader.readAsArrayBuffer(this)
    })
  }
}
