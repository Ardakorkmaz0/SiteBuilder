import { useState } from 'react'

// Nothing is said in the first quarter of a second after the app was opened:
// most openings are over by then, and words that come and go only flicker.
const QUIET_MS = 250
const stillQuiet = () => Math.max(0, QUIET_MS - performance.now())

/** A whole screen that is loading, with the words that say so. */
export default function ScreenWait({ children }) {
  const [delay] = useState(stillQuiet)
  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-gray-400">
      <span className="screen-wait" style={{ animationDelay: `${delay}ms` }}>{children}</span>
    </div>
  )
}
