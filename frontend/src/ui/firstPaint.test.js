// index.html puts the theme on the page before anything is painted, in a script of
// its own: the app's code comes later. Both have to come to the same answer.
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { markInitialUiTheme } from './uiTheme.js'
import { markSurface } from './surface.js'

const [, script] = /<script>([\s\S]*?)<\/script>/.exec(fs.readFileSync('index.html', 'utf8'))
const page = document.documentElement
const shown = () => ({ theme: page.dataset.uiTheme, scheme: page.style.colorScheme, surface: page.dataset.surface })
const bare = () => { delete page.dataset.uiTheme; delete page.dataset.surface; page.style.colorScheme = '' }

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
  bare()
})

describe('the page before the app is there', () => {
  it.each([
    [null, false, 'light'], [null, true, 'light'], ['dark', false, 'dark'], ['light', true, 'light'],
    ['system', true, 'dark'], ['system', false, 'light'], ['junk', false, 'light'],
  ])('with %s chosen, on a device whose dark setting is %s, is %s', (saved, dark, theme) => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: dark && query === '(prefers-color-scheme: dark)' }))
    if (saved) localStorage.setItem('pwb_ui_theme', saved)
    for (const [pathname, surface] of [['/', 'app'], ['/sites', 'app'], ['/editor/12', 'editor'], ['/code', 'editor'], ['/editorial', 'app']]) {
      window.history.replaceState(null, '', pathname)
      bare()
      new Function(script)()
      const first = shown()
      expect(first).toEqual({ theme, scheme: theme, surface })
      bare()
      markSurface(pathname)
      markInitialUiTheme()
      expect(shown()).toEqual(first)
    }
  })

  it('is light where the browser keeps no storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    new Function(script)()
    expect(shown()).toEqual({ theme: 'light', scheme: 'light', surface: 'app' })
  })
})
