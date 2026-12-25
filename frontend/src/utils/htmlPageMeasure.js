// Reads an HTML page the way a browser draws it, for htmlToCanvas.js: every
// visible element with its box, its computed look and, for text, its words.
//
// The page is laid out in a hidden iframe with its own scripts running, as it
// is in the editor's View: a page that builds or reveals its content with a
// script is read as its owner sees it, not as its bare source. The frame is
// sandboxed without allow-same-origin, so those scripts cannot reach the
// editor; the reading is done by a function written INTO the document, which
// posts plain data back.

import { MAX_PAGE_FONTS, fontSpecsFromHref } from './googleFonts.js'
import { withoutExecutableScripts } from './htmlRuntime.js'

// What a press of a button sets going on the page: timers, frames, requests. The
// reader presses every button of the page, and one that did nothing may still be
// about to: whether it is worth waiting for is known from here. Most do nothing,
// and a page with a thousand answers to choose from was waited for a third of a
// second each, longer than the reading may take.
//
// Runs in the page before any script of its own, as text: it must stand alone.
// What runs because of a press (and what that starts in turn) counts as that
// press's. One taken for a press's that is not only costs a short wait.
function watchWork(win) {
  // Later than this is not waited for: a message that goes away after a while.
  const SOON = 350
  const { setTimeout: later, requestAnimationFrame: draw, MessageChannel: Channel } = win
  const open = new Map()
  const count = (of, by) => open.set(of, (open.get(of) || 0) + by)
  // The press whose work is running, and the one that is being made.
  let press = 0
  let held = 0
  let last = 0
  const wait = (ms) => new Promise((resolve) => { later.call(win, resolve, ms) })
  // The end of what is running now, with the promises that wait on it.
  const channel = new Channel()
  const { postMessage } = win.MessagePort.prototype
  const turns = []
  const turn = () => new Promise((resolve) => { turns.push(resolve); postMessage.call(channel.port2, 0) })
  channel.port1.onmessage = () => turns.shift()()
  // The next frame, and what the page is told with it. Where none is drawn, a moment.
  const frame = () => Promise.race([new Promise((resolve) => { draw.call(win, resolve) }).then(turn).then(turn), wait(100)])

  // `ids`: which of the timers that are still to run are counted. Timers share
  // their numbers, frames have their own. One that repeats runs until it is cleared.
  const track = (set, clear, ids, repeats = false) => {
    const start = win[set]
    const stop = win[clear]
    if (typeof start !== 'function') return
    win[set] = (run, ...rest) => {
      const of = press
      if (!of || typeof run !== 'function' || Number(rest[0]) > SOON) return start.call(win, run, ...rest)
      const id = start.call(win, function counted(...args) {
        if (!repeats) {
          ids.delete(id)
          later.call(win, () => count(of, -1), 0)
        }
        press = of
        turn().then(() => { if (press === of) press = held })
        return run.apply(this, args)
      }, ...rest)
      ids.set(id, of)
      count(of, 1)
      return id
    }
    win[clear] = (id) => {
      if (ids.has(id)) {
        count(ids.get(id), -1)
        ids.delete(id)
      }
      return stop.call(win, id)
    }
  }
  const timers = new Map()
  track('setTimeout', 'clearTimeout', timers)
  track('setInterval', 'clearInterval', timers, true)
  track('requestAnimationFrame', 'cancelAnimationFrame', new Map())
  track('requestIdleCallback', 'cancelIdleCallback', new Map())

  // What is over when the promise `end` gives is, and a moment for what is then done.
  // Not waited for where it gives none.
  const trackEnd = (owner, name, end) => {
    const start = owner?.[name]
    if (typeof start !== 'function') return
    owner[name] = function counted(...args) {
      const of = press
      const going = start.apply(this, args)
      const ending = of && end(going, this)
      if (ending) {
        count(of, 1)
        const over = () => { later.call(win, () => count(of, -1), 20) }
        ending.then(over, over)
      }
      return going
    }
  }
  trackEnd(win, 'fetch', (answer) => answer)
  trackEnd(win.XMLHttpRequest?.prototype, 'send', (_, request) => request.readyState < 4 && new Promise((resolve) => { request.addEventListener('loadend', resolve) }))
  trackEnd(win.MessagePort.prototype, 'postMessage', turn)
  trackEnd(win.Element.prototype, 'animate', (moving) => moving.effect.getComputedTiming().endTime <= SOON && moving.finished)
  trackEnd(win.Document.prototype, 'startViewTransition', (change) => change.updateCallbackDone)
  // With the next frame the page is told that it was scrolled, that a dialog was
  // closed, and where what it watches is, or how big: from then on whenever that
  // changes. `told` is the last press that did one of these.
  let told = 0
  let watches = false
  const trackNews = (owner, ...names) => {
    for (const name of names) {
      const start = owner?.[name]
      if (typeof start !== 'function') continue
      owner[name] = function counted(...args) {
        told = press || told
        watches = watches || name === 'observe'
        return start.apply(this, args)
      }
    }
  }
  trackNews(win, 'scroll', 'scrollTo', 'scrollBy')
  trackNews(win.Element.prototype, 'scroll', 'scrollTo', 'scrollBy', 'scrollIntoView')
  trackNews(win.HTMLDialogElement?.prototype, 'close')
  trackNews(win.IntersectionObserver?.prototype, 'observe')
  trackNews(win.ResizeObserver?.prototype, 'observe')
  // Most CSS animations only decorate a page. Some run an action when
  // they end. Only those need to play during a press. The event bubbles: a page
  // may listen on what is around the element, the document or the window.
  const onEnd = new Set()
  const hearsEnd = (at) => onEnd.has(at) || typeof at.onanimationend === 'function'
  const listen = win.EventTarget.prototype.addEventListener
  win.EventTarget.prototype.addEventListener = function register(type, ...args) {
    if (type === 'animationend') onEnd.add(this || win)
    return listen.call(this, type, ...args)
  }
  for (const kind of [win.HTMLElement, win.SVGElement, win.MathMLElement]) {
    const own = kind && Object.getOwnPropertyDescriptor(kind.prototype, 'onanimationend')
    if (!own?.set) continue
    Object.defineProperty(kind.prototype, 'onanimationend', { ...own, set(run) { onEnd.add(this); own.set.call(this, run) } })
  }
  // Which of them the page has been told of in this press. An animation is over
  // before that: the news comes with the next frame, late on a busy computer.
  let ends = new Map()
  listen.call(win, 'animationend', ({ target, animationName }) => {
    ends.set(target, [...(ends.get(target) || []), animationName])
  }, true)
  win.__pwbWork = {
    begin: () => { last += 1; held = last; press = last; ends = new Map(); return last },
    end: (of) => {
      if (held === of) held = 0
      if (press === of) press = 0
    },
    busy: (of) => (open.get(of) || 0) > 0,
    listensForEnd: (el) => {
      for (let at = el; at; at = at.parentNode || at.host) if (hearsEnd(at)) return true
      return hearsEnd(win)
    },
    toldOfEnd: ({ effect, animationName }) => !!ends.get(effect.target)?.includes(animationName),
    // Asked for each change on the page: what is inside is not gone through.
    listensInside: (el) => !!el.querySelector('[onanimationend]') || [...onEnd].some((at) => at !== el && at.nodeType && el.contains(at)),
    news: (of, changed) => told === of || (watches && changed),
    turn,
    frame,
    wait,
  }
}

// Reads the document it is in, or the one in `frameWindow`. It is shipped
// into the measured document as source text, so it must stand alone: nothing
// from this module may be used inside it. Resolves with the reading, and
// posts it to the parent when a `token` is given.
function readPage(token, frameWindow) {
  // Formatting inside a line of text. An element made only of these (and
  // text) is one piece of text.
  const INLINE_TAGS = new Set([
    'A', 'SPAN', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'SMALL', 'MARK', 'CODE', 'SUP', 'SUB',
    'ABBR', 'CITE', 'Q', 'KBD', 'TIME', 'BR', 'WBR', 'FONT', 'DEL', 'INS',
  ])
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'TITLE', 'BASE', 'BR', 'WBR'])
  // What the canvas has no block for: kept as it is, in an HTML block.
  const KEPT_TAGS = new Set([
    'VIDEO', 'AUDIO', 'IFRAME', 'CANVAS', 'FORM', 'INPUT', 'TEXTAREA', 'SELECT',
    'OBJECT', 'EMBED', 'PROGRESS', 'METER',
  ])
  const FLOWING = new Set(['FORM'])
  // The fields the canvas's own input and select blocks draw.
  const FIELD_TYPES = new Set(['text', 'search', 'email', 'number', 'tel', 'url', 'password', 'date', 'time', 'textarea', 'select'])
  const DRAWN_FIELDS = new Set(['checkbox', 'radio', 'range'])
  // What a click on the page shows and hides, as the reading learnt it.
  // What links led to that was in view when the page opened.
  let openTargets = []
  const KEY_ATTR = 'data-pwb-read-key'
  const STICKY_ATTR = 'data-pwb-read-sticky'
  const ROOM_ATTR = 'data-pwb-read-room'
  const LEAD_ATTR = 'data-pwb-read-lead'
  const DO_ATTR = 'data-pwb-read-do'
  const SWITCH_ATTR = 'data-pwb-read-switch'
  // Buttons that changed the words all over the page when they were pressed.
  const wordSwitches = new Set()
  const entranceProbe = 'data-pwb-read-effect-' + Math.random().toString(36).slice(2)
  const playing = entranceProbe + '-playing'
  const entranceSources = new WeakMap()
  let clickedEntrances = new Map()
  // A formula as a typesetter lays it out (KaTeX, MathJax, MathML): hundreds
  // of positioned glyph pieces that mean nothing apart. It is carried as a
  // picture of itself.
  const MATH = '.katex-display, .katex, mjx-container, .MathJax, math'
  const SIZED_TAGS = new Set(['IMG', 'SVG', 'VIDEO', 'IFRAME', 'CANVAS', 'INPUT', 'TEXTAREA', 'SELECT', 'OBJECT', 'EMBED'])
  // The look htmlToCanvas reads from each element.
  const READ_STYLES = [
    'color', 'backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition',
    'fontSize', 'fontWeight', 'fontFamily', 'fontStyle', 'textAlign', 'textDecorationLine',
    'textTransform', 'lineHeight', 'letterSpacing', 'boxShadow', 'opacity', 'objectFit',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
    'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
    'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius',
    'listStyleType', 'position', 'display', 'fontVariantNumeric', 'textWrap',
  ]
  // The part of the look that belongs to the words themselves.
  const TEXT_STYLES = [
    'color', 'fontSize', 'fontWeight', 'fontFamily', 'fontStyle', 'textDecorationLine',
    'textTransform', 'lineHeight', 'letterSpacing', 'fontVariantNumeric', 'textWrap',
  ]
  // Written into a kept element so it looks the same on its own, away from
  // the page's stylesheet. Inherited ones are written where they change.
  const INHERITED = [
    'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height',
    'letter-spacing', 'text-align', 'text-transform', 'white-space', 'list-style-type',
    'border-collapse', 'border-spacing', 'cursor', 'fill', 'fill-opacity', 'fill-rule',
    'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity',
  ]
  const OWN = [
    'display', 'position', 'top', 'left', 'flex-direction', 'flex-wrap', 'align-items', 'justify-content',
    'align-self', 'flex-grow', 'flex-shrink', 'flex-basis', 'gap', 'grid-template-columns', 'grid-column',
    'grid-row', 'margin', 'padding', 'box-sizing', 'background-color', 'background-image',
    'text-decoration-line', 'text-decoration-color', 'border-top', 'border-right',
    'border-bottom', 'border-left', 'border-radius', 'box-shadow', 'opacity', 'vertical-align',
    'object-fit', 'overflow', 'min-width',
  ]
  const SVG_OWN = [
    'clip-path', 'clip-rule', 'mask', 'filter', 'marker-start', 'marker-mid', 'marker-end',
    'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity', 'lighting-color', 'vector-effect',
  ]
  const win = frameWindow || window
  const doc = win.document
  const stats = { hidden: 0 }
  // Pictures still to be drawn once the page has been walked.
  let jobs = []
  // Every node read, with what it was read from (an element, or a run of
  // words with no element of its own): the phone reading reads them again.
  let seen = []
  // Elements the page does not show at the width it is read at: the phone
  // reading looks for those it shows on a phone (readPhone).
  let unshown = []

  const readStyles = (cs) => {
    const out = {}
    for (const key of READ_STYLES) out[key] = cs[key]
    return out
  }
  const boxOf = (rect) => ({ x: rect.left + win.scrollX, y: rect.top + win.scrollY, w: rect.width, h: rect.height })
  // Where the words themselves are drawn, which is not always the middle of
  // the element that holds them (a box with a fixed height, a tall grid cell).
  const inkOf = (el) => {
    const range = doc.createRange()
    range.selectNodeContents(el)
    return boxOf(range.getBoundingClientRect())
  }
  const isHidden = (cs) => cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse'
  const ownText = (el) => [...el.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim())
  // Spaces are part of the words where the page says so: the indentation of a
  // line of code.
  const keepsSpaces = (cs) => /^(pre|pre-wrap|break-spaces)$/.test(cs.whiteSpace)
  const wordsOf = (el, cs = null) => {
    const words = el.innerText ?? el.textContent ?? ''
    return cs && keepsSpaces(cs) && words.trim() ? words.replace(/^\n+|\s+$/g, '') : words.trim()
  }
  const inlineLevel = (el) => /^(inline|contents|ruby|math)/.test(win.getComputedStyle(el).display)

  // A copy of `el` that carries its look in style attributes.
  const HTML_NS = 'http://www.w3.org/1999/xhtml'
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const plain = new Map()
  const defaultsOf = (tag, ns = HTML_NS) => {
    const cacheKey = `${ns}|${tag}`
    if (!plain.has(cacheKey)) {
      const probe = ns === SVG_NS ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag)
      // As the browser draws it, not as the page does: a look the page gives
      // the tag itself (`input { … }`, `kbd { … }`) is no default, and was
      // left out of the copy.
      probe.setAttribute('style', 'all:revert!important')
      doc.body.appendChild(probe)
      const cs = win.getComputedStyle(probe)
      const values = {}
      for (const key of ns === SVG_NS ? [...OWN, ...SVG_OWN] : OWN) values[key] = cs.getPropertyValue(key)
      plain.set(cacheKey, values)
      probe.remove()
    }
    return plain.get(cacheKey)
  }
  const standaloneHtml = (el, fill) => standaloneCopy(el, fill).outerHTML
  const standaloneCopy = (el, fill) => {
    const copy = el.cloneNode(true)
    const referencedIds = new Set(
      [...copy.querySelectorAll('[for]')]
        .map((node) => node.getAttribute('for'))
        .filter(Boolean),
    )
    const from = [el, ...el.querySelectorAll('*')]
    const to = [copy, ...copy.querySelectorAll('*')]
    from.forEach((node, index) => {
      const target = to[index]
      // What the reading marked on the page is the reading's own.
      if (target) [...target.attributes].forEach((attribute) => { if (attribute.name.startsWith('data-pwb-read-')) target.removeAttribute(attribute.name) })
      const ns = node.namespaceURI
      if (!target || (ns !== HTML_NS && ns !== SVG_NS)) return
      const cs = win.getComputedStyle(node)
      const root = node === el
      const parent = root || !node.parentElement ? null : win.getComputedStyle(node.parentElement)
      const css = []
      for (const key of INHERITED) {
        const value = cs.getPropertyValue(key)
        if (value && (root || !parent || value !== parent.getPropertyValue(key))) css.push(`${key}:${value}`)
      }
      const base = defaultsOf(node.localName || node.tagName, ns)
      for (const key of ns === SVG_NS ? [...OWN, ...SVG_OWN] : OWN) {
        const value = cs.getPropertyValue(key)
        if (value && value !== base[key]) css.push(`${key}:${value}`)
      }
      if (root) css.push('margin:0', ...(fill ? ['width:100%', 'height:100%'] : []))
      else if (SIZED_TAGS.has(node.tagName.toUpperCase()) || cs.display === 'inline-block') {
        // What the page sized by itself, and what holds a line open (the
        // struts a formula is built from), keeps its measured size.
        const rect = node.getBoundingClientRect()
        css.push(`width:${Math.round(rect.width * 100) / 100}px`, `height:${Math.round(rect.height * 100) / 100}px`)
      }
      target.setAttribute('style', css.join(';'))
      target.removeAttribute('class')
      // SVG definitions are addressed by url(#id), href and xlink:href. Each
      // exported image/HTML block is its own document, so keep these targets
      // along with any HTML ids wired to a <label for="..."> inside this block.
      if (ns === HTML_NS && (!target.id || !referencedIds.has(target.id))) target.removeAttribute('id')
    })
    return copy
  }

  // The @font-face rules the document carries inside itself.
  let faces = null
  const fontFaces = () => {
    if (faces) return faces
    faces = []
    for (const sheet of doc.styleSheets) {
      let rules = []
      try { rules = [...sheet.cssRules] } catch { /* a stylesheet from elsewhere keeps its rules to itself */ }
      for (const rule of rules) {
        if (rule.constructor?.name !== 'CSSFontFaceRule' && rule.type !== 5) continue
        const family = (rule.style?.getPropertyValue('font-family') || '').replace(/["']/g, '').trim()
        if (family && /url\(\s*["']?data:/i.test(rule.cssText)) {
          const css = rule.cssText
          faces.push({
            family,
            css,
            encoded: encodeURIComponent(css.replace(/&/g, '&amp;').replace(/</g, '&lt;')),
          })
        }
      }
    }
    return faces
  }

  // The page's own stylesheet, without its fonts (those come separately):
  // a formula is laid out by class rules, and a copy drawn without them
  // falls apart (an accent leaves its letter, a sum loses its limits).
  let sheetText = null
  let encodedSheetText = null
  const pageCss = () => {
    if (sheetText !== null) return sheetText
    const parts = []
    for (const sheet of doc.styleSheets) {
      let rules = []
      try { rules = [...sheet.cssRules] } catch { /* a stylesheet from elsewhere keeps its rules to itself */ }
      for (const rule of rules) {
        if (rule.constructor?.name === 'CSSFontFaceRule' || rule.type === 5) continue
        parts.push(rule.cssText)
      }
    }
    sheetText = parts.join('\n')
    return sheetText
  }
  const encodedPageCss = () => {
    if (encodedSheetText !== null) return encodedSheetText
    encodedSheetText = encodeURIComponent(pageCss().replace(/&/g, '&amp;').replace(/</g, '&lt;'))
    return encodedSheetText
  }

  // The box of everything `el` draws: an inline element's own box is one
  // line of its font, whatever stands taller or deeper inside it.
  const inkBox = (el) => {
    // A field draws its own box, whatever its parent made of it (a flex
    // item counts as a block).
    if (el.tagName === 'INPUT') {
      const rect = el.getBoundingClientRect()
      return rect.width >= 0.5 && rect.height >= 0.5 ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null
    }
    let box = null
    const add = (rect) => {
      if (rect.width < 0.5 || rect.height < 0.5) return
      box = box
        ? { left: Math.min(box.left, rect.left), top: Math.min(box.top, rect.top), right: Math.max(box.right, rect.right), bottom: Math.max(box.bottom, rect.bottom) }
        : { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
    }
    // What a box that cuts off its overflow lets be seen of a node inside
    // it: a square root is drawn as a path far wider than the sign, cut to
    // size by the box around it.
    const clips = new Map([[el, null]])
    const clipOf = (node) => {
      const p = node.parentElement
      if (!p) return null
      if (clips.has(p)) return clips.get(p)
      let clip = p === el ? null : clipOf(p)
      const ucs = win.getComputedStyle(p)
      if (ucs.overflowX !== 'visible' || ucs.overflowY !== 'visible') {
        const r = p.getBoundingClientRect()
        clip = clip
          ? { left: Math.max(clip.left, r.left), top: Math.max(clip.top, r.top), right: Math.min(clip.right, r.right), bottom: Math.min(clip.bottom, r.bottom) }
          : { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      }
      clips.set(p, clip)
      return clip
    }
    for (const node of [el, ...el.querySelectorAll('*')]) {
      // A drawing counts as its <svg>, not as the shapes inside it.
      if (node.namespaceURI === 'http://www.w3.org/2000/svg' && node.tagName.toLowerCase() !== 'svg') continue
      const cs = win.getComputedStyle(node)
      // What a formula keeps for screen readers is clipped out of sight.
      if (isHidden(cs) || (cs.position === 'absolute' && cs.clip !== 'auto')) continue
      // A block's box is room, not ink: a formula set on its own line sits
      // in the middle of a box as wide as the page.
      if (/^(block|flex|grid|list-item|table|flow-root)$/.test(cs.display)) continue
      const clip = node === el ? null : clipOf(node)
      for (const rect of node.getClientRects()) {
        if (!clip) add(rect)
        else {
          const width = Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left)
          const height = Math.min(rect.bottom, clip.bottom) - Math.max(rect.top, clip.top)
          if (width > 0 && height > 0) add({ left: Math.max(rect.left, clip.left), top: Math.max(rect.top, clip.top), right: Math.min(rect.right, clip.right), bottom: Math.min(rect.bottom, clip.bottom), width, height })
        }
      }
    }
    return box
  }

  // A picture of `el` as the page draws it, as a PNG. The element is drawn
  // from a copy that carries its own look and the fonts it is set in.
  // The same formula is written many times on a page of notes: it is drawn
  // once, and each place it stands gets that drawing at its own position.
  const drawn = new Map()
  const picture = async (el) => {
    const look = win.getComputedStyle(el)
    const key = `${el.outerHTML}|${look.fontSize}|${look.color}|${look.accentColor}`
    if (drawn.has(key)) {
      const cached = await drawn.get(key)
      if (!cached) return null
      const r = el.getBoundingClientRect()
      return {
        src: cached.src,
        box: {
          left: r.left + cached.dx - 1,
          top: r.top + cached.dy - 1,
          width: cached.width,
          height: cached.height,
        },
      }
    }
    const box = inkBox(el)
    if (!box) return null
    let keep
    drawn.set(key, new Promise((resolve) => { keep = resolve }))
    const made = await drawPicture(el, box).catch(() => null)
    if (made) {
      const r = el.getBoundingClientRect()
      keep({
        src: made.src,
        dx: box.left - r.left,
        dy: box.top - r.top,
        width: made.box.width,
        height: made.box.height,
      })
    } else {
      keep(null)
    }
    return made
  }
  const drawPicture = async (el, box) => {
    const width = Math.ceil(box.right - box.left) + 2
    const height = Math.ceil(box.bottom - box.top) + 2
    const host = el.parentElement
    const hostStyle = win.getComputedStyle(host)
    const context = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'color', 'text-align', 'white-space']
      .map((key) => `${key}:${hostStyle.getPropertyValue(key)}`).join(';')
    // Laid out once more beside the page, alone, to learn where its ink
    // falls inside a box of its own.
    const stage = doc.createElement('div')
    stage.setAttribute('style', `position:absolute;left:0;top:0;opacity:0;pointer-events:none;white-space:nowrap;${context}`)
    // A box in the line (a key cap, a badge) carries the look it has written on
    // it. The page's rules do not all reach a picture: a colour given by the
    // state <html> is in does not, nor a border written with a variable, which
    // the browser hands out empty.
    const parts = [el, ...el.querySelectorAll('*')]
    const written = el.tagName !== 'INPUT' && !parts.some((part) => part.matches(MATH)
      || ['::before', '::after'].some((side) => !/^(none|normal|)$/.test(win.getComputedStyle(part, side).content || '')))
    // A formula is a copy as it is, classes and all: the page's rules lay it
    // out here, and the same rules go into the picture with it.
    const copy = written ? standaloneCopy(el, false) : el.cloneNode(true)
    // A field takes its size and colour from rules about where it stands
    // (".done input"), which do not reach a copy standing alone.
    if (el.tagName === 'INPUT') {
      const own = win.getComputedStyle(el)
      for (const name of ['width', 'height', 'accent-color', 'color', 'opacity', 'vertical-align']) copy.style.setProperty(name, own.getPropertyValue(name))
      copy.style.setProperty('margin', '0')
      if (el.checked) copy.setAttribute('checked', '')
      else copy.removeAttribute('checked')
      if (el.type === 'range') copy.setAttribute('value', el.value)
    }
    stage.appendChild(copy)
    doc.body.appendChild(stage)
    const alone = inkBox(copy)
    const origin = stage.getBoundingClientRect()
    stage.remove()
    if (!alone) return null
    const allFaces = fontFaces()
    let encodedFonts = ''
    if (allFaces.length) {
      const used = new Set()
      const allNodes = [el, ...el.querySelectorAll('*')]
      const textBearing = allNodes.filter((node) => [...node.childNodes].some((c) => c.nodeType === 3 && (c.nodeValue || '').trim()))
      for (const node of (textBearing.length ? textBearing : [el])) {
        for (const name of win.getComputedStyle(node).fontFamily.split(',')) used.add(name.replace(/["']/g, '').trim())
      }
      encodedFonts = allFaces.filter((face) => used.has(face.family)).map((face) => face.encoded).join('')
    }
    const markup = new XMLSerializer().serializeToString(copy)
    const head = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><style>`
    const tail = `</style><foreignObject x="0" y="0" width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:absolute;left:${1 - (alone.left - origin.left)}px;top:${1 - (alone.top - origin.top)}px;white-space:nowrap;${context.replace(/"/g, '&quot;')}">${markup}</div></foreignObject></svg>`
    const image = new win.Image()
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(head)}${encodedFonts}%0A${written ? '' : encodedPageCss()}${encodeURIComponent(tail)}`
    await Promise.race([image.decode(), settle(4000).then(() => { throw new Error('too slow') })])
    const canvas = doc.createElement('canvas')
    const scale = 2
    canvas.width = width * scale
    canvas.height = height * scale
    const pen = canvas.getContext('2d')
    pen.scale(scale, scale)
    pen.drawImage(image, 0, 0, width, height)
    return { src: canvas.toDataURL('image/png'), box: { left: box.left - 1, top: box.top - 1, width, height } }
  }

  // Where the line of text `el` sits in has its baseline.
  // The baseline of the line `el` stands on, from an empty mark put right
  // after it: put before it, the mark stayed at the end of the line before
  // when `el` starts a wrapped line, and a formula there was set a whole
  // line too low.
  const baselineAt = (el) => {
    const probe = doc.createElement('span')
    probe.setAttribute('style', 'display:inline-block;width:0;height:0;padding:0;margin:0;border:0')
    el.parentNode.insertBefore(probe, el.nextSibling)
    const y = probe.getBoundingClientRect().bottom
    probe.remove()
    return y
  }

  // Whether `el` carries words of its own outside math formulas (which are
  // drawn as pictures).
  const hasOutsideMathText = (el) => {
    const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */)
    let current = walker.nextNode()
    while (current) {
      if ((current.nodeValue || '').trim()) {
        const p = current.parentElement
        if (p && !SKIP_TAGS.has(p.tagName.toUpperCase()) && !p.closest(MATH) && !p.closest('svg')) return true
      }
      current = walker.nextNode()
    }
    return false
  }

  // Whether every word `el` shows sits in a box set in its line: a menu
  // item's link laid out as a row, a group of badges. There is no sentence
  // for the boxes to stand in, so each is read as the box it is, its words
  // and its link with it, and not as a picture in a line.
  const onlyBoxedWords = (el) => {
    const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */)
    let boxes = 0
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const holder = text.parentElement
      if (!(text.nodeValue || '').trim() || SKIP_TAGS.has(holder.tagName.toUpperCase()) || holder.closest(MATH) || holder.closest('svg')) continue
      let boxed = false
      let shown = true
      for (let up = holder; up && up !== el; up = up.parentElement) {
        const look = win.getComputedStyle(up)
        if (isHidden(look)) shown = false
        else if (/^inline-/.test(look.display)) boxed = true
      }
      if (!shown) continue
      if (!boxed) return false
      boxes += 1
    }
    return boxes > 0
  }

  // The words of a piece of running text with the formatting of each run,
  // as utils/richText.js keeps them. A piece that is not text (a formula, a
  // small picture, a box set in the line) is a picture in the line.
  const runsOf = (el, cs, node) => {
    const runs = []
    const asWritten = keepsSpaces(cs)
    const lineBaselines = new Map()
    const lineBaseline = (child, rect) => {
      const lineKey = Math.round(rect.top / 4)
      if (!lineBaselines.has(lineKey)) lineBaselines.set(lineKey, baselineAt(child))
      return lineBaselines.get(lineKey)
    }
    const same = (a, b) => ['b', 'i', 'u', 'c', 'bg', 'f', 'z', 'v', 'href'].every((key) => a[key] === b[key])
    const push = (run) => {
      const last = runs[runs.length - 1]
      if (last && last.t !== undefined && run.t !== undefined && same(last, run)) last.t += run.t
      else runs.push(run)
    }
    const visit = (parent, marks) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === 3) {
          const words = asWritten ? child.textContent : child.textContent.replace(/\s+/g, ' ')
          if (words) push({ ...marks, t: words })
          continue
        }
        if (child.nodeType !== 1) continue
        const name = child.tagName.toUpperCase()
        if (name === 'BR') { push({ ...marks, t: '\n' }); continue }
        if (SKIP_TAGS.has(name)) continue
        const inner = win.getComputedStyle(child)
        if (isHidden(inner)) continue
        const link = marks.href !== undefined ? { href: marks.href } : {}
        if (name === 'IMG') {
          const rect = child.getBoundingClientRect()
          runs.push({ ...link, img: child.currentSrc || child.getAttribute('src') || '', w: rect.width, h: rect.height, va: lineBaseline(child, rect) - rect.bottom, alt: child.getAttribute('alt') || '' })
          continue
        }
        if (name === 'SVG' || child.matches(MATH) || /^inline-/.test(inner.display)) {
          if (!inkBox(child)) continue
          const room = child.getBoundingClientRect()
          const baseY = lineBaseline(child, room)
          const run = { ...link, img: '', w: 0, h: 0, va: 0, alt: (child.getAttribute('aria-label') || '').slice(0, 300) }
          runs.push(run)
          jobs.push({
            el: child,
            node,
            owner: el,
            done: (made) => {
              run.img = made.src
              run.w = made.box.width
              run.h = made.box.height
              run.va = baseY - (made.box.top + made.box.height)
              // The room the piece took in its line, which is not the size of
              // its ink: a formula's glyphs reach past it. The picture is set
              // back so it takes that room, its ink where it was.
              run.ml = Math.round((made.box.left - room.left) * 100) / 100
              run.mr = Math.round((room.right - (made.box.left + made.box.width)) * 100) / 100
            },
          })
          continue
        }
        const next = { ...marks }
        if (inner.fontWeight !== cs.fontWeight) next.b = inner.fontWeight
        if (inner.fontStyle !== cs.fontStyle) next.i = inner.fontStyle === 'italic' || inner.fontStyle === 'oblique' ? 'italic' : 'normal'
        if (inner.textDecorationLine !== 'none' && inner.textDecorationLine !== cs.textDecorationLine) next.u = inner.textDecorationLine
        else if (inner.backgroundImage && inner.backgroundImage !== 'none') next.u = 'underline'
        if (inner.color !== cs.color) next.c = inner.color
        if (inner.backgroundColor !== 'rgba(0, 0, 0, 0)') next.bg = inner.backgroundColor
        if (inner.fontFamily !== cs.fontFamily) next.f = inner.fontFamily.replace(/"/g, "'")
        if (inner.fontSize !== cs.fontSize) next.z = `${Math.round(parseFloat(inner.fontSize) * 100) / 100}px`
        if (inner.verticalAlign === 'super' || inner.verticalAlign === 'sub') next.v = inner.verticalAlign
        if (name === 'A' && child.getAttribute('href')) next.href = child.getAttribute('href')
        visit(child, next)
      }
    }
    visit(el, {})
    // Space as a browser collapses it: none at the ends, one between words.
    for (let index = 0; !asWritten && index < runs.length; index += 1) {
      const run = runs[index]
      if (run.t === undefined) continue
      const before = runs[index - 1]
      if (index === 0 || (before && before.t !== undefined && /[ \n]$/.test(before.t))) run.t = run.t.replace(/^ +/, '')
      if (index === runs.length - 1) run.t = run.t.replace(/ +$/, '')
    }
    return runs.filter((run) => run.t === undefined || run.t !== '')
  }

  const svgImage = (el, cs) => {
    const copy = standaloneCopy(el, false)
    copy.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns', SVG_NS)
    // `currentColor` has nothing to refer to once the drawing is a picture.
    copy.style.color = cs.color
    const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(copy))
    let binary = ''
    bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
    return `data:image/svg+xml;base64,${btoa(binary)}`
  }

  // The <details> the page has closed as it opens (reveal opens them to read).
  const closedAtLoad = new WeakSet()
  // Where the first word of an element starts on the line.
  const wordsStartX = (el) => {
    const walker = doc.createTreeWalker(el, 4)
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const at = text.data.search(/\S/)
      if (at < 0) continue
      const range = doc.createRange()
      range.setStart(text, at)
      range.setEnd(text, at + 1)
      const box = range.getClientRects()[0]
      if (box) return box.left + win.scrollX
    }
    return null
  }
  // A list item's marker (bullet, number or CSS counter) when the item holds
  // rich formatting or children and so cannot be part of a plain `list` block.
  // A <summary>'s disclosure triangle too: it sits inside the box, before the
  // words (`inside` is how far it pushes them).
  const itemMarkerOf = (el, node, cs, firstY) => {
    if (el.tagName === 'SUMMARY') {
      if (cs.display !== 'list-item' || !/^disclosure-/.test(cs.listStyleType)) return null
      const left = node.rect.x + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.paddingLeft) || 0)
      const start = wordsStartX(el)
      if (start === null || start - left < 4) return null
      const fs = parseFloat(cs.fontSize) || 16
      const lh = Math.min(node.rect.h || 24, parseFloat(cs.lineHeight) || fs * 1.4)
      const details = el.parentElement?.tagName === 'DETAILS' ? el.parentElement : null
      return {
        tag: 'span',
        kind: 'text',
        text: details && !closedAtLoad.has(details) && details.open ? '▼' : '▶',
        rect: { x: left, y: firstY, w: start - left, h: lh },
        s: { ...node.s, backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', boxShadow: 'none', paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px', fontSize: `${Math.round(fs * 0.7 * 100) / 100}px`, textAlign: 'left' },
        inside: start - left,
      }
    }
    if (el.tagName !== 'LI') return null
    const cleanStyle = (base) => ({
      ...base,
      backgroundColor: 'rgba(0, 0, 0, 0)',
      backgroundImage: 'none',
      boxShadow: 'none',
      borderTopWidth: '0px',
      borderRightWidth: '0px',
      borderBottomWidth: '0px',
      borderLeftWidth: '0px',
      paddingTop: '0px',
      paddingRight: '0px',
      paddingBottom: '0px',
      paddingLeft: '0px',
    })
    const parent = el.parentElement
    const items = parent ? [...parent.children].filter((c) => c.tagName === 'LI') : []
    const index = Math.max(0, items.indexOf(el))
    const fs = parseFloat(cs.fontSize) || 16
    const lh = Math.min(node.rect.h || 24, parseFloat(cs.lineHeight) || fs * 1.4)
    const isJsdom = /\bjsdom\b/i.test(win.navigator?.userAgent || '')
    const beforeCs = isJsdom ? null : win.getComputedStyle(el, '::before')
    const rawContent = (beforeCs?.content || '').trim()
    if (rawContent && rawContent !== 'none' && rawContent !== 'normal' && !isHidden(beforeCs)) {
      let label = ''
      if (/^counter\(/i.test(rawContent)) label = String(index + 1)
      else if ((rawContent.startsWith('"') && rawContent.endsWith('"')) || (rawContent.startsWith("'") && rawContent.endsWith("'"))) {
        label = rawContent.slice(1, -1).trim()
      }
      if (label) {
        const bw = Math.max(12, parseFloat(beforeCs.width) || fs * 1.7)
        const left = node.rect.x + (parseFloat(beforeCs.left) || 0)
        return {
          tag: 'span',
          kind: 'text',
          text: label,
          rect: { x: Math.max(0, left), y: firstY, w: bw, h: lh },
          s: cleanStyle(readStyles(beforeCs)),
        }
      }
    }
    if (cs.display === 'list-item' && cs.listStyleType && cs.listStyleType !== 'none') {
      const startAttr = parent?.tagName === 'OL' ? parseInt(parent.getAttribute('start') || '1', 10) : 1
      const start = Number.isFinite(startAttr) ? startAttr : 1
      const label = parent?.tagName === 'OL'
        ? `${index + start}.`
        : cs.listStyleType === 'circle' ? '◦' : cs.listStyleType === 'square' ? '▪' : '•'
      const mw = Math.max(12, Math.ceil(fs * 1.35))
      const markerCs = isJsdom ? null : win.getComputedStyle(el, '::marker')
      const color = markerCs?.color || cs.color
      return {
        tag: 'span',
        kind: 'text',
        text: label,
        rect: { x: Math.max(0, node.rect.x - mw - Math.round(fs * 0.25)), y: firstY, w: mw, h: lh },
        s: { ...cleanStyle(node.s), color, textAlign: 'right' },
      }
    }
    return null
  }

  // The marker stands in the first line, which starts higher than the words
  // in it do: by half of what the line's height leaves over them.
  const aboveWords = (el, measured, cs) => {
    if (!measured.ink && !measured.kids?.[0]?.ink) return 0
    const range = doc.createRange()
    range.selectNodeContents(el)
    const words = [...(range.getClientRects?.() || [])].find((rect) => rect.width >= 1 && rect.height >= 1)
    const line = parseFloat(cs.lineHeight)
    return words && line > words.height ? (line - words.height) / 2 : 0
  }
  const withItemMarker = (el, node, cs, measured) => {
    if (!measured || (el.tagName !== 'LI' && el.tagName !== 'SUMMARY')) return measured
    const firstY = measured.ink?.y ?? measured.kids?.[0]?.ink?.y ?? measured.kids?.[0]?.rect?.y ?? node.rect.y
    const marker = itemMarkerOf(el, node, cs, firstY - aboveWords(el, measured, cs))
    if (!marker) return measured
    const inside = marker.inside || 0
    delete marker.inside
    if (measured.kind === 'text') {
      const inner = { ...measured }
      delete inner.id
      delete inner.keys
      delete inner.room
      delete inner.actions
      // The words start after a marker drawn inside the box.
      if (inside) inner.s = { ...inner.s, paddingLeft: `${(parseFloat(inner.s.paddingLeft) || 0) + inside}px` }
      return {
        ...node,
        s: {
          ...node.s,
          backgroundColor: 'rgba(0, 0, 0, 0)',
          backgroundImage: 'none',
          boxShadow: 'none',
        },
        kids: [marker, inner],
      }
    }
    if (Array.isArray(measured.kids)) {
      return { ...measured, kids: [marker, ...measured.kids] }
    }
    return measured
  }

  const TEXT_CONTAINER_TAGS = new Set([
    'P', 'LI', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'FIGCAPTION', 'SUMMARY', 'LABEL', 'CAPTION', 'DT', 'DD', 'BLOCKQUOTE',
  ])

  let holdsChapter = () => false

  // The boxes the page draws with ::before and ::after: the square before a
  // list item, the bar under a title. The browser tells no box for them, but
  // one that is placed (absolute) says where it stands and how large it is.
  // Words in them are not read here (itemMarkerOf reads a list item's).
  const boxesBeside = (el) => {
    const out = {}
    if (/\bjsdom\b/i.test(win.navigator?.userAgent || '')) return out
    for (const side of ['before', 'after']) {
      const cs = win.getComputedStyle(el, `::${side}`)
      if (!/^(""|'')$/.test((cs.content || '').trim()) || cs.position !== 'absolute' || isHidden(cs)) continue
      // Not seen yet (a hover effect), or a look a plain box has not.
      if (parseFloat(cs.opacity) < 0.05) continue
      if ([cs.transform, cs.filter, cs.clipPath, cs.maskImage || cs.webkitMaskImage].some((value) => value && value !== 'none')) continue
      const px = (name) => parseFloat(cs[name])
      const outer = (start, end) => (cs.boxSizing === 'border-box' ? 0
        : ['padding', 'border'].reduce((sum, name) => sum + [start, end].reduce((more, edge) => more + (px(`${name}${edge}${name === 'border' ? 'Width' : ''}`) || 0), 0), 0))
      const w = px('width') + outer('Left', 'Right')
      const h = px('height') + outer('Top', 'Bottom')
      if (!(w >= 1 && h >= 1) || !Number.isFinite(px('left')) || !Number.isFinite(px('top'))) continue
      let holder = el
      while (holder !== doc.documentElement && win.getComputedStyle(holder).position === 'static' && win.getComputedStyle(holder).transform === 'none') holder = holder.parentElement
      const around = boxOf(holder.getBoundingClientRect())
      const edges = win.getComputedStyle(holder)
      out[side] = {
        tag: `::${side}`,
        rect: {
          x: around.x + (parseFloat(edges.borderLeftWidth) || 0) + px('left') + (px('marginLeft') || 0),
          y: around.y + (parseFloat(edges.borderTopWidth) || 0) + px('top') + (px('marginTop') || 0),
          w,
          h,
        },
        s: readStyles(cs),
        kids: [],
      }
    }
    return out
  }
  const NO_LOOK = {
    backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', boxShadow: 'none', opacity: '1',
    borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px',
  }
  // Each node as it is handed back, with the element it was read from.
  const measureNode = (el) => {
    const measured = measureElement(el)
    if (!measured) return measured
    const { before, after } = KEPT_TAGS.has(el.tagName.toUpperCase()) ? {} : boxesBeside(el)
    let node = measured
    if (before || after) {
      const boxes = (inner) => [before, ...inner, after].filter(Boolean)
      if (measured.kids) node = { ...measured, kids: boxes(measured.kids) }
      else if (measured.kind === 'text') {
        // The element keeps its look and gets the boxes; its words lie in it.
        const words = { ...measured, tag: measured.tag, s: { ...measured.s, ...NO_LOOK } }
        for (const name of ['id', 'keys', 'room', 'lead', 'actions']) delete words[name]
        node = { ...measured, tag: 'div', kids: boxes([words]) }
        for (const name of ['kind', 'text', 'ink', 'runs']) delete node[name]
      }
    }
    seen.push([node, el])
    return node
  }
  const measureElement = (el) => {
    const tag = el.tagName.toUpperCase()
    if (SKIP_TAGS.has(tag)) return null
    const cs = win.getComputedStyle(el)
    if (isHidden(cs)) {
      unshown.push(el)
      // A part with words in it that the page is not showing now: another
      // chapter, a closed menu, an answer behind a button.
      if (!holdsChapter(el) && (el.textContent || '').trim().length >= 40) stats.hidden += 1
      return null
    }
    const rect = boxOf(el.getBoundingClientRect())
    if (tag !== 'BODY' && tag !== 'HTML') {
      if (rect.x + rect.w <= 0 || rect.y + rect.h <= 0) return null
      if ((cs.position === 'absolute' || cs.position === 'fixed') && (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clip === 'rect(1px, 1px, 1px, 1px)' || /^inset\(50%/i.test(cs.clipPath || ''))) return null
    }
    const node = { tag: tag.toLowerCase(), rect, s: readStyles(cs) }
    if (el.hasAttribute(STICKY_ATTR)) node.s.position = 'sticky'
    if (tag === 'A') node.href = el.getAttribute('href') || ''
    if (el.id) node.id = el.id
    // What the page shows and hides on a click (see explore).
    const keys = el.getAttribute(KEY_ATTR)
    if (keys) node.keys = keys.split(' ')
    const room = el.getAttribute(ROOM_ATTR)
    if (room !== null && Number.isFinite(Number(room))) {
      node.room = Number(room)
      node.lead = Number(el.getAttribute(LEAD_ATTR)) || 0
    }
    const actions = el.getAttribute(DO_ATTR)
    if (actions) { try { node.actions = JSON.parse(actions) } catch { /* none */ } }
    // Which of the page's languages it turns on (see learnSwitches).
    if (el.hasAttribute(SWITCH_ATTR)) node.switchTo = Number(el.getAttribute(SWITCH_ATTR))

    if (tag === 'IMG') {
      return { ...node, kind: 'image', src: el.currentSrc || el.getAttribute('src') || '', alt: el.getAttribute('alt') || '' }
    }
    if (tag === 'PICTURE') {
      const img = el.querySelector('img')
      return img ? measureNode(img) : null
    }
    if (tag === 'SVG') return { ...node, kind: 'image', src: svgImage(el, cs), alt: el.getAttribute('aria-label') || '' }
    if (tag === 'HR') return { ...node, kind: 'line' }
    if (tag === 'CANVAS') {
      // A chart a script drew: copied as it is, it would be an empty frame.
      // What it shows now is the picture.
      let src = ''
      try { src = el.toDataURL('image/png') } catch { /* drawn from elsewhere: kept below */ }
      if (src.length > 200) return { ...node, kind: 'image', src, alt: el.getAttribute('aria-label') || '', s: { ...node.s, objectFit: 'fill' } }
    }
    // A field the canvas has a block of its own for.
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      const type = tag === 'TEXTAREA' ? 'textarea' : tag === 'SELECT' ? 'select' : (el.getAttribute('type') || 'text').toLowerCase()
      // A tick box, a round choice or a slider is carried as a picture of
      // itself as the browser draws it: the canvas has no block for them.
      if (DRAWN_FIELDS.has(type)) {
        const drawn = { ...node, kind: 'image', src: '', alt: el.getAttribute('aria-label') || '', s: { ...node.s, objectFit: 'fill' } }
        jobs.push({ el, node: drawn, owner: el, done: (made) => { drawn.src = made.src; drawn.rect = { x: made.box.left + win.scrollX, y: made.box.top + win.scrollY, w: made.box.width, h: made.box.height } } })
        return drawn
      }
      if (FIELD_TYPES.has(type)) {
        const options = tag === 'SELECT' ? [...el.options] : []
        return {
          ...node,
          kind: 'field',
          field: {
            type,
            placeholder: el.getAttribute('placeholder') || '',
            options: options.filter((option) => !option.disabled).map((option) => option.textContent.trim()).filter(Boolean),
            prompt: (options.find((option) => option.disabled && !option.value) || {}).textContent?.trim() || '',
          },
        }
      }
    }
    if (el.matches(MATH)) {
      if (!inkBox(el)) return null
      const drawn = { ...node, kind: 'image', src: '', alt: (el.getAttribute('aria-label') || '').slice(0, 300), s: { ...node.s, objectFit: 'fill' } }
      jobs.push({ el, node: drawn, owner: el, done: (made) => { drawn.src = made.src; drawn.rect = { x: made.box.left + win.scrollX, y: made.box.top + win.scrollY, w: made.box.width, h: made.box.height } } })
      return drawn
    }
    if (KEPT_TAGS.has(tag)) return { ...node, kind: 'html', code: standaloneHtml(el, !FLOWING.has(tag)) }

    const elements = [...el.children].filter((child) => !SKIP_TAGS.has(child.tagName.toUpperCase()))
    const inside = [...el.querySelectorAll('*')]
    const words = wordsOf(el, cs)

    if ((tag === 'UL' || tag === 'OL') && cs.listStyleType !== 'none' && elements.length
      && elements.every((item) => item.tagName === 'LI' && !item.querySelector('*'))) {
      return {
        ...node,
        kind: 'list',
        ordered: tag === 'OL',
        items: elements.map(wordsOf),
        s: { ...node.s, ...readStyles(win.getComputedStyle(elements[0])), backgroundColor: node.s.backgroundColor },
      }
    }

    if (words && !ownText(el) && elements.length === 1 && inside.every((child) => INLINE_TAGS.has(child.tagName.toUpperCase()) && inlineLevel(child) && !child.matches(MATH))) {
      // One run of formatting around all of the words (<h1><span>…</span></h1>,
      // <p><a>…</a></p>): the words take its look, the box stays this element's.
      let inner = elements[0]
      let href = node.href
      for (;;) {
        if (inner.tagName === 'A') href = href || inner.getAttribute('href') || ''
        if (ownText(inner) || inner.children.length !== 1) break
        inner = inner.children[0]
      }
      if (!inner.children.length) {
        const look = readStyles(win.getComputedStyle(inner))
        const text = {}
        for (const key of TEXT_STYLES) text[key] = look[key]
        return withItemMarker(el, node, cs, { ...node, kind: 'text', text: words, ink: inkOf(el), ...(href !== undefined ? { href } : {}), s: { ...node.s, ...text } })
      }
    }

    // Running text: words of its own, and nothing beside them but pieces that
    // sit in the line. One text block when its formatting is plain; kept as
    // runs when a sentence mixes inline weights, colours, links or formulas.
    const canMergeInlineRuns = ownText(el) || (
      TEXT_CONTAINER_TAGS.has(tag)
      && elements.length >= 1
      && hasOutsideMathText(el)
      && !onlyBoxedWords(el)
      && !inside.some((c) => c.hasAttribute(KEY_ATTR) || c.hasAttribute(DO_ATTR) || /^(BUTTON|INPUT|SELECT|TEXTAREA|TABLE|UL|OL)$/.test(c.tagName.toUpperCase()))
    )
    // What a sentence holds and does not show (the same word in another
    // language) is no reason to cut the sentence up.
    const inLine = (child) => inlineLevel(child) || (ownText(el) && isHidden(win.getComputedStyle(child)))
    if (words && canMergeInlineRuns && elements.every(inLine)) {
      const simple = ownText(el) && inside.every((child) => INLINE_TAGS.has(child.tagName.toUpperCase()) && !child.matches(MATH))
      const rich = !simple || inside.some((child) => {
        if (!(child.textContent || '').trim()) return false
        if (child.tagName === 'A' && child.getAttribute('href')) return true
        const inner = win.getComputedStyle(child)
        return inner.fontWeight !== cs.fontWeight || inner.fontStyle !== cs.fontStyle
          || inner.color !== cs.color || inner.textDecorationLine !== cs.textDecorationLine
          || inner.fontFamily !== cs.fontFamily || inner.backgroundColor !== 'rgba(0, 0, 0, 0)'
          || (inner.backgroundImage && inner.backgroundImage !== 'none')
      })
      if (!rich) return withItemMarker(el, node, cs, { ...node, kind: 'text', text: words, ink: inkOf(el) })
      const written = { ...node, kind: 'text', ink: inkOf(el) }
      written.runs = runsOf(el, cs, written)
      written.text = written.runs.map((run) => (run.t === undefined ? '' : run.t)).join('')
      return withItemMarker(el, node, cs, written)
    }

    const kids = []
    for (const child of el.childNodes) {
      if (child.nodeType === 1) {
        const measured = measureNode(child)
        if (measured) kids.push(measured)
      } else if (child.nodeType === 3 && child.textContent.trim()) {
        // Words that sit beside elements, with no element of their own.
        const range = doc.createRange()
        range.selectNodeContents(child)
        const box = boxOf(range.getBoundingClientRect())
        if (box.w >= 1 && box.h >= 1) {
          const words = {
            tag: '#text',
            kind: 'text',
            text: child.textContent.trim().replace(/\s+/g, ' '),
            rect: box,
            s: { ...node.s, backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', boxShadow: 'none', borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px', paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' },
          }
          seen.push([words, child])
          kids.push(words)
        }
      }
    }
    // A heading's words in an element of their own, with nothing shown beside
    // them (the same words in another language, hidden), are the heading still.
    if (/^H[1-6]$/.test(tag) && kids.length === 1 && kids[0].kind === 'text') kids[0].tag = node.tag
    return withItemMarker(el, node, cs, { ...node, kids })
  }

  // A frame read from outside has no scripts of its own, and a timer set on
  // its window would never fire: the clock is the reader's own window.
  // Nor is a wait of the reader's the page's work (watchWork).
  const work = token ? win.__pwbWork : null
  const settle = (ms) => (work ? work.wait(ms) : new Promise((resolve) => window.setTimeout(resolve, ms)))
  // Does something on the page and waits for what that sets going, `most` ms at the
  // longest, and 25 once `there` says that what it is done for has happened. Where
  // the page's work is not counted, it is given the time either way.
  const andWait = async (run, most, there = () => false) => {
    const of = work?.begin()
    await run()
    if (work) {
      await work.turn()
      work.end(of)
    } else await settle(25)
    for (let waited = work ? 0 : 25, since = 0; (!work || work.busy(of)) && waited < most; waited += 10) {
      if (there()) since += 10
      if (since > 25 || (!work && since)) return
      await settle(10)
    }
  }
  const send = (data) => {
    if (token) {
      try { win.parent.postMessage({ type: 'pwb-page-measured', token, data }, '*') } catch { /* no one to tell */ }
    }
    return data
  }
  const read = async () => {
    try {
      // Entrance effects are read as they stand once they have played.
      const still = doc.createElement('style')
      const probing = `:where([${entranceProbe}],[${entranceProbe}] *)`
      still.textContent = `:not(${probing}):not(:where([${playing}],[${playing}] *)),*::before,*::after{animation:none!important}${probing}{display:none!important}html,*,*::before,*::after{transition:none!important;scroll-behavior:auto!important}`
      doc.head?.appendChild(still)
      await Promise.race([doc.fonts?.ready || Promise.resolve(), settle(4000)])
      await Promise.race([
        Promise.all([...doc.images].map((img) => (img.complete ? null : new Promise((ok) => { img.onload = ok; img.onerror = ok })))),
        settle(2500),
      ])
      // What the page's own scripts do when it opens (draw formulas, show the
      // first chapter) has had its turn by now.
      await settle(400)
      // A page that shows its parts one at a time (chapters, tabs) links to
      // the ones it is hiding. Each hidden part a link really shows is a
      // state the page can be put in and read again; one a link only points
      // at (an answer behind a button) is not. They are found before the
      // page is read, so that reading it leaves them hidden (see reveal).
      openTargets = linkTargets().filter((target) => !hiddenRoot(target))
      if (token) {
        const found = new Map()
        for (const link of doc.querySelectorAll('a[href^="#"]')) {
          let id = ''
          try { id = decodeURIComponent(link.getAttribute('href').slice(1)) } catch { /* not an id */ }
          const target = id ? doc.getElementById(id) : null
          const part = target ? hiddenRoot(target) : null
          if (!part) continue
          const known = found.get(part)
          if (!known || (target === part && !known.exact)) found.set(part, { part, link, exact: target === part })
        }
        for (const candidate of [...found.values()].slice(0, 100)) {
          if (await linkShows(candidate)) states.push(candidate)
        }
      }
      const first = await snapshot()
      if (first && token) {
        if (!states.length) await learnSwitches(first)
        first.states = states.map(({ part, link, button }) => ({
          label: ((button || part.getAttribute('data-title') || part.querySelector('h1, h2, h3'))?.textContent || link?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
        }))
        win.addEventListener('message', (event) => {
          if (event.source !== win.parent) return
          if (event.data?.type !== 'pwb-page-show' || event.data.token !== token) return
          show(event.data.index)
        })
      }
      return send(first)
    } catch {
      return send(null)
    }
  }

  // The lines a reader sees, as one text.
  const linesNow = () => (doc.body.innerText || '').split('\n').map((line) => line.trim()).filter((line) => line.length > 1)
  const wordsNow = () => linesNow().join('\n')
  // Whether the page reads otherwise than `home` did, from top to bottom.
  const readsOtherwise = (home, now = linesNow()) => {
    const had = new Set(home)
    return now.length >= 6 && now.filter((line) => !had.has(line)).length / now.length >= 0.6
  }

  // A page in two languages: a button changes its words from top to bottom,
  // by its script or by a mark on <html> that its CSS reads. Nothing is shown
  // or hidden that a block could carry (a button's label in the one language
  // is wider than in the other), so each language is the page once more, read
  // like a chapter and shown one at a time, and the buttons turn them on.
  //
  // Only where the page can do it by its own buttons both ways, the same each
  // time: the words of a page that shuffles its questions never come back.
  async function learnSwitches(first) {
    const home = wordsNow()
    const press = async (button) => { button.click(); await settle(60); return wordsNow() }
    const label = (button) => (button.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80)
    const nodes = new Map(seen.map(([node, el]) => [el, node]))
    const marks = (button, index) => {
      button.setAttribute(SWITCH_ATTR, String(index))
      if (nodes.has(button)) nodes.get(button).switchTo = index
    }
    for (const candidate of [...wordSwitches].slice(0, 4)) {
      if (!candidate.isConnected || candidate.hasAttribute(SWITCH_ATTR)) continue
      // It, and the buttons it stands among.
      let box = candidate.parentElement
      while (box && box !== doc.body && box.querySelectorAll('button, [role="button"]').length < 2) box = box.parentElement
      const among = box ? [...box.querySelectorAll('button, [role="button"]')] : []
      const group = among.length > 1 && among.length <= 8 ? among : [candidate]
      // Each is pressed twice, so whatever else one of them turns on (the dark
      // palette) is turned off again.
      const once = new Map()
      for (const button of group) once.set(button, await press(button))
      const twice = new Map()
      for (const button of group) twice.set(button, await press(button))
      const steady = group.filter((button) => once.get(button) === twice.get(button))
      const back = steady.find((button) => once.get(button) === home)
      // Not a button that changes a line or two (a badge): the page again for that
      // would be every block of it once more.
      const ways = steady.filter((button, index) => readsOtherwise(home.split('\n'), once.get(button).split('\n'))
        && steady.findIndex((other) => once.get(other) === once.get(button)) === index)
      if (back && ways.length) {
        if (await press(back) !== home) return
        marks(back, 0)
        ways.slice(0, 5).forEach((button, index) => {
          marks(button, index + 1)
          states.push({ button, words: once.get(button) })
        })
        first.homeLabel = label(back)
        return
      }
      // One button for both: pressed, it changes the words; again, it is home.
      // Away from home it is named for home.
      let there = await press(candidate)
      if (there === home) there = await press(candidate)
      if (there === home) continue
      const name = label(candidate)
      if (await press(candidate) !== home) return
      marks(candidate, 1)
      states.push({ button: candidate, words: there, both: true })
      first.homeLabel = name || doc.documentElement.lang || '1'
      return
    }
  }

  // Whether an element is, or holds, a part of the page a link leads to (a
  // chapter), or sits inside one that is currently hidden: those are read one
  // by one, never opened to be read nor learnt as what a button shows.
  function chapterCheck() {
    const parts = new Set(states.map(({ part }) => part).filter(Boolean))
    // The chapter the page opened on, now that another one is shown.
    for (const target of openTargets) {
      const root = hiddenRoot(target)
      if (root) parts.add(root)
    }
    const ancestors = new Set()
    const hiddenSet = new Set()
    for (const part of parts) {
      if (hiddenRoot(part)) hiddenSet.add(part)
      for (let p = part.parentElement; p; p = p.parentElement) ancestors.add(p)
    }
    return (el) => {
      if (parts.has(el) || ancestors.has(el)) return true
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (hiddenSet.has(p)) return true
      }
      return false
    }
  }

  // What the page's "#id" links lead to.
  function linkTargets() {
    const out = []
    for (const link of doc.querySelectorAll('a[href^="#"]')) {
      let id = ''
      try { id = decodeURIComponent(link.getAttribute('href').slice(1)) } catch { /* not an id */ }
      const target = id ? doc.getElementById(id) : null
      if (target) out.push(target)
    }
    return out
  }

  // Whether following a link shows the part it leads to, as a chapter's
  // link does. The page is put back as it was afterwards: its address, and
  // what the link changed on it.
  async function linkShows({ part, link }) {
    const log = []
    const watch = new MutationObserver((list) => { log.push(...list) })
    watch.observe(doc.documentElement, WATCH_ALL)
    const home = win.location.href
    const go = (href) => {
      const before = win.location.href
      win.history.replaceState(null, '', href)
      win.dispatchEvent(new win.HashChangeEvent('hashchange', { oldURL: before, newURL: win.location.href }))
      win.dispatchEvent(new win.PopStateEvent('popstate', { state: null }))
    }
    let shows = false
    try {
      const there = () => !hiddenRoot(part)
      await andWait(() => link.click(), 120, there)
      if (!there()) await andWait(() => go(link.getAttribute('href')), 150, there)
      shows = there()
      await andWait(() => go(home), 25)
    } catch { /* not shown */ }
    log.push(...watch.takeRecords())
    watch.disconnect()
    undo(log)
    return shows
  }

  // The outermost thing that keeps `el` from being shown, or null.
  function hiddenRoot(el) {
    let root = null
    for (let node = el; node && node !== doc.documentElement; node = node.parentElement) {
      if (isHidden(win.getComputedStyle(node))) root = node
    }
    return root
  }

  // What the page keeps hidden until a button shows it (the steps of a
  // solution, the back of a card, a closed <details>) is read shown: the
  // canvas has no button to show it with, and it would be lost. Not a part a
  // link leads to, which is read as a state of its own, nor a box with
  // nothing in it (search results yet to come), nor one that would lie over
  // the screen.
  function reveal() {
    const holdsState = chapterCheck()
    for (const [el, look] of revealedLooks) {
      if (holdsState(el)) continue
      if (typeof look.className === 'string' && (el.getAttribute('class') || '') !== look.className) {
        el.setAttribute('class', look.className)
      }
      if (look.text && el.children.length === 0 && !(el.textContent || '').trim()) {
        el.textContent = look.text
      }
    }
    const closed = [...doc.body.querySelectorAll('details:not([open])')].filter((el) => !holdsState(el))
    // Of those that share a name the browser keeps one open: opened by turns,
    // all but the last would be read closed.
    for (const el of doc.body.querySelectorAll('details[name]')) if (!holdsState(el)) el.removeAttribute('name')
    for (const el of closed) {
      closedAtLoad.add(el)
      el.open = true
    }
    for (const el of doc.body.querySelectorAll('[hidden]')) {
      if (holdsState(el)) continue
      if (!(el.textContent || '').trim() && !el.querySelector('img, svg, canvas')) continue
      el.hidden = false
      const cs = win.getComputedStyle(el)
      if (cs.position === 'fixed' || isHidden(cs)) el.hidden = true
    }
    // What a click shows, hidden by the page's rules rather than [hidden].
    for (const el of doc.body.querySelectorAll(`[${KEY_ATTR}]`)) {
      if (holdsState(el) || ownShown(el) || win.getComputedStyle(el).position === 'fixed') continue
      el.hidden = false
      if (!ownShown(el)) el.style.setProperty('display', 'block', 'important')
    }
    for (const step of doc.body.querySelectorAll('.step')) {
      if (!holdsState(step) && !step.hidden && !step.classList.contains('on')) step.classList.add('on')
    }
    for (const q of doc.body.querySelectorAll('.q')) {
      if (holdsState(q)) continue
      try { if (q._s?.viz?.go) q._s.viz.go(q._s.n, false) } catch { /* ignore */ }
    }
    for (const btn of doc.body.querySelectorAll(`button[disabled][${DO_ATTR}]`)) {
      if (!holdsState(btn)) btn.disabled = false
    }
    if (states.length > 0 || openTargets.length > 0) {
      for (const link of doc.body.querySelectorAll('aside a[href^="#"], nav a[href^="#"], header a[href^="#"], [role="navigation"] a[href^="#"]')) {
        for (const cls of ['cur', 'done', 'active', 'current', 'is-active', 'selected']) {
          if (link.classList.contains(cls)) link.classList.remove(cls)
        }
        if (link.hasAttribute('aria-current')) link.removeAttribute('aria-current')
      }
    }
  }

  // What each button of the page shows and hides, learnt by pressing it.
  //
  // The page's own script does it, and the canvas has no script: a press is
  // watched (which elements stopped or started being shown, by their own
  // [hidden], class, style or an <details> opening), pressed again to tell
  // a switch (the second press undoes the first) from a step-by-step button
  // (each press shows one more) or a one-time one, and turned into actions on
  // keys (utils/pageShow.js). Each element a button shows or hides gets a key;
  // the steps a step-by-step button shows together share one. When it is done
  // the page is put back as it opened, and the keys of what was hidden then
  // are returned: they are off when the canvas page opens.
  const WATCHED = ['hidden', 'class', 'style', 'open']
  const setTo = (el, name, value) => {
    if (value === null) el.removeAttribute(name)
    else el.setAttribute(name, value)
  }
  // Puts back what the records say was changed, newest first: attributes
  // and words (a button's label a script rewrote, a step counter). What a
  // script drew into the page stays: a formula it typeset as a step came
  // into view is how that step is shown, and the step is read with it.
  const drawsElements = (record) => [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1)
  const undo = (records) => {
    const inButton = (record) => record.target.closest && record.target.closest('button, summary, [role="button"]')
    // Where a script's drawing is kept, the marks it left there (a
    // typesetter's data-ok) are kept with it: taken back, the next reading
    // made the script typeset its own drawing again, and a formula came
    // out three times over.
    const drawnIn = new Set(records.filter((record) => record.type === 'childList' && drawsElements(record) && !inButton(record)).map((record) => record.target))
    for (let i = records.length - 1; i >= 0; i--) {
      const record = records[i]
      // A button's own words go back whatever they are made of.
      if (record.type === 'childList' && drawsElements(record) && !inButton(record)) continue
      // The rest of the same drawing stays too: KaTeX clears the source in
      // one change and adds the drawing in another; the source put back
      // stood beside the drawing as plain text.
      if (record.type === 'childList' && drawnIn.has(record.target)) continue
      if (record.type === 'attributes' && /^data-/.test(record.attributeName) && drawnIn.has(record.target)) continue
      // A chart a script drew is sized by the style it gave its <canvas>:
      // taken back, the drawing would stand at the size of its pixels. Its
      // width and height wipe it when they are set, to what they are even. Its
      // other attributes ([hidden]) go back as any other's.
      if (record.type === 'attributes' && record.target.tagName === 'CANVAS' && ['style', 'width', 'height'].includes(record.attributeName)) continue
      if (record.type === 'attributes') {
        setTo(record.target, record.attributeName, record.oldValue)
      } else if (record.type === 'characterData') {
        record.target.data = record.oldValue ?? ''
      } else if (record.type === 'childList') {
        record.addedNodes.forEach((node) => { if (node.parentNode === record.target) record.target.removeChild(node) })
        const before = record.nextSibling && record.nextSibling.parentNode === record.target ? record.nextSibling : null
        record.removedNodes.forEach((node) => record.target.insertBefore(node, before))
      }
    }
  }
  const WATCH_ALL = { subtree: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true, childList: true }
  const keyed = new Map()
  const revealedLooks = new Map()
  let keyCount = 0
  const parent = new Map()
  const root = (key) => { let k = key; while (parent.has(k)) k = parent.get(k); return k }
  const merge = (a, b) => { const ra = root(a); const rb = root(b); if (ra !== rb) parent.set(rb, ra) }
  const keyOf = (el) => {
    if (!keyed.has(el)) keyed.set(el, `k${(keyCount += 1).toString(36)}`)
    return root(keyed.get(el))
  }
  const looks = new WeakMap()
  const ownShown = (el) => {
    if (el.hidden) return false
    // Live: it says how the element looks now, whenever it is read.
    if (!looks.has(el)) looks.set(el, win.getComputedStyle(el))
    const cs = looks.get(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') return false
    const box = el.parentElement
    return !(box && box.tagName === 'DETAILS' && !box.open && el.tagName !== 'SUMMARY')
  }
  const lookOf = (el) => {
    if (!revealedLooks.has(el)) revealedLooks.set(el, {})
    return revealedLooks.get(el)
  }
  // What a press has shown, as it reads then. What is inside a part stays as it read
  // when the part was first opened: the count of its steps goes on with them, and a
  // visitor who opens it finds the first.
  const readRevealed = (el, opened) => {
    const look = lookOf(el)
    if (look.opened || el.children.length || !(el.textContent || '').trim()) return
    look.text = el.textContent
    look.opened = opened
  }
  const recordRevealed = (shown, records) => {
    const classed = new Set(records.filter((record) => record.attributeName === 'class').map((record) => record.target))
    for (const part of shown) {
      for (const el of [part, ...part.querySelectorAll('*')]) {
        // The press may have taken a class away, to open the part or inside it.
        if (classed.has(el) || el.hasAttribute('class')) lookOf(el).className = el.getAttribute('class') || ''
        readRevealed(el, true)
      }
    }
    recordWritten(records)
  }
  // What a press has written beside the part it shows (a result): the last counts.
  const recordWritten = (records) => {
    for (const record of records) {
      if (record.type !== 'characterData' && record.type !== 'childList') continue
      const el = record.target.nodeType === 1 ? record.target : record.target.parentElement
      if (el && !el.closest?.('button, summary, [role="button"]')) readRevealed(el, false)
    }
  }

  async function explore() {
    const holdsState = chapterCheck()
    const frames = entranceFrames()
    const samples = new Map()
    const log = []
    // Whether an element is a button to learn at all, and whether it can be
    // pressed as the page stands now. The first does not change by pressing
    // others, and leaves out those of the other chapters, most of a long page's.
    const learnable = (el) => !el.hasAttribute(DO_ATTR) && !el.hasAttribute(SWITCH_ATTR) && !el.closest('a[href]')
      && !holdsState(el) && !el.closest('[data-lab], .timer') && !el.classList?.contains('p-zoom')
    const onScreen = (el) => (el.checkVisibility ? el.checkVisibility({ visibilityProperty: true }) : el.getClientRects().length > 0)
    const pressableNow = (el) => !el.disabled && onScreen(el)
    const pressable = (el) => learnable(el) && pressableNow(el)
    // They are looked for again only when elements were put in or taken out.
    let known = null
    let knownAt = -1
    let drawn = 0
    const note = (records) => {
      if (records.some(drawsElements)) drawn += 1
      log.push(...records)
    }
    const watch = new MutationObserver(note)
    // From <html> down: a button that changes the page's language or its
    // palette does it there, and unless that is put back too the page is read
    // in whatever state the last button pressed left it.
    watch.observe(doc.documentElement, WATCH_ALL)
    const flush = () => { note(watch.takeRecords()) }
    const allButtons = () => {
      flush()
      if (knownAt !== drawn) known = [...doc.body.querySelectorAll('button, summary, [role="button"]')].filter(learnable)
      knownAt = drawn
      return known
    }
    const buttons = () => allButtons().filter(pressableNow)
    // Back to how the page stood when it opened.
    const backTo = (mark) => {
      flush()
      undo(log.slice(mark))
      for (const q of doc.body.querySelectorAll('.q')) {
        if (holdsState(q) || !q._s || typeof q._s.i !== 'number') continue
        const work = q.querySelector('.q-work')
        q._s.i = work && work.hidden ? 0 : [...q.querySelectorAll('.step')].filter((s) => !s.hidden).length
      }
      flush()
      log.length = mark
    }
    // What a press has changed, with how each stood before, where the page waits for
    // the end of an animation on it, around it or inside it.
    const animatedBy = (mark) => {
      const changed = new Map()
      if (!work) return changed
      const heard = new Map()
      const isHeard = (el) => {
        if (!heard.has(el)) heard.set(el, typeof el.getAnimations === 'function' && (work.listensForEnd(el) || work.listensInside(el)))
        return heard.get(el)
      }
      for (const { type, target, attributeName, oldValue } of log.slice(mark)) {
        if (type !== 'attributes' || !WATCHED.includes(attributeName)) continue
        if (target.getAttribute(attributeName) === oldValue || !isHeard(target)) continue
        if (!changed.has(target)) changed.set(target, new Map())
        const old = changed.get(target)
        if (!old.has(attributeName)) old.set(attributeName, oldValue)
      }
      return changed
    }
    // Lets the animations run that the changes have started, and gives them. One that
    // was there without the changes (a message that goes away once the page has opened)
    // is not theirs: the browser goes on with the same one as they are made again.
    const playStarted = (changed) => {
      if (!changed.size) return []
      const there = () => [...new Set([...changed.keys()].flatMap((el) => el.getAnimations({ subtree: true })))].filter((a) => a.animationName)
      for (const el of changed.keys()) el.setAttribute(playing, '')
      flush()
      const end = log.length
      const now = [...changed].flatMap(([el, old]) => [...old.keys()].map((name) => [el, name, el.getAttribute(name)]))
      for (const [el, old] of changed) old.forEach((value, name) => setTo(el, name, value))
      const before = new Set(there())
      now.forEach((change) => setTo(...change))
      const after = there()
      for (const a of after) if (before.has(a)) a.cancel()
      flush()
      log.length = end
      return after.filter((a) => !before.has(a))
    }
    // `again`: a button that was learnt already, pressed to see what it closes. How
    // what it shows looks and comes in is known.
    const press = async (button, again = false) => {
      // What one before set going by a way that is not counted (watchWork) and has
      // come since is not this one's.
      await work?.turn()
      flush()
      const mark = log.length
      const of = work?.begin()
      button.click()
      flush()
      let seen = { shown: [], hidden: [] }
      let looked = mark
      if (!again && frames?.size && log.length > mark) {
        seen = flips(mark, button)
        looked = log.length
      }
      // What it did at once, and in the promises after.
      await (work ? work.turn() : settle(0))
      work?.end(of)
      const look = () => {
        flush()
        if (log.length > looked) {
          seen = flips(mark)
          looked = log.length
        }
        return seen.shown.length + seen.hidden.length > 0
      }
      // Let a class-triggered animation deliver its own end event, on the element
      // or on what is inside it (.open .card). The rest of the page stays frozen for
      // a stable reading.
      const animated = animatedBy(mark)
      const moving = playStarted(animated)
        .filter((a) => a.effect?.getComputedTiming().endTime <= 350 && work.listensForEnd(a.effect.target))
      // A press can show one part immediately and a second one later.
      // Finish its short pending work before observing the next button.
      // An animation that the page waits for is given the time a busy computer takes.
      const goesOn = (a) => a.playState === 'running' || (a.playState === 'finished' && !work.toldOfEnd(a))
      for (let waited = 0; (waited < 355 && work?.busy(of)) || (waited < 1500 && moving.some(goesOn));) {
        const step = waited ? 25 : 5
        await settle(step)
        waited += step
      }
      if (moving.length) await work.turn()
      for (const el of animated.keys()) el.removeAttribute(playing)
      const some = look()
      if (!some && work?.news(of, log.length > mark)) {
        await work.frame()
        look()
      }
      if (!again && seen.shown.length) recordRevealed(seen.shown, log.slice(mark))
      return { ...seen, mark }
    }
    // What is inside an element and can be shown or hidden with it: not the pieces
    // of a formula or a drawing, hundreds in a few lines of mathematics.
    const PIECES = `${MATH}, svg`
    const insideOf = (el) => {
      const inside = []
      const walker = doc.createTreeWalker(el, 1 /* NodeFilter.SHOW_ELEMENT */, {
        acceptNode: (node) => (node.parentElement !== el && node.parentElement.matches(PIECES) ? 2 /* FILTER_REJECT */ : 1),
      })
      while (inside.length <= 400 && walker.nextNode()) inside.push(walker.currentNode)
      return inside
    }
    // What the changes since `mark` have shown and hidden: each changed
    // element and what is inside it, looked at with the old attributes put
    // back for a moment and then the new ones.
    const flips = (mark, button = null) => {
      flush()
      const records = log.slice(mark)
      const was = new Map()
      for (const record of records) {
        if (record.type !== 'attributes' || !WATCHED.includes(record.attributeName)) continue
        if (!was.has(record.target)) was.set(record.target, new Map())
        const old = was.get(record.target)
        if (!old.has(record.attributeName)) old.set(record.attributeName, record.oldValue)
      }
      if (!was.size) return { shown: [], hidden: [] }
      const looked = new Set()
      for (const el of was.keys()) {
        looked.add(el)
        for (const kid of el.children) looked.add(kid)
        const inside = insideOf(el)
        if (inside.length <= 400) inside.forEach((item) => looked.add(item))
      }
      const list = [...looked].filter((el) => !holdsState(el) && el !== doc.body)
      const now = new Map([...was.keys()].map((el) => [el, new Map([...was.get(el).keys()].map((name) => [name, el.getAttribute(name)]))]))
      const put = (values) => {
        for (const [el, attrs] of values) {
          for (const [name, value] of attrs) setTo(el, name, value)
        }
      }
      put(was)
      const before = list.map(ownShown)
      // Merely uncovering visibility:hidden does not restart an existing
      // animation. A direct change from display:none does.
      const outOfDisplay = button && [...was.keys()].filter(el => win.getComputedStyle(el).display === 'none')
      put(now)
      const after = list.map(ownShown)
      const shown = []
      const hidden = []
      list.forEach((el, i) => { if (before[i] !== after[i]) (after[i] ? shown : hidden).push(el) })
      if (button) {
        for (const el of outOfDisplay) {
          if (!shown.includes(el)) continue
          const current = readEntrancesOf(el, frames)
          if (!samples.has(el)) samples.set(el, new Map())
          const byButton = samples.get(el)
          if (!byButton.has(button)) byButton.set(button, current)
          else retainCommon(byButton.get(button), current)
        }
      }
      flush()
      log.length = mark + records.length
      return { shown, hidden }
    }
    const same = (a, b) => a.length === b.length && a.every((el) => b.includes(el))
    const plan = new Map()
    // What each button showed the first time it was pressed.
    const brings = new Map()
    // The lines whose words a button changed as it opened its one part, each as it
    // stood after that press.
    const choiceLines = new Map()
    const idle = []
    const started = Date.now()
    let presses = 0
    const out = () => presses > 1500 || Date.now() - started > 60000
    // Whether the press that showed and hid nothing changed the words all over
    // the page. Looked at only where a change was made that can do that, as
    // reading every word of a long page after each press takes a while.
    const noticeWords = (button, mark) => {
      if (states.length || wordSwitches.has(button) || wordSwitches.size > 3) return
      const records = log.slice(mark)
      const atTop = records.some((record) => record.type === 'attributes' && (record.target === doc.documentElement || record.target === doc.body))
      if (!atTop && records.filter((record) => record.type === 'characterData' || (record.type === 'childList' && !drawsElements(record))).length < 6) return
      const now = linesNow()
      backTo(mark)
      if (readsOtherwise(now)) wordSwitches.add(button)
    }
    // The smallest box around some words that a copy can stand under without moving
    // anything sideways: a word inside a line, or a cell of a row, is part of what is
    // around it. Null where that holds more than words: a copy of a button does nothing.
    const lineOf = (el) => {
      let line = el
      for (; line && line !== doc.body; line = line.parentElement) {
        const cs = win.getComputedStyle(line)
        if (/^table-/.test(cs.display)) return null
        if (/^(inline|contents|ruby)/.test(cs.display) || cs.float !== 'none') continue
        const around = win.getComputedStyle(line.parentElement)
        if (/flex$/.test(around.display) && !around.flexDirection.startsWith('column')) continue
        if (/grid$/.test(around.display) && around.gridTemplateColumns.trim().includes(' ')) continue
        break
      }
      return line && line !== doc.body && !line.querySelector(NOT_WORDS) ? line : null
    }
    const NOT_WORDS = 'a, button, summary, [role="button"], input, select, textarea, label, table, ul, ol, img, svg, math, canvas, video, audio, iframe, object, script, [onclick]'
    const learn = async (button) => {
      presses += 1
      const first = await press(button)
      if (!first.shown.length && !first.hidden.length) {
        noticeWords(button, first.mark)
        return false
      }
      brings.set(button, first.shown)
      if (first.shown.length === 1 && !first.hidden.length) {
        const written = new Set()
        for (const record of log.slice(first.mark)) {
          if (record.type !== 'characterData' && record.type !== 'childList') continue
          written.add(record.target.nodeType === 1 ? record.target : record.target.parentElement)
        }
        const lines = new Set()
        for (const el of written) {
          if (!el?.matches('p, div, span, h1, h2, h3, h4, h5, h6') || el.children.length ||
              el.closest('button, summary, [role="button"], a')) continue
          lines.add(lineOf(el))
        }
        lines.delete(null)
        for (const line of lines) {
          if (!choiceLines.has(line)) choiceLines.set(line, new Map())
          choiceLines.get(line).set(button, line.cloneNode(true))
        }
      }
      presses += 1
      const second = pressable(button) || button.tagName === 'SUMMARY' ? await press(button) : { shown: [], hidden: [] }
      // Closed again: each on its own, or with a box around it (the first step, which
      // the page leaves open in the box it hides).
      const closed = same(second.hidden, first.shown)
        || (first.shown.length > 0 && first.shown.every((el) => second.hidden.some((box) => box.contains(el))))
      if (closed && same(second.shown, first.hidden)) {
        plan.set(button, [{ do: 'toggle', units: [...first.shown, ...first.hidden] }])
      } else if (first.shown.length && !first.hidden.length && second.shown.length && !second.hidden.length && !second.shown.some((el) => first.shown.includes(el))) {
        const steps = [first.shown, second.shown]
        while (!out() && pressable(button)) {
          presses += 1
          const more = await press(button)
          if (!more.shown.length || more.hidden.length) break
          steps.push(more.shown)
        }
        steps.forEach((group) => group.slice(1).forEach((el) => merge(keyOf(group[0]), keyOf(el))))
        plan.set(button, [{ do: 'next', units: steps.map((group) => group[0]) }])
      } else if (first.hidden.length && !first.shown.length && second.hidden.length && !second.shown.length && !second.hidden.some((el) => first.hidden.includes(el))) {
        const steps = [first.hidden, second.hidden]
        while (!out() && pressable(button)) {
          presses += 1
          const more = await press(button)
          if (!more.hidden.length || more.shown.length) break
          steps.push(more.hidden)
        }
        plan.set(button, [{ do: 'prev', units: steps.reverse().map((group) => group[0]) }])
      } else {
        // Once: what it showed and hid the first time (a second press that
        // did something else is a different button at heart; the first is
        // what a visitor meets).
        const actions = []
        if (first.shown.length) actions.push({ do: 'show', units: first.shown })
        if (first.hidden.length) actions.push({ do: 'hide', units: first.hidden })
        plan.set(button, actions)
      }
      return true
    }
    // Buttons that take each other's place: tabs, questions of which one is
    // open at a time. Each was learnt from the page as it opened, where only
    // the first panel stood open to be closed. Pressed one after another, each
    // closes what the one before it opened. Whether that goes both ways is
    // looked at too: a button may open its part and leave the others be. Where it
    // does, the two are rivals, and whichever of a group of rivals is pressed,
    // what all the others open is closed.
    const learnRivals = async () => {
      const opens = (button) => brings.get(button) || []
      const isOpen = (button) => opens(button).some(ownShown)
      const pressed = async (button) => {
        presses += 1
        return (await press(button, true)).hidden
      }
      const closes = new Map()
      const closing = (button) => closes.get(button) || new Set()
      // Two buttons that show the same thing are two ways to it, not rivals;
      // and closing a part of what another opened is not closing it.
      const note = (button, other, hidden) => {
        const theirs = opens(other)
        if (theirs.some((el) => opens(button).includes(el)) || !theirs.some((el) => hidden.includes(el)) || isOpen(other)) return false
        closes.set(button, new Set([...closing(button), other]))
        return true
      }
      const opened = []
      const pairs = []
      for (const [button, actions] of plan) {
        if (out()) break
        if (!opens(button).length || !actions.some((action) => action.do === 'show' || action.do === 'toggle') || !pressable(button)) continue
        const hidden = await pressed(button)
        for (const other of opened) if (note(button, other, hidden)) pairs.unshift([button, other])
        opened.push(button)
      }
      // The other way round, the last pair first: what it opened is open still.
      for (const [button, other] of pairs) {
        if (out()) break
        if (closing(other).has(button) || !pressable(other)) continue
        if (!isOpen(button) && pressable(button)) await pressed(button)
        if (isOpen(button) && !isOpen(other)) note(other, button, await pressed(other))
      }
      const groups = new Map()
      const groupOf = (button) => groups.get(button) || [button]
      for (const [button, other] of pairs) {
        if (!closing(other).has(button)) continue
        const both = [...new Set([...groupOf(other), ...groupOf(button)])]
        both.forEach((member) => groups.set(member, both))
      }
      // What one of a group closes and is not closed by was closed already when
      // the others of the group were pressed: opened again for each of them.
      for (const [button, other] of pairs) {
        if (groupOf(button).includes(other)) continue
        for (const member of groupOf(button)) {
          if (out()) break
          if (closing(member).has(other) || ![button, other, member].every(pressable)) continue
          if (isOpen(member)) await pressed(button)
          if (!isOpen(other)) await pressed(other)
          if (isOpen(other) && !isOpen(member)) note(member, other, await pressed(member))
        }
      }
      for (const [button, actions] of plan) {
        const rivals = new Set([...groupOf(button), ...closing(button)])
        rivals.delete(button)
        if (!rivals.size) continue
        const others = [...new Set([...rivals].flatMap(opens))].filter((el) => !opens(button).includes(el))
        const hide = actions.find((action) => action.do === 'hide')
        if (hide) hide.units = [...new Set([...hide.units, ...others])]
        else actions.push({ do: 'hide', units: others })
      }
    }
    const tried = new Set()
    const opening = buttons()
    const later = []
    const visit = async (button, topLevel = false) => {
      if (tried.has(button) || out()) return
      tried.add(button)
      const before = new Set(buttons())
      if (!(await learn(button))) {
        idle.push(button)
        return
      }
      // A switch has closed again what it opened. The buttons inside are learnt with it
      // open, and it is left closed: a page may keep count of how often it was pressed.
      const parts = brings.get(button)
      const shut = parts.length > 0 && !parts.some(onScreen) && pressable(button)
        && allButtons().some((next) => !tried.has(next) && parts.some((part) => part.contains(next)))
      // Restoring the DOM cannot undo private script state. Learn the other
      // visible buttons before pressing those that this one brought.
      const fresh = buttons().filter((next) => !before.has(next) && !tried.has(next))
      if (topLevel && (shut || fresh.length)) {
        later.push({ button, shut, fresh, stand: shut ? null : standing(start) })
        return
      }
      await visitInside(button, before, shut)
    }
    // The page as the changes since `mark` have left it, to be put back once those
    // changes are undone.
    const standing = (mark) => {
      flush()
      const attributes = new Map()
      const words = new Map()
      for (const { type, target, attributeName } of log.slice(mark)) {
        if (type === 'attributes') {
          if (!attributes.has(target)) attributes.set(target, new Map())
          attributes.get(target).set(attributeName, target.getAttribute(attributeName))
        } else if (type === 'characterData') words.set(target, target.data)
        else if (!target.children.length) words.set(target, target.textContent)
      }
      return () => {
        for (const [target, values] of attributes) {
          for (const [name, value] of values) {
            if (value === target.getAttribute(name)) continue
            if (value === null) target.removeAttribute(name)
            else target.setAttribute(name, value)
          }
        }
        for (const [target, text] of words) if (!target.children?.length && target.textContent !== text) target.textContent = text
      }
    }
    // Opens again what a button that only opens showed: by pressing it, so that the
    // page's script knows it too, or, where that does not show it (the page lets it
    // open once, or another step came instead), by putting the page back as it was.
    const openAgain = async ({ button, fresh, stand }, before) => {
      if (pressable(button)) {
        const { mark } = await press(button, true)
        recordWritten(log.slice(mark))
      }
      if (fresh.every((next) => !next.isConnected || pressable(next)) && buttons().some((next) => !before.has(next) && !tried.has(next))) return
      stand()
    }
    const visitInside = async (button, before, shut) => {
      if (shut) await press(button, true)
      flush()
      const afterLearn = log.length
      // Buttons that came into view or became pressable through it, and
      // those that one of them brought (a "previous step" comes alive once
      // a step is shown).
      for (let round = 0; round < 20 && !out(); round++) {
        const fresh = buttons().filter((next) => !before.has(next) && !tried.has(next))
        if (!fresh.length) break
        for (const next of fresh) {
          if (!pressable(next)) backTo(afterLearn)
          await visit(next)
        }
      }
      if (shut) {
        backTo(afterLearn)
        await press(button, true)
      }
    }
    flush()
    const start = log.length
    for (const button of opening) {
      if (out()) break
      backTo(start)
      await visit(button, true)
    }
    const within = new Map()
    for (const visited of later) {
      if (out()) break
      const { button, shut } = visited
      backTo(start)
      if (shut && !pressable(button)) continue
      const before = new Set(buttons())
      const learnt = new Set(plan.keys())
      if (!shut) await openAgain(visited, before)
      await visitInside(button, before, shut)
      within.set(button, [...plan.keys()].filter((next) => !learnt.has(next)))
    }
    // What is inside a part comes after the button that opens it, whenever it was
    // learnt: pressed in turn, it is on the screen then (learnRivals).
    const inside = new Set([...within.values()].flat())
    const inTurn = [...plan].filter(([button]) => !inside.has(button))
      .flatMap((entry) => [entry, ...(within.get(entry[0]) || []).map((next) => [next, plan.get(next)])])
    plan.clear()
    inTurn.forEach(([button, actions]) => plan.set(button, actions))
    // A button that did nothing may need something shown first: the steps
    // for "start over". The step-by-step buttons near it are pressed through.
    for (const button of idle) {
      if (out()) break
      backTo(start)
      const nearby = [...plan.entries()].filter(([other, actions]) => actions.some((a) => a.do === 'next' || a.do === 'show') && other !== button)
      const scope = nearby.filter(([other]) => {
        for (let box = button.parentElement; box && box !== doc.body; box = box.parentElement) if (box.contains(other)) return box.querySelectorAll('button').length < 40
        return false
      })
      // Nothing to press first: it would do nothing again.
      if (!scope.length) continue
      for (const [other, actions] of scope) {
        let guard = 0
        while (pressable(other) && guard < 30 && !out()) {
          guard += 1
          presses += 1
          const shown = await press(other)
          if (!shown.shown.length) break
          if (!actions.some((a) => a.do === 'next')) break
        }
      }
      if (pressable(button)) await learn(button)
    }
    backTo(start)
    await learnRivals()
    backTo(start)
    watch.disconnect()
    // Two choices can open the very same panel but replace its placeholder
    // and status with different words. Give each answer its own visibility
    // key. Keep the initial text until a choice is made. An empty line outside the
    // panel (a counter, a result) and step-by-step solutions still use their
    // opening reading.
    for (const [line, choices] of choiceLines) {
      const buttons = [...choices.keys()]
      const wordsOf = (el) => `${el.className}\n${el.innerHTML}`
      const values = new Set([...choices.values()].map(wordsOf))
      // Each choice hides all its alternatives. Bound this quadratic work
      // on generated quizzes with hundreds of possible answers.
      if (values.size < 2 || values.size > 16 || !line.isConnected || holdsState(line) || line.hasAttribute(KEY_ATTR)) continue
      const panel = brings.get(buttons[0])[0]
      if (!buttons.every((button) => brings.get(button)[0] === panel && plan.get(button)?.[0]?.do === 'show')) continue
      const itself = panel === line
      const empty = !line.textContent.trim()
      if (!itself && (line.contains(panel) || (empty && !panel.contains(line)))) continue
      // Something else opens the line with the words it had.
      if (itself && [...plan].some(([button, actions]) => !choices.has(button) && actions.some((action) => action.do !== 'hide' && action.units.includes(line)))) continue
      // The line itself stands for the words it opens with. One that is hidden until a
      // choice is made has none to keep: it takes those of the first.
      const variants = new Map()
      if (itself) {
        const [first] = choices.values()
        line.replaceChildren(...first.cloneNode(true).childNodes)
        lookOf(line).className = first.className
        variants.set(wordsOf(first), line)
      } else if (!empty) variants.set(wordsOf(line), line)
      // What a choice wrote where there was nothing is in its own copy, not here.
      for (const el of [line, ...line.querySelectorAll('*')]) if (revealedLooks.has(el)) delete lookOf(el).text
      for (const words of choices.values()) {
        if (variants.has(wordsOf(words))) continue
        // Its id stays, as the page's rules may style it by that; the first of an id is
        // the one that a link or a script finds.
        const copy = words.cloneNode(true)
        copy.hidden = true
        line.after(copy)
        variants.set(wordsOf(words), copy)
      }
      const every = [...variants.values()]
      for (const [button, words] of choices) {
        const actions = plan.get(button)
        const chosen = variants.get(wordsOf(words))
        actions[0].units = [...actions[0].units.filter((el) => el !== line), chosen]
        const others = every.filter((other) => other !== chosen)
        const hide = actions.find((action) => action.do === 'hide')
        if (hide) hide.units.push(...others)
        else actions.push({ do: 'hide', units: others })
        // A copy comes in as the line did.
        const entrances = itself && chosen !== line ? samples.get(line)?.get(button) : null
        if (entrances?.has(line)) {
          if (!samples.has(chosen)) samples.set(chosen, new Map())
          samples.get(chosen).set(button, new Map([[chosen, entrances.get(line)]]))
        }
      }
      if (!itself) continue
      for (const [button, actions] of plan) {
        if (choices.has(button)) continue
        for (const action of actions) if (action.units.includes(line)) action.units = [...new Set([...action.units, ...every])]
      }
    }
    // A button that shows or hides a box of steps starts them over: the
    // steps after the first, hidden when the page opened, are hidden by it
    // too (or a "start over" that left them open would show them all again).
    // Only steps a next/previous button walks through: a box of other things
    // keeps what was opened in it.
    const steps = new Set([...plan.values()].flat().filter((action) => action.do === 'next' || action.do === 'prev').flatMap((action) => action.units))
    for (const actions of plan.values()) {
      const shown = actions.filter((action) => action.do === 'show').flatMap((action) => action.units)
      const hidden = actions.filter((action) => action.do === 'hide').flatMap((action) => action.units)
      const boxes = [...shown, ...hidden]
      if (!boxes.length) continue
      const inside = [...steps].filter((el) => !shown.includes(el) && !ownShown(el) && boxes.some((box) => box !== el && box.contains(el)))
      if (!inside.length) continue
      const hide = actions.find((action) => action.do === 'hide')
      if (hide) hide.units = [...new Set([...hide.units, ...inside])]
      else actions.push({ do: 'hide', units: inside })
    }
    // Every element an action names has its key before anything is read.
    for (const actions of plan.values()) for (const action of actions) action.units.forEach(keyOf)
    // The page as it opened: what of it is hidden.
    const off = new Set()
    for (const [el, key] of keyed) {
      if (holdsState(el)) continue
      if (!ownShown(el)) off.add(root(key))
    }
    for (const [el] of keyed) {
      if (holdsState(el)) continue
      const mine = root(keyed.get(el))
      const had = (el.getAttribute(KEY_ATTR) || '').split(' ').filter(Boolean)
      if (!had.includes(mine)) el.setAttribute(KEY_ATTR, [...had, mine].join(' '))
    }
    writeActions(plan, samples)
    return [...off]
  }

  function retainCommon(left, right) {
    for (const [target, spec] of left) {
      if (JSON.stringify(spec) !== JSON.stringify(right.get(target))) left.delete(target)
    }
  }

  function writeActions(plan, samples) {
    // Logical steps can combine several DOM elements. Collect their effects
    // under the final key and the button that actually opened that step.
    const opening = new Map()
    const actionsByButton = new Map()
    for (const [button, actions] of plan) {
      const written = []
      for (const action of actions) {
        const keys = [...new Set(action.units.map(keyOf))]
        if (!keys.length) continue
        written.push({ do: action.do, keys })
        if (action.do === 'hide' || action.do === 'prev') continue
        for (const key of keys) {
          if (!opening.has(key)) opening.set(key, new Map())
          opening.get(key).set(button, new Map())
        }
      }
      if (written.length) actionsByButton.set(button, written)
    }
    for (const [box, observations] of samples) {
      if (!keyed.has(box)) continue
      const buttons = opening.get(keyOf(box))
      for (const [button, entries] of observations) {
        const effects = buttons?.get(button)
        if (effects) for (const [target, spec] of entries) effects.set(target, spec)
      }
    }
    // A silent opening is distinct from two animated openings that disagree.
    // The latter can share only the individual effects they both displayed.
    for (const [key, buttons] of opening) {
      const animated = [...buttons.values()].filter(effects => effects.size)
      if (!animated.length) continue
      const common = new Map(animated[0])
      for (const effects of animated.slice(1)) retainCommon(common, effects)
      if (common.size) clickedEntrances.set(key, common)
    }
    for (const [button, actions] of actionsByButton) {
      for (const action of actions) {
        if (action.do === 'hide' || action.do === 'prev') continue
        const quiet = action.keys.filter(key => clickedEntrances.has(key) && !opening.get(key).get(button).size)
        if (quiet.length) action.quietKeys = quiet
      }
      button.setAttribute(DO_ATTR, JSON.stringify(actions))
    }
  }

  // How much room each part a click shows takes on the page: how far what
  // follows it moves up when it is hidden. A block that follows is not moved
  // by its height and the gap under it, but by what the browser gives back,
  // margins and the padding of the box it is in counted as they fall. `told`
  // gets each element's room, and how much of it is the margin over the
  // element (the room starts there).
  function measureRooms(told) {
    const holdsState = chapterCheck()
    const after = (el) => {
      for (let up = el; up && up !== doc.body; up = up.parentElement) {
        for (let next = up.nextElementSibling; next; next = next.nextElementSibling) {
          const cs = win.getComputedStyle(next)
          if (cs.position !== 'absolute' && cs.position !== 'fixed' && next.checkVisibility()) return next
        }
      }
      return null
    }
    // On the page, not on the screen: with the page scrolled, the browser
    // keeps what is in view where it is when something above it goes, and
    // the screen would say nothing moved.
    const at = (el, edge) => el.getBoundingClientRect()[edge] + win.scrollY
    const anchoring = doc.documentElement.style.getPropertyValue('overflow-anchor')
    doc.documentElement.style.setProperty('overflow-anchor', 'none')
    for (const el of doc.body.querySelectorAll(`[${KEY_ATTR}]`)) {
      if (holdsState(el) || !el.checkVisibility()) continue
      const next = after(el)
      // With nothing after it on the page, the box it ends says how far.
      const mark = () => (next ? at(next, 'top') : at(el.parentElement, 'bottom'))
      const before = mark()
      const height = el.getBoundingClientRect().height
      const display = el.style.getPropertyValue('display')
      const priority = el.style.getPropertyPriority('display')
      el.style.setProperty('display', 'none', 'important')
      const now = mark()
      if (display) el.style.setProperty('display', display, priority)
      else el.style.removeProperty('display')
      const room = Math.max(0, Math.round((before - now) * 100) / 100)
      const margin = parseFloat(win.getComputedStyle(el).marginTop) || 0
      told(el, room, Math.round(Math.max(0, Math.min(margin, room - height)) * 100) / 100)
    }
    if (anchoring) doc.documentElement.style.setProperty('overflow-anchor', anchoring)
    else doc.documentElement.style.removeProperty('overflow-anchor')
  }

  // The page as it stands now, read whole.
  // The page at a phone's width, read where it stands now: most pages lay
  // themselves out for a phone with their own CSS, and the canvas takes that
  // layout instead of guessing one. The frame is narrowed by the editor
  // (this document cannot resize the frame it is in, unless it shares the
  // editor's origin), read, and widened again. Each node gets `m`: its box at
  // the phone's width, or `{ hidden: true }` where the page does not show it.
  const PHONE_WIDTH = 390
  // What a page's CSS commonly changes for a phone, beside where things go.
  const PHONE_STYLES = ['fontSize', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
  const phoneStyles = (node, target) => {
    const el = target.nodeType === 3 ? target.parentElement : target
    if (!el || !node.s) return null
    const cs = win.getComputedStyle(el)
    const changed = {}
    for (const key of PHONE_STYLES) if (cs[key] && cs[key] !== node.s[key]) changed[key] = cs[key]
    return Object.keys(changed).length ? changed : null
  }
  const askWidth = (width) => new Promise((resolve) => {
    if (!token) {
      try {
        win.frameElement.style.width = `${width}px`
        return resolve(true)
      } catch {
        return resolve(false)
      }
    }
    let timer = 0
    const onReply = (event) => {
      if (event.source !== win.parent || event.data?.type !== 'pwb-page-width' || event.data.token !== token || event.data.width !== width) return
      win.removeEventListener('message', onReply)
      window.clearTimeout(timer)
      resolve(true)
    }
    win.addEventListener('message', onReply)
    timer = window.setTimeout(() => {
      win.removeEventListener('message', onReply)
      resolve(false)
    }, 2000)
    try { win.parent.postMessage({ type: 'pwb-page-resize', token, width }, '*') } catch { resolve(false) }
  })
  const shownBox = (target) => {
    if (target.nodeType === 3) {
      const range = doc.createRange()
      range.selectNodeContents(target)
      const box = boxOf(range.getBoundingClientRect())
      return box.w >= 1 && box.h >= 1 ? box : null
    }
    if (!target.isConnected || !target.getClientRects().length) return null
    if (win.getComputedStyle(target).visibility !== 'visible') return null
    const box = boxOf(target.getBoundingClientRect())
    return box.w > 0 || box.h > 0 ? box : null
  }
  // A frame of another origin is resized by the next frame the browser draws,
  // not at once: wait until the width has really changed (or give up). One of
  // the editor's own origin is resized at once, or not at all.
  const reachWidth = async (width) => {
    for (let waited = 0; token && waited < 3000; waited += 10) {
      if (Math.abs(win.innerWidth - width) <= 1) return true
      await settle(10)
    }
    return Math.abs(win.innerWidth - width) <= 1
  }
  // A node and all it holds moved by the same distance.
  const moveBy = (node, dx, dy, done = new Set()) => {
    if (!node || done.has(node)) return
    done.add(node)
    if (node.rect) node.rect = { ...node.rect, x: node.rect.x + dx, y: node.rect.y + dy }
    if (node.ink) node.ink = { ...node.ink, x: node.ink.x + dx, y: node.ink.y + dy }
    for (const kid of node.kids || []) moveBy(kid, dx, dy, done)
  }
  // What the page shows only on a phone (a bar with a menu button, a
  // "Contents" heading): read there, with its pictures, and put in the node
  // that holds it, `phoneOnly`. On the desktop it stands where it stands on
  // the phone in that node.
  const readPhoneOnly = async (read) => {
    const nodeOf = new Map(read.map(([node, target]) => [target, node]))
    const added = []
    for (const el of unshown) {
      if (nodeOf.has(el) || !el.isConnected || holdsChapter(el) || isHidden(win.getComputedStyle(el)) || !shownBox(el)) continue
      let up = el.parentElement
      while (up && !nodeOf.has(up)) up = up.parentElement
      const parent = up && nodeOf.get(up)
      if (!parent?.m || parent.m.hidden) continue
      const from = seen.length
      const queued = jobs.length
      const node = measureNode(el)
      if (!node) continue
      await Promise.all(jobs.splice(queued).map(runJob))
      for (const [made, target] of seen.slice(from)) {
        made.m = { ...made.rect }
        nodeOf.set(target, made)
      }
      moveBy(node, parent.rect.x - parent.m.x, parent.rect.y - parent.m.y)
      node.phoneOnly = true
      parent.kids = [...(parent.kids || []), node]
      added.push([parent, node])
    }
    return added
  }
  // Only a unique, readable @keyframes outside grouping rules. An import,
  // unreadable sheet or competing definition makes the source ambiguous.
  function entranceFrames() {
    const byName = new Map()
    const visit = (rules, nested) => {
      for (const rule of rules) {
        if (rule.type === 3) return false
        if (rule.type === 7) byName.set(rule.name, nested || byName.has(rule.name) ? null : rule)
        else if (rule.cssRules?.length && !visit(rule.cssRules, true)) return false
      }
      return true
    }
    try {
      for (const sheet of [...doc.styleSheets, ...(doc.adoptedStyleSheets || [])]) {
        if (!sheet.disabled && (!sheet.media.mediaText || win.matchMedia(sheet.media.mediaText).matches)
          && !visit(sheet.cssRules, false)) return null
      }
    } catch { return null }
    return byName
  }

  // Read the actual cascade for an opened box and its visible children before
  // timers or the later static reading change the class that started it. Hide
  // the box before lifting its animation freeze so no animation is restarted.
  function readEntrancesOf(box, frames, targets) {
    const found = new Map()
    if (!frames?.size) return found
    const visible = (targets || [box, ...box.querySelectorAll('*')]).filter(el => {
      if (el.namespaceURI !== HTML_NS || !el.animate || !el.checkVisibility?.({ visibilityProperty: true })) return false
      const cs = win.getComputedStyle(el)
      return cs.opacity === '1' && cs.transform === 'none'
    })
    if (!visible.length) return found
    const style = box.getAttribute('style')
    try {
      box.style.setProperty('display', 'none', 'important')
      box.setAttribute(entranceProbe, '')
      for (const el of visible) {
        const cs = win.getComputedStyle(el)
        const rule = frames.get(cs.animationName)
        const spec = rule && cs.display === 'none' && entranceOf(cs, rule)
        if (spec) found.set(el, spec)
      }
    } finally {
      box.removeAttribute(entranceProbe)
      if (style === null) box.removeAttribute('style')
      else box.setAttribute('style', style)
    }
    // A declaration with !important wins even over the first keyframe. Let
    // the browser resolve it, including author styles on ancestors' selectors.
    // All probes are removed in the same task, before a frame is painted.
    const probes = []
    try {
      for (const [el, spec] of found) {
        const first = { opacity: spec.fromOpacity, transform: `translateY(${spec.fromY}px)` }
        const probe = el.animate([first, first], { duration: 1000, fill: 'both' })
        probes.push([el, spec, probe])
        probe.pause()
        probe.currentTime = 0
      }
      for (const [el, spec] of probes) {
        const cs = win.getComputedStyle(el)
        if (spec.fromOpacity !== 1 && Number(cs.opacity) === 1) spec.fromOpacity = 1
        if (spec.fromY && cs.transform === 'none') spec.fromY = 0
        if (spec.fromOpacity === 1 && !spec.fromY) found.delete(el)
      }
    } finally {
      for (const [, , probe] of probes) probe.cancel()
    }
    if (!targets && found.size) {
      // A click may assign a row number on the line or its parent. The
      // phone must see the same interaction inputs after explore undoes it.
      const visited = new Set()
      const variables = []
      for (const target of found.keys()) {
        for (let el = target; el && !visited.has(el); el = el.parentElement) {
          visited.add(el)
          if (!el.hasAttribute('style')) continue
          for (const name of el.style) {
            if (name.startsWith('--')) variables.push([el, name, el.style.getPropertyValue(name), el.style.getPropertyPriority(name)])
          }
        }
      }
      const source = { box, variables }
      for (const spec of found.values()) entranceSources.set(spec, source)
    }
    return found
  }

  function entranceOf(cs, rule) {
    if (rule.cssRules.length !== 2 || cs.animationIterationCount !== '1'
      || cs.animationDirection !== 'normal' || cs.animationPlayState !== 'running'
      || (cs.animationTimeline && cs.animationTimeline !== 'auto') || (cs.animationComposition && cs.animationComposition !== 'replace')) return null
    const milliseconds = value => Number(value.replace(/s$/, '')) * 1000
    const durationMs = milliseconds(cs.animationDuration)
    const delayMs = milliseconds(cs.animationDelay)
    if (!Number.isInteger(durationMs) || durationMs <= 0 || durationMs > 10000
      || !Number.isInteger(delayMs) || delayMs < 0 || delayMs > 2000
      || (delayMs > 0 && !['both', 'backwards'].includes(cs.animationFillMode))) return null
    const easing = cs.animationTimingFunction
    if (!['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'].includes(easing)) return null
    const stops = [...rule.cssRules].sort((a, b) => parseFloat(a.keyText) - parseFloat(b.keyText))
    if (stops[0].keyText !== '0%' || stops[1].keyText !== '100%') return null
    const [start, end] = stops.map(stop => stop.style)
    if (![start, end].every(stop => [...stop].every(key => key === 'opacity' || key === 'transform'))) return null
    const fromOpacity = Number(start.opacity)
    if (!start.opacity || !(fromOpacity >= 0 && fromOpacity <= 1) || end.opacity !== '1') return null
    const offset = transform => {
      if (!transform || transform === 'none') return 0
      const y = /^translateY\((-?[\d.]+)px\)$/.exec(transform)
      return y ? Number(y[1]) : NaN
    }
    const fromY = offset(start.transform)
    if (!Number.isFinite(fromY) || Math.abs(fromY) > 120 || offset(end.transform) !== 0
      || (fromY === 0 && fromOpacity === 1)) return null
    return { fromOpacity, fromY, durationMs, easing, ...(delayMs ? { delayMs } : {}) }
  }

  // `narrow` runs once the page is at the phone's width, before it is read.
  async function readPhone(read, { narrow = () => {} } = {}) {
    const wide = win.innerWidth
    if (wide <= PHONE_WIDTH + 40 || !read.length) return null
    const groups = new Map()
    for (const [node, target] of read) {
      const source = entranceSources.get(node.showEntrance)
      if (!source) continue
      if (!groups.has(source)) {
        const changed = []
        for (const [el, name, value, priority] of source.variables) {
          const old = el.style.getPropertyValue(name), oldPriority = el.style.getPropertyPriority(name)
          if (old !== value || oldPriority !== priority) changed.push({ el, name, value, priority, old, oldPriority })
        }
        groups.set(source, { changed, targets: new Map() })
      }
      groups.get(source).targets.set(target, node)
    }
    let result = null
    let added = []
    // The page may draw itself anew for the width, a moment after it is told.
    const widthBe = async (width) => {
      let there = false
      await andWait(async () => {
        there = (await askWidth(width)) && (await reachWidth(width))
        await settle(work ? 40 : 95)
      }, work ? 250 : 25)
      return there
    }
    if (await widthBe(PHONE_WIDTH)) {
      narrow()
      win.scrollTo(0, 0)
      const frames = groups.size ? entranceFrames() : null
      for (const [{ box }, { changed, targets }] of groups) {
        const restore = new Map()
        try {
          for (const { el, name, value, priority, old, oldPriority } of changed) {
            // A responsive script can set its own phone value after the resize.
            if (el.style.getPropertyValue(name) !== old || el.style.getPropertyPriority(name) !== oldPriority) continue
            if (!restore.has(el)) restore.set(el, el.getAttribute('style'))
            el.style.setProperty(name, value, priority)
          }
          const sampled = readEntrancesOf(box, frames, [...targets.keys()])
          for (const [el, node] of targets) {
            if (JSON.stringify(node.showEntrance) !== JSON.stringify(sampled.get(el))) delete node.showEntrance
          }
        } finally {
          for (const [el, style] of restore) {
            if (style === null) el.removeAttribute('style')
            else el.setAttribute('style', style)
          }
        }
      }
      for (const [node, target] of read) {
        node.m = shownBox(target) || { hidden: true }
        if (node.m.hidden) delete node.showEntrance
        // `ms`: the styles the phone gives it that differ from the desktop's.
        const changed = node.m.hidden ? null : phoneStyles(node, target)
        if (changed) node.ms = changed
      }
      // A part a click shows is taller on a phone, where its lines wrap more.
      const rooms = new Map()
      measureRooms((el, room, lead) => rooms.set(el, { room, lead }))
      for (const [node, target] of read) {
        if (typeof node.room === 'number' && !node.m.hidden && rooms.has(target)) Object.assign(node.m, rooms.get(target))
      }
      added = await readPhoneOnly(read)
      result = {
        width: doc.documentElement.clientWidth,
        height: Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight),
      }
    }
    // Back to the width the rest of the reading is done at, whatever
    // happened above; the next part must not be read at a phone's width.
    if (!(await widthBe(wide))) {
      for (const [node] of read) {
        delete node.m
        delete node.ms
      }
      for (const [parent, node] of added) parent.kids = parent.kids.filter((kid) => kid !== node)
      result = null
    }
    win.scrollTo(0, 0)
    return result
  }

  // One picture drawn; where it cannot be, what it was part of is kept as it
  // is instead, in an HTML block.
  async function runJob(job) {
    if (job.node.kind === 'html') return
    let made = null
    try { made = await picture(job.el) } catch { /* kept as HTML below */ }
    if (made) job.done(made)
    else {
      job.node.kind = 'html'
      job.node.code = standaloneHtml(job.owner, false)
      delete job.node.runs
      delete job.node.src
    }
  }

  async function snapshot() {
    stats.hidden = 0
    jobs = []
    seen = []
    unshown = []
    win.scrollTo(0, 0)
    let off
    clickedEntrances = new Map()
    try { off = await explore() } catch { off = [] }
    // What is opened to be read is closed again afterwards: the next part
    // of the page is learnt from how it opens, not from this reading.
    const openedLog = []
    const opened = new MutationObserver((list) => { openedLog.push(...list) })
    opened.observe(doc.body, WATCH_ALL)
    reveal()
    const holdsState = chapterCheck()
    holdsChapter = holdsState
    // A box that sticks to the screen while the page scrolls (a bar of
    // buttons at the bottom of a long solution) is read where it stands in
    // the page, not where it is stuck: it says it sticks.
    for (const el of doc.body.querySelectorAll('*')) {
      if (holdsState(el) || win.getComputedStyle(el).position !== 'sticky') continue
      el.setAttribute(STICKY_ATTR, '')
      el.style.setProperty('position', 'relative', 'important')
    }
    measureRooms((el, room, lead) => {
      el.setAttribute(ROOM_ATTR, String(room))
      el.setAttribute(LEAD_ATTR, String(lead))
    })
    win.scrollTo(0, 0)
    // A box that scrolls by itself (a side menu) is read from its top: a
    // script that scrolled it to the open chapter's link would otherwise
    // leave the top of it cut off on the canvas.
    for (const el of doc.body.querySelectorAll('*')) {
      if (holdsState(el)) continue
      if (el.scrollTop) el.scrollTop = 0
      if (el.scrollLeft) el.scrollLeft = 0
    }
    const bodyStyle = win.getComputedStyle(doc.body)
    const rootStyle = win.getComputedStyle(doc.documentElement)
    const root = measureNode(doc.body)
    if (clickedEntrances.size) {
      const measured = new Map(seen.map(([node, el]) => [el, node]))
      for (const [key, entries] of clickedEntrances) {
        for (const [el, entrance] of entries) {
          const node = measured.get(el)
          if (node && measured.has(el.closest(`[${KEY_ATTR}~="${key}"]`))) node.showEntrance = entrance
        }
      }
    }
    // The page is read at a phone's width with everything opened, as it is at
    // the desktop's: the published page hides what a click shows from there
    // (pageShow.js). Opened, a hidden tab's long line of code would make the
    // page wider than the phone, which it never is as it opens, and all of it
    // with it. What was opened to be read takes the width it is given there,
    // whatever it holds. Taken back with the rest of what was opened.
    const narrow = () => {
      openedLog.push(...opened.takeRecords())
      const opens = new Set(openedLog.filter((record) => record.type === 'attributes').map((record) => record.target))
      for (const el of opens) {
        if (el.nodeType !== 1 || !el.isConnected || el === doc.body || !el.parentElement) continue
        const cs = win.getComputedStyle(el)
        const around = win.getComputedStyle(el.parentElement)
        // Only a block that takes the width of what holds it (in the flow, a
        // grid cell it fills, a column): one sized by what it holds (in a
        // row, floating, placed) would shrink to nothing.
        if (!/^(block|list-item|flow-root)$/.test(cs.display)) continue
        // Its own alignment, or else what its parent gives every child: only
        // a stretched one takes the width; a centred one is as wide as what
        // it holds.
        const own = (self, items) => (/^(auto|normal)$/.test(self) ? items : self)
        if (/flex/.test(around.display)) {
          if (!/column/.test(around.flexDirection)) continue
          if (!/^(normal|stretch)$/.test(own(cs.alignSelf, around.alignItems))) continue
        }
        if (/grid/.test(around.display) && !/^(normal|stretch|legacy)$/.test(own(cs.justifySelf, around.justifyItems))) continue
        if (cs.float !== 'none' || cs.position === 'absolute' || cs.position === 'fixed') continue
        el.style.setProperty('contain', 'inline-size', 'important')
      }
    }
    const phone = root ? await readPhone(seen, { narrow }).catch(() => null) : null
    if (!phone) for (const [node] of seen) delete node.showEntrance
    openedLog.push(...opened.takeRecords())
    opened.disconnect()
    // The pictures, drawn with bounded concurrency. Where one cannot be
    // drawn, what it was part of is kept as it is instead, in an HTML block.
    let cursor = 0
    const runWorker = async () => {
      while (cursor < jobs.length) await runJob(jobs[cursor++])
    }
    await Promise.all(Array.from({ length: Math.min(16, jobs.length) }, () => runWorker()))
    undo(openedLog)
    return root && {
      width: win.innerWidth,
      viewHeight: win.innerHeight,
      // The keys of what the page keeps hidden when it opens, until a click.
      offKeys: off,
      height: Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight),
      background: [bodyStyle.backgroundColor, rootStyle.backgroundColor],
      fontFamily: bodyStyle.fontFamily,
      title: doc.title || '',
      description: doc.querySelector('meta[name="description"]')?.getAttribute('content') || '',
      language: doc.documentElement.getAttribute('lang') || '',
      hiddenParts: stats.hidden,
      fontLinks: [...doc.querySelectorAll('link[rel~="stylesheet"][href]')].map((link) => link.getAttribute('href')),
      fontFaces: fontFaces().map(({ family, css }) => ({ family, css })),
      // Every id that is on show: where a link to it should lead.
      ids: [...doc.querySelectorAll('[id]')].filter((el) => !hiddenRoot(el)).map((el) => el.id),
      // The width and height of the page at a phone's width; null when it
      // could not be read that way (each node's `m` then is missing).
      phone,
      root,
    }
  }

  // Put the page in one of its states, the way its reader would (by the
  // link), and read it. Null when the part did not come into view.
  const states = []
  async function show(index) {
    const reply = (data, why = '') => { try { win.parent.postMessage({ type: 'pwb-page-state', token, index, data, why }, '*') } catch { /* no one to tell */ } }
    try {
      const state = states[index]
      if (!state) return reply(null, 'no such state')
      if (state.button) {
        state.button.click()
        for (let waited = 0; wordsNow() !== state.words && waited < 600; waited += 60) await settle(60)
        if (wordsNow() !== state.words) return reply(null, 'the words did not change')
        // The one button for both leads back from here.
        if (state.both) state.button.setAttribute(SWITCH_ATTR, '0')
        await Promise.race([doc.fonts?.ready || Promise.resolve(), settle(1000)])
        return reply(await snapshot())
      }
      const there = () => !hiddenRoot(state.part)
      await andWait(() => state.link.click(), 200)
      if (!there()) {
        // The frame's address is one the browser will not follow a "#" link
        // on, so a page that waits for its address to change never hears of
        // the click. The address is changed in place and the page is told.
        await andWait(() => {
          const before = win.location.href
          win.history.replaceState(null, '', state.link.getAttribute('href'))
          win.dispatchEvent(new win.HashChangeEvent('hashchange', { oldURL: before, newURL: win.location.href }))
          win.dispatchEvent(new win.PopStateEvent('popstate', { state: null }))
        }, 260)
      }
      if (hiddenRoot(state.part)) return reply(null, 'still hidden')
      await Promise.race([doc.fonts?.ready || Promise.resolve(), settle(1000)])
      return reply(await snapshot())
    } catch (error) {
      return reply(null, String(error))
    }
  }
  if (doc.readyState === 'complete') return read()
  return new Promise((resolve) => win.addEventListener('load', () => resolve(read())))
}

// The document with the reader written into it, after everything of its own, and
// the count of its work (watchWork) before: at its start, but for its doctype, which
// has to stay the first thing in it. The count leaves the page no script to find
// that is not its own.
function withReader(html, token) {
  const page = String(html || '')
  const reader = `<script>(${readPage.toString()})(${JSON.stringify(token)})</script>`
  const counts = `<script>(${watchWork.toString()})(window);document.currentScript.remove()</script>`
  const start = /^(?:\s|<!--(?:(?!-->)[^])*-->|<\?[^>]*>)*<!doctype[^>]*>/i.exec(page)?.[0].length || 0
  // Match in the original text: lowercasing can expand a character (e.g. İ).
  let end = page.length
  for (const match of page.matchAll(/<\/body\s*>/gi)) if (match.index >= start) end = match.index
  return page.slice(0, start) + counts + page.slice(start, end) + reader + page.slice(end)
}

const FRAME_CSS = (width, height) => [
  // In the window but not to be seen: a browser does not lay out a frame of
  // another origin that is off screen or hidden, and every box in it would
  // read as empty. Nor does it give one it draws nothing of (clear, or behind
  // the editor) more than a frame a second, and what the page does with the
  // next frame would come long after the press it is for.
  'position:fixed', 'left:0', 'top:0', `width:${width}px`, `height:${height}px`,
  'opacity:0.001', 'z-index:2147483647', 'pointer-events:none', 'border:0',
].join(';')

const laidOut = (data) => !!data && typeof data === 'object' && data.root?.rect?.w >= 50

// The page with its scripts running, in a frame that is not of the editor's
// origin. Null when the browser did not lay the frame out (it does not for a
// tab in the background) or nothing came back in time.
function readWithScripts(html, { width, height, timeout, onProgress }) {
  return new Promise((resolve) => {
    const win = window
    const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    let frame
    let settled = false
    let timer = win.setTimeout(() => done(null), timeout)
    let first = null
    let asked = -1
    // The states of the page, one after another: each is asked for when the
    // one before it has come back (or has taken too long).
    const next = (data, why = '') => {
      if (asked >= 0 && first.states[asked]) {
        first.states[asked].data = laidOut(data) ? data : null
        if (!first.states[asked].data) first.states[asked].why = why || 'no answer'
      }
      asked += 1
      win.clearTimeout(timer)
      if (asked >= first.states.length) return done(first)
      try { onProgress?.(asked + 1, first.states.length) } catch { /* a listener's own trouble */ }
      timer = win.setTimeout(() => next(null), timeout)
      frame.contentWindow.postMessage({ type: 'pwb-page-show', token, index: asked }, '*')
      return undefined
    }
    const onMessage = (event) => {
      // Only the frame made here, and only its answers to this reading.
      if (event.source !== frame?.contentWindow || event.data?.token !== token) return
      if (event.data.type === 'pwb-page-resize') {
        // The reader reads the page at a phone's width too (readPhone).
        const asked = Number(event.data.width)
        if (Number.isFinite(asked) && asked >= 200 && asked <= 4000) {
          frame.style.width = `${asked}px`
          // The reader waits for the width itself, which comes in its own time.
          frame.contentWindow.postMessage({ type: 'pwb-page-width', token, width: asked }, '*')
        }
        return
      }
      if (event.data.type === 'pwb-page-measured' && !first) {
        if (!laidOut(event.data.data)) return done(null)
        first = { ...event.data.data, states: Array.isArray(event.data.data.states) ? event.data.data.states : [] }
        next(null)
      } else if (event.data.type === 'pwb-page-state' && first && event.data.index === asked) {
        next(event.data.data, event.data.why)
      }
    }
    let address = ''
    function done(result) {
      if (settled) return
      settled = true
      win.clearTimeout(timer)
      win.removeEventListener('message', onMessage)
      try { frame?.remove() } catch { /* already gone */ }
      if (address) URL.revokeObjectURL(address)
      resolve(result)
    }
    try {
      win.addEventListener('message', onMessage)
      frame = document.createElement('iframe')
      // The page's scripts run, as they do in View, and never under the
      // editor's origin: no allow-same-origin.
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.setAttribute('aria-hidden', 'true')
      frame.setAttribute('tabindex', '-1')
      frame.style.cssText = FRAME_CSS(width, height)
      // Given an address of its own, not written in as srcdoc: a sandboxed
      // srcdoc frame goes blank when a "#chapter" link in it is followed,
      // and the reader follows those to bring each chapter into view.
      // The blob holds the page as UTF-8: said so, a page that names no
      // character set of its own is not read as Windows-1252 (its Turkish
      // letters, and the reader's own ▶ and •, turned into mojibake).
      address = URL.createObjectURL(new Blob([withReader(html, token)], { type: 'text/html;charset=utf-8' }))
      frame.src = address
      document.body.appendChild(frame)
    } catch {
      done(null)
    }
  })
}

// The page as it is written, without its scripts, in a frame the editor can
// read directly: what is left when the reading above brings nothing back.
function readWithoutScripts(html, { width, height, timeout }) {
  return new Promise((resolve) => {
    const win = window
    let frame
    let settled = false
    const timer = win.setTimeout(() => done(null), timeout)
    function done(result) {
      if (settled) return
      settled = true
      win.clearTimeout(timer)
      try { frame?.remove() } catch { /* already gone */ }
      resolve(result)
    }
    try {
      frame = document.createElement('iframe')
      // DOM access for the reading, and no scripts under the editor's origin.
      frame.setAttribute('sandbox', 'allow-same-origin')
      frame.setAttribute('aria-hidden', 'true')
      frame.setAttribute('tabindex', '-1')
      frame.style.cssText = FRAME_CSS(width, height)
      frame.addEventListener('load', () => {
        Promise.resolve(readPage('', frame.contentWindow)).then((data) => done(laidOut(data) ? data : null), () => done(null))
      })
      frame.srcdoc = withoutExecutableScripts(String(html || ''))
      document.body.appendChild(frame)
    } catch {
      done(null)
    }
  })
}

// Lay `html` out `width` pixels wide and read it. Resolves null when the page
// cannot be read. `ranScripts` on the reading says which way it was read.
// `states` holds the parts the page shows one at a time, each read like the
// page itself (`data`, null for one that did not come into view) and named.
export async function measureHtmlPage(html, { width = 1280, height = 900, timeout = 45000, onProgress } = {}) {
  const options = { width, height, timeout, onProgress }
  // A browser now and then gives the frame no layout (a tab it is not
  // drawing): the reading is tried once more before going without scripts.
  const scripted = await readWithScripts(html, options) || await readWithScripts(html, options)
  const data = scripted || await readWithoutScripts(html, options)
  if (!data) return null
  return {
    ...data,
    // `at`: the number its button carries (`switchTo`), whichever others failed.
    states: (data.states || []).map((state, index) => ({ ...state, at: index + 1 })).filter((state) => state.data),
    // The parts that could not be brought into view, and why.
    unread: (data.states || []).filter((state) => !state.data).map((state) => ({ label: state.label, why: state.why })),
    ranScripts: !!scripted,
    scripts: (String(html || '').match(/<script\b/gi) || []).length,
    fonts: [...new Set((Array.isArray(data.fontLinks) ? data.fontLinks : []).flatMap((href) => fontSpecsFromHref(href)))].slice(0, MAX_PAGE_FONTS),
  }
}
