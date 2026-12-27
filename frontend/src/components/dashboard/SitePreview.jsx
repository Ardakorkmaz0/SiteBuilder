import { useEffect, useRef, useState } from 'react'
import { getSite, getPublicSite } from '../../api/sites.js'
import { schemaToResponsiveHtml } from '../../utils/responsiveHtml.js'
import { withoutExecutableScripts } from '../../utils/htmlRuntime.js'
import { useLanguage } from '../../i18n/useLanguage.js'

// A live, scaled-down thumbnail of a site's home page (the "Minecraft map"
// under the title). Lazy: only fetches + renders once the card scrolls near
// view (IntersectionObserver). Inert: scripts are stripped AND the iframe is
// fully sandboxed, so a thumbnail can never run code or be clicked into. The
// built document is cached per site id so re-mounts don't refetch.

const LOGICAL_W = 1200
const cache = new Map() // site.id -> html doc string
const inflight = new Map() // `${source}:${site.id}` -> Promise<string>

function buildDoc(site) {
  // Where the home page is an HTML document it comes with the page; an old or a
  // public site has it on the site.
  const html = [site.html, site.schema?.pages?.[0]?.html].find((text) => text?.trim())
  return withoutExecutableScripts(html || schemaToResponsiveHtml(site.schema, site.title))
}

// The owner's sharing image, when they chose one: the card shows what a shared
// link shows. Only a web address or a site path; the server sends nothing else.
function shareImage(site) {
  const value = String(site?.share_image || '').trim()
  return /^(https?:\/\/|\/(?!\/))/i.test(value) ? value : ''
}

// A sharing card (1200x630 and the like) fills the thumbnail. Anything closer
// to square, a logo above all, is shown whole instead: filling a wide, short
// box with it blows up its middle and cuts the rest away.
const COVER_MIN_RATIO = 1.6

function imageFit(width, height) {
  return width > 0 && height > 0 && width / height >= COVER_MIN_RATIO ? 'cover' : 'contain'
}

// `framed={false}` drops the thumbnail's own border and rounding, for a card
// that already frames it — a frame inside a frame reads as nesting for its
// own sake.
export default function SitePreview({
  site, height = 150, source = 'owner', framed = true, logicalWidth = LOGICAL_W,
}) {
  const { t } = useLanguage()
  const boxRef = useRef(null)
  const [fetched, setFetched] = useState({ siteId: null, html: null, failed: false })
  const [visible, setVisible] = useState(false)
  const [width, setWidth] = useState(360)
  // A broken image falls back to the live thumbnail rather than an empty box.
  const [failedImageSiteId, setFailedImageSiteId] = useState(null)
  const doc = cache.get(site.id) || (fetched.siteId === site.id ? fetched.html : null)
  const failed = fetched.siteId === site.id && fetched.failed
  const imageFailed = failedImageSiteId === site.id
  const image = imageFailed ? '' : shareImage(site)
  // Whole until measured: a wrong guess then shows a margin, never a crop.
  const [fit, setFit] = useState('contain')
  const compactThumb = height <= 64

  // Reveal when scrolled near the viewport.
  useEffect(() => {
    const el = boxRef.current
    if (!el || visible) return undefined
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  // Track the box width so the page can be scaled to fit it.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const update = () => setWidth(el.clientWidth || 360)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fetch + build the document once revealed (the mount initializer already
  // served any cached doc, so a hit never reaches here). Concurrent previews
  // for the same site share one request instead of firing duplicates.
  useEffect(() => {
    if (!visible || doc || image) return undefined
    let alive = true
    const key = `${source}:${site.id}`
    let request = inflight.get(key)
    if (!request) {
      const fetcher = source === 'public' ? getPublicSite(site.slug) : getSite(site.id)
      request = fetcher
        .then((full) => {
          const d = buildDoc(full)
          cache.set(site.id, d)
          return d
        })
        .finally(() => {
          if (inflight.get(key) === request) inflight.delete(key)
        })
      inflight.set(key, request)
    }
    request
      .then((d) => { if (alive) setFetched({ siteId: site.id, html: d, failed: false }) })
      .catch(() => { if (alive) setFetched({ siteId: site.id, html: null, failed: true }) })
    return () => { alive = false }
  }, [visible, doc, image, site.id, site.slug, source])

  const targetWidth = logicalWidth || LOGICAL_W
  const scale = width / targetWidth

  return (
    // contain: inline-size keeps the thumbnail at the width it is given. A
    // 1200px image or page inside it otherwise sets the minimum width of a
    // grid track sized by content, and the card and page overflow with it.
    <div
      ref={boxRef}
      className={`relative w-full overflow-hidden bg-[var(--studio-control)] [contain:inline-size] ${framed ? 'rounded-xl border border-[var(--studio-border)]' : ''}`}
      style={{ height }}
    >
      {image ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedImageSiteId(site.id)}
          onLoad={(event) => setFit(imageFit(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight))}
          data-fit={fit}
          className={fit === 'cover' ? 'h-full w-full object-cover' : 'h-full w-full object-contain p-3'}
        />
      ) : doc ? (
        <iframe
          title={`preview-${site.id}`}
          srcDoc={doc}
          sandbox=""
          tabIndex={-1}
          aria-hidden
          style={{
            width: targetWidth,
            height: Math.round(height / (scale || 1)),
            border: 'none',
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
            background: '#ffffff',
          }}
        />
      ) : compactThumb ? (
        <div className="h-full w-full bg-[var(--studio-control)]" aria-hidden="true" />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-[var(--studio-text-faint)]">
          <span>{failed ? t('No preview') : t('Loading preview…')}</span>
        </div>
      )}
    </div>
  )
}
