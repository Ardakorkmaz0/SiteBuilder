import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cloneSite, reportSite } from '../../api/sites.js'
import { useAuthStore } from '../../store/authStore.js'
import { apiError } from '../../utils/errors.js'
import { useGoBack } from '../../utils/useGoBack.js'
import { useMediaQuery } from '../../utils/useMediaQuery.js'
import { PREVIEW_DEVICES } from '../../utils/previewDevices.js'
import { schemaToSingleHtml } from '../../utils/schemaToFiles.js'
import LanguageSwitcher from '../LanguageSwitcher.jsx'
import ReportDialog from '../dashboard/ReportDialog.jsx'
import { dialogOrigin } from '../../utils/dialogOrigin.js'
import StudioIcon from '../dashboard/StudioIcon.jsx'
import { CodeColorsToggle, CodeText } from '../editor/CodeField.jsx'
import { useLanguage } from '../../i18n/useLanguage.js'
import { useGuestGate } from '../../utils/useGuestGate.jsx'
import { useEscapeToClose } from '../../ui/useEscapeToClose.js'

// Below this the bar has no room for the two segments next to the page tabs,
// so they move into the ⋯ menu — one copy of each either way.
const NARROW_BAR_QUERY = '(max-width: 899.98px)'

// The source (code) of a public site: its raw HTML when it has one, else the
// HTML emitted from its component schema.
function sourceOf(site) {
  if (site?.html && site.html.trim()) return site.html
  const pages = site?.schema?.pages || []
  const htmlPage = pages.find((p) => p.html && p.html.trim())
  if (htmlPage) return htmlPage.html
  try {
    return schemaToSingleHtml(site?.schema || {}, site?.title || 'Site')
  } catch {
    return '<!-- could not generate source -->'
  }
}

// From here a row of tabs stops being the quick way to a page.
const PAGES_FOR_MENU = 5
const DEVICE_ICONS = { pc: 'desktop', tablet: 'tablet', mobile: 'phone' }

// The creator's photo, or an initial.
function CreatorAvatar({ url, name }) {
  if (url) return <img src={url} alt="" className="preview-owner-photo" />
  return <span className="preview-owner-photo">{(name || '?').trim().charAt(0).toUpperCase()}</span>
}

// One studio segment — the same control the editor's canvas bar uses for its
// devices, so switching between the two reads the same way.
function Segment({ label, options, value, onChange, className = '' }) {
  return (
    <div role="group" aria-label={label} className={`studio-segment shrink-0 ${className}`}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          title={option.title}
          aria-label={option.icon ? option.label : undefined}
          onClick={() => onChange(option.id)}
          aria-pressed={value === option.id}
          className={
            value === option.id
              ? 'studio-segment-btn studio-segment-btn-active'
              : 'studio-segment-btn'
          }
        >
          {option.icon ? <StudioIcon name={option.icon} size={16} /> : option.label}
        </button>
      ))}
    </div>
  )
}

// Floating toolbar on a public site page: view the code, or "Use this" to clone
// the site into your own account and edit it. The view controls (device width,
// and whether the page's scripts run) live here too — they belong to the same
// bar as the page tabs, not to a box floating over the site's own footer.
export default function PublicToolbar({
  site,
  pages = [],
  activePageId,
  onNavigate,
  device,
  onDeviceChange,
  scriptMode,
  onScriptModeChange,
}) {
  const { t } = useLanguage()
  const [showCode, setShowCode] = useState(false)
  const [cloning, setCloning] = useState(false)
  const [cloneError, setCloneError] = useState('')
  const [copied, setCopied] = useState(false)
  const [reportOrigin, setReportOrigin] = useState(null)
  const moreRef = useRef(null)
  useEscapeToClose(showCode, () => setShowCode(false))
  const [moreOpen, setMoreOpen] = useState(false)
  useEscapeToClose(moreOpen, () => setMoreOpen(false))
  const [pagesOpen, setPagesOpen] = useState(false)
  useEscapeToClose(pagesOpen, () => setPagesOpen(false))
  // A row that overflows scrolls with no bar to show it: the open page stays in it.
  const pageRow = useRef(null)
  useEffect(() => {
    pageRow.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activePageId])
  const navigate = useNavigate()
  const goBack = useGoBack('/')
  const token = useAuthStore((s) => s.token)
  const { gate: guestGate, dialog: guestDialog } = useGuestGate()
  const narrow = useMediaQuery(NARROW_BAR_QUERY)

  async function onUse() {
    if (!token) {
      navigate('/login')
      return
    }
    setCloning(true)
    setCloneError('')
    try {
      const copy = await cloneSite(site.slug)
      navigate(`/editor/${copy.id}`)
    } catch (err) {
      setCloning(false)
      // A guest at the site limit is told what an account changes; anything
      // else says why, instead of the button just stopping.
      if (err?.response?.data?.code === 'guest_forbidden' && guestGate('limit')) return
      setCloneError(apiError(err, t('Could not copy this site.')))
    }
  }

  function onOpenReport() {
    if (!token) {
      navigate('/login')
      return
    }
    // A report is a claim about someone else's work: it comes from an account,
    // not from a made-up name.
    if (guestGate('report')) return
    setReportOrigin(dialogOrigin(moreRef.current))
  }

  const code = showCode ? sourceOf(site) : ''
  const ownerName = site?.owner_display_name || site?.owner_username || ''

  const deviceOptions = PREVIEW_DEVICES.map(({ id, label }) => ({
    id,
    label: t(label),
    icon: DEVICE_ICONS[id],
    title: t('See this site at {device} width', { device: t(label) }),
  }))
  const scriptOptions = [
    { id: 'static', label: t('Static'), title: t('Static preview') },
    { id: 'live', label: t('JavaScript'), title: t('Run JavaScript') },
  ]
  const deviceSegment = onDeviceChange && (
    <Segment
      label={t('Preview width')}
      options={deviceOptions}
      value={device}
      onChange={onDeviceChange}
    />
  )
  const scriptSegment = onScriptModeChange && (
    <Segment
      label={t('Scripts')}
      options={scriptOptions}
      value={scriptMode}
      onChange={onScriptModeChange}
    />
  )

  return (
    <>
      {guestDialog}
      {cloneError && (
        <div role="alert" className="studio-theme-surface studio-status-danger fixed bottom-4 left-1/2 z-[135] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-[var(--studio-radius)] border px-4 py-2 text-xs font-medium shadow-[var(--studio-shadow)]">
          {cloneError}
        </div>
      )}
      <div className="studio-theme-surface">
        <header className="preview-topbar">
          <div className="preview-topbar-inner">
            <div className="preview-topbar-leading">
              <Link
                to="/"
                title={t('Sitebuilder home')}
                aria-label={t('Sitebuilder home')}
                className="preview-brand"
              >
                <i className="preview-brand-mark" aria-hidden="true" />
                <strong>SiteBuilder</strong>
              </Link>
              <button type="button" onClick={goBack} title={t('Go back')} className="preview-toolbar-icon-btn">
                <StudioIcon name="left" size={17} />
                <span className="sr-only">{t('Back')}</span>
              </button>
              <div className="preview-site-meta">
                <strong title={site?.title} className="preview-site-title">{site?.title || t('Preview')}</strong>
                {site?.owner_id && ownerName && (
                  <Link to={`/u/${site.owner_id}`} className="preview-owner-link">
                    <CreatorAvatar url={site.owner_avatar_url} name={ownerName} />
                    <span className="truncate">{ownerName}</span>
                  </Link>
                )}
              </div>
            </div>

            <div className="preview-page-area">
            <nav ref={pageRow} aria-label={t('Site pages')} className="preview-page-nav">
              {pages.map((page) => (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => onNavigate?.(page.id)}
                  aria-current={page.id === activePageId ? 'page' : undefined}
                  className={page.id === activePageId ? 'preview-page-tab preview-page-tab-active' : 'preview-page-tab'}
                >
                  <span className="truncate">{page.name}</span>
                </button>
              ))}
            </nav>
            {!narrow && pages.length >= PAGES_FOR_MENU && (
              <button
                type="button"
                onClick={() => setPagesOpen((open) => !open)}
                aria-expanded={pagesOpen}
                className="preview-page-tab preview-page-all"
              >
                {t('All pages ({count})', { count: pages.length })} <StudioIcon name="down" size={14} />
              </button>
            )}
            {pagesOpen && (
              <>
                <button type="button" aria-label={t('Close menu')} className="fixed inset-0 z-[131] cursor-default" onClick={() => setPagesOpen(false)} />
                <ul className="preview-pages-menu">
                  {pages.map((page) => (
                    <li key={page.id}>
                      <button
                        type="button"
                        aria-current={page.id === activePageId ? 'page' : undefined}
                        onClick={() => { setPagesOpen(false); onNavigate?.(page.id) }}
                        className="preview-menu-item"
                      >
                        <span className="truncate">{page.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            </div>

            <div className="preview-topbar-actions">
              {!narrow && deviceSegment}
              {!narrow && scriptSegment}
              {!narrow && (
                <button
                  type="button"
                  onClick={() => setShowCode(true)}
                  title={t("View this site's source code")}
                  className="preview-toolbar-btn"
                >
                  <StudioIcon name="code" size={16} /> <span>{t('Code')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onUse}
                disabled={cloning}
                title={t('Copy this site into your account and edit it')}
                className="preview-toolbar-primary"
              >
                {cloning ? t('Copying…') : t('Use this')}
              </button>
              <div className="hidden xl:block"><LanguageSwitcher /></div>
              <button
                ref={moreRef}
                type="button"
                onClick={() => setMoreOpen((open) => !open)}
                aria-label={t('More actions')}
                aria-expanded={moreOpen}
                className="preview-toolbar-icon-btn"
              >
                <StudioIcon name="dot" size={18} />
              </button>
            </div>
          </div>
        </header>

        {moreOpen && (
          <>
            <button type="button" aria-label={t('Close menu')} className="fixed inset-0 z-[131] cursor-default" onClick={() => setMoreOpen(false)} />
            <div role="menu" className="preview-actions-menu">
              {narrow && (deviceSegment || scriptSegment) && (
                <div className="flex flex-wrap items-center gap-2 border-b border-[var(--studio-border)] px-2.5 py-2.5">
                  {deviceSegment}
                  {scriptSegment}
                </div>
              )}
              {narrow && (
                <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); setShowCode(true) }} className="preview-menu-item">
                  <StudioIcon name="code" size={16} /> {t("View this site's source code")}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => { setMoreOpen(false); onOpenReport() }}
                className="preview-menu-item text-[var(--studio-danger)]"
              >
                <StudioIcon name="flag" size={16} /> {t('Report this site')}
              </button>
              {site?.owner_id && ownerName && (
                <Link to={`/u/${site.owner_id}`} role="menuitem" className="preview-menu-item" onClick={() => setMoreOpen(false)}>
                  <CreatorAvatar url={site.owner_avatar_url} name={ownerName} />
                  <span className="truncate">{t('By {name} — see their profile', { name: ownerName })}</span>
                </Link>
              )}
              <div className="border-t border-[var(--studio-border)] px-2.5 py-2 xl:hidden">
                <LanguageSwitcher />
              </div>
            </div>
          </>
        )}
      </div>

      {showCode && (
        <div
          className="studio-theme-surface studio-overlay fixed inset-0 z-[140] flex items-center justify-center p-4"
          onClick={() => setShowCode(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="site-source-title"
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/10 bg-[#1e1e1e] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
              <h2 id="site-source-title" className="truncate text-sm font-semibold text-gray-200">
                {t('Source')} — {site.title}
              </h2>
              <div className="flex shrink-0 items-center gap-2">
                <CodeColorsToggle />
                {/* Focus comes here from the toolbar, so the dialog is where the keyboard is. */}
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    navigator.clipboard?.writeText(code)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  }}
                  className="rounded-md border border-white/15 px-2.5 py-1 text-xs font-medium text-gray-200 hover:bg-white/10"
                >
                  {copied ? t('Copied ✓') : t('Copy')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCode(false)}
                  aria-label={t('Close')}
                  className="rounded-md px-2 py-1 text-sm text-gray-300 hover:bg-white/10"
                >
                  <StudioIcon name="x" size={16} />
                </button>
              </div>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto whitespace-pre p-4 font-mono text-xs leading-relaxed text-gray-100">
              <CodeText value={code} />
            </pre>
          </div>
        </div>
      )}

      {reportOrigin && (
        <ReportDialog
          title={t('Report this site')}
          about={site.title}
          thanks={t('Thanks — our team will review this site.')}
          origin={reportOrigin}
          send={(reason, detail) => reportSite(site.id, reason, detail)}
          onClose={() => setReportOrigin(null)}
        />
      )}
    </>
  )
}
