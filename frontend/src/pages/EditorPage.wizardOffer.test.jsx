// An empty site opens the AI wizard by itself, once, if the AI can answer. What
// it can answer with is the server's to say, in a request of its own, and the site
// is often here first: decided then, the wizard stayed away on the first visit and
// came up over the editor when the page was opened again.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const api = vi.hoisted(() => ({ getSite: vi.fn(), getPublicConfig: vi.fn() }))
vi.mock('../api/sites.js', () => ({ getSite: api.getSite, updateSite: vi.fn(), patchSite: vi.fn() }))
vi.mock('../api/config.js', () => ({ getPublicConfig: api.getPublicConfig }))

import EditorPage from './EditorPage.jsx'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../ui/UiThemeProvider.jsx'
import { OPEN_POLICY, useAiPolicyStore } from '../utils/aiPolicy.js'
import { useEditorStore } from '../store/editorStore.js'

const SLOW = { timeout: 15000 }
const OFFERED = 'pwb_wizard_auto_1'
const wizard = () => screen.queryByText('AI Site Wizard')
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
let answer

beforeEach(() => {
  localStorage.setItem('pwb_language', 'en')
  localStorage.setItem('pwb_editor_tour_v1', '1')
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  useAiPolicyStore.setState({ policy: OPEN_POLICY })
  // The server takes its time to say what AI may offer; the test says when it does.
  const config = new Promise((resolve) => { answer = (ai) => act(async () => { resolve({ ai }) }) })
  api.getPublicConfig.mockReset().mockReturnValue(config)
  api.getSite.mockReset().mockResolvedValue({
    id: 1, title: 'New', slug: 'new', revision: 0, published: false, category: 'other', tags: [], html: '',
    schema: { theme: {}, pages: [{ id: 'page_home', name: 'Home', mode: 'empty', components: [] }] },
  })
})

async function openSite() {
  render(<UiThemeProvider><LanguageProvider><MemoryRouter initialEntries={['/editor/1']}>
    <Routes><Route path="/editor/:id" element={<EditorPage />} /></Routes>
  </MemoryRouter></LanguageProvider></UiThemeProvider>)
  await screen.findByRole('textbox', { name: 'Site title' }, SLOW)
  await settle()
}

describe('the AI wizard on the first visit to an empty site', () => {
  it('opens once the server has said that its own AI can answer, though the site was here before', async () => {
    await openSite()
    expect(wizard()).toBeNull()
    expect(localStorage.getItem(OFFERED)).toBeNull()

    await answer({ enabled: true, providers: ['local'] })
    await screen.findByText('AI Site Wizard', {}, SLOW)
    expect(localStorage.getItem(OFFERED)).toBe('1')
  }, 30000)

  it('stays away where the server has switched AI off, though there is a key for it', async () => {
    localStorage.setItem('pwb_gemini_key', 'a-key')
    await openSite()
    await answer({ enabled: false, providers: [] })
    await settle()
    expect(wizard()).toBeNull()
    expect(localStorage.getItem(OFFERED)).toBeNull()
  }, 30000)

  it.each([false, true])('stays away after editing while waiting for AI (saved: %s)', async (saved) => {
    await openSite()
    await act(async () => useEditorStore.getState().addComponent('heading', 20, 20))
    if (saved) await act(async () => useEditorStore.getState().markSaved())
    expect(useEditorStore.getState().dirty).toBe(!saved)
    await answer({ enabled: true, providers: ['local'] })
    await settle()
    expect(wizard()).toBeNull()
    expect(localStorage.getItem(OFFERED)).toBeNull()
  }, 30000)
})
