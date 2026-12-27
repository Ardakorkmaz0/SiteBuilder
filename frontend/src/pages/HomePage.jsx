import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { cloneSite, deleteSite, listSites } from '../api/sites.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { GUEST_SITE_LIMIT, useGuestGate } from '../utils/useGuestGate.jsx'
import { formatRelativeActivity, orderSites } from '../utils/siteSort.js'
import {
  readPinnedProjectIds,
  subscribePinnedProjects,
  syncPinnedSummaries,
  writePinnedProjectIds,
} from '../utils/pinnedProjects.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useEscapeToClose } from '../ui/useEscapeToClose.js'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { siteAddress } from '../utils/siteAddress.js'
import DashboardHeader from '../components/dashboard/DashboardHeader.jsx'
import CreateSiteWizard from '../components/dashboard/CreateSiteWizard.jsx'
import GuestStorageWarning from '../components/auth/GuestStorageWarning.jsx'
import SitePreview from '../components/dashboard/SitePreview.jsx'
import {
  ArrowRightIcon,
  CopyIcon,
  GlobeIcon,
  MonitorIcon,
  MoreHorizontalIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  SmartphoneIcon,
  TrashIcon,
} from '../components/icons.jsx'
import '../ui/studio-pages.css'

function formattedDate(value, language) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(language === 'tr' ? 'tr-TR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function ProjectQuickMenu({ site, isPinned, onTogglePin, onDuplicate, onDelete, busyAction }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const address = siteAddress(site)

  useEscapeToClose(open, () => setOpen(false))

  useEffect(() => {
    if (!open) return undefined
    const close = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const run = (fn) => {
    setOpen(false)
    fn?.(site)
  }

  return (
    <div ref={rootRef} className="relative flex-none">
      <button
        type="button"
        className="studio-icon-btn studio-row-more"
        aria-label={`${t('Project actions')}: ${site.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((prev) => !prev)
        }}
      >
        <MoreHorizontalIcon size={17} />
      </button>
      {open && (
        <div role="menu" aria-label={`${t('Project actions')}: ${site.title}`} className="studio-menu studio-inline-menu">
          <Link role="menuitem" to={`/editor/${site.id}`} onClick={() => setOpen(false)} className="studio-menu-item">
            <ArrowRightIcon size={14} /> {t('Continue editing')}
          </Link>
          {site.published && address && (
            <a role="menuitem" href={address.href} target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="studio-menu-item">
              <GlobeIcon size={14} /> {t('Open live site')}
            </a>
          )}
          <button role="menuitem" type="button" onClick={() => run(onTogglePin)} className="studio-menu-item">
            <PinIcon size={14} /> {isPinned ? t('Unpin project') : t('Pin project')}
          </button>
          <button
            role="menuitem"
            type="button"
            disabled={busyAction === `duplicate-${site.id}`}
            onClick={() => run(onDuplicate)}
            className="studio-menu-item"
          >
            <CopyIcon size={14} /> {busyAction === `duplicate-${site.id}` ? t('Duplicating…') : t('Duplicate')}
          </button>
          <div className="my-1 border-t studio-divider" />
          <button
            role="menuitem"
            type="button"
            onClick={() => run(onDelete)}
            className="studio-menu-item text-[var(--studio-danger)]"
          >
            <TrashIcon size={14} /> {t('Delete site')}
          </button>
        </div>
      )}
    </div>
  )
}

export default function HomePage() {
  const { language, t } = useLanguage()
  const compact = useCompactDashboard()
  useDocumentTitle(t('Home'))
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  const navigate = useNavigate()
  const [movedNotice, setMovedNotice] = useState(location.state?.guestWorkMoved || null)
  const [ownSites, setOwnSites] = useState([])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [pinnedIds, setPinnedIds] = useState(readPinnedProjectIds)
  const [projectQuery, setProjectQuery] = useState('')
  const [projectScope, setProjectScope] = useState('all')
  const [selectedSiteId, setSelectedSiteId] = useState(null)
  const [previewDevice, setPreviewDevice] = useState('desktop')
  const [busyAction, setBusyAction] = useState('')
  const [error, setError] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [createOrigin, setCreateOrigin] = useState(null)

  const { gate: guestGate, dialog: guestDialog } = useGuestGate()

  useEffect(() => {
    let alive = true
    listSites()
      .then((list) => {
        if (!alive) return
        setOwnSites(list)
        syncPinnedSummaries(list)
      })
      .catch((requestError) => {
        if (alive) setError(apiError(requestError))
      })
      .finally(() => {
        if (alive) setProjectsLoading(false)
      })
    return () => { alive = false }
  }, [user?.id])

  useEffect(() => subscribePinnedProjects(() => setPinnedIds(readPinnedProjectIds())), [])

  const orderedOwnSites = useMemo(
    () => orderSites(ownSites, '', { sort: 'updated', pinnedIds }),
    [ownSites, pinnedIds],
  )

  const filteredOwnSites = useMemo(() => {
    const query = projectQuery.trim().toLocaleLowerCase()
    return orderedOwnSites.filter((site) => {
      if (projectScope === 'published' && !site.published) return false
      if (projectScope === 'draft' && site.published) return false
      if (query && !`${site.title} ${site.slug || ''}`.toLocaleLowerCase().includes(query)) return false
      return true
    })
  }, [orderedOwnSites, projectQuery, projectScope])

  const activeSite = useMemo(() => {
    if (!filteredOwnSites.length) return null
    return filteredOwnSites.find((site) => site.id === selectedSiteId) || filteredOwnSites[0]
  }, [filteredOwnSites, selectedSiteId])

  const isFiltering = Boolean(projectQuery.trim()) || projectScope !== 'all'

  function openCreate(event) {
    if (user?.is_guest && ownSites.length >= GUEST_SITE_LIMIT && guestGate('limit')) return
    setCreateOrigin(event?.currentTarget || null)
    setCreateOpen(true)
  }

  function onTogglePin(site) {
    setPinnedIds((previous) => {
      const next = new Set(previous)
      if (next.has(site.id)) next.delete(site.id)
      else next.add(site.id)
      writePinnedProjectIds(next)
      syncPinnedSummaries(ownSites, next)
      return next
    })
  }

  async function onDuplicate(site) {
    setBusyAction(`duplicate-${site.id}`)
    setError('')
    try {
      const copy = await cloneSite(site.slug)
      setOwnSites((previous) => [{ ...copy, favorite_count: 0 }, ...previous])
      setSelectedSiteId(copy.id)
    } catch (requestError) {
      if (requestError?.response?.data?.code === 'guest_forbidden' && guestGate('limit')) return
      setError(apiError(requestError))
    } finally {
      setBusyAction('')
    }
  }

  async function onDelete(site) {
    if (!window.confirm(t('Delete “{title}”? This cannot be undone.', { title: site.title }))) return
    setError('')
    try {
      await deleteSite(site.id)
      const remaining = ownSites.filter((item) => item.id !== site.id)
      setOwnSites(remaining)
      if (pinnedIds.has(site.id)) {
        const next = new Set(pinnedIds)
        next.delete(site.id)
        writePinnedProjectIds(next)
        syncPinnedSummaries(remaining, next)
        setPinnedIds(next)
      }
    } catch (requestError) {
      setError(apiError(requestError))
    }
  }

  const filterBar = (
    <div className="studio-filterline">
      <label className="studio-project-query">
        <SearchIcon size={15} />
        <span className="sr-only">{t('Search projects…')}</span>
        <input
          type="search"
          value={projectQuery}
          onChange={(event) => setProjectQuery(event.target.value)}
          placeholder={t('Search projects…')}
          aria-label={t('Search projects…')}
        />
      </label>
      <div className="studio-project-scope">
        <select
          value={projectScope}
          onChange={(event) => setProjectScope(event.target.value)}
          aria-label={t('Filter by status')}
        >
          <option value="all">{t('All')}</option>
          <option value="published">{t('Published')}</option>
          <option value="draft">{t('Drafts')}</option>
        </select>
      </div>
    </div>
  )

  return (
    <div className="dashboard-page">
      <a href="#home-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--studio-panel-raised)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--studio-accent-hover)] focus:shadow-lg">
        {t('Skip to content')}
      </a>
      <DashboardHeader current="home" />

      <main id="home-main" className={compact ? 'studio-mobile-main' : 'studio-main'}>
        <GuestStorageWarning />
        {movedNotice && (
          <div role="status" className="studio-status-success mb-5 flex items-center justify-between gap-3 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
            <span>
              {t('The {count} sites you made before signing in are now in this account.', { count: movedNotice.sites })}
            </span>
            <button type="button" onClick={() => setMovedNotice(null)} aria-label={t('Dismiss')} className="studio-icon-btn shrink-0">×</button>
          </div>
        )}
        {error && (
          <div role="alert" className="studio-status-danger mb-5 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <div className={compact ? 'studio-mobile-head' : 'studio-page-head'}>
          <h1 id="workspace-heading">{t('Recent projects')}</h1>
          <div className="studio-head-actions">
            {!compact && (
              <Link to="/code" className="studio-ghost-btn">
                {t('Open local project')}
              </Link>
            )}
            <button
              type="button"
              onClick={openCreate}
              aria-haspopup="dialog"
              aria-expanded={createOpen}
              className="studio-btn studio-btn-primary studio-create-trigger min-h-9 px-3.5"
            >
              <PlusIcon size={15} /> {t('New site')}
            </button>
          </div>
        </div>

        <section aria-labelledby="workspace-heading">
          {projectsLoading ? (
            <div className="py-12 text-center" aria-busy="true">
              <p role="status" className="text-sm text-[var(--studio-text-muted)]">{t('Loading…')}</p>
            </div>
          ) : ownSites.length === 0 ? (
            <div className="dashboard-section-card border-dashed py-14 text-center">
              <h2 className="text-lg font-semibold text-[var(--studio-text)]">{t('Create your first project')}</h2>
              <p className="mt-1.5 text-sm text-[var(--studio-text-muted)]">{t('Choose a template, use AI, or bring your own HTML.')}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={openCreate}
                  aria-haspopup="dialog"
                  aria-expanded={createOpen}
                  className="studio-btn studio-btn-primary studio-create-trigger min-h-9 px-4"
                >
                  <PlusIcon size={15} /> {t('Create new site')}
                </button>
                <Link to="/explore" className="studio-btn studio-btn-secondary min-h-9 px-4">
                  {t('Explore')}
                </Link>
              </div>
            </div>
          ) : compact ? (
            <div className="studio-phone-home">
              {filterBar}
              {filteredOwnSites.length === 0 ? (
                <div className="py-12 text-center text-sm text-[var(--studio-text-muted)]">
                  <p>{t('No results found.')}</p>
                  <button
                    type="button"
                    onClick={() => { setProjectQuery(''); setProjectScope('all') }}
                    className="mt-2 text-xs font-semibold text-[var(--studio-accent-text)] hover:underline"
                  >
                    {t('Show all sites')}
                  </button>
                </div>
              ) : (
                <ul className="studio-phone-list">
                  {filteredOwnSites.map((site, index) => {
                    const isLead = index === 0 && !isFiltering
                    const isPinned = pinnedIds.has(site.id)
                    return (
                      <li key={site.id} className={isLead ? 'studio-phone-lead' : 'studio-phone-row'}>
                        {isLead ? (
                          <>
                            <Link
                              to={`/editor/${site.id}`}
                              aria-label={`${t('Continue editing')}: ${site.title}`}
                              className="studio-phone-lead-art"
                            >
                              <SitePreview site={site} source="owner" height={198} framed={false} />
                            </Link>
                            <div className="studio-phone-lead-bar">
                              <Link to={`/editor/${site.id}`} className="min-w-0 flex-1">
                                <h2 className="studio-phone-lead-title">{site.title}</h2>
                                <span className="studio-entry-sub">
                                  <span className={`studio-state-dot ${site.published ? 'studio-state-dot-live' : ''}`} aria-hidden="true" />
                                  <span>{site.published ? t('Published') : t('Draft')}</span>
                                  {site.updated_at && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{formatRelativeActivity(site.updated_at, language)}</span>
                                    </>
                                  )}
                                </span>
                              </Link>
                              {isPinned && <PinIcon size={14} className="studio-entry-pin" />}
                              <ProjectQuickMenu
                                site={site}
                                isPinned={isPinned}
                                onTogglePin={onTogglePin}
                                onDuplicate={onDuplicate}
                                onDelete={onDelete}
                                busyAction={busyAction}
                              />
                            </div>
                          </>
                        ) : (
                          <>
                            <Link to={`/editor/${site.id}`} className="studio-phone-row-link">
                              <span className="studio-phone-thumb" aria-hidden="true">
                                <SitePreview site={site} source="owner" height={44} framed={false} />
                              </span>
                              <span className="studio-entry-meta">
                                <span className="studio-entry-title">{site.title}</span>
                                <span className="studio-entry-sub">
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
                            {isPinned && <PinIcon size={13} className="studio-entry-pin" />}
                            <ProjectQuickMenu
                              site={site}
                              isPinned={isPinned}
                              onTogglePin={onTogglePin}
                              onDuplicate={onDuplicate}
                              onDelete={onDelete}
                              busyAction={busyAction}
                            />
                          </>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="studio-split">
              <div className="min-w-0">
                {filterBar}

                {filteredOwnSites.length === 0 ? (
                  <div className="py-8 text-center text-sm text-[var(--studio-text-muted)]">
                    <p>{t('No results found.')}</p>
                    <button
                      type="button"
                      onClick={() => { setProjectQuery(''); setProjectScope('all') }}
                      className="mt-2 text-xs font-semibold text-[var(--studio-accent-text)] hover:underline"
                    >
                      {t('Show all sites')}
                    </button>
                  </div>
                ) : (
                  <>
                    <ul className="studio-entries">
                      {filteredOwnSites.slice(0, 6).map((site) => {
                        const isSelected = activeSite?.id === site.id
                        const isPinned = pinnedIds.has(site.id)
                        return (
                          <li key={site.id}>
                            <button
                              type="button"
                              aria-current={isSelected ? 'true' : undefined}
                              onClick={() => setSelectedSiteId(site.id)}
                              className={`studio-entry ${isSelected ? 'studio-entry-active' : ''}`}
                            >
                              <span className="studio-entry-thumb" aria-hidden="true">
                                <SitePreview site={site} source="owner" height={44} framed={false} />
                              </span>
                              <span className="studio-entry-meta">
                                <span className="studio-entry-title">{site.title}</span>
                                <span className="studio-entry-sub">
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
                              {isPinned && <PinIcon size={13} className="studio-entry-pin" />}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                    {filteredOwnSites.length > 6 && (
                      <Link to="/sites" className="studio-entries-more">
                        {t('All sites')} ({filteredOwnSites.length}) <ArrowRightIcon size={13} />
                      </Link>
                    )}
                  </>
                )}
              </div>

              {activeSite && (
                <article className="studio-inspector" aria-labelledby="recent-project-title">
                  <div className="studio-inspector-head">
                    <h2 id="recent-project-title">{activeSite.title}</h2>
                    <div className="studio-inspector-controls">
                      <div className="studio-device-modes" role="group" aria-label={t('Preview width')}>
                        <button
                          type="button"
                          aria-label={t('Desktop preview')}
                          aria-pressed={previewDevice === 'desktop'}
                          onClick={() => setPreviewDevice('desktop')}
                        >
                          <MonitorIcon size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label={t('Mobile preview')}
                          aria-pressed={previewDevice === 'mobile'}
                          onClick={() => setPreviewDevice('mobile')}
                        >
                          <SmartphoneIcon size={15} />
                        </button>
                      </div>
                      {activeSite.published && (
                        <Link
                          to={`/site/${activeSite.slug}`}
                          className="studio-btn studio-btn-secondary min-h-9 px-3"
                          aria-label={t('View live site')}
                        >
                          <GlobeIcon size={14} /> {t('View')}
                        </Link>
                      )}
                      <Link
                        to={`/editor/${activeSite.id}`}
                        className="studio-btn studio-btn-secondary min-h-9 px-3"
                        aria-label={`${t('Continue editing')}: ${activeSite.title}`}
                      >
                        {t('Continue editing')} <ArrowRightIcon size={14} />
                      </Link>
                      <ProjectQuickMenu
                        site={activeSite}
                        isPinned={pinnedIds.has(activeSite.id)}
                        onTogglePin={onTogglePin}
                        onDuplicate={onDuplicate}
                        onDelete={onDelete}
                        busyAction={busyAction}
                      />
                    </div>
                  </div>

                  <div className={`studio-showcase ${previewDevice === 'mobile' ? 'studio-showcase-phone' : ''}`}>
                    {previewDevice === 'mobile' ? (
                      <div className="studio-showcase-phone-frame">
                        <SitePreview
                          key={`${activeSite.id}-mobile`}
                          site={activeSite}
                          source="owner"
                          height={380}
                          logicalWidth={390}
                          framed={false}
                        />
                      </div>
                    ) : (
                      <SitePreview
                        key={`${activeSite.id}-desktop`}
                        site={activeSite}
                        source="owner"
                        height={396}
                        logicalWidth={1200}
                        framed={false}
                      />
                    )}
                  </div>

                  <dl className="studio-inspector-meta">
                    <div>
                      <dt>{t('Status')}</dt>
                      <dd className="flex items-center gap-1.5">
                        <span className={`studio-state-dot ${activeSite.published ? 'studio-state-dot-live' : ''}`} aria-hidden="true" />
                        {activeSite.published ? t('Published') : t('Draft')}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('Category')}</dt>
                      <dd>{activeSite.category ? t(activeSite.category.charAt(0).toUpperCase() + activeSite.category.slice(1)) : '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('Last edited')}</dt>
                      <dd>{activeSite.updated_at ? formatRelativeActivity(activeSite.updated_at, language) || formattedDate(activeSite.updated_at, language) : '—'}</dd>
                    </div>
                    <div>
                      <dt>{t('Views')}</dt>
                      <dd>{activeSite.published ? (activeSite.view_count || 0).toLocaleString() : '—'}</dd>
                    </div>
                  </dl>
                </article>
              )}
            </div>
          )}
        </section>
      </main>

      <CreateSiteWizard
        open={createOpen}
        origin={createOrigin}
        onClose={() => setCreateOpen(false)}
        onCreated={(site) => navigate(`/editor/${site.id}`)}
      />
      {guestDialog}
    </div>
  )
}
