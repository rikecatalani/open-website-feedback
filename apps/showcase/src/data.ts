import type { DonutLook } from "./art.js"

/* The made-up bakery's menu. Nothing here is real. */
export interface Option {
  id: string
  name: string
  colour: string | null
  price: number
}

export const DOUGHS: Option[] = [
  { id: "classic", name: "Classic", colour: "#e0a96d", price: 3 },
  { id: "cocoa", name: "Cocoa", colour: "#8a5a3c", price: 3.5 },
  { id: "matcha", name: "Matcha", colour: "#b7c98a", price: 3.5 },
]

export const GLAZES: Option[] = [
  { id: "none", name: "No glaze", colour: null, price: 0 },
  { id: "strawberry", name: "Strawberry", colour: "#f49ac2", price: 0.5 },
  { id: "chocolate", name: "Chocolate", colour: "#5b3a29", price: 0.5 },
  { id: "vanilla", name: "Vanilla", colour: "#fbefd9", price: 0.5 },
  { id: "blueberry", name: "Blueberry", colour: "#8e9cf0", price: 0.5 },
]

export const TOPPINGS: Option[] = [
  { id: "sprinkles", name: "Sprinkles", colour: null, price: 0.5 },
  { id: "chips", name: "Choc chips", colour: null, price: 0.5 },
  { id: "pistachio", name: "Pistachio", colour: null, price: 0.75 },
  { id: "drizzle", name: "White drizzle", colour: null, price: 0.5 },
]

export interface Signature {
  slug: string
  name: string
  note: string
  price: number
  look: DonutLook
}

export const SIGNATURES: Signature[] = [
  {
    slug: "party",
    name: "Party Pink",
    note: "Strawberry glaze, rainbow sprinkles",
    price: 4,
    look: { dough: "#e0a96d", glaze: "#f49ac2", toppings: ["sprinkles"] },
  },
  {
    slug: "double",
    name: "Double Dark",
    note: "Cocoa dough, chocolate glaze, chips",
    price: 4.5,
    look: { dough: "#8a5a3c", glaze: "#5b3a29", toppings: ["chips"] },
  },
  {
    slug: "garden",
    name: "Green Garden",
    note: "Matcha dough, vanilla glaze, pistachio",
    price: 4.75,
    look: { dough: "#b7c98a", glaze: "#fbefd9", toppings: ["pistachio"] },
  },
]

export function euro(n: number): string {
  return `€${n.toFixed(2)}`
}
