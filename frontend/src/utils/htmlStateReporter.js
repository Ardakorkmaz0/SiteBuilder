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
  const now = () => win.performance.now()
  const runs = new WeakMap()
  let timer = 0
  let unread = null // when the first change not read yet was made
  let reported = false
  let stale = false

  const read = () => {
    win.clearTimeout(timer)
    timer = 0
    reported = true
    stale = false
    const styles = []
    let total = 0
    for (const el of doc.querySelectorAll('style')) {
      if (el.matches(SKIP)) continue
      const text = el.textContent || ''
      if (!text || total + text.length > maxBytes) continue
      total += text.length
      styles.push(text)
    }
    let html = ''
    try { html = doc.documentElement.outerHTML || '' } catch { /* too large to write out */ }
    if (html.length > maxBytes) html = ''
    win.parent.postMessage({ type: 'pwb-live-state', styles, html }, '*')
  }
  const readSoon = () => {
    if (reported) return
    const at = now()
    unread ??= at
    const wait = Math.min(QUIET, unread + LATEST - at)
    win.clearTimeout(timer)
    timer = win.setTimeout(read, Math.max(0, wait))
  }
  // After the first reading, even a clock ticking every frame costs one
  // small notification. Only write the document out again on entry to Edit.
  const invalidate = () => {
    if (stale) return
    stale = true
    win.parent.postMessage({ type: 'pwb-live-changed' }, '*')
  }
  const changed = (records) => {
    if (reported) return invalidate()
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

  // A visitor can open a menu and go straight to Edit before the first
  // reading. In that case Edit should ask for the current view too.
  for (const name of ['pointerdown', 'keydown', 'input', 'change']) {
    win.addEventListener(name, () => { if (!reported) invalidate() }, { capture: true, passive: true })
  }
  win.addEventListener('message', (event) => {
    if (event.source === win.parent && event.data?.type === 'pwb-read-state') read()
  })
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
