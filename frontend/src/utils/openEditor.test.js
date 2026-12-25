// The editor's code and its site are asked for together. The site used to wait
// for the code: 300 ms on a fast connection, over a second on a slow one.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../pages/EditorPage.jsx', () => ({ default: () => null }))
vi.mock('../components/editor/HtmlWorkspace.jsx', () => ({ default: () => null }))
vi.mock('../components/editor/SidebarPalette.jsx', () => ({ default: () => null }))
vi.mock('../components/editor/AnimationPanel.jsx', () => ({ default: () => null }))
vi.mock('../api/sites.js', () => ({ getSite: vi.fn() }))

const site = (pages, extra = {}) => ({ id: 7, revision: 3, schema: { pages }, ...extra })
const CANVAS = { id: 'page_home', mode: 'empty', components: [] }
const DOCUMENT = { id: 'page_about', mode: 'html', html: '<h1>About</h1>' }

let editor
let getSite
let auth

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  window.matchMedia = vi.fn(() => ({ matches: false }))
  getSite = (await import('../api/sites.js')).getSite
  getSite.mockReset().mockResolvedValue(site([CANVAS]))
  auth = (await import('../store/authStore.js')).useAuthStore
  auth.setState({ token: 'token-a', user: { id: 1 } })
  editor = await import('./openEditor.js')
})

function open(pathname) {
  window.history.replaceState(null, '', pathname)
  return editor.openEditor(pathname)
}

describe('opening the app at the editor\'s address', () => {
  it('asks for the site at once, without waiting for the editor\'s code', async () => {
    const opening = open('/editor/7')
    expect(getSite.mock.calls).toEqual([['7']])
    expect(editor.EditorPage.isLoaded()).toBe(false)
    await opening
    expect(editor.EditorPage.isLoaded()).toBe(true)
  })

  it('asks for nothing on another screen, or when nobody is signed in', () => {
    expect(open('/sites')).toBeNull()
    expect(open('/editor')).toBeNull()
    auth.setState({ token: null, user: null })
    expect(open('/editor/7')).toBeNull()
    expect(getSite).not.toHaveBeenCalled()
  })

  it('hands the site over once, and only to the editor it was asked for', async () => {
    await open('/editor/7')
    expect(await editor.takeSite(7)).toEqual(site([CANVAS]))
    expect(editor.takeSite(7)).toBeNull()

    vi.resetModules()
    editor = await import('./openEditor.js')
    auth = (await import('../store/authStore.js')).useAuthStore
    auth.setState({ token: 'token-a', user: { id: 1 } })
    await open('/editor/7')
    expect(editor.takeSite(8)).toBeNull()
  })

  it('does not hand a site over to another account', async () => {
    await open('/editor/7')
    auth.setState({ token: 'token-b', user: { id: 2 } })
    expect(editor.takeSite(7)).toBeNull()
  })

  it('forgets the site when the address changes before the editor is drawn', async () => {
    await open('/editor/7')
    editor.forgetSite('/editor/7')
    editor.forgetSite('/editor/7/')
    editor.forgetSite('/sites')
    expect(editor.takeSite(7)).toBeNull()
  })

  it('leaves a refusal for the editor to show', async () => {
    const refusal = new Error('404')
    getSite.mockRejectedValue(refusal)
    await open('/editor/7')
    await expect(editor.takeSite(7)).rejects.toBe(refusal)
  })
})

describe('the part of the editor that draws HTML pages', () => {
  const loaded = () => editor.HtmlWorkspace.isLoaded()

  it('is fetched as soon as the site turns out to have an HTML page', async () => {
    getSite.mockResolvedValue(site([CANVAS, DOCUMENT]))
    await open('/editor/7')
    await vi.waitFor(() => expect(loaded()).toBe(true))
  })

  it('is not fetched for a site without one', async () => {
    await open('/editor/7')
    await editor.takeSite(7)
    await editor.readyToDraw(site([CANVAS]))
    expect(loaded()).toBe(false)
  })

  it('is waited for where the editor opens on an HTML page, and not where it does not', async () => {
    await editor.readyToDraw(site([CANVAS, DOCUMENT]))
    expect(loaded()).toBe(false)
    await editor.readyToDraw(site([CANVAS, DOCUMENT]), 'page_gone')
    expect(loaded()).toBe(false)
    await editor.readyToDraw(site([CANVAS, DOCUMENT]), 'page_about')
    expect(loaded()).toBe(true)
  })

  it('is waited for on a site from before pages had documents of their own', async () => {
    await editor.readyToDraw(site([{ id: 'page_home', components: [] }], { html: '<h1>Old</h1>' }))
    expect(loaded()).toBe(true)
  })

  it('is never fetched on a phone, which only shows the page', async () => {
    window.matchMedia = vi.fn((query) => ({ matches: query === '(max-width: 767.98px)' }))
    await editor.readyToDraw(site([DOCUMENT]))
    expect(loaded()).toBe(false)
  })
})

describe('the tab that the left panel was left on', () => {
  const loaded = () => ({ components: editor.SidebarPalette.isLoaded(), animation: editor.AnimationPanel.isLoaded() })
  const phone = (query) => ({ matches: query === '(max-width: 767.98px)' || query === '(max-width: 1023.98px)' })
  const tablet = (query) => ({ matches: query === '(max-width: 1023.98px)' })

  it.each([
    ['components', { components: true, animation: false }],
    ['animation', { components: false, animation: true }],
    ['files', { components: false, animation: false }],
    [null, { components: false, animation: false }],
  ])('%s: only its own part comes with the editor\'s code', async (tab, parts) => {
    if (tab) localStorage.setItem('pwb_rail_tab', tab)
    // The site never answers: the part does not wait for it.
    getSite.mockReturnValue(new Promise(() => {}))
    await open('/editor/7')
    // Asked for by opening the editor: nothing here asks for the part.
    await vi.waitFor(() => expect(loaded()).toEqual(parts))
  })

  it('is waited for before the editor is drawn', async () => {
    localStorage.setItem('pwb_rail_tab', 'components')
    await editor.readyToDraw(site([CANVAS]))
    expect(loaded().components).toBe(true)
  })

  it('is not fetched where the panel is not on the screen', async () => {
    localStorage.setItem('pwb_rail_tab', 'components')
    for (const screen of [phone, tablet]) {
      window.matchMedia = vi.fn(screen)
      await editor.readyToDraw(site([CANVAS]))
    }
    window.matchMedia = vi.fn(() => ({ matches: false }))
    localStorage.setItem('pwb_left_open', '0')
    await editor.readyToDraw(site([CANVAS]))
    expect(loaded()).toEqual({ components: false, animation: false })
  })
})
