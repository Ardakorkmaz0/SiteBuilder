// A page that is an HTML document is drawn by a part of the editor that loads on
// demand. Drawn after the editor, it kept a waiting panel on the screen for at
// least 300 ms, as React does with every Suspense fallback.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ getSite: vi.fn() }))
vi.mock('../api/sites.js', () => ({ getSite: api.getSite, updateSite: vi.fn(), patchSite: vi.fn() }))

import EditorPage from './EditorPage.jsx'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../ui/UiThemeProvider.jsx'
import { HtmlWorkspace } from '../utils/openEditor.js'

const SLOW = { timeout: 15000 }
const ABOUT = '<!doctype html><html><body><h1>About document</h1></body></html>'
let panelWaited
const watch = new MutationObserver(() => {
  if (document.body.textContent.includes('Loading panel…')) panelWaited = true
})

beforeEach(() => {
  panelWaited = false
  localStorage.setItem('pwb_language', 'en')
  localStorage.setItem('pwb_editor_tour_v1', '1')
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  api.getSite.mockReset().mockResolvedValue({
    id: 1, title: 'Olive', slug: 'olive', revision: 2, published: false, category: 'other', tags: [], html: '',
    schema: { theme: {}, pages: [
      { id: 'page_home', name: 'Home', mode: 'empty', components: [] },
      { id: 'page_about', name: 'About', mode: 'html', html: ABOUT, components: [] },
    ] },
  })
  watch.observe(document.body, { childList: true, subtree: true, characterData: true })
})
afterEach(() => watch.disconnect())

describe('a site that opens on an HTML page', () => {
  it('shows the page with the editor, with no waiting panel in its place', async () => {
    localStorage.setItem('pwb_page_1', 'page_about')
    // The first in this file to want it.
    expect(HtmlWorkspace.isLoaded()).toBe(false)
    render(<UiThemeProvider><LanguageProvider><MemoryRouter initialEntries={['/editor/1']}>
      <Routes><Route path="/editor/:id" element={<EditorPage />} /></Routes>
    </MemoryRouter></LanguageProvider></UiThemeProvider>)

    const page = await screen.findByTitle('site', {}, SLOW)
    expect(page.getAttribute('srcdoc')).toContain('About document')
    expect(panelWaited).toBe(false)
  }, 30000)
})
