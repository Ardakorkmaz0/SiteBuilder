// The one-button theme switch: what each choice changes to. The button names
// and shows the theme it switches to.
const NEXT_THEME = {
  light: { id: 'dark', label: 'Dark theme', icon: 'moon' },
  dark: { id: 'system', label: 'System theme', icon: 'desktop' },
  system: { id: 'light', label: 'Light theme', icon: 'sun' },
}

export function nextTheme(preference) {
  return NEXT_THEME[preference] || NEXT_THEME.system
}
