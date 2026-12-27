import { Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { lazyChunk } from './utils/lazyChunk.js'
import { EditorPage, forgetSite, siteIdOf } from './utils/openEditor.js'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import ProtectedRoute from './routes/ProtectedRoute.jsx'
import LanguageProvider from './i18n/LanguageProvider.jsx'
import { useLanguage } from './i18n/useLanguage.js'
import UiThemeProvider from './ui/UiThemeProvider.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'
import ScreenWait from './components/ScreenWait.jsx'
import { rememberVisit } from './utils/lastVisited.js'
import { markSurface } from './ui/surface.js'

// Discovery also loads the template builders, so defer it on sign-in and
// direct editor/preview visits. The editor and public preview are the heaviest screens — together they
// pull in the entire renderer, all eight AI templates, the schema validators,
// the responsive HTML emitter, and the iframe runtime. Visitors who only land
// on /login, /register, or /  (the dashboard) shouldn't pay for any of that
// up front. React.lazy splits each off into its own chunk that streams in only
// when the matching route mounts; the Suspense fallback keeps the UI from
// flashing blank between chunks. The editor's is in utils/openEditor.js.
const HomePage = lazyChunk(() => import('./pages/HomePage.jsx'))
const ExplorePage = lazyChunk(() => import('./pages/ExplorePage.jsx'))
const PreviewPage = lazyChunk(() => import('./pages/PreviewPage.jsx'))
const CodeProjectPage = lazyChunk(() => import('./pages/CodeProjectPage.jsx'))
const ProfilePage = lazyChunk(() => import('./pages/ProfilePage.jsx'))
const SitesPage = lazyChunk(() => import('./pages/SitesPage.jsx'))
const PublicProfilePage = lazyChunk(() => import('./pages/PublicProfilePage.jsx'))
const FavoritesPage = lazyChunk(() => import('./pages/FavoritesPage.jsx'))
const SearchPage = lazyChunk(() => import('./pages/SearchPage.jsx'))
const CommunityPage = lazyChunk(() => import('./pages/CommunityPage.jsx'))
const AdminPage = lazyChunk(() => import('./pages/AdminPage.jsx'))
const SettingsPage = lazyChunk(() => import('./pages/SettingsPage.jsx'))
const ReviewPage = lazyChunk(() => import('./pages/ReviewPage.jsx'))

// Records every ordinary page the user visits, so a workspace can send them
// back out to where they actually were rather than one history step back —
// which, from the editor, is usually another editor.
function VisitTracker() {
  const location = useLocation()
  rememberVisit(location.pathname)
  forgetSite(location.pathname)
  return null
}

// Moving between the editor and the rest of the app swaps the theme system;
// a layout effect so the new screen's first paint is already in its own.
function SurfaceMarker() {
  const { pathname } = useLocation()
  useLayoutEffect(() => { markSurface(pathname) }, [pathname])
  return null
}

function FullScreenLoading() {
  const { t } = useLanguage()
  return <ScreenWait>{t('Loading…')}</ScreenWait>
}

// Each screen loads on demand. Opened at the editor's address, the app has its
// code on the way already (`opening`, see utils/openEditor.js), and that wait is
// not a Suspense fallback: React keeps one on the screen for at least 300 ms.
function Screens({ opening, children }) {
  const { pathname } = useLocation()
  const [waiting, setWaiting] = useState(() => !!opening && !EditorPage.isLoaded())
  useEffect(() => {
    if (!waiting) return undefined
    let here = true
    opening.then(() => { if (here) setWaiting(false) })
    return () => { here = false }
  }, [opening, waiting])
  if (waiting && siteIdOf(pathname)) return <FullScreenLoading />
  return <Suspense fallback={<FullScreenLoading />}>{children}</Suspense>
}

function ThemedPage({ children }) {
  return <div className="app-theme-surface contents">{children}</div>
}

export default function App({ opening = null }) {
  return (
    <UiThemeProvider>
      <LanguageProvider>
        <BrowserRouter>
          {/* Inside the router so it can key itself on the path, and around
              Suspense so a chunk that fails to load is caught too. */}
          <VisitTracker />
          <SurfaceMarker />
          <AppErrorBoundary>
            <Screens opening={opening}>
              <Routes>
          <Route path="/login" element={<ThemedPage><LoginPage /></ThemedPage>} />
          <Route path="/register" element={<ThemedPage><RegisterPage /></ThemedPage>} />
          <Route path="/forgot-password" element={<ThemedPage><ForgotPasswordPage /></ThemedPage>} />
          <Route path="/reset-password" element={<ThemedPage><ResetPasswordPage /></ThemedPage>} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <ThemedPage><HomePage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/explore"
            element={
              <ProtectedRoute>
                <ThemedPage><ExplorePage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/search"
            element={<ProtectedRoute><ThemedPage><SearchPage /></ThemedPage></ProtectedRoute>}
          />
          <Route
            path="/editor/:id"
            element={
              <ProtectedRoute>
                <EditorPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/code"
            element={
              <ProtectedRoute>
                <ThemedPage><CodeProjectPage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/sites"
            element={
              <ProtectedRoute>
                <ThemedPage><SitesPage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ThemedPage><ProfilePage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/favorites"
            element={
              <ProtectedRoute>
                <ThemedPage><FavoritesPage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/community"
            element={
              <ProtectedRoute>
                <ThemedPage><CommunityPage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <ThemedPage><AdminPage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/settings"
            element={
              <ProtectedRoute>
                <ThemedPage><SettingsPage /></ThemedPage>
              </ProtectedRoute>
            }
          />
          <Route path="/site/:slug" element={<PreviewPage />} />
          <Route path="/review/:token" element={<ThemedPage><ReviewPage /></ThemedPage>} />
          <Route path="/u/:id" element={<ThemedPage><PublicProfilePage /></ThemedPage>} />
          {/* A wrong address used to bounce home without a word. It still
              ends up home — NotFoundPage just says what happened first. */}
          <Route path="*" element={<ThemedPage><NotFoundPage /></ThemedPage>} />
              </Routes>
            </Screens>
          </AppErrorBoundary>
        </BrowserRouter>
      </LanguageProvider>
    </UiThemeProvider>
  )
}
