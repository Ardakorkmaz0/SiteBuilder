import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { getPublicSite, countSiteView, submitSiteForm } from '../api/sites.js'
import { Renderer } from '../components/renderer/Renderer.jsx'
import { canvasHeight } from '../components/renderer/layout.js'
import { CANVAS_WIDTH, MOBILE_CANVAS_WIDTH } from '../components/registry.jsx'
import {
  HTML_ALLOW,
  PUBLIC_HTML_SANDBOX,
  STATIC_HTML_SANDBOX,
  withBuilderInteractiveHtml,
  withViewportMeta,
  withoutExecutableScripts,
} from '../utils/htmlRuntime.js'
import { schemaToSingleHtml } from '../utils/schemaToFiles.js'
import { colorModeFor, withColorModeHtml, withColorModePage } from '../utils/colorMode.js'
import { ColorModeRoot } from '../components/renderer/ColorMode.jsx'
import { pageHasMotion } from '../utils/motion.js'
import { previewDeviceWidth } from '../utils/previewDevices.js'
import { safeCustomCss, safeCustomJs, themeVariablesCss } from '../utils/theme.js'
import { googleFontHrefForTheme } from '../utils/googleFonts.js'
import { fontFacesUsedBy } from '../utils/fontFaces.js'
import { pageHasShow } from '../utils/pageShow.js'
import PublicToolbar from '../components/preview/PublicToolbar.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { isPreviewMessageSource, previewPageId } from '../utils/previewMessages.js'

const MOBILE_BREAKPOINT = 768

// Genuinely responsive: narrow screens (< 768px) render the dedicated mobile
// design (390px), wider screens render the desktop design (1000px). Each is
// centered and scaled to fit its band — the two are independent layouts, not
// one design shrunk down.
function ResponsiveSite({ page }) {
  const components = page.components || []
  const ref = useRef(null)
  const [width, setWidth] = useState(CANVAS_WIDTH)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const isMobileView = width < MOBILE_BREAKPOINT
  const viewport = isMobileView ? 'mobile' : 'pc'
  const background = isMobileView
    ? page.backgroundMobile || page.background || '#ffffff'
    : page.background || '#ffffff'

  // FLOW (fluid) mode: render at the visitor's ACTUAL width with no scaling, so
  // the flex/wrap layout reflows natively at every screen size — like a normal
  // responsive website (no magnified design, no side margins).
  if (page.flowMode) {
    return (
      <div ref={ref} style={{ width: '100%', minHeight: '100vh', background }}>
        <Renderer
          components={components}
          background={background}
          viewport={viewport}
          width={width}
          flowMode
        />
      </div>
    )
  }

  const designW = isMobileView
    ? page.mobileWidth || MOBILE_CANVAS_WIDTH
    : page.canvasWidth || CANVAS_WIDTH
  // Absolute mode keeps the selected design grid at 1x, but lets full-width
  // sections use all available browser space. Regular elements remain centered
  // on the original grid; only genuinely narrow screens scale the active design.
  const renderW = Math.max(designW, width)
  const scale = Math.min(1, width / designW)
  const left = Math.max(0, (width - renderW * scale) / 2)
  const height = canvasHeight(components, viewport) * scale

  return (
    <div
      ref={ref}
      style={{ width: '100%', minHeight: '100vh', overflow: 'hidden', background }}
    >
      <div style={{ position: 'relative', height }}>
        <div
          style={{
            position: 'absolute',
            top: 0,
            left,
            width: renderW,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <Renderer
            components={components}
            background={background}
            viewport={viewport}
            width={renderW}
            designWidth={designW}
            flowMode={!!page.flowMode}
          />
        </div>
      </div>
    </div>
  )
}

// The stage a preview is shown on. "PC" is the browser window itself, so the
// page fills it as it always did; a device hands the site that device's width
// and lets it lay itself out for it — the mobile design comes from the site's
// own breakpoints, nothing here is scaled.
function PreviewStage({ device, children }) {
  const width = previewDeviceWidth(device)
  if (!width) return children
  return (
    <div className="preview-stage">
      <div className="preview-stage-device" style={{ width }}>{children}</div>
    </div>
  )
}

// A full-bleed preview pins its iframe under the top bar; inside a device it
// simply fills the frame it was given.
function stageFrameStyle(device) {
  if (previewDeviceWidth(device)) {
    return { display: 'block', width: '100%', height: '100%', border: 'none' }
  }
  return {
    position: 'fixed',
    top: '64px',
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: 'calc(100% - 64px)',
    border: 'none',
    boxSizing: 'border-box',
  }
}

export default function PreviewPage() {
  const { t } = useLanguage()
  const { slug } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const draftPreview = searchParams.get('draft') === '1'
  const [site, setSite] = useState(null)
  const [status, setStatus] = useState('loading') // loading | ok | notfound | error
  const [activeId, setActiveId] = useState(null)
  const [device, setDevice] = useState('pc')
  // The palette a visitor switched to (a site with a light/dark switch). A
  // page in a frame reports it; it is handed on when the next page opens, not
  // pushed into the page on screen, which would reload it.
  // The route keeps this page mounted from one site to the next, and a choice
  // is that site's: it is left behind with it.
  const [palette, setPalette] = useState({ chosen: null, forPage: null, pageId: null, slug })
  if (palette.slug !== slug) setPalette({ chosen: null, forPage: null, pageId: null, slug })
  const previewFrameRef = useRef(null)
  const siteCanvasRef = useRef(null)

  useEffect(() => {
    let active = true
    const load = () => {
      ;(draftPreview ? getPublicSite(slug, { draft: true }) : getPublicSite(slug))
        .then((data) => {
          if (!active) return
          setSite(data)
          setStatus('ok')
        })
        .catch((e) => {
          if (!active) return
          setStatus(e.response?.status === 404 ? 'notfound' : 'error')
        })
    }
    load()
    // A preview tab usually stays open next to the editor. Refetch when the
    // user switches back to it, so a fresh Save shows up without a manual
    // reload — otherwise "Apply & Save did nothing" is the natural (wrong)
    // conclusion. Identical content produces an identical srcDoc string, so
    // an unchanged site never reloads the iframe.
    const onBack = () => {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('focus', onBack)
    }
  }, [slug, draftPreview])

  // Apply launch metadata to the public page, so the readiness settings also
  // drive search results, social previews, and the browser tab.
  // The app's own title, captured once on mount. Reading it lazily inside the
  // effect below picked up the title THIS page had already set, so navigating
  // away left the visited site's name in the browser tab.
  const appTitleRef = useRef(typeof document === 'undefined' ? '' : document.title)
  useEffect(() => {
    if (!site) return undefined
    const seo = site.site_options?.seo || {}
    const previousTitle = appTitleRef.current
    document.title = seo.title?.trim() || site.title || previousTitle
    const touched = []
    const setMeta = (attribute, key, content) => {
      if (!String(content || '').trim()) return
      let node = document.head.querySelector(`meta[${attribute}="${key}"]`)
      const created = !node
      if (!node) {
        node = document.createElement('meta')
        node.setAttribute(attribute, key)
        document.head.appendChild(node)
      }
      touched.push({ node, created, previous: node.getAttribute('content') })
      node.setAttribute('content', String(content).trim())
    }
    setMeta('name', 'description', seo.description)
    setMeta('property', 'og:title', seo.title || site.title)
    setMeta('property', 'og:description', seo.description)
    setMeta('property', 'og:image', seo.socialImage)

    if (String(seo.favicon || '').trim()) {
      let favicon = document.head.querySelector('link[rel~="icon"]')
      const created = !favicon
      if (!favicon) {
        favicon = document.createElement('link')
        favicon.setAttribute('rel', 'icon')
        document.head.appendChild(favicon)
      }
      touched.push({ favicon, created, previous: favicon.getAttribute('href') })
      favicon.setAttribute('href', seo.favicon.trim())
    }

    return () => {
      document.title = previousTitle
      touched.forEach(({ node, favicon, created, previous }) => {
        const element = node || favicon
        if (created) element.remove()
        else if (node) {
          if (previous == null) node.removeAttribute('content')
          else node.setAttribute('content', previous)
        } else if (previous == null) favicon.removeAttribute('href')
        else favicon.setAttribute('href', previous)
      })
    }
  }, [site])

  // Count exactly ONE view per slug per browser tab session. The sessionStorage
  // guard makes this idempotent against React StrictMode's double-effect, the
  // focus/visibility refetches above, and plain refreshes — so a single visit
  // is a single view (the backend also skips the owner's own views).
  useEffect(() => {
    if (!slug || draftPreview) return
    const key = `pwb-viewed:${slug}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    countSiteView(slug).catch(() => sessionStorage.removeItem(key))
  }, [slug, draftPreview])

  useEffect(() => {
    const send = async (data, page, source) => {
      try {
        await submitSiteForm(slug, data, page)
        source?.postMessage?.({ type: 'pwb-form-result', ok: true }, '*')
        return true
      } catch {
        source?.postMessage?.({ type: 'pwb-form-result', ok: false }, '*')
        return false
      }
    }
    const onMessage = (event) => {
      if (!isPreviewMessageSource(event, previewFrameRef.current, siteCanvasRef.current)) return
      if (event.data?.type === 'pwb-form-submit') {
        send(event.data.data || {}, event.data.page || activeId || '', event.source)
      }
    }
    const onSubmit = (event) => {
      const form = event.target
      if (!form?.matches?.('form') || !form.closest('[data-public-site-canvas]')) return
      const action = String(form.getAttribute('action') || '').trim()
      if (/^https?:\/\//i.test(action) || /^mailto:|^tel:/i.test(action)) return
      event.preventDefault()
      const data = {}
      form.querySelectorAll('input,textarea,select').forEach((field) => {
        const type = String(field.type || '').toLowerCase()
        const name = String(field.name || field.id || '').trim()
        if (!name || type === 'password' || type === 'file' || type === 'hidden') return
        if ((type === 'checkbox' || type === 'radio') && !field.checked) return
        data[name.slice(0, 80)] = String(field.value || '').slice(0, 2000)
      })
      send(data, activeId || '').then((ok) => {
        let result = form.querySelector('[data-pwb-form-status]')
        if (!result) {
          result = document.createElement('div')
          result.dataset.pwbFormStatus = ''
          result.setAttribute('role', 'status')
          form.appendChild(result)
        }
        result.textContent = t(ok ? 'Message sent.' : 'Message could not be sent.')
      })
    }
    window.addEventListener('message', onMessage)
    document.addEventListener('submit', onSubmit, true)
    return () => {
      window.removeEventListener('message', onMessage)
      document.removeEventListener('submit', onSubmit, true)
    }
  }, [activeId, slug, t])

  // Pick the visible page from the URL hash (#<pageId>) so links/anchors work.
  // Only switch when the hash names a real page — in-page anchors like #top or
  // #contact are scroll targets and must NOT bounce the visitor to the home
  // page. The first pick (no/unknown hash) defaults to the first page.
  useEffect(() => {
    if (!site) return
    const pages = site?.schema?.pages || []
    const pick = () => {
      const rawHash = String(window.location.hash || '').replace(/^#/, '')
      const h = previewPageId(window.location.hash)
      if (h && pages.some((p) => p.id === h)) {
        setActiveId(h)
        return
      }
      if (!rawHash) {
        setActiveId(pages[0]?.id || null)
        return
      }
      // Unknown or malformed non-empty hash (#top / #section / #%E0%A4%A):
      // keep the current page if it still exists, or fall back to the first page.
      setActiveId((prev) => (prev && pages.some((p) => p.id === prev) ? prev : pages[0]?.id || null))
    }
    pick()
    window.addEventListener('hashchange', pick)
    return () => window.removeEventListener('hashchange', pick)
  }, [site])

  // "Top of page" links (#top / #) scroll to the top in component sites —
  // there's no element with that id, so the browser wouldn't otherwise act.
  // #pageId is handled by the hashchange listener; #section scrolls natively.
  useEffect(() => {
    const onClick = (e) => {
      const a = e.target.closest?.('a[href^="#"]')
      if (!a) return
      const href = a.getAttribute('href')
      if (href === '#' || href === '#top') {
        e.preventDefault()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  // Cross-page links FROM inside a sandboxed page iframe (HTML pages, and
  // component pages that run JS) can't reach the parent directly, so their
  // runtime posts a 'pwb-navigate' message when a #hash matches no element in
  // their own document. If the hash names a real page, switch to it.
  useEffect(() => {
    const onMsg = (e) => {
      if (!isPreviewMessageSource(e, previewFrameRef.current, siteCanvasRef.current)) return
      if (e.data?.type === 'pwb-color-mode') {
        const chosen = e.data.mode
        if (chosen === 'light' || chosen === 'dark' || chosen === 'system') setPalette((was) => ({ ...was, chosen }))
        return
      }
      if (e.data?.type !== 'pwb-navigate') return
      const id = previewPageId(e.data.hash)
      const list = site?.schema?.pages || []
      if (id && list.some((p) => p.id === id)) {
        setActiveId(id)
        window.history.pushState(null, '', `#${encodeURIComponent(id)}`)
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [site])

  // All hooks MUST be called on every render in the same order — keep these
  // memos above the early returns below so React doesn't see the hook count
  // change between "loading" and "ok" renders.
  const sitePages = site?.schema?.pages
  const pages = useMemo(() => sitePages || [], [sitePages])
  const current = useMemo(
    () => pages.find((p) => p.id === activeId) || pages[0] || {},
    [pages, activeId],
  )
  if (palette.pageId !== current.id) setPalette((was) => ({ ...was, forPage: was.chosen, pageId: current.id }))
  const colorMode = useMemo(() => {
    const mode = colorModeFor(site?.schema, current)
    return mode && palette.forPage ? { ...mode, initial: palette.forPage } : mode
  }, [site?.schema, current, palette.forPage])
  const hasCustomJs = !!safeCustomJs(site?.schema?.customJs)
  // A site's own stylesheet is its owner's to write, and it is not ours to run:
  // in this document `button { display: none }` or a full-screen ::before would
  // style the viewer around the page too — somebody else's CSS on the app's
  // origin, in front of a signed-in visitor. Like a site with scripts, a site
  // with a stylesheet is shown in the sandboxed frame, as its published page is.
  const hasCustomCss = !!safeCustomCss(site?.schema?.customCss).trim()
  const hasHtmlEmbed = useMemo(() => {
    const walk = (arr) => {
      for (const c of arr || []) {
        if (c?.type === 'html') return true
        if (Array.isArray(c?.children) && walk(c.children)) return true
      }
      return false
    }
    return (site?.schema?.pages || []).some((p) => walk(p?.components))
  }, [site?.schema?.pages])
  const hasPinnedFixed = useMemo(() => {
    // Sticky counts too: on absolute pages it needs the export runtime's
    // stick handler (iframe path) — the plain Renderer would drop it at the
    // page top and never engage it inside the scaled wrapper.
    const walk = (arr) => {
      for (const c of arr || []) {
        if (['fixed', 'sticky'].includes(c?.props?.scrollBehavior)) return true
        if (Array.isArray(c?.children) && walk(c.children)) return true
      }
      return false
    }
    return (site?.schema?.pages || []).some((p) => walk(p?.components))
  }, [site?.schema?.pages])
  // Reveal/hover motion lives in the export's stylesheet + observer, so a page
  // that uses it must publish through the iframe, not the plain React renderer.
  const hasMotion = useMemo(
    () => (site?.schema?.pages || []).some((p) => pageHasMotion(p)),
    [site?.schema?.pages],
  )
  // Blocks shown and hidden by keys run in the export's script too.
  const hasShow = useMemo(() => (site?.schema?.pages || []).some((p) => pageHasShow(p)), [site?.schema?.pages])
  const useIframe = hasCustomJs || hasCustomCss || hasHtmlEmbed || hasPinnedFixed || hasMotion || hasShow
  const staticMode = searchParams.get('mode') === 'static'
  const iframeHtml = useMemo(() => {
    if (!useIframe || !current?.id) return ''
    const pageSchema = {
      theme: site?.schema?.theme,
      // The page's own fonts are written into the frame: it does not see
      // the preview's.
      fontFaces: site?.schema?.fontFaces,
      customCss: site?.schema?.customCss,
      customJs: staticMode ? '' : site?.schema?.customJs,
      pages: [current],
    }
    const rendered = schemaToSingleHtml(pageSchema, site?.title || current.name || 'My Site', { colorMode })
    return staticMode ? withoutExecutableScripts(rendered) : rendered
  }, [
    useIframe,
    staticMode,
    current,
    colorMode,
    site?.schema?.theme,
    site?.schema?.fontFaces,
    site?.schema?.customCss,
    site?.schema?.customJs,
    site?.title,
  ])

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center text-[var(--studio-text-faint)]">
        {t('Loading...')}
      </div>
    )
  }

  if (status === 'notfound' || status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-[var(--studio-shell)] p-6 text-center">
        <h1 className="text-2xl font-semibold tracking-[-0.04em] text-[var(--studio-text)]">
          {status === 'notfound' ? t('Site not available') : t('Something went wrong')}
        </h1>
        <p className="text-sm text-[var(--studio-text-muted)]">
          {status === 'notfound'
            ? t('This site does not exist or has not been published yet.')
            : t('Please try again later.')}
        </p>
        <Link to="/" className="ms-btn ms-btn-primary mt-3">
          {t('Go to the builder')}
        </Link>
      </div>
    )
  }

  const go = (pageId) => {
    setActiveId(pageId)
    window.history.pushState(null, '', `#${encodeURIComponent(pageId)}`)
  }
  const draftNotice = site?.published === false
    ? t('Draft preview: this site is not published yet, only you can see it.')
    : draftPreview
      ? t('Draft preview: you are viewing your saved draft; visitors still see the live site.')
      : ''

  // HTML site: render the raw document(s) in a sandboxed iframe so the
  // JavaScript runs (isolated — allow-scripts WITHOUT allow-same-origin, so it
  // cannot touch this app or the visitor's session). Multi-page sites carry
  // one document per schema page; a top nav switches between them. Legacy
  // single-document sites only have site.html.
  // Resolve the HTML for a page: its own per-page document, or — for a legacy
  // single-document site — site.html mapped onto the home page.
  const htmlFor = (p) => {
    if ((p?.html || '').trim()) return p.html
    if (p && pages[0]?.id === p.id && (site?.html || '').trim()) return site.html
    return ''
  }
  const currentHtml = htmlFor(current)
  // The ACTIVE page decides how THIS view renders, so a mixed site can have
  // HTML pages and component pages side by side — all reachable from one nav.
  const currentIsHtml = current?.mode === 'html' || !!currentHtml.trim()
  if (currentIsHtml) {
    const staticMode = searchParams.get('mode') === 'static'
    // Inject a viewport meta when the document lacks one so phones render
    // the responsive layout instead of a zoomed-out desktop page. Live mode
    // also gets the interactive shim (tabs + '#' anchor interception) — the
    // same behaviours the editor's View mode injects, minus the editor-only
    // readonly guard. Without it, in-page anchor links would navigate the
    // about:srcdoc iframe and blank the site out.
    const pageHtml = withColorModeHtml(currentHtml, colorMode)
    const iframeHtml = withViewportMeta(
      staticMode
        ? withoutExecutableScripts(pageHtml)
        : withBuilderInteractiveHtml(pageHtml),
    )
    const setHtmlPreviewMode = (nextMode) => {
      const next = new URLSearchParams(searchParams)
      if (nextMode === 'static') next.set('mode', 'static')
      else next.delete('mode')
      setSearchParams(next, { replace: true })
    }
    return (
      <>
        <PublicToolbar
          site={site}
          pages={pages}
          activePageId={current.id}
          onNavigate={go}
          device={device}
          onDeviceChange={setDevice}
          scriptMode={staticMode ? 'static' : 'live'}
          onScriptModeChange={setHtmlPreviewMode}
        />
        <PreviewStage device={device}>
          <iframe
            key={current.id}
            ref={previewFrameRef}
            title={site.title || 'site'}
            srcDoc={iframeHtml}
            sandbox={staticMode ? STATIC_HTML_SANDBOX : PUBLIC_HTML_SANDBOX}
            allow={HTML_ALLOW}
            allowFullScreen
            style={stageFrameStyle(device)}
          />
        </PreviewStage>
        {draftNotice && (
          <div className="fixed bottom-4 left-1/2 z-[100] -translate-x-1/2 studio-status-warning rounded-[var(--studio-radius)] border px-4 py-2 text-xs font-medium shadow-[var(--studio-shadow)]">
            {draftNotice}
          </div>
        )}
      </>
    )
  }

  // Theme variables only (each value cleaned by themeVariablesCss). The site's
  // custom CSS never reaches this document: see hasCustomCss.
  const siteCss = `${themeVariablesCss(current?.theme || site?.schema?.theme)}
body { font-family: var(--site-font, system-ui, 'Segoe UI', Roboto, sans-serif); color: var(--site-text, #1d1d1f); background: var(--site-bg, #ffffff); }`

  if (useIframe) {
    const setComponentPreviewMode = (nextMode) => {
      const next = new URLSearchParams(searchParams)
      if (nextMode === 'static') next.set('mode', 'static')
      else next.delete('mode')
      setSearchParams(next, { replace: true })
    }
    return (
      <>
        <PublicToolbar
          site={site}
          pages={pages}
          activePageId={current.id}
          onNavigate={go}
          device={device}
          onDeviceChange={setDevice}
          scriptMode={staticMode ? 'static' : 'live'}
          onScriptModeChange={setComponentPreviewMode}
        />
        <PreviewStage device={device}>
          <iframe
            key={`${current.id}-${staticMode ? 'static' : 'live'}`}
            ref={previewFrameRef}
            title={site.title || current.name || 'site'}
            srcDoc={iframeHtml}
            // Component sites keep allow-scripts on in BOTH modes so the
            // internal runtime (responsive scale for non-flow pages, tabs
            // handler, anchor smooth-scroll) always works. Static mode just
            // strips the user's customJs from the emitted HTML (handled in the
            // useMemo above), so layout/clicks stay sane and only user effects
            // disappear.
            sandbox={PUBLIC_HTML_SANDBOX}
            allow={HTML_ALLOW}
            allowFullScreen
            style={stageFrameStyle(device)}
          />
        </PreviewStage>
        {draftNotice && (
          <div className="fixed bottom-4 left-1/2 z-[120] -translate-x-1/2 studio-status-warning rounded-[var(--studio-radius)] border px-4 py-2 text-xs font-medium shadow-[var(--studio-shadow)]">
            {draftNotice}
          </div>
        )}
      </>
    )
  }

  // Auto-attach Google Fonts when the theme references a curated family —
  // React's `<link>` tag still goes through the document head even in the
  // body since React 19 hoists it. `key` forces a remount when the font
  // changes so stale URLs don't linger.
  // The page on screen may keep its own theme ("This page only").
  const fontHref = googleFontHrefForTheme(current?.theme || site?.schema?.theme, current?.fonts)
  // The fonts the site carries inside itself (utils/fontFaces.js).
  const ownFonts = current?.mode === 'html' ? '' : fontFacesUsedBy(site?.schema?.fontFaces, current?.components)
  return (
    <div className="min-h-screen pt-16">
      <PublicToolbar
        site={site}
        pages={pages}
        activePageId={current.id}
        onNavigate={go}
        device={device}
        onDeviceChange={setDevice}
      />
      {ownFonts && <style data-pwb-fonts>{ownFonts}</style>}
      {fontHref && (
        <>
          <link rel="preconnect" href="https://fonts.googleapis.com" crossOrigin="anonymous" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          <link key={fontHref} rel="stylesheet" href={fontHref} />
        </>
      )}
      <style>{siteCss}</style>
      <PreviewStage device={device}>
        <div ref={siteCanvasRef} data-public-site-canvas className="site-surface">
          <ColorModeRoot key={slug} mode={colorMode} onChoose={(chosen) => setPalette((was) => ({ ...was, chosen }))}>
            <ResponsiveSite key={current.id} page={withColorModePage(current, colorMode)} />
          </ColorModeRoot>
        </div>
      </PreviewStage>

      {draftNotice && (
        <div className="fixed bottom-4 left-1/2 z-[100] -translate-x-1/2 studio-status-warning rounded-[var(--studio-radius)] border px-4 py-2 text-xs font-medium shadow-[var(--studio-shadow)]">
          {draftNotice}
        </div>
      )}
    </div>
  )
}
