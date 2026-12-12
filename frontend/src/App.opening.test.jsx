// The app opened at the editor's address (a reload, a bookmark, a link).
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

const api = vi.hoisted(() => ({ getSite: vi.fn() }))
vi.mock('./api/sites.js', () => ({ getSite: api.getSite, updateSite: vi.fn(), patchSite: vi.fn() }))

import App from './App.jsx'
import { useAuthStore } from './store/authStore.js'
import { EditorPage, openEditor } from './utils/openEditor.js'

const SLOW = { timeout: 15000 }
const HOME = '<!doctype html><html><body><h1>Home document</h1></body></html>'
const said = new Set()
const watch = new MutationObserver(() => {
  for (const words of ['Loading…', 'Loading editor...', 'Loading panel…']) {
    if (document.body.textContent.includes(words)) said.add(words)
  }
})

beforeEach(() => {
  said.clear()
  localStorage.setItem('pwb_language', 'en')
  localStorage.setItem('pwb_editor_tour_v1', '1')
  useAuthStore.setState({ token: 'token-a', user: { id: 1, username: 'olive' } })
  window.history.replaceState(null, '', '/editor/1')
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  api.getSite.mockReset().mockResolvedValue({
    id: 1, title: 'Olive', slug: 'olive', revision: 2, published: false, category: 'other', tags: [], html: HOME,
    schema: { theme: {}, pages: [{ id: 'page_home', name: 'Home', mode: 'html', html: HOME, components: [] }] },
  })
  watch.observe(document.body, { childList: true, subtree: true, characterData: true })
})
afterEach(() => {
  watch.disconnect()
  useAuthStore.setState({ token: null, user: null })
  window.history.replaceState(null, '', '/')
})

describe('opening the app at the editor\'s address', () => {
  it('shows another screen at once when its address is left during the wait', async () => {
    // First in this file: the editor's code is kept once it is there.
    expect(EditorPage.isLoaded()).toBe(false)
    render(<App opening={new Promise(() => {})} />)
    expect(screen.getByText('Loading…')).toBeTruthy()
    await act(async () => {
      useAuthStore.setState({ token: null, user: null })
      window.history.pushState(null, '', '/login')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
  })

  it('asks for the site once and shows its HTML page with the editor, not a waiting panel first', async () => {
    const opening = openEditor('/editor/1')
    expect(api.getSite).toHaveBeenCalledTimes(1)
    const { unmount } = render(<StrictMode><App opening={opening} /></StrictMode>)

    const page = await screen.findByTitle('site', {}, SLOW)
    expect(page.getAttribute('srcdoc')).toContain('Home document')
    expect(screen.getByRole('textbox', { name: 'Site title' }).value).toBe('Olive')
    expect(api.getSite.mock.calls).toEqual([['1']])
    expect([...said]).not.toContain('Loading panel…')
    unmount()
  }, 30000)
})
