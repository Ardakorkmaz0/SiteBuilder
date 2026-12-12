import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import LanguageProvider from '../../i18n/LanguageProvider.jsx'
import { serializeDocument } from '../../utils/htmlPlacement.js'
import HtmlWorkspace, { installSelectionResizeChrome } from './HtmlWorkspace.jsx'
import { hasUnsavedSourceDraft } from '../../utils/htmlSourceDraft.js'

describe('HTML source save state', () => {
  it('marks only changed source drafts as unsaved', () => {
    expect(hasUnsavedSourceDraft('source', '<p>new</p>', '<p>old</p>')).toBe(true)
    expect(hasUnsavedSourceDraft('source', '<p>same</p>', '<p>same</p>')).toBe(false)
    expect(hasUnsavedSourceDraft('view', '<p>new</p>', '<p>old</p>')).toBe(false)
  })
})

describe('HTML workspace device chrome', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class {
      observe() {}
      disconnect() {}
    }
  })

  it('uses a transient real-mobile viewport in Edit mode', () => {
    localStorage.setItem('pwb_htmlmode_viewport-test', 'edit')
    render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="viewport-test"
          html="<html><head><title>Test</title></head><body><header>Wide header</header></body></html>"
          deviceId="iphone15pro"
        />
      </LanguageProvider>,
    )

    const source = screen.getByTitle('site').getAttribute('srcdoc') || ''
    expect(source).toContain('name="viewport"')
    expect(source).toContain('data-pwb-injected')
  })

  it('frames the page as a window on desktop and as a phone browser on mobile', () => {
    const { unmount } = render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="browser-desktop"
          html="<html><body><main>Desktop</main></body></html>"
          deviceId="desktop-16-9"
          browserFrame
          onBrowserFrameToggle={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(document.querySelector('[data-builder-browser-frame]')).not.toBeNull()
    expect(document.querySelector('[data-builder-mobile-browser]')).toBeNull()
    unmount()

    // A phone runs a browser too: the bezel stays and the chrome goes INSIDE
    // it, taking the same screen the real browser takes.
    render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="browser-mobile"
          html="<html><body><main>Mobile</main></body></html>"
          deviceId="iphone15pro"
          browserFrame
          onBrowserFrameToggle={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(document.querySelector('[data-builder-phone-frame]')).not.toBeNull()
    expect(document.querySelector('[data-builder-mobile-browser]')).toHaveAttribute(
      'data-builder-mobile-browser',
      'ios',
    )
  })

  it('holds an open foldable like a phone even where it gets the desktop layout', () => {
    // The Pixel 9 Pro Fold's inner screen is 791 wide: a PC size, in a phone body.
    render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="browser-foldable"
          html="<html><body><main>Open</main></body></html>"
          deviceId="pixel9fold-inner"
          browserFrame
          onBrowserFrameToggle={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(document.querySelector('[data-builder-phone-frame]')).not.toBeNull()
    expect(document.querySelector('[data-builder-hinge]')).toHaveAttribute('data-builder-hinge', 'vertical')
    expect(document.querySelector('[data-builder-mobile-browser]')).toHaveAttribute('data-builder-mobile-browser', 'android')
    // The phone's browser, not a desktop window around the phone.
    expect([...document.querySelectorAll('[data-builder-browser-frame]')]
      .map((frame) => frame.getAttribute('data-builder-browser-frame'))).toEqual(['mobile'])
  })

  // A bar under 760px wide hides its zoom and browser frame (container
  // queries, which jsdom does not run) and the ⋯ menu holds them instead.
  it('keeps the zoom and the browser frame in the ⋯ menu, working from there', () => {
    const onBrowserFrameToggle = vi.fn()
    render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="narrow-menu"
          html="<html><body><main>Menu</main></body></html>"
          deviceId="desktop-16-9"
          browserFrame
          onBrowserFrameToggle={onBrowserFrameToggle}
          liveCodeControls={<p>Live code settings</p>}
        />
      </LanguageProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Canvas tools' }))
    const menu = screen.getByText('Live code settings').parentElement
    const readout = () => within(menu).getByRole('button', { name: /^Zoom: \d+% — click to fit$/ }).getAttribute('aria-label')
    const before = readout()
    fireEvent.click(within(menu).getByRole('button', { name: 'Zoom the canvas in' }))
    expect(readout()).not.toBe(before)
    // Still open: zooming is a few presses.
    expect(within(menu).getByRole('button', { name: 'Hide browser frame', pressed: true })).toBeInTheDocument()
    fireEvent.click(within(menu).getByRole('button', { name: 'Hide browser frame' }))
    expect(onBrowserFrameToggle).toHaveBeenCalledTimes(1)
  })

  it('has the ⋯ menu for them even with nothing else to put in it', () => {
    render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="narrow-menu-alone"
          html="<html><body><main>Menu</main></body></html>"
          deviceId="desktop-16-9"
        />
      </LanguageProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Canvas tools' }))
    expect(screen.getAllByRole('button', { name: 'Zoom the canvas in' })).toHaveLength(2)
  })

  it('leaves the phone bare when the browser frame is off', () => {
    render(
      <LanguageProvider>
        <HtmlWorkspace
          persistKey="browser-mobile-off"
          html="<html><body><main>Mobile</main></body></html>"
          deviceId="iphone15pro"
          onBrowserFrameToggle={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(document.querySelector('[data-builder-phone-frame]')).not.toBeNull()
    expect(document.querySelector('[data-builder-browser-frame]')).toBeNull()
  })

  it('snapshots the live edit document before a device frame remount', () => {
    localStorage.setItem('pwb_htmlmode-frame-snapshot', 'edit')
    const workspaceRef = createRef()
    const onCommit = vi.fn()
    const html = '<html><head></head><body><h1>Original</h1></body></html>'
    const renderWorkspace = (deviceId) => (
      <LanguageProvider>
        <HtmlWorkspace
          ref={workspaceRef}
          persistKey="frame-snapshot"
          html={html}
          deviceId={deviceId}
          onCommit={onCommit}
        />
      </LanguageProvider>
    )
    const { rerender } = render(renderWorkspace('iphone15pro'))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const iframe = screen.getByTitle('site')
    iframe.contentDocument.head.innerHTML = '<style data-pwb-responsive-overrides>@media (max-width:767px){[data-pwb-mobile-font-size]{font-size:var(--pwb-mobile-font-size)!important}}</style>'
    iframe.contentDocument.body.innerHTML = '<h1 data-pwb-mobile-font-size style="--pwb-mobile-font-size: 30px">Changed</h1>'

    act(() => workspaceRef.current.prepareFrameChange())
    expect(onCommit).toHaveBeenCalledWith(expect.stringContaining('Changed'))

    rerender(renderWorkspace('desktop-16-9'))
    const remountedSource = screen.getByTitle('site').getAttribute('srcdoc') || ''
    expect(remountedSource).toContain('data-pwb-mobile-font-size')
    expect(remountedSource).toContain('--pwb-mobile-font-size: 30px')
    expect(remountedSource).toContain('Changed')
  })
})

describe('looking at a page in Edit mode', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  })

  // Hand-written markup with the three things a DOM round-trip rewrites: the
  // newline after <html>, a self-closed SVG tag, and a bare boolean attribute.
  const NL = String.fromCharCode(10)
  const AUTHORED = [
    '<!DOCTYPE html>',
    '<html lang="tr">',
    '<head><title>Ada</title></head>',
    '<body>',
    '<svg viewBox="0 0 24 24"><path d="M4 4h16"/></svg>',
    '<details open><summary>S</summary></details>',
    '</body>',
    '</html>',
  ].join(NL)

  // jsdom never parses an iframe's srcdoc, so the edit document would sit
  // empty and the comparison under test would never run. Writing the same
  // markup in by hand stands in for the browser and puts the real DOM there.
  function openEdit() {
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const doc = screen.getByTitle('site').contentDocument
    doc.open()
    doc.write(AUTHORED)
    doc.close()
    return doc
  }

  function mount(onCommit) {
    render(
      <LanguageProvider>
        <HtmlWorkspace persistKey="roundtrip" html={AUTHORED} onCommit={onCommit} />
      </LanguageProvider>,
    )
  }

  it('hands the author their own text back, byte for byte', () => {
    // The bug: Edit parsed the document and View serialized it, and those are
    // not inverses — the page came back reformatted and the editor called it
    // unsaved work. Opening a page and closing it again must change nothing.
    const onCommit = vi.fn()
    mount(onCommit)
    openEdit()

    fireEvent.click(screen.getByRole('button', { name: 'View' }))

    for (const call of onCommit.mock.calls) expect(call[0]).toBe(AUTHORED)
  })

  it('does not quietly rewrite the svg or the boolean attribute', () => {
    const onCommit = vi.fn()
    mount(onCommit)
    openEdit()

    fireEvent.click(screen.getByRole('button', { name: 'View' }))

    const last = onCommit.mock.calls.at(-1)?.[0] ?? AUTHORED
    expect(last).toContain('<path d="M4 4h16"/>')
    expect(last).toContain('<details open>')
    expect(last).not.toContain('open=""')
  })

  it('still reports a real edit', () => {
    // The other half: keeping the author's text must not swallow actual work.
    const onCommit = vi.fn()
    mount(onCommit)
    const doc = openEdit()
    doc.querySelector('summary').textContent = 'Yeni'

    fireEvent.click(screen.getByRole('button', { name: 'View' }))

    expect(onCommit).toHaveBeenCalledWith(expect.stringContaining('Yeni'))
  })
})

describe('editing a page whose styles come from a script', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  })

  // Uploaded pages often build their stylesheet in the browser — a CSS
  // framework loaded from a CDN. Edit never runs scripts, so it borrows the CSS
  // View's scripts reported. That borrowed CSS used to be matched against the
  // COMMITTED html, which every edit rewrites: the first change made the match
  // fail, the srcdoc lost the CSS and changed, and the iframe reloaded from
  // the seed Edit opened with — so each change snapped the page back.
  const PAGE = '<html><head><title>T</title></head><body><h1>Eski</h1></body></html>'
  const EDITED = '<html><head><title>T</title></head><body><h1>Yeni</h1></body></html>'
  const BUILT_CSS = '.pwb-test-built{color:rgb(1,2,3)}'

  function reportLiveState(html) {
    const frame = screen.getByTitle('site')
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        source: frame.contentWindow,
        data: { type: 'pwb-live-state', styles: [BUILT_CSS], html },
      }))
    })
  }

  function mount(html) {
    return (
      <LanguageProvider>
        <HtmlWorkspace persistKey="script-styled" html={html} onCommit={vi.fn()} />
      </LanguageProvider>
    )
  }

  it('asks a changed View for its current state before replacing the frame with Edit', () => {
    render(mount(PAGE))
    reportLiveState(PAGE)
    const source = screen.getByTitle('site').contentWindow
    const ask = vi.spyOn(source, 'postMessage')
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source, data: { type: 'pwb-live-changed' } }))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(ask).toHaveBeenCalledWith({ type: 'pwb-read-state' }, '*')
    expect(screen.getByTitle('site').contentWindow).toBe(source)
    reportLiveState(PAGE.replace('<body>', '<body class="menu-open">'))
    const doc = screen.getByTitle('site').getAttribute('srcdoc')
    expect(doc).toContain('menu-open')
    expect(doc).toContain(BUILT_CSS)
  })

  it('cancels a pending reading when the user chooses to stay in View', () => {
    render(mount(PAGE))
    reportLiveState(PAGE)
    const source = screen.getByTitle('site').contentWindow
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source, data: { type: 'pwb-live-changed' } }))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    reportLiveState(PAGE)
    expect(screen.getByTitle('site').contentWindow).toBe(source)
  })

  it('falls back to the last reading if the preview stops responding', async () => {
    render(mount(PAGE))
    reportLiveState(PAGE)
    const source = screen.getByTitle('site').contentWindow
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { source, data: { type: 'pwb-live-changed' } }))
    })
    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await act(async () => { await vi.advanceTimersByTimeAsync(250) })
      expect(screen.getByTitle('site')).toHaveAttribute('sandbox', 'allow-same-origin')
      expect(screen.getByTitle('site').getAttribute('srcdoc')).toContain(BUILT_CSS)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not reload the edit surface when an edit is committed', () => {
    const { rerender } = render(mount(PAGE))
    reportLiveState(PAGE) // View measured the page and its script-built CSS
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const before = screen.getByTitle('site').getAttribute('srcdoc')
    expect(before).toContain(BUILT_CSS)

    rerender(mount(EDITED)) // the parent received the commit of an in-page edit

    expect(screen.getByTitle('site').getAttribute('srcdoc')).toBe(before)
  })

  it('keeps the borrowed CSS after the edit, so the page does not go unstyled', () => {
    const { rerender } = render(mount(PAGE))
    reportLiveState(PAGE)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))

    rerender(mount(EDITED))

    expect(screen.getByTitle('site').getAttribute('srcdoc')).toContain(BUILT_CSS)
  })
})

// The reading View takes of a page (the DOM its scripts left behind) is laid
// over the document Edit opens, so a dark-mode class or an opened accordion
// shows there too. It used to be matched to the page, not to the document: a
// reading taken when the page opened was laid over every later seed of it. So
// after a style edit, switching PC/phone or pressing Undo showed the old style
// again, and a deleted block came back as a block nobody could select.
describe('a reading of the page is only laid over the document it was taken from', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  })

  // A real page opens with a stylesheet far longer than the stretch of text the
  // editor tells one page from another by, so every edit of it looks like the
  // same page. A short test document would not: the bug needs this head.
  const HEAD = `<head><title>T</title><style>${'.card{margin:0;padding:0}'.repeat(80)}</style></head>`
  const OPENED = `<html>${HEAD}<body><h1 style="font-size: 38px;">Title</h1><p class="lead">Delete me</p></body></html>`
  // The same page after the user set a size on the heading and deleted the paragraph.
  const EDITED = `<html>${HEAD}<body><h1 style="font-size: 24px;">Title</h1></body></html>`

  function reportLiveState(frame, html) {
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        source: frame.contentWindow,
        data: { type: 'pwb-live-state', styles: [], html },
      }))
    })
  }

  function mount(html, workspaceRef) {
    return (
      <LanguageProvider>
        <HtmlWorkspace ref={workspaceRef} persistKey="stale-reading" html={html} onCommit={vi.fn()} />
      </LanguageProvider>
    )
  }

  function openEditedThenReseed() {
    const workspaceRef = createRef()
    const { rerender } = render(mount(OPENED, workspaceRef))
    reportLiveState(screen.getByTitle('site'), OPENED) // View read the page as it opened
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    // The edits were committed, then Undo/Redo (or a device switch) reseeds Edit.
    rerender(mount(EDITED, workspaceRef))
    act(() => workspaceRef.current.setDocument(EDITED))
    return { workspaceRef, rerender }
  }

  it('keeps the user’s style after Edit is reseeded, instead of the style the page opened with', () => {
    openEditedThenReseed()
    const source = screen.getByTitle('site').getAttribute('srcdoc') || ''
    expect(source).toContain('font-size: 24px;')
    expect(source).not.toContain('font-size: 38px;')
    expect(source).not.toContain('data-pwb-state')
  })

  it('does not bring a deleted block back as a block that cannot be selected', () => {
    openEditedThenReseed()
    const source = screen.getByTitle('site').getAttribute('srcdoc') || ''
    expect(source).not.toContain('Delete me')
    expect(source).not.toContain('data-pwb-injected="live-state"')
  })

  it('takes a new reading of the reseeded document, and lays that one over it', () => {
    openEditedThenReseed()
    const measure = screen.getByTitle('Reading the page')
    // A script on the page opens the menu: that IS state to carry into Edit.
    reportLiveState(measure, EDITED.replace('<h1 style="font-size: 24px;">', '<h1 style="font-size: 24px;" class="is-open">'))

    const source = screen.getByTitle('site').getAttribute('srcdoc') || ''
    expect(source).toContain('class="is-open"')
    expect(screen.queryByTitle('Reading the page')).toBeNull()
  })

  it('keeps the reading Edit took, over one from an earlier look at the page', () => {
    openEditedThenReseed()
    reportLiveState(screen.getByTitle('Reading the page'), EDITED.replace('<h1 ', '<h1 class="is-open" '))
    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    // Nothing was edited in between, so there is nothing to read again.
    expect(screen.queryByTitle('Reading the page')).toBeNull()
    expect(screen.getByTitle('site').getAttribute('srcdoc')).toContain('class="is-open"')
  })

  it('works on what View reads only when Edit opens, and then on the newest', () => {
    render(mount(OPENED, createRef()))
    const parsed = vi.spyOn(DOMParser.prototype, 'parseFromString')
    for (const state of ['first', 'second', 'third']) {
      reportLiveState(screen.getByTitle('site'), OPENED.replace('<body>', `<body class="${state}">`))
    }
    expect(parsed).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const source = screen.getByTitle('site').getAttribute('srcdoc')
    expect(source).toContain('class="third"')
    expect(source).not.toContain('class="second"')
    parsed.mockRestore()
  })
})

// Edit takes a reading of the page off-screen, and laying it over the edit
// document reloads that document. Whatever was typed before then was gone: on
// /code every entry into Edit is read again, and Firefox CI caught the text
// typed straight after opening Edit coming back as it was.
describe('the edit surface while the page is being read', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class { observe() {} disconnect() {} }
  })

  const PAGE = '<html><head><title>T</title></head><body><h1>Title</h1></body></html>'
  const READ = '<html class="js"><head><title>T</title></head><body><h1>Title</h1></body></html>'

  function openEditReseeded() {
    const workspaceRef = createRef()
    render(
      <LanguageProvider>
        <HtmlWorkspace ref={workspaceRef} persistKey="edit-ready" html={PAGE} onCommit={vi.fn()} />
      </LanguageProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    act(() => workspaceRef.current.setDocument(PAGE.replace('Title', 'Title!')))
    return screen.getByTitle('site')
  }

  function report(frame, html) {
    act(() => {
      window.dispatchEvent(new MessageEvent('message', {
        source: frame.contentWindow,
        data: { type: 'pwb-live-state', styles: [], html },
      }))
    })
  }

  it('cannot be typed in until the read document is the one loaded', () => {
    openEditReseeded()
    expect(screen.getByTitle('site')).toHaveAttribute('inert')
    report(screen.getByTitle('Reading the page'), READ.replace('Title', 'Title!'))
    // The reading changed the edit document: it is reloading.
    expect(screen.getByTitle('site').getAttribute('srcdoc')).toContain('class="js"')
    expect(screen.getByTitle('site')).toHaveAttribute('inert')
    fireEvent.load(screen.getByTitle('site'))
    expect(screen.getByTitle('site')).not.toHaveAttribute('inert')
  })

  it('is freed when the reading never comes', () => {
    vi.useFakeTimers()
    try {
      openEditReseeded()
      fireEvent.load(screen.getByTitle('site'))
      expect(screen.getByTitle('site')).toHaveAttribute('inert')
      act(() => { vi.advanceTimersByTime(3000) })
      expect(screen.queryByTitle('Reading the page')).toBeNull()
      expect(screen.getByTitle('site')).not.toHaveAttribute('inert')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('HTML selection quick actions', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main><p id="selected">Hello</p></main>'
  })

  it('shows the common actions next to the selected element', () => {
    const selected = document.getElementById('selected')
    selected.getBoundingClientRect = () => ({
      left: 20,
      top: 80,
      right: 220,
      bottom: 120,
      width: 200,
      height: 40,
    })
    const onAction = vi.fn()

    installSelectionResizeChrome(document, selected, vi.fn(), onAction, {
      toolbar: 'Düzenle',
      parent: 'Üst öğeyi seç',
      duplicate: 'Çoğalt',
      up: 'Yukarı taşı',
      down: 'Aşağı taşı',
      spotlight: 'Büyük aç',
      delete: 'Bileşeni sil',
    })

    const toolbar = document.querySelector('[data-pwb-selection-toolbar]')
    expect(toolbar).toHaveAttribute('role', 'toolbar')
    expect(toolbar).toHaveAttribute('aria-label', 'Düzenle')
    // Placed by the canvas bar's rule: 38px bar + 8px gap above the element,
    // centred on it and kept 8px inside the frame (centre -4px → 8px).
    expect(toolbar.style.top).toBe('-46px')
    expect(toolbar.style.left).toBe('-12px')
    // Which actions, not how many — a count says nothing about what is missing.
    expect([...toolbar.querySelectorAll('[data-pwb-selection-action]')]
      .map((button) => button.getAttribute('data-pwb-selection-action')))
      .toEqual(['parent', 'duplicate', 'up', 'down', 'spotlight', 'share', 'delete', 'deselect'])

    fireEvent.click(toolbar.querySelector('[data-pwb-selection-action="delete"]'))
    expect(onAction).toHaveBeenCalledWith('delete')
  })

  it('opens the spotlight from the toolbar, and labels it in the user’s language', () => {
    const selected = document.getElementById('selected')
    selected.getBoundingClientRect = () => ({ left: 20, top: 80, right: 220, bottom: 120, width: 200, height: 40 })
    const onAction = vi.fn()

    installSelectionResizeChrome(document, selected, vi.fn(), onAction, { spotlight: 'Büyük aç' })

    const button = document.querySelector('[data-pwb-selection-action="spotlight"]')
    expect(button).toHaveAttribute('title', 'Büyük aç')
    expect(button).toHaveAttribute('aria-label', 'Büyük aç')

    fireEvent.click(button)
    expect(onAction).toHaveBeenCalledWith('spotlight')
  })

  it('flips below top-edge selections and never leaks into saved HTML', () => {
    const selected = document.getElementById('selected')
    selected.getBoundingClientRect = () => ({
      left: 4,
      top: 6,
      right: 204,
      bottom: 46,
      width: 200,
      height: 40,
    })

    installSelectionResizeChrome(document, selected, vi.fn(), vi.fn())

    expect(document.querySelector('[data-pwb-selection-toolbar]').style.top).toBe('48px')
    expect(serializeDocument(document)).not.toContain('data-pwb-selection-toolbar')
    expect(serializeDocument(document)).not.toContain('data-pwb-selection-action')
  })
})

describe('HTML workspace source glow positioning', () => {
  it('positions CodeLineGlow inside a relative wrapper around the code field, excluding the top file header', async () => {
    const workspaceRef = createRef()
    const html = '<!doctype html>\n<html>\n<body>\n<p>First</p>\n<p>Target</p>\n</body>\n</html>'
    render(
      <LanguageProvider>
        <HtmlWorkspace
          ref={workspaceRef}
          persistKey="source-glow-pos"
          fileName="index.html"
          html={html}
        />
      </LanguageProvider>,
    )

    act(() => workspaceRef.current.revealSource({ line: 5, text: '<p>Target</p>' }))

    const status = await screen.findByRole('status', {}, { timeout: 1500 })
    const container = status.parentElement
    const textbox = screen.getByRole('textbox')
    const headerLabel = screen.getByText('index.html')

    expect(container.className).toContain('relative')
    expect(container.contains(textbox)).toBe(true)
    expect(container.contains(headerLabel)).toBe(false)
  })
})
