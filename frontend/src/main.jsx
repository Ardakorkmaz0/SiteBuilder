import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './ui/motion.css'
import './ui/app-surface.css'
import { markSurface } from './ui/surface.js'
import { markInitialUiTheme } from './ui/uiTheme.js'
import { installFocusRescue } from './ui/focusRescue.js'
import { detectInitialLanguage, translate } from './i18n/language.js'
import { loadTurkishTranslations } from './i18n/store.js'
import { openEditor } from './utils/openEditor.js'
import ScreenWait from './components/ScreenWait.jsx'
import App from './App.jsx'

// Before the first render, so a screen never paints once in the other theme.
markSurface(window.location.pathname)
markInitialUiTheme()
// A control disabled while its action runs gives the keyboard back afterwards.
installFocusRescue()

async function start() {
  const root = createRoot(document.getElementById('root'))
  // The editor's code and its site come while the language does.
  const opening = openEditor(window.location.pathname)
  if (detectInitialLanguage() === 'tr') {
    root.render(<ScreenWait>{translate('tr', 'Loading…')}</ScreenWait>)
    try { await loadTurkishTranslations() } catch { /* fall back to English keys */ }
  }
  root.render(
    <StrictMode>
      <App opening={opening} />
    </StrictMode>,
  )
}

start()
