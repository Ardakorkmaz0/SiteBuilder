// Runs `work` once the browser has nothing better to do, within two seconds. Safari
// has no requestIdleCallback: a short wait stands in for it. Returns what calls it off.
export function whenIdle(work) {
  if (typeof window.requestIdleCallback === 'function') {
    const asked = window.requestIdleCallback(work, { timeout: 2000 })
    return () => window.cancelIdleCallback(asked)
  }
  const timer = setTimeout(work, 300)
  return () => clearTimeout(timer)
}
