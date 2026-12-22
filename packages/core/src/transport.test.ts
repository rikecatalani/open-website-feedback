import { describe, expect, it, vi } from "vitest"
import { combineTransports, createPollingTransport } from "./transport.js"

describe("createPollingTransport", () => {
  it("polls while active and on wake-ups, and stops cleanly", () => {
    vi.useFakeTimers()
    let active = true
    let wake: (() => void) | undefined
    const offWake = vi.fn()
    const t = createPollingTransport({
      intervalMs: 1000,
      isActive: () => active,
      onWake: (w) => {
        wake = w
        return offWake
      },
    })
    const onChange = vi.fn()
    const stop = t.watch("/x", onChange)
    vi.advanceTimersByTime(2000)
    expect(onChange).toHaveBeenCalledTimes(2)
    active = false
    vi.advanceTimersByTime(3000)
    wake?.()
    expect(onChange).toHaveBeenCalledTimes(2)
    active = true
    wake?.()
    expect(onChange).toHaveBeenCalledTimes(3)
    stop()
    expect(offWake).toHaveBeenCalled()
    vi.advanceTimersByTime(5000)
    expect(onChange).toHaveBeenCalledTimes(3)
    vi.useRealTimers()
  })
})

describe("combineTransports", () => {
  it("forwards every transport's signals and stops them all", () => {
    const stops = [vi.fn(), vi.fn()]
    const fire: (() => void)[] = []
    const make = (i: number) => ({ watch: (_p: string, cb: () => void) => (fire.push(cb), stops[i]!) }) // non-null: two stops above
    const onChange = vi.fn()
    const stop = combineTransports(make(0), make(1)).watch("/x", onChange)
    fire.forEach((f) => f())
    expect(onChange).toHaveBeenCalledTimes(2)
    stop()
    expect(stops.every((s) => s.mock.calls.length === 1)).toBe(true)
  })
})
