import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../../i18n/useLanguage.js'
import { builtPreview, loadPreview } from '../../utils/sitePreviewDocument.js'

// A live, scaled-down thumbnail of a site's home page (the "Minecraft map"
// under the title). Lazy: only fetches + renders once the card scrolls near
// view (IntersectionObserver). Inert: scripts are stripped AND the iframe is
// fully sandboxed, so a thumbnail can never run code or be clicked into. The
// built document is kept per site (utils/sitePreviewDocument.js).

const LOGICAL_W = 1200
const PHONE_W = 390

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
// own sake. `fill` takes the size of the box around it instead of a height;
// `mobile` lays the page out at a phone's width.
export default function SitePreview({
  site, height = 150, source = 'owner', framed = true, fill = false, mobile = false,
}) {
  const { t } = useLanguage()
  const boxRef = useRef(null)
  const [fetched, setFetched] = useState({ siteId: null, html: null, failed: false })
  const [visible, setVisible] = useState(false)
  const [width, setWidth] = useState(360)
  const [boxHeight, setBoxHeight] = useState(0)
  // The page a loaded frame shows. Until it has one the frame is plain white,
  // which flashes on the dark theme.
  const [drawn, setDrawn] = useState(null)
  // A broken image falls back to the live thumbnail rather than an empty box.
  const [failedImageSiteId, setFailedImageSiteId] = useState(null)
  const doc = builtPreview(site.id) || (fetched.siteId === site.id ? fetched.html : null)
  const failed = fetched.siteId === site.id && fetched.failed
  const imageFailed = failedImageSiteId === site.id
  const image = imageFailed ? '' : shareImage(site)
  // Whole until measured: a wrong guess then shows a margin, never a crop.
  const [fit, setFit] = useState('contain')
  const shownHeight = fill ? boxHeight : height
  const compactThumb = shownHeight <= 64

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

  // Track the box so the page can be scaled to fit it.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const update = () => {
      setWidth(el.clientWidth || 360)
      setBoxHeight(el.clientHeight)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fetch + build the document once revealed. One that is already built is
  // drawn from the first render and never reaches here.
  useEffect(() => {
    if (!visible || doc || image) return undefined
    let alive = true
    loadPreview(site, source)
      .then((html) => { if (alive) setFetched({ siteId: site.id, html, failed: false }) })
      .catch(() => { if (alive) setFetched({ siteId: site.id, html: null, failed: true }) })
    return () => { alive = false }
  }, [visible, doc, image, site, source])

  const targetWidth = mobile ? PHONE_W : LOGICAL_W
  const scale = width / targetWidth

  return (
    // contain: inline-size keeps the thumbnail at the width it is given. A
    // 1200px image or page inside it otherwise sets the minimum width of a
    // grid track sized by content, and the card and page overflow with it.
    <div
      ref={boxRef}
      className={`relative w-full overflow-hidden bg-[var(--studio-control)] [contain:inline-size] ${framed && !fill ? 'rounded-xl border border-[var(--studio-border)]' : ''}`}
      style={{ height: fill ? '100%' : height }}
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
          className="site-preview-frame"
          data-drawn={drawn === doc || undefined}
          onLoad={() => setDrawn(doc)}
          style={{
            width: targetWidth,
            height: Math.ceil(shownHeight / (scale || 1)),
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
