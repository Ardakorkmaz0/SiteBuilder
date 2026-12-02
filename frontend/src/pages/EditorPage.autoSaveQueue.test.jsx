// An automatic save can wait in the queue behind a save that writes the same
// work. When its turn comes, the save before it has just finished and nothing has
// been drawn since: the flags of the last drawing still said there was something to
// save, and the same content was sent once more.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ getSite: vi.fn(), updateSite: vi.fn() }))
vi.mock('../api/sites.js', () => ({ getSite: api.getSite, updateSite: api.updateSite, patchSite: vi.fn() }))

import EditorPage from './EditorPage.jsx'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../ui/UiThemeProvider.jsx'
import { useEditorStore } from '../store/editorStore.js'

const SLOW = { timeout: 15000 }
const HTML = (words) => `<!doctype html><html><body><h1>${words}</h1></body></html>`
let writes

// What a save changes is drawn a moment after it, as React does it in a browser.
// Inside act it would be drawn before the next save in the queue looks at it.
async function asInABrowser(run) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = false
  try {
    run()
    await new Promise((resolve) => setTimeout(resolve, 80))
  } finally {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
  }
}

// Each save waits for the test to let the server answer it.
beforeEach(() => {
  writes = []
  localStorage.setItem('pwb_language', 'en')
  localStorage.setItem('pwb_editor_tour_v1', '1')
  localStorage.setItem('pwb_autosave_on_1', '1')
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  api.updateSite.mockReset().mockImplementation((id, payload, { saveSource }) => new Promise((resolve) => {
    writes.push({
      source: saveSource,
      title: payload.title,
      text: payload.schema.pages[0].components[0]?.props.text,
      html: payload.schema.pages[1].html,
      answer: () => asInABrowser(() => resolve({ ...payload, id, slug: 'olive', revision: writes.length })),
    })
  }))
  api.getSite.mockReset().mockResolvedValue({
    id: 1, title: 'Olive', slug: 'olive', revision: 0, published: false, category: 'other', tags: [], html: '',
    schema: { theme: {}, pages: [
      { id: 'home', name: 'Home', mode: 'empty', components: [{ id: 'h1', type: 'heading', props: { text: 'Hello' }, styles: {}, layout: { x: 20, y: 20, w: 400, h: 60 } }] },
      { id: 'about', name: 'About', mode: 'html', html: HTML('About'), components: [] },
    ] },
  })
})

async function openSite({ ready = () => document.querySelector('[data-cid="h1"]') } = {}) {
  render(<UiThemeProvider><LanguageProvider><MemoryRouter initialEntries={['/editor/1']}>
    <Routes><Route path="/editor/:id" element={<EditorPage />} /></Routes>
  </MemoryRouter></LanguageProvider></UiThemeProvider>)
  await waitFor(() => expect(ready()).toBeTruthy(), SLOW)
}

const write = (text) => act(async () => useEditorStore.getState().updateProps('h1', { text }))
const pressSave = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })) })
// The quickest of the moments an automatic save is sent at: the tab is hidden.
const hideTab = () => act(async () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
  delete document.visibilityState
})

const title = (words) => act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Site title' }), { target: { value: words } }) })
// The document of the HTML page, typed in its source.
const openAbout = async () => {
  localStorage.setItem('pwb_page_1', 'about')
  localStorage.setItem('pwb_htmlmode_1', 'source')
  await openSite({ ready: () => screen.getByRole('textbox', { name: 'HTML source editor' }) })
}
const type = (words) => act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'HTML source editor' }), { target: { value: HTML(words) } }) })

describe('an automatic save waiting behind another', () => {
  it.each([
    ['the title', openSite, title, (w) => w.title, 'First', 'Second'],
    ['a block', openSite, write, (w) => w.text, 'First', 'Second'],
    ['an HTML page', openAbout, type, (w) => w.html, 'First', 'Second', HTML],
  ])('is not sent when the save before it wrote everything: %s', async (what, open, change, sent, first, second, as = (words) => words) => {
    await open()
    await change(first)
    await hideTab()
    expect(writes).toHaveLength(1)
    await change(second)
    await pressSave()
    await hideTab()
    await writes[0].answer()
    expect(writes).toHaveLength(2)
    await writes[1].answer()
    expect(writes.map((w) => [w.source, sent(w)])).toEqual([['auto', as(first)], ['manual', as(second)]])
    // And nothing is left to save.
    await hideTab()
    expect(writes).toHaveLength(2)
  }, 30000)

  it.each([
    ['the title', openSite, title, (w) => w.title],
    ['a block', openSite, write, (w) => w.text],
    ['an HTML page', openAbout, type, (w) => w.html, HTML],
  ])('is sent when something was changed while the save before it was on its way: %s', async (what, open, change, sent, as = (words) => words) => {
    await open()
    await change('First')
    await pressSave()
    await hideTab()
    await change('Changed meanwhile')
    await writes[0].answer()
    expect(writes.map((w) => [w.source, sent(w)])).toEqual([['manual', as('First')], ['auto', as('Changed meanwhile')]])
    await writes[1].answer()
    expect(writes).toHaveLength(2)
  }, 30000)
})
