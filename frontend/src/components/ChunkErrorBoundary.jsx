import { Component, Suspense } from 'react'
import { useLanguage } from '../i18n/useLanguage.js'
import { isChunkLoadError, renewFailedChunks } from '../utils/lazyChunk.js'

// A part of the editor that loads on demand (lazyChunk), with what stands in its
// place while it comes and when it cannot be had. Left to AppErrorBoundary, one
// panel asked for with no connection took the whole editor off the screen, and the
// work not saved yet with it. Any other error still goes up to that one.
class Boundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error)) renewFailedChunks()
  }

  render() {
    const { error } = this.state
    const { t, children, overlay, quiet, onClose } = this.props
    if (!error) return children
    if (!isChunkLoadError(error)) throw error
    if (quiet) return null
    const words = (
      <div
        role="alert"
        className="w-full max-w-md rounded-xl border border-[var(--studio-border)] bg-[var(--studio-panel)] p-4 text-sm text-[var(--studio-text)] shadow-[var(--studio-shadow)]"
      >
        <p className="leading-relaxed">
          {t('This part of the editor could not be loaded. Your work is still here. Check your connection and try again. If that does not help, save your work and reload the page.')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="rounded-lg bg-[var(--studio-accent-pressed)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--studio-accent)]"
          >
            {t('Try again')}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--studio-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--studio-text)] hover:bg-[var(--studio-control-hover)]"
            >
              {t('Close')}
            </button>
          )}
        </div>
      </div>
    )
    return overlay
      ? <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[120] flex justify-center px-4 [&>*]:pointer-events-auto">{words}</div>
      : <div className="flex min-h-0 flex-1 items-start justify-center p-3">{words}</div>
  }
}

// `overlay`: the part lies over the editor and has no place of its own there.
// `quiet`: nobody asked for the part, so nobody is told that it is missing.
export default function ChunkErrorBoundary({ children, fallback = null, overlay = false, quiet = false, onClose }) {
  const { t } = useLanguage()
  return (
    <Boundary t={t} overlay={overlay} quiet={quiet} onClose={onClose}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </Boundary>
  )
}
