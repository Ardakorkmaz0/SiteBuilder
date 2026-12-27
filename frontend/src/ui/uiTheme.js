export const UI_THEME_STORAGE_KEY = 'pwb_ui_theme'
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'

const VALID_PREFERENCES = new Set(['light', 'dark', 'system'])

export function readUiThemePreference(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem(UI_THEME_STORAGE_KEY)
    return VALID_PREFERENCES.has(saved) ? saved : 'light'
  } catch {
    return 'light'
  }
}

export function systemTheme() {
  return globalThis.matchMedia?.(SYSTEM_DARK_QUERY).matches ? 'dark' : 'light'
}

// Every theme rule reads it off <html>. main.jsx puts it there before the first
// paint, UiThemeProvider whenever it changes.
export function markUiTheme(theme) {
  document.documentElement.dataset.uiTheme = theme
  document.documentElement.style.colorScheme = theme
}

export function markInitialUiTheme() {
  const preference = readUiThemePreference()
  markUiTheme(preference === 'system' ? systemTheme() : preference)
}
