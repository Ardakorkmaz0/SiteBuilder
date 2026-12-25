// Parts of the app load on demand (React.lazy): the editor, the wizard, the
// template gallery, most pages. A tab opened before a deploy asks for them by
// the names they had then. When a part cannot be had, the browser rejects the
// import — and the server answers a missing file with the app's index.html,
// which a browser refuses to run as a script.
//
// lazyChunk retries once (a dropped connection is the common case), and
// isChunkLoadError lets the error screen tell "this tab is older than the
// app" apart from a real bug, and say "reload" instead of "something broke".
//
// A part can be asked for before it is wanted (`preload`), and one that is
// there is drawn at once. React.lazy alone always waits for a promise, so it
// always shows the Suspense fallback first, and React keeps a fallback on the
// screen for at least 300 ms, however fast the part came.
import { createElement, lazy } from 'react'

// Chrome, Firefox and Safari word it differently; Vite adds its own for CSS.
const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|Failed to load module script|error loading dynamically imported module|Unable to preload CSS/i

export function isChunkLoadError(error) {
  if (!error) return false
  if (error.name === 'ChunkLoadError') return true
  return CHUNK_ERROR.test(String(error.message || error))
}

export async function importWithRetry(factory, { retries = 1, delayMs = 1200 } = {}) {
  try {
    return await factory()
  } catch (error) {
    if (retries <= 0 || !isChunkLoadError(error)) throw error
    await new Promise((resolve) => setTimeout(resolve, delayMs))
    return importWithRetry(factory, { retries: retries - 1, delayMs })
  }
}

// React.lazy keeps a failure for good: drawn again, the part would fail again without
// being asked for. Called once a failure is on the screen (ChunkErrorBoundary), so
// that drawing the part asks for it anew; any earlier, it would be asked for without
// end while there is no connection.
const failed = new Set()
export function renewFailedChunks() {
  failed.forEach((renew) => renew())
  failed.clear()
}

export function lazyChunk(factory) {
  let part = null
  let coming = null
  const preload = () => {
    coming ||= importWithRetry(factory).then(
      (module) => { part = module.default; return module },
      // Asked for again, it is fetched again.
      (error) => { coming = null; failed.add(renew); throw error },
    )
    return coming
  }
  let Later = lazy(preload)
  const renew = () => { Later = lazy(preload) }
  // Later is never on the screen itself: by the time it can be drawn, the part
  // is there, and the one takes the other's place before anything is shown.
  const Chunk = (props) => createElement(part || Later, props)
  Chunk.preload = preload
  Chunk.isLoaded = () => !!part
  return Chunk
}
