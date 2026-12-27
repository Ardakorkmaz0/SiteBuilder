import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UiThemeProvider from './UiThemeProvider.jsx'
import { markInitialUiTheme, readUiThemePreference } from './uiTheme.js'
import { useUiTheme } from './useUiTheme.js'

describe('UiThemeProvider', () => {
  beforeEach(() => localStorage.clear())

  it('starts in Studio light mode when no preference exists', () => {
    expect(readUiThemePreference()).toBe('light')
  })

  it('persists an explicit dark preference', () => {
    const { result } = renderHook(() => useUiTheme(), { wrapper: UiThemeProvider })

    act(() => result.current.setPreference('dark'))

    expect(result.current.theme).toBe('dark')
    expect(document.documentElement.dataset.uiTheme).toBe('dark')
    expect(localStorage.getItem('pwb_ui_theme')).toBe('dark')
  })

  it('is on the page before the app is drawn, as it was chosen', () => {
    const shown = () => {
      delete document.documentElement.dataset.uiTheme
      document.documentElement.style.colorScheme = ''
      markInitialUiTheme()
      return [document.documentElement.dataset.uiTheme, document.documentElement.style.colorScheme]
    }
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({ matches: query === '(prefers-color-scheme: dark)' }))
    expect(shown()).toEqual(['light', 'light'])
    localStorage.setItem('pwb_ui_theme', 'dark')
    expect(shown()).toEqual(['dark', 'dark'])
    localStorage.setItem('pwb_ui_theme', 'system')
    expect(shown()).toEqual(['dark', 'dark'])
    matchMedia.mockImplementation(() => ({ matches: false }))
    expect(shown()).toEqual(['light', 'light'])
    matchMedia.mockRestore()
  })
})
