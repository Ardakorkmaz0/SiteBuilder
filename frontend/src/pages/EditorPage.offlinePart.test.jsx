// A part of the editor asked for with no connection cannot be drawn. The error
// went up to the app's own error screen, which takes the whole editor off the
// screen and offers only a reload: with work not saved yet, that loses it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const net = vi.hoisted(() => ({ down: false, wait: null, refused: 0, updateSite: null }))
vi.mock('../utils/lazyChunk.js', async (original) => {
  const actual = await original()
  const over = (factory) => () => (net.down
    ? Promise.resolve(net.wait).then(() => {
      net.refused += 1
      throw new TypeError('Failed to fetch dynamically imported module: https://sitebuilt.app/assets/part.js')
    })
    : factory())
  return {
    ...actual,
    lazyChunk: (factory, options) => actual.lazyChunk(over(factory), options),
    importWithRetry: (factory, options) => actual.importWithRetry(over(factory), { delayMs: 0, ...options }),
  }
})
// No part is fetched ahead: on a busy machine it would be there before the connection goes.
vi.mock('../utils/whenIdle.js', () => ({ whenIdle: () => () => {} }))
vi.mock('../api/sites.js', () => ({
  getSite: vi.fn(async () => structuredClone(SITE)),
  updateSite: (...args) => net.updateSite(...args),
  patchSite: vi.fn(async () => ({})),
}))
vi.mock('../api/config.js', () => ({ getPublicConfig: vi.fn(async () => ({ ai: { enabled: false } })) }))

import EditorPage from './EditorPage.jsx'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../ui/UiThemeProvider.jsx'
import { useAuthStore } from '../store/authStore.js'
import AppErrorBoundary from '../components/AppErrorBoundary.jsx'
import { useEditorStore } from '../store/editorStore.js'
import { SidebarPalette } from '../utils/openEditor.js'

const SLOW = { timeout: 15000 }
const SITE = {
  id: 1, title: 'Offline', slug: 'offline', revision: 1, published: false, category: 'other', tags: [], html: '', site_options: {},
  schema: { theme: {}, pages: [{ id: 'page_home', name: 'Home', mode: 'empty', components: [
    { id: 'cmp_1', type: 'heading', props: { text: 'As it was saved', tag: 'h1' }, styles: {}, layout: { x: 20, y: 20, w: 320, h: 60 } },
  ] }, { id: 'page_about', name: 'About', mode: 'empty', components: [] }] },
}
const failed = () => screen.findByText(/^This part of the editor could not be loaded/, {}, SLOW)
const button = (name) => screen.getByRole('button', { name, exact: true })
const fromMenu = (name) => {
  fireEvent.click(screen.getByTitle('More actions'))
  fireEvent.click(screen.getByText(name))
}

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  localStorage.setItem('pwb_language', 'en')
  localStorage.setItem('pwb_autosave_on_1', '0')
  localStorage.setItem('pwb_editor_tour_v1', '1')
  localStorage.setItem('pwb_live_code', '0')
  useAuthStore.setState({ user: { id: 1, username: 'owner', is_guest: false }, token: 'test-token' })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  net.updateSite = vi.fn(async (id, payload) => ({ ...payload, id, revision: 2 }))
  net.down = false
  render(<UiThemeProvider><LanguageProvider><MemoryRouter initialEntries={['/editor/1']}>
    <AppErrorBoundary><Routes><Route path="/editor/:id" element={<EditorPage />} /></Routes></AppErrorBoundary>
  </MemoryRouter></LanguageProvider></UiThemeProvider>)
  await screen.findByText('As it was saved', {}, SLOW)
  net.down = true
  net.wait = null
  net.refused = 0
  await act(async () => { useEditorStore.getState().updateProps('cmp_1', { text: 'Not saved yet' }) })
})
afterEach(() => {
  net.down = false
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const savedText = async () => {
  await act(async () => { fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Save', exact: true })) })
  await waitFor(() => expect(net.updateSite).toHaveBeenCalledTimes(1), SLOW)
  return net.updateSite.mock.calls[0][1].schema.pages[0].components[0].props.text
}

describe('a part of the editor that cannot be loaded', () => {
  it('says so in its own place where it is a panel, and the rest goes on working', async () => {
    // First in this file: a later one would find the palette there already.
    expect(SidebarPalette.isLoaded()).toBe(false)
    fireEvent.click(screen.getByRole('tab', { name: 'Components', exact: true }))
    const words = await failed()
    expect(screen.getByRole('tab', { name: 'Components', exact: true }).closest('aside')).toContainElement(words)
    fireEvent.click(screen.getByRole('tab', { name: 'Files', exact: true }))
    expect(screen.queryByText(/^This part of the editor could not be loaded/)).not.toBeInTheDocument()
    expect(await savedText()).toBe('Not saved yet')
  }, 30000)

  it('leaves the editor and the unsaved work on the screen, and opens when it is tried again', async () => {
    fromMenu('Notes')
    await failed()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
    expect(screen.queryByText('Sitebuilder has been updated')).not.toBeInTheDocument()

    // Still no connection: it says so again.
    fireEvent.click(button('Try again'))
    await failed()

    net.down = false
    fireEvent.click(button('Try again'))
    expect(await screen.findByRole('button', { name: 'Close notes' }, SLOW)).toBeInTheDocument()
    expect(screen.queryByText(/^This part of the editor could not be loaded/)).not.toBeInTheDocument()
    expect(await savedText()).toBe('Not saved yet')
  }, 30000)

  it('can be closed, and is asked for again when it is opened again', async () => {
    fromMenu('Shortcuts')
    await failed()
    fireEvent.click(button('Close'))
    expect(screen.queryByText(/^This part of the editor could not be loaded/)).not.toBeInTheDocument()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()

    net.down = false
    fromMenu('Shortcuts')
    expect(await screen.findByRole('dialog', {}, SLOW)).toBeInTheDocument()
  }, 30000)

  it('says so over the editor for the brush, and Close puts the brush away', async () => {
    fireEvent.click(screen.getByTitle('Canvas tools'))
    fireEvent.click(screen.getByText('Brush'))
    const words = await failed()
    expect(screen.getByText('Brush tool: choose target + color, then click items')).toBeInTheDocument()
    // Over the editor, not in the column that the canvas is in, which it would push down.
    expect(words.closest('[role="alert"]').parentElement).toHaveClass('fixed')
    fireEvent.click(button('Close'))
    expect(screen.queryByText(/^This part of the editor could not be loaded/)).not.toBeInTheDocument()
    expect(screen.queryByText('Brush tool: choose target + color, then click items')).not.toBeInTheDocument()
  }, 30000)

  it('names the empty page, not the page reader, when an empty HTML page cannot be started', async () => {
    fromMenu('Start blank HTML')
    expect(await screen.findByText('The empty HTML page could not be loaded, so nothing was changed. Check your connection and try again.', {}, SLOW)).toBeInTheDocument()
    expect(screen.queryByText(/page reader/)).not.toBeInTheDocument()
    expect(useEditorStore.getState().schema.pages[0].mode).toBe('empty')
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
  }, 30000)

  it('says nothing of an empty HTML page on the page switched to meanwhile', async () => {
    let refuse
    net.wait = new Promise((resolve) => { refuse = resolve })
    fromMenu('Start blank HTML')
    await act(async () => { useEditorStore.getState().selectPage('page_about') })
    await act(async () => {
      refuse()
      // Asked for once more before it is given up.
      await new Promise((resolve) => setTimeout(resolve, 100))
    })
    expect(net.refused).toBe(2)
    expect(screen.queryByText(/^The empty HTML page could not be loaded/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^The page changed while loading/)).not.toBeInTheDocument()
  }, 30000)
})
