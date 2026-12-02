// View is the only mode that runs the page's own scripts, so it is the only
// place that can see what they do: the CSS a CDN framework builds, and the
// state an interaction leaves behind (a dark class, an opened accordion). A
// small script in View's document reads both and tells the editor, which lends
// them to Edit mode, where scripts never run.
import { MAX_FILE_BYTES } from './sanitize.js'

// Runs in the page's frame, where it is put as text: it may use nothing from
// outside itself.
export function reportPageState(win, maxBytes) {
  const doc = win.document
  // Builder-injected stylesheets are skipped; Edit has its own.
  const SKIP = '[data-builder-runtime-style],[data-builder-motion-style],[data-builder-interactive-style],[data-pwb-injected]'
  // The page is read when nothing has changed for QUIET ms. An element that has
  // been changing for RESTLESS ms without a pause (a typewriter, a marquee) is
  // not waited for any longer, and a page that is never quiet is read LATEST ms
  // after its first change. Edit waits for the first reading.
  const QUIET = 350
  const RESTLESS = 800
  const LATEST = 2000
  // What the page does by itself is then read less and less often, as each
  // reading writes out the whole document. What someone using it does is not
  // kept waiting: Edit has to open on the menu they just opened.
  const MOST_APART = 3000
  const USE = 1500

  const now = () => win.performance.now()
  const runs = new WeakMap()
  let timer = 0
  let unread = null // when the first change not read yet was made
  let readAt = -Infinity
  let apart = 0
  let usedAt = -Infinity
  let lastCss = ''
  let lastHtml = ''

  const read = () => {
    const at = now()
    apart = at - usedAt > USE ? Math.min(MOST_APART, apart * 2 || QUIET) : 0
    readAt = at
    timer = 0
    unread = null
    const styles = []
    let total = 0
    for (const el of doc.querySelectorAll('style')) {
      if (el.matches(SKIP)) continue
      const text = el.textContent || ''
      if (!text || total + text.length > maxBytes) continue
      total += text.length
      styles.push(text)
    }
    const css = styles.join('\n')
    let html = ''
    try { html = doc.documentElement.outerHTML || '' } catch { /* too large to write out */ }
    if (html.length > maxBytes) html = ''
    if (css === lastCss && html === lastHtml) return
    lastCss = css
    lastHtml = html
    win.parent.postMessage({ type: 'pwb-live-state', styles, html }, '*')
  }
  const readSoon = () => {
    const at = now()
    unread ??= at
    let wait = Math.min(QUIET, unread + LATEST - at)
    if (at - usedAt > USE) wait = Math.max(wait, readAt + apart - at)
    win.clearTimeout(timer)
    timer = win.setTimeout(read, Math.max(0, wait))
  }
  // A framework that builds its stylesheet in the browser keeps rebuilding it
  // as the DOM changes, and an interaction is a DOM change too: so it watches.
  const changed = (records) => {
    const at = now()
    let news = false
    for (const { target } of records) {
      let run = runs.get(target)
      if (!run || at - run.last > QUIET) {
        run = { since: at, last: at }
        runs.set(target, run)
      }
      run.last = at
      if (at - run.since < RESTLESS) news = true
    }
    if (news || !timer) readSoon()
  }

  const use = () => { usedAt = now() }
  for (const name of ['pointerdown', 'keydown', 'input', 'change', 'wheel', 'touchmove', 'scroll', 'resize']) {
    win.addEventListener(name, use, { capture: true, passive: true })
  }
  win.addEventListener('load', readSoon)
  readSoon()
  try {
    new win.MutationObserver(changed).observe(doc.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden', 'open', 'data-mobile-open', 'data-pwb-show', 'data-pwb-part'],
      characterData: true,
    })
  } catch { /* the first reading is taken all the same */ }
}

export const STATE_REPORTER_SCRIPT = `<script data-pwb-state-reporter>(${reportPageState.toString()})(window, ${MAX_FILE_BYTES})</scr` + `ipt>`
