import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { listExplore, addFavorite, removeFavorite } from '../api/explore.js'
import { cloneSite, listSites } from '../api/sites.js'
import { pinSite } from '../api/admin.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { GUEST_SITE_LIMIT, useGuestGate } from '../utils/useGuestGate.jsx'
import { formatRelativeActivity, orderSites } from '../utils/siteSort.js'
import { readPinnedProjectIds, subscribePinnedProjects, syncPinnedSummaries } from '../utils/pinnedProjects.js'
import { forgetScroll, useScrollRestore } from '../utils/useScrollRestore.js'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import CreateSiteWizard from '../components/dashboard/CreateSiteWizard.jsx'
import DashboardHeader from '../components/dashboard/DashboardHeader.jsx'
import GuestStorageWarning from '../components/auth/GuestStorageWarning.jsx'
import SitePreview from '../components/dashboard/SitePreview.jsx'
import {
  ArrowRightIcon,
  FolderOpenIcon,
  GlobeIcon,
  LayersIcon,
  MonitorIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  SmartphoneIcon,
  StarIcon,
} from '../components/icons.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { accountName, chosenName } from '../utils/accountName.js'
import { ScratchArt } from '../components/dashboard/GuideArt.jsx'
import '../ui/explore-design.css'
import '../ui/studio-pages.css'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'

// Keep the feed across navigation within one account, including its favorite state.
let feedCache = null
const unsubscribeFeedCache = useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id || state.token !== previous.token) feedCache = null
})
if (import.meta.hot) import.meta.hot.dispose(unsubscribeFeedCache)

const CATEGORIES = [
  ['', 'All'],
  ['portfolio', 'Portfolio'],
  ['business', 'Business'],
  ['blog', 'Blog'],
  ['landing', 'Landing'],
  ['shop', 'Shop'],
  ['personal', 'Personal'],
  ['other', 'Other'],
]

function formattedDate(value, language) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language === 'tr' ? 'tr-TR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export default function ExplorePage() {
  const { language, t } = useLanguage()
  const compact = useCompactDashboard()
  useDocumentTitle(t('Explore'))
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  const [movedNotice, setMovedNotice] = useState(location.state?.guestWorkMoved || null)
  const userId = user?.id ?? null
  const cachedFeed = userId !== null && feedCache?.userId === userId ? feedCache : null
  const [category, setCategory] = useState(cachedFeed?.category ?? '')
  const [data, setData] = useState(cachedFeed ?? { userId, category: null, items: [], page: 1, hasMore: false })
  const [ownSites, setOwnSites] = useState([])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [pinnedIds, setPinnedIds] = useState(readPinnedProjectIds)
  const [projectQuery, setProjectQuery] = useState('')
  const [projectScope, setProjectScope] = useState('all')
  const [selectedSiteId, setSelectedSiteId] = useState(null)
  const [previewDevice, setPreviewDevice] = useState('desktop')
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [feedError, setFeedError] = useState('')
  const [feedAttempt, setFeedAttempt] = useState(0)
  const feedHeadingRef = useRef(null)
  const filterRailRef = useRef(null)
  const filterJump = useRef(false)
  const [pinningId, setPinningId] = useState(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [createOrigin, setCreateOrigin] = useState(null)
  const [remixingId, setRemixingId] = useState(null)
  const [favoritingIds, setFavoritingIds] = useState(new Set())
  const pendingFavorites = useRef(new Set())
  const navigate = useNavigate()

  const feedIsCurrent = data.userId === userId && data.category === category
  const items = feedIsCurrent ? data.items : []
  const loading = !feedIsCurrent && !feedError
  const orderedOwnSites = useMemo(
    () => orderSites(ownSites, '', { pinnedIds }),
    [ownSites, pinnedIds],
  )
  const filteredOwnSites = useMemo(
    () => orderSites(ownSites, projectQuery, { filter: projectScope, pinnedIds }),
    [ownSites, projectQuery, projectScope, pinnedIds],
  )
  const latestSite = orderedOwnSites[0] || null
  const activeSite = useMemo(() => {
    if (!filteredOwnSites.length) return null
    return filteredOwnSites.find((site) => site.id === selectedSiteId) || filteredOwnSites[0]
  }, [filteredOwnSites, selectedSiteId])
  const displayName = accountName(user, t, t('Creator'))
  const featuredSite = items[0] || null

  const { isGuest, gate: guestGate, dialog: guestDialog } = useGuestGate()

  function openCreate(event) {
    if (isGuest && ownSites.length >= GUEST_SITE_LIMIT && guestGate('limit')) return
    const trigger = event.currentTarget
    const { left, top, width, height } = trigger.getBoundingClientRect()
    setCreateOrigin({ left, top, width, height, trigger })
    setCreateOpen(true)
  }

  useEffect(() => subscribePinnedProjects(() => setPinnedIds(readPinnedProjectIds())), [])

  useEffect(() => {
    if (userId === null || (data.userId === userId && data.category === category)) return undefined
    let alive = true
    listExplore({ category, search: '', page: 1 })
      .then((result) => alive && setData({ userId, category, items: result.results, page: 1, hasMore: !!result.next }))
      .catch((requestError) => alive && setFeedError(apiError(requestError)))
    return () => { alive = false }
  }, [category, data.category, data.userId, userId, feedAttempt])

  useEffect(() => {
    let alive = true
    listSites()
      .then((sites) => {
        if (!alive) return
        setOwnSites(sites)
        syncPinnedSummaries(sites)
      })
      .catch((requestError) => alive && setError(apiError(requestError)))
      .finally(() => alive && setProjectsLoading(false))
    return () => { alive = false }
  }, [])

  useEffect(() => {
    feedCache = userId !== null && data.userId === userId ? data : null
  }, [data, userId])
  useScrollRestore(items.length > 0, category)

  const retryFeed = () => {
    setFeedError('')
    setFeedAttempt((attempt) => attempt + 1)
  }

  const selectCategory = (nextCategory) => {
    setError('')
    if (nextCategory === category && feedError) retryFeed()
    else setFeedError('')
    if (nextCategory !== category) {
      forgetScroll(location.pathname, nextCategory)
      filterJump.current = true
    }
    setCategory(nextCategory)
  }

  useEffect(() => {
    if (!filterJump.current || items.length === 0) return
    filterJump.current = false
    const target = compact ? feedHeadingRef.current : filterRailRef.current
    if (!target) return
    const top = target.getBoundingClientRect().top + window.scrollY
    const headerHeight = document.querySelector('.dashboard-header')?.getBoundingClientRect().height || 0
    window.scrollTo({ top: Math.max(0, top - headerHeight - (compact ? 24 : 12)), behavior: 'auto' })
  }, [items.length, category, compact])

  async function loadMore() {
    if (loadingMore || !data.hasMore) return
    setLoadingMore(true)
    try {
      const requested = category
      const result = await listExplore({ category: requested, search: '', page: data.page + 1 })
      setData((previous) => {
        if (previous.category !== requested) return previous
        return {
          ...previous,
          items: [...previous.items, ...result.results],
          page: previous.page + 1,
          hasMore: !!result.next,
        }
      })
    } catch (requestError) {
      setError(apiError(requestError))
    } finally {
      setLoadingMore(false)
    }
  }

  async function onToggleFav(site) {
    if (pendingFavorites.current.has(site.id)) return
    pendingFavorites.current.add(site.id)
    setFavoritingIds(new Set(pendingFavorites.current))
    setError('')
    const next = !site.is_favorited
    try {
      if (next) await addFavorite(site.id)
      else await removeFavorite(site.id)
      setData((previous) => ({
        ...previous,
        items: previous.items.map((item) => item.id === site.id ? {
          ...item,
          is_favorited: next,
          favorite_count: Math.max(0, (item.favorite_count || 0) + (next ? 1 : -1)),
        } : item),
      }))
    } catch (requestError) {
      setError(apiError(requestError))
    } finally {
      pendingFavorites.current.delete(site.id)
      setFavoritingIds(new Set(pendingFavorites.current))
    }
  }

  async function onRemix(site) {
    if (remixingId) return
    setRemixingId(site.id)
    setError('')
    try {
      const copy = await cloneSite(site.slug)
      navigate(`/editor/${copy.id}`)
    } catch (requestError) {
      setRemixingId(null)
      if (requestError?.response?.data?.code === 'guest_forbidden' && guestGate('limit')) return
      setError(apiError(requestError))
    }
  }

  async function onTogglePin(site) {
    if (pinningId) return
    setPinningId(site.id)
    setError('')
    const next = !site.pinned
    try {
      await pinSite(site.id, next)
      setData((previous) => ({
        ...previous,
        items: previous.items.map((item) => (
          item.id === site.id ? { ...item, pinned: next } : item
        )),
      }))
    } catch (requestError) {
      setError(apiError(requestError))
    } finally {
      setPinningId(null)
    }
  }

  // Desktop (>= 1024px): Studio shell with Masa split recent-projects inspector
  // + Community Spotlight + Odak underline-tab Explore library.
  if (!compact) {
    return (
      <div className="dashboard-page">
        <a href="#explore-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--studio-panel-raised)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--studio-accent-hover)] focus:shadow-lg">
          {t('Skip to content')}
        </a>
        <DashboardHeader current="explore" />

        <main id="explore-main" className="studio-main">
          <GuestStorageWarning />
          {movedNotice && (
            <div role="status" className="studio-status-success mb-5 flex items-center justify-between gap-3 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
              <span>
                {t('The {count} sites you made before signing in are now in this account.', { count: movedNotice.sites })}
              </span>
              <button type="button" onClick={() => setMovedNotice(null)} aria-label={t('Dismiss')} className="studio-icon-btn shrink-0">×</button>
            </div>
          )}

          <div className="studio-page-head">
            <div className="min-w-0">
              <h1 id="workspace-heading">
                {user?.is_guest && !chosenName(user) ? t('Welcome') : t('Welcome back, {name}', { name: displayName })}
              </h1>
              <p>{t('Continue your latest project or start with a fresh idea.')}</p>
            </div>
            <div className="studio-head-actions">
              <Link to="/code" className="studio-ghost-btn">
                <FolderOpenIcon size={15} /> {t('Open local project')}
              </Link>
              <button
                type="button"
                onClick={openCreate}
                aria-haspopup="dialog"
                aria-expanded={createOpen}
                className="studio-btn studio-btn-primary studio-create-trigger min-h-9 px-3.5"
              >
                <PlusIcon size={15} /> {t('Create new site')}
              </button>
            </div>
          </div>

          <section aria-label={t('Recent projects')} className="mb-10">
            {projectsLoading ? (
              <div className="dashboard-section-card p-6 text-center" aria-busy="true">
                <p role="status" className="text-sm text-[var(--studio-text-muted)]">{t('Loading…')}</p>
              </div>
            ) : ownSites.length === 0 ? (
              <div className="dashboard-section-card flex flex-wrap items-center justify-between gap-4 p-6">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-[var(--studio-text)]">{t('Create your first project')}</h2>
                  <p className="mt-1 text-sm text-[var(--studio-text-muted)]">{t('Choose a template, use AI, or bring your own HTML.')}</p>
                </div>
                <button
                  type="button"
                  onClick={openCreate}
                  aria-haspopup="dialog"
                  aria-expanded={createOpen}
                  className="studio-btn studio-btn-secondary studio-create-trigger min-h-9 px-3.5"
                >
                  <PlusIcon size={15} /> {t('Create new site')}
                </button>
              </div>
            ) : (
              <div className="studio-split">
                <div className="min-w-0">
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
                    <ul className="studio-entries">
                      {filteredOwnSites.slice(0, 8).map((site) => {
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
                      </div>
                    </div>

                    <div className={`studio-showcase ${previewDevice === 'mobile' ? 'studio-showcase-phone' : ''}`}>
                      {previewDevice === 'mobile' ? (
                        <div className="studio-showcase-phone-frame">
                          <SitePreview site={activeSite} source="owner" height={310} framed={false} />
                        </div>
                      ) : (
                        <SitePreview site={activeSite} source="owner" height={272} framed={false} />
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
                        <dt>{t('Views')}</dt>
                        <dd>{(activeSite.view_count || 0).toLocaleString()}</dd>
                      </div>
                      <div>
                        <dt>{t('Favorites')}</dt>
                        <dd>{(activeSite.favorite_count || 0).toLocaleString()}</dd>
                      </div>
                      <div>
                        <dt>{t('Last edited')}</dt>
                        <dd>{activeSite.updated_at ? formattedDate(activeSite.updated_at, language) : '—'}</dd>
                      </div>
                    </dl>
                  </article>
                )}
              </div>
            )}
          </section>

          {featuredSite && (
            <section aria-labelledby="featured-heading" className="studio-spotlight">
              <div className="studio-spotlight-copy">
                <p className="dashboard-kicker">{t('Community spotlight')}</p>
                <h2 id="featured-heading" className="mt-2.5 text-2xl font-semibold text-[var(--studio-text)] [overflow-wrap:anywhere]">
                  {featuredSite.title}
                </h2>
                <p className="mt-1.5 text-sm text-[var(--studio-text-muted)] [overflow-wrap:anywhere]">
                  {t('Made by {name}', { name: featuredSite.owner_display_name || featuredSite.owner_username || t('Creator') })}
                </p>
                {!!featuredSite.tags?.length && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {featuredSite.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="rounded border border-[var(--studio-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--studio-text-muted)]">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                <Link
                  to={`/site/${featuredSite.slug}`}
                  className="studio-btn studio-btn-secondary mt-auto min-h-9 px-3.5"
                  aria-label={t('View featured site: {title}', { title: featuredSite.title })}
                >
                  {t('View site')} <ArrowRightIcon size={14} />
                </Link>
              </div>
              <Link
                to={`/site/${featuredSite.slug}`}
                tabIndex={-1}
                aria-hidden="true"
                className="studio-spotlight-preview"
              >
                <SitePreview site={featuredSite} source="public" height={236} framed />
              </Link>
            </section>
          )}

          {error && (
            <div role="alert" className="studio-status-danger mb-5 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
              {error}
            </div>
          )}

          <section aria-labelledby="discover-heading">
            <div className="mb-3">
              <h2 id="discover-heading" className="text-xl font-semibold text-[var(--studio-text)] sm:text-2xl">
                {t('Discover ideas')}
              </h2>
              <p className="mt-1 text-sm text-[var(--studio-text-muted)]">
                {t('Explore published work from the community.')}
              </p>
            </div>

            <div ref={filterRailRef} className="studio-tools-bar" aria-label={t('Site categories')}>
              <div className="studio-tab-rail" role="group" aria-label={t('Site categories')}>
                {CATEGORIES.map(([id, label]) => (
                  <button
                    key={id || 'all'}
                    type="button"
                    onClick={() => selectCategory(id)}
                    aria-pressed={category === id}
                    className="studio-tab-btn"
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
            </div>

            {feedError ? (
              <div role="alert" className="dashboard-section-card p-8 text-center">
                <p className="mb-4 text-sm text-[var(--studio-text-muted)]">{feedError}</p>
                <button type="button" onClick={retryFeed} className="studio-btn studio-btn-secondary px-4">{t('Try again')}</button>
              </div>
            ) : loading ? (
              <p role="status" className="text-sm text-[var(--studio-text-muted)]">{t('Loading…')}</p>
            ) : items.length === 0 ? (
              <div className="dashboard-section-card border-dashed py-16 text-center">
                <div className="mx-auto mb-3 grid place-items-center text-[var(--studio-text-faint)]"><GlobeIcon size={24} /></div>
                <p className="font-medium text-[var(--studio-text)]">{t('Nothing here yet')}</p>
                <p className="mt-1 text-sm text-[var(--studio-text-muted)]">
                  {category
                    ? t('No published sites in this category.')
                    : t('Publish a site to share it here.')}
                </p>
              </div>
            ) : (
              <>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((site) => (
                    <ExploreCard
                      key={site.id}
                      site={site}
                      onToggleFav={onToggleFav}
                      onRemix={onRemix}
                      onTogglePin={user?.is_superuser ? onTogglePin : undefined}
                      remixing={remixingId === site.id}
                      favoriting={favoritingIds.has(site.id)}
                      pinning={pinningId === site.id}
                    />
                  ))}
                </div>
                {data.hasMore && (
                  <div className="mt-8 text-center">
                    <button onClick={loadMore} disabled={loadingMore} className="studio-btn studio-btn-secondary min-h-10 px-6">
                      {loadingMore ? t('Loading…') : t('Load more')}
                    </button>
                  </div>
                )}
              </>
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

  return (
    <div className="dashboard-page explore-redesign">
      <a href="#explore-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--studio-panel-raised)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--studio-accent-hover)] focus:shadow-lg">
        {t('Skip to content')}
      </a>
      <DashboardHeader current="explore" />

      <main id="explore-main" className="dashboard-container explore-layout">
        <div className="explore-notices">
          <GuestStorageWarning />
          {movedNotice && (
            <div role="status" className="studio-status-success mb-4 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm">
              <span>{t('The {count} sites you made before signing in are now in this account.', { count: movedNotice.sites })}</span>
              <button type="button" onClick={() => setMovedNotice(null)} aria-label={t('Dismiss')} className="studio-icon-btn shrink-0">×</button>
            </div>
          )}
        </div>

        <section className="explore-intro" aria-labelledby="workspace-heading">
          <div>
            <p className="explore-eyebrow">{t('Explore')}</p>
            <h1 id="workspace-heading">
              {user?.is_guest && !chosenName(user) ? t('Welcome') : t('Welcome back, {name}', { name: displayName })}
            </h1>
            <p className="explore-intro-description">{t('Explore published work from the community.')}</p>
          </div>
          <div className="explore-create-actions">
            <button type="button" onClick={openCreate} aria-haspopup="dialog" aria-expanded={createOpen} className="studio-btn studio-btn-primary studio-create-trigger">
              <PlusIcon size={16} /> {t('Create new site')}
            </button>
            <Link to="/code" className="studio-btn studio-btn-secondary">
              <FolderOpenIcon size={16} /> {t('Open local project')}
            </Link>
          </div>
        </section>

        <aside className="explore-sidebar" aria-label={t('Explore options')}>
          <div className="explore-sidebar-section">
            <h2>{t('Categories')}</h2>
            <div className="explore-categories" role="group" aria-label={t('Site categories')}>
              {CATEGORIES.map(([id, label]) => (
                <button key={id || 'all'} type="button" onClick={() => selectCategory(id)} aria-pressed={category === id}>
                  <span>{t(label)}</span>
                  {category === id && <span className="explore-category-mark" aria-hidden="true" />}
                </button>
              ))}
            </div>
            <details className="explore-filter-details">
              <summary>{t('Filter details')}</summary>
              <p>{t('Only published sites in the selected category are shown.')}</p>
              <button type="button" onClick={() => selectCategory('')} className="explore-text-link">{t('Show all categories')}</button>
            </details>
          </div>

          <div className="explore-sidebar-section explore-resume" aria-busy={projectsLoading}>
            <h2>{t('Your workspace')}</h2>
            {latestSite && (
              <article>
                <span className="explore-eyebrow">{t('Continue editing')}</span>
                <h3>{latestSite.title}</h3>
                <Link to={`/editor/${latestSite.id}`} className="explore-text-link" aria-label={`${t('Continue editing')}: ${latestSite.title}`}>
                  {t('Continue editing')} <ArrowRightIcon size={14} />
                </Link>
              </article>
            )}
            <Link to="/sites" className="explore-sidebar-link"><FolderOpenIcon size={16} />{t('My sites')}<ArrowRightIcon size={13} /></Link>
            <Link to="/community" className="explore-sidebar-link"><LayersIcon size={16} />{t('Community blocks')}<ArrowRightIcon size={13} /></Link>
          </div>
        </aside>

        <div className="explore-content">
          {featuredSite && (
            <section className="explore-feature" aria-labelledby="featured-heading">
              <div className="explore-feature-copy">
                <p className="explore-eyebrow">{t('Community spotlight')}</p>
                <h2 id="featured-heading">{featuredSite.title}</h2>
                <p>{t('Made by {name}', { name: featuredSite.owner_display_name || t('Creator') })}</p>
                {!!featuredSite.tags?.length && <div className="explore-feature-tags">{featuredSite.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}</div>}
                <Link to={`/site/${featuredSite.slug}`} className="explore-text-link" aria-label={t('View featured site: {title}', { title: featuredSite.title })}>
                  {t('View site')} <ArrowRightIcon size={15} />
                </Link>
              </div>
              <Link to={`/site/${featuredSite.slug}`} className="explore-feature-preview" aria-label={t('Preview featured site: {title}', { title: featuredSite.title })}>
                <SitePreview site={featuredSite} source="public" height={220} framed={false} />
              </Link>
            </section>
          )}

          {error && <div role="alert" className="studio-status-danger mb-5 rounded-lg border px-4 py-3 text-sm">{error}</div>}

          <section aria-labelledby="discover-heading">
            <div className="explore-feed-heading">
              <div>
                <h2 ref={feedHeadingRef} id="discover-heading">{t('Discover ideas')}</h2>
                <p>{t('Explore published work from the community.')}</p>
              </div>
              <span className="explore-feed-label"><GlobeIcon size={14} />{t(CATEGORIES.find(([id]) => id === category)?.[1] || 'All')}</span>
            </div>

            {feedError ? (
              <div role="alert" className="dashboard-section-card p-8 text-center">
                <p className="mb-4 text-sm text-[var(--studio-text-muted)]">{feedError}</p>
                <button type="button" onClick={retryFeed} className="studio-btn studio-btn-secondary px-4">{t('Try again')}</button>
              </div>
            ) : loading ? (
              <p role="status" className="explore-loading">{t('Loading…')}</p>
            ) : items.length === 0 ? (
              <div className="explore-empty">
                <div className="explore-empty-art" aria-hidden="true"><ScratchArt /><span><GlobeIcon size={26} /><StarIcon size={18} /></span></div>
                <h3>{t('Nothing here yet')}</h3>
                <p>{category ? t('No published sites in this category.') : t('Publish a site to share it here.')}</p>
                {category ? (
                  <button type="button" onClick={() => selectCategory('')} className="studio-btn studio-btn-secondary">{t('Show all categories')}</button>
                ) : (
                  <button type="button" onClick={openCreate} aria-haspopup="dialog" aria-expanded={createOpen} className="studio-btn studio-btn-primary studio-create-trigger"><PlusIcon size={16} />{t('Create new site')}</button>
                )}
              </div>
            ) : (
              <>
                <div className="explore-site-grid">
                  {items.map((site) => (
                    <ExploreCard
                      key={site.id}
                      redesigned
                      site={site}
                      onToggleFav={onToggleFav}
                      onRemix={onRemix}
                      onTogglePin={user?.is_superuser ? onTogglePin : undefined}
                      remixing={remixingId === site.id}
                      favoriting={favoritingIds.has(site.id)}
                      pinning={pinningId === site.id}
                    />
                  ))}
                </div>
                {data.hasMore && (
                  <div className="mt-8 text-center">
                    <button type="button" onClick={loadMore} disabled={loadingMore} className="studio-btn studio-btn-secondary min-h-10 px-6">
                      {loadingMore ? t('Loading…') : t('Load more')}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </main>

      <CreateSiteWizard open={createOpen} origin={createOrigin} onClose={() => setCreateOpen(false)} onCreated={(site) => navigate(`/editor/${site.id}`)} />
      {guestDialog}
    </div>
  )
}
