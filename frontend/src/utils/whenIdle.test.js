import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whenIdle } from './whenIdle.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('work left for when the browser is idle', () => {
  it('waits for the browser to say so, and can be called off', () => {
    const idle = new Map()
    vi.stubGlobal('requestIdleCallback', vi.fn((run) => { idle.set(7, run); return 7 }))
    vi.stubGlobal('cancelIdleCallback', vi.fn((id) => idle.delete(id)))
    const work = vi.fn()
    const callOff = whenIdle(work)
    vi.advanceTimersByTime(5000)
    expect(work).not.toHaveBeenCalled()
    idle.get(7)()
    expect(work).toHaveBeenCalledTimes(1)
    callOff()
    expect(idle.size).toBe(0)
  })

  it('waits a moment in a browser that never says so, and can be called off', () => {
    const work = vi.fn()
    whenIdle(work)
    expect(work).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(work).toHaveBeenCalledTimes(1)

    whenIdle(work)()
    vi.advanceTimersByTime(1000)
    expect(work).toHaveBeenCalledTimes(1)
  })
})
