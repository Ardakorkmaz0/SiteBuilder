import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import SitePreview from './SitePreview.jsx'
import {
  CodeIcon, CopyIcon, EyeIcon, GlobeIcon, MoreHorizontalIcon, PinIcon, TrashIcon,
} from '../icons.jsx'
import { useLanguage } from '../../i18n/useLanguage.js'
import { siteAddress } from '../../utils/siteAddress.js'
import { formatRelativeActivity } from '../../utils/siteSort.js'
import { useEscapeToClose } from '../../ui/useEscapeToClose.js'
import { closeWhenFocusLeaves } from '../../ui/closeWhenFocusLeaves.js'
import '../../ui/sites-design.css'

function HealthPill({ complete, children }) {
  return (
    <span className={`owner-site-health-pill ${complete ? 'owner-site-health-pill-complete' : ''}`}>
      {children}
    </span>
  )
}

function projectHealth(site) {
  return site.project_health || {
    score: site.published ? 45 : 20,
    page_count: 1,
    mobile_ready: false,
    seo_ready: false,
    seo_pages: 0,
    seo_total: 1,
    domain_ready: site.domain_status === 'connected',
  }
}

function useActionsMenu() {
  const [menuOpen, setMenuOpen] = useState(false)
  useEscapeToClose(menuOpen, () => setMenuOpen(false))
  const menuRef = useRef(null)
  const popupRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    popupRef.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus()
    const close = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])

  function onMenuKeyDown(event) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const actions = [...popupRef.current.querySelectorAll('[role="menuitem"]:not(:disabled)')]
    if (!actions.length) return
    event.preventDefault()
    const current = actions.indexOf(document.activeElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? actions.length - 1
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + actions.length) % actions.length
    actions[next].focus()
  }

  return {
    menuOpen,
    setMenuOpen,
    menuRef,
    popupRef,
    onMenuKeyDown,
    onTriggerKeyDown: (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setMenuOpen(true)
      }
    },
    onRootBlur: (event) => closeWhenFocusLeaves(event.currentTarget, () => setMenuOpen(false)),
  }
}

export default function OwnerSiteCard({
  site, isPinned, onTogglePin, onDelete, onDuplicate, onExport, busyAction, view = 'grid',
}) {
  const { language, t } = useLanguage()
  const address = siteAddress(site)
  const { menuOpen, setMenuOpen, menuRef, popupRef, onMenuKeyDown, onTriggerKeyDown, onRootBlur } = useActionsMenu()
  const titleId = useId()
  const menuId = useId()
  const health = projectHealth(site)

  const runMenuAction = (action) => {
    setMenuOpen(false)
    action?.(site)
  }

  const actionsMenu = (
    <div ref={menuRef} className="owner-site-card-menu-root" onBlur={onRootBlur}>
      <button
        type="button"
        className="studio-icon-btn owner-site-card-more"
        aria-label={`${t('Project actions')}: ${site.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? menuId : undefined}
        onKeyDown={onTriggerKeyDown}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <MoreHorizontalIcon size={17} />
      </button>
      {menuOpen && (
        <div
          ref={popupRef}
          id={menuId}
          role="menu"
          aria-label={`${t('Project actions')}: ${site.title}`}
          className="owner-site-card-menu"
          onKeyDown={onMenuKeyDown}
        >
          <button role="menuitem" type="button" onClick={() => runMenuAction(onTogglePin)}>
            <PinIcon size={14} /> {isPinned ? t('Unpin project') : t('Pin project')}
          </button>
          <button
            role="menuitem"
            type="button"
            disabled={busyAction === `duplicate-${site.id}`}
            aria-busy={busyAction === `duplicate-${site.id}`}
            onClick={() => runMenuAction(onDuplicate)}
          >
            <CopyIcon size={14} /> {busyAction === `duplicate-${site.id}` ? t('Duplicating…') : t('Duplicate')}
          </button>
          <button
            role="menuitem"
            type="button"
            disabled={busyAction === `export-${site.id}`}
            aria-busy={busyAction === `export-${site.id}`}
            onClick={() => runMenuAction(onExport)}
          >
            <CodeIcon size={14} /> {busyAction === `export-${site.id}` ? t('Preparing…') : t('Export project')}
          </button>
          {site.published && address && view !== 'list' && (
            <a
              role="menuitem"
              href={address.href}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMenuOpen(false)}
            >
              <GlobeIcon size={14} /> {t('Open live site')}
            </a>
          )}
          <div className="owner-site-card-menu-divider" />
          <button role="menuitem" type="button" onClick={() => runMenuAction(onDelete)} className="owner-site-card-delete">
            <TrashIcon size={14} /> {t('Delete site')}
          </button>
        </div>
      )}
    </div>
  )

  if (view === 'list') {
    return (
      <article className="owner-site-card owner-site-card-list" aria-labelledby={titleId}>
        <Link
          to={`/editor/${site.id}`}
          aria-label={`${t('Continue editing')}: ${site.title}`}
          className="owner-site-list-primary"
        >
          <span className="owner-site-list-thumb" aria-hidden="true">
            <SitePreview site={site} source="owner" height={48} framed={false} />
          </span>
          <span className="min-w-0">
            <h3 id={titleId} className="owner-site-title">{site.title}</h3>
            <span className="owner-site-subline">
              <span className={`studio-state-dot ${site.published ? 'studio-state-dot-live' : ''}`} aria-hidden="true" />
              <span>{site.published ? t('Published') : t('Draft')}</span>
              {site.updated_at && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeActivity(site.updated_at, language)}</span>
                </>
              )}
            </span>
          </span>
        </Link>

        <div className="owner-site-list-meta">
          <span className="owner-site-list-views">
            <EyeIcon size={13} />
            <span>{(site.view_count || 0).toLocaleString()}</span>
          </span>
          {isPinned && <PinIcon size={13} className="studio-entry-pin" />}
          {site.published && address && (
            <a
              href={address.href}
              target="_blank"
              rel="noreferrer"
              title={t('Open the live site at {address}', { address: address.label })}
              aria-label={t('Open the live site at {address}', { address: address.label })}
              className="studio-icon-btn owner-site-card-more"
            >
              <GlobeIcon size={15} />
            </a>
          )}
          {actionsMenu}
        </div>
      </article>
    )
  }

  return (
    <article className="owner-site-card" aria-labelledby={titleId}>
      <Link
        to={`/editor/${site.id}`}
        aria-label={`${t('Continue editing')}: ${site.title}`}
        className="owner-site-card-preview"
      >
        <SitePreview site={site} source="owner" height={206} framed={false} />
      </Link>

      <div className="owner-site-card-body">
        <div className="owner-site-card-top">
          <h3 id={titleId} className="owner-site-title">{site.title}</h3>
          {actionsMenu}
        </div>

        <div className="owner-site-card-statusrow">
          <span className="owner-site-subline">
            <span className={`studio-state-dot ${site.published ? 'studio-state-dot-live' : ''}`} aria-hidden="true" />
            <span>{site.published ? t('Published') : t('Draft')}</span>
            {site.updated_at && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeActivity(site.updated_at, language)}</span>
              </>
            )}
          </span>
          {isPinned && <PinIcon size={13} className="studio-entry-pin" />}
        </div>

        <div className="owner-site-card-health">
          <div className="owner-site-card-health-label">
            <span>{t('Project readiness')}</span>
            <span>{health.score}%</span>
          </div>
          <div className="owner-site-card-health-track">
            <span style={{ width: `${health.score}%` }} />
          </div>
          <div className="owner-site-card-health-pills">
            <HealthPill complete={health.mobile_ready}>{t('Mobile')}</HealthPill>
            <HealthPill complete={health.seo_ready}>{t('SEO')}</HealthPill>
            {site.custom_domain && <HealthPill complete={health.domain_ready}>{t('Domain')}</HealthPill>}
          </div>
        </div>
      </div>
    </article>
  )
}
