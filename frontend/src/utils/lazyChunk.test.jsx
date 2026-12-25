// A tab opened before a deploy asks for parts of the app by their old names.
// When one cannot be loaded, the error screen says the app was updated and
// offers a reload, instead of "this screen ran into a problem" with a
// "Try again" that can only fail the same way.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Suspense } from 'react'
import AppErrorBoundary from '../components/AppErrorBoundary.jsx'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import { importWithRetry, isChunkLoadError, lazyChunk } from './lazyChunk.js'

const chunkError = () => new TypeError('Failed to fetch dynamically imported module: https://sitebuilt.app/assets/HtmlWorkspace-old.js')

afterEach(() => vi.restoreAllMocks())

describe('a part of the app that cannot be loaded', () => {
  it('is told apart from a real bug, in every browser\'s words', () => {
    expect(isChunkLoadError(chunkError())).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error("Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of \"text/html\"."))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false)
  })

  it('is asked for once more before giving up, and a real bug is not', async () => {
    const flaky = vi.fn().mockRejectedValueOnce(chunkError()).mockResolvedValueOnce({ default: 'ok' })
    await expect(importWithRetry(flaky, { delayMs: 0 })).resolves.toEqual({ default: 'ok' })
    expect(flaky).toHaveBeenCalledTimes(2)

    const broken = vi.fn().mockRejectedValue(new TypeError('x is not a function'))
    await expect(importWithRetry(broken, { delayMs: 0 })).rejects.toThrow('x is not a function')
    expect(broken).toHaveBeenCalledTimes(1)
  })

  it('is asked for by another address where the browser remembers the failure of the first', async () => {
    // As some browsers do for as long as the page is open: import() of the same
    // address fails again at once, with no request.
    const address = `${window.location.origin}/assets/NotesPanel-1a2b.js`
    const remembered = vi.fn(async () => { throw new TypeError(`Failed to fetch dynamically imported module: ${address}`) })
    const importUrl = vi.fn(async () => ({ default: 'ok' }))
    await expect(importWithRetry(remembered, { delayMs: 0, importUrl })).resolves.toEqual({ default: 'ok' })
    await expect(importWithRetry(remembered, { delayMs: 0, importUrl })).resolves.toEqual({ default: 'ok' })
    const [first, second] = importUrl.mock.calls.map(([url]) => url)
    expect(first).toMatch(new RegExp(`^${address}\\?again=.`))
    expect(second).toMatch(new RegExp(`^${address}\\?again=.`))
    expect(second).not.toBe(first)
  })

  it('is asked for by its own address only, where others import it by that', async () => {
    const remembered = async () => { throw new TypeError(`Failed to fetch dynamically imported module: ${window.location.origin}/assets/EditorPage-1a2b.js`) }
    const importUrl = vi.fn(async () => ({ default: 'ok' }))
    await expect(lazyChunk(remembered, { delayMs: 0, importUrl, again: false }).preload()).rejects.toThrow('EditorPage-1a2b.js')
    expect(importUrl).not.toHaveBeenCalled()
    await expect(lazyChunk(remembered, { delayMs: 0, importUrl }).preload()).resolves.toEqual({ default: 'ok' })
  })

  it('is asked for by no address of another site, and not where the browser names none', async () => {
    const importUrl = vi.fn()
    for (const words of ['Failed to fetch dynamically imported module: https://elsewhere.test/part.js', 'Importing a module script failed.',
      'Unable to preload CSS for /assets/part.css']) {
      await expect(importWithRetry(async () => { throw new TypeError(words) }, { delayMs: 0, importUrl })).rejects.toThrow(words)
    }
    expect(importUrl).not.toHaveBeenCalled()
  })

  it('shows "updated, reload" instead of "a problem", with no Try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('pwb_language', 'en')
    const Missing = lazyChunk(() => Promise.reject(chunkError()))
    render(
      <LanguageProvider>
        <MemoryRouter>
          <AppErrorBoundary>
            <Suspense fallback={<p>loading</p>}><Missing /></Suspense>
          </AppErrorBoundary>
        </MemoryRouter>
      </LanguageProvider>,
    )
    await waitFor(() => expect(screen.getByText('Sitebuilder has been updated')).toBeTruthy(), { timeout: 4000 })
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('a part of the app asked for before it is wanted', () => {
  const part = (words) => ({ default: () => <p>{words}</p> })

  it('is drawn at once when it is there, with no waiting screen first', async () => {
    const waited = vi.fn(() => <p>loading</p>)
    const Waiting = () => waited()
    const Ready = lazyChunk(async () => part('the part'))
    const NotAsked = lazyChunk(async () => part('the other part'))
    await Ready.preload()
    expect(Ready.isLoaded()).toBe(true)

    render(<Suspense fallback={<Waiting />}><Ready /></Suspense>)
    expect(screen.getByText('the part')).toBeTruthy()
    expect(waited).not.toHaveBeenCalled()

    render(<Suspense fallback={<Waiting />}><NotAsked /></Suspense>)
    expect(waited).toHaveBeenCalled()
    await screen.findByText('the other part')
  })

  it('is fetched once, however often it is asked for, and again after it could not be had', async () => {
    const fetched = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(part('here'))
    const Part = lazyChunk(fetched)
    await expect(Part.preload()).rejects.toThrow('offline')
    expect(Part.isLoaded()).toBe(false)
    await Promise.all([Part.preload(), Part.preload()])
    render(<Suspense fallback={null}><Part /></Suspense>)
    expect(screen.getByText('here')).toBeTruthy()
    expect(fetched).toHaveBeenCalledTimes(2)
  })
})
