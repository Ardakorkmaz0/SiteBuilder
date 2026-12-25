// Parts of the editor that load on demand are fetched once it is open and idle.
// Fetched at the first click, each left its place empty for at least 300 ms, as
// React does with every Suspense fallback.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const net = vi.hoisted(() => ({ fetched: [], getSite: null }))
vi.mock('../api/sites.js', () => ({ getSite: (...args) => net.getSite(...args), updateSite: vi.fn(), patchSite: vi.fn() }))
vi.mock('../api/config.js', () => ({ getPublicConfig: vi.fn(async () => ({ ai: { enabled: false } })) }))
vi.mock('../components/editor/CanvasPreview.jsx', () => { net.fetched.push('CanvasPreview'); return { default: () => <p>The page as visitors see it</p> } })
vi.mock('../components/editor/BrushControls.jsx', () => { net.fetched.push('BrushControls'); return { default: () => null } })
vi.mock('../components/editor/HtmlElementPanel.jsx', () => { net.fetched.push('HtmlElementPanel'); return { default: () => null } })
vi.mock('../components/editor/SidebarPalette.jsx', () => { net.fetched.push('SidebarPalette'); return { default: () => <p>The palette</p> } })
vi.mock('../components/editor/AnimationPanel.jsx', () => { net.fetched.push('AnimationPanel'); return { default: () => null } })

import EditorPage from './EditorPage.jsx'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../ui/UiThemeProvider.jsx'
import { useAuthStore } from '../store/authStore.js'

const SLOW = { timeout: 15000 }
const SITE = {
  id: 1, title: 'Early', slug: 'early', revision: 1, published: false, category: 'other', tags: [], html: '',
  schema: { theme: {}, pages: [{ id: 'page_home', name: 'Home', mode: 'empty', components: [
    { id: 'cmp_1', type: 'heading', props: { text: 'A heading', tag: 'h1' }, styles: {}, layout: { x: 20, y: 20, w: 320, h: 60 } },
  ] }] },
}

beforeEach(() => {
  localStorage.setItem('pwb_language', 'en')
  localStorage.setItem('pwb_autosave_on_1', '0')
  localStorage.setItem('pwb_editor_tour_v1', '1')
  useAuthStore.setState({ user: { id: 1, username: 'owner', is_guest: false }, token: 'test-token' })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
})
afterEach(() => vi.unstubAllGlobals())

describe('the parts of the editor wanted at a first click', () => {
  it('are fetched once the site is open, and drawn at once when they are wanted', async () => {
    let answer
    net.getSite = vi.fn(() => new Promise((resolve) => { answer = resolve }))
    render(<UiThemeProvider><LanguageProvider><MemoryRouter initialEntries={['/editor/1']}>
      <Routes><Route path="/editor/:id" element={<EditorPage />} /></Routes>
    </MemoryRouter></LanguageProvider></UiThemeProvider>)
    await waitFor(() => expect(net.getSite).toHaveBeenCalled(), SLOW)
    // Longer than the editor waits once it is open: nothing gets in the site's way.
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)))
    expect(net.fetched).toEqual([])

    await act(async () => { answer(structuredClone(SITE)) })
    await screen.findByText('A heading', {}, SLOW)
    await waitFor(() => expect([...net.fetched].sort()).toEqual(
      ['AnimationPanel', 'BrushControls', 'CanvasPreview', 'HtmlElementPanel', 'SidebarPalette']), SLOW)
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

    // In the very render that follows the click, with no wait in between.
    fireEvent.click(screen.getByRole('button', { name: 'View', exact: true }))
    expect(screen.getByText('The page as visitors see it')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Components', exact: true }))
    expect(screen.getByText('The palette')).toBeInTheDocument()
  }, 30000)
})
