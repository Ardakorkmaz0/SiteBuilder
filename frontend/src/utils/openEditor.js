// Opening the editor takes the app's language, the editor's code and the site,
// and none of them needs the others. They used to come one after another: the
// editor asked for its site once its own code was there, and for the part that
// draws HTML pages once it had the site. Here they are asked for together.
import { getSite } from '../api/sites.js'
import { useAuthStore } from '../store/authStore.js'
import { lazyChunk } from './lazyChunk.js'
import { matchesQuery, MOBILE_EDITOR_QUERY, NARROW_EDITOR_QUERY } from './useMediaQuery.js'

export const siteIdOf = (pathname) => /^\/editor\/([^/]+)\/?$/.exec(pathname)?.[1] || null

// The site asked for on the way into the editor, until the editor takes it.
let asked = null

function askForSite(pathname) {
  const id = siteIdOf(pathname)
  const { token } = useAuthStore.getState()
  if (!id || !token || (asked?.id === id && asked.token === token)) return
  const site = getSite(id)
  asked = { id, token, site }
  site.then((data) => {
    if ((data?.schema?.pages || []).some(isHtmlPage) || data?.html?.trim()) fetchHtmlWorkspace()
  }, () => { /* The editor, when it takes the site, says what went wrong. */ })
}

export const EditorPage = lazyChunk(() => {
  askForSite(window.location.pathname)
  railReady()
  return import('../pages/EditorPage.jsx')
}, { again: false })
export const HtmlWorkspace = lazyChunk(() => import('../components/editor/HtmlWorkspace.jsx'))
// Two tabs of the left panel (Sidebar.jsx). The component palette pulls in the whole
// variant library (every snippet, its Turkish build, the section kit), and the motion
// panel its own tools.
export const SidebarPalette = lazyChunk(() => import('../components/editor/SidebarPalette.jsx'))
export const AnimationPanel = lazyChunk(() => import('../components/editor/AnimationPanel.jsx'))

// The tab the left panel was left on, and whether it was left open.
export const RAIL_TAB_KEY = 'pwb_rail_tab'
export const LEFT_RAIL_KEY = 'pwb_left_open'

// Resolves when the left panel can be drawn on the tab it opens on (or cannot be
// had: drawing it says so). A narrow window opens with the panel out of the way.
export function railReady() {
  if (matchesQuery(MOBILE_EDITOR_QUERY) || matchesQuery(NARROW_EDITOR_QUERY)) return Promise.resolve()
  let tab = null
  try {
    if (localStorage.getItem(LEFT_RAIL_KEY) !== '0') tab = localStorage.getItem(RAIL_TAB_KEY)
  } catch { /* private mode: it opens on Files */ }
  const part = tab === 'components' ? SidebarPalette : tab === 'animation' ? AnimationPanel : null
  return part ? part.preload().then(() => {}, () => {}) : Promise.resolve()
}

// Both at once, before the app is drawn, where the address is the editor's:
// resolves when its code is there (or cannot be had: drawing it says so).
export function openEditor(pathname) {
  if (!siteIdOf(pathname) || !useAuthStore.getState().token) return null
  return EditorPage.preload().then(() => {}, () => {})
}

// The site asked for above, once, by the editor it was asked for and in the
// same session. Null when there is none: it asks for the site itself.
export function takeSite(id) {
  const taken = asked
  asked = null
  return taken?.id === String(id) && taken.token === useAuthStore.getState().token ? taken.site : null
}

// Called on every change of address. A site asked for belongs to that visit:
// on the next one it may have changed.
export function forgetSite(pathname) {
  if (asked && siteIdOf(pathname) !== asked.id) asked = null
}

// As the store reads it (normalizePage): a page with a document is an HTML page
// whatever its mode says, and an old site keeps the first page's on the site.
const isHtmlPage = (page) => page?.mode === 'html' || !!page?.html?.trim()

// A phone shows the page and edits nothing: it never draws the workspace.
const fetchHtmlWorkspace = () => (matchesQuery(MOBILE_EDITOR_QUERY) ? Promise.resolve() : HtmlWorkspace.preload().then(() => {}, () => {}))

// Resolves when the page the editor opens on can be drawn in one go. A part
// that is still missing then holds its place on the screen for 300 ms at the
// least (see lazyChunk); waited for behind the loading screen, it takes as long
// as it takes.
export function readyToDraw(site, pageId) {
  const pages = site?.schema?.pages || []
  const page = pages.find((candidate) => candidate?.id === pageId) || pages[0]
  const html = isHtmlPage(page) || (page === pages[0] && page?.mode == null && !!site?.html?.trim())
  return Promise.all([html ? fetchHtmlWorkspace() : null, railReady()])
}
