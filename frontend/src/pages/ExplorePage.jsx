import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listExplore, addFavorite, removeFavorite } from '../api/explore.js'
import { cloneSite } from '../api/sites.js'
import { pinSite } from '../api/admin.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { useGuestGate } from '../utils/useGuestGate.jsx'
import { forgetScroll, useScrollRestore } from '../utils/useScrollRestore.js'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import DashboardHeader from '../components/dashboard/DashboardHeader.jsx'
import SitePreview from '../components/dashboard/SitePreview.jsx'
import { ArrowRightIcon, GlobeIcon } from '../components/icons.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import '../ui/studio-pages.css'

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

export default function ExplorePage() {
  const { t } = useLanguage()
  const compact = useCompactDashboard()
  useDocumentTitle(t('Explore'))
  const user = useAuthStore((state) => state.user)
  const userId = user?.id ?? null
  const cachedFeed = userId !== null && feedCache?.userId === userId ? feedCache : null
  const [category, setCategory] = useState(cachedFeed?.category ?? '')
  const [data, setData] = useState(cachedFeed ?? { userId, category: null, items: [], page: 1, hasMore: false })
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [feedError, setFeedError] = useState('')
  const [feedAttempt, setFeedAttempt] = useState(0)
  const filterRailRef = useRef(null)
  const [pinningId, setPinningId] = useState(null)
  const [remixingId, setRemixingId] = useState(null)
  const [favoritingIds, setFavoritingIds] = useState(new Set())
  const pendingFavorites = useRef(new Set())
  const navigate = useNavigate()

  const feedIsCurrent = data.userId === userId && data.category === category
  const items = feedIsCurrent ? data.items : []
  const loading = !feedIsCurrent && !feedError
  const featuredSite = !category && !loading && !feedError ? items[0] || null : null
  const { gate: guestGate, dialog: guestDialog } = useGuestGate()

  useScrollRestore(!loading)

  function retryFeed() {
    setFeedError('')
    setFeedAttempt((attempt) => attempt + 1)
  }

  function selectCategory(next) {
    forgetScroll()
    setCategory(next)
    setFeedError('')
    if (next === category && feedError) setFeedAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    if (feedIsCurrent) {
      feedCache = data
      return undefined
    }
    let alive = true
    listExplore({ category, search: '', page: 1 })
      .then((result) => {
        if (!alive) return
        setFeedError('')
        const next = { userId, category, items: result.results, page: 1, hasMore: !!result.next }
        feedCache = next
        setData(next)
      })
      .catch((requestError) => {
        if (alive) setFeedError(apiError(requestError))
      })
    return () => { alive = false }
  }, [category, data, feedAttempt, feedIsCurrent, userId])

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

  return (
    <div className="dashboard-page">
      <a href="#explore-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--studio-panel-raised)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--studio-accent-hover)] focus:shadow-lg">
        {t('Skip to content')}
      </a>
      <DashboardHeader current="explore" />

      <main id="explore-main" className={compact ? 'studio-mobile-main' : 'studio-main'}>
        <div className={compact ? 'studio-mobile-head' : 'studio-page-head'}>
          <h1 id="discover-heading">{t('Explore')}</h1>
          {compact && (
            <div className="studio-scope-switch" role="navigation" aria-label={t('Community')}>
              <span aria-current="page" className="studio-scope-active">{t('Explore')}</span>
              <Link to="/community">{t('Blocks')}</Link>
            </div>
          )}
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

        {featuredSite && (
          <section aria-labelledby="featured-heading" className="studio-spotlight">
            <div className="studio-spotlight-copy">
              <p className="dashboard-kicker">{t('Community spotlight')}</p>
              <h2 id="featured-heading" className="mt-2 text-2xl font-semibold text-[var(--studio-text)] [overflow-wrap:anywhere]">
                {featuredSite.title}
              </h2>
              <p className="mt-1 text-sm text-[var(--studio-text-muted)] [overflow-wrap:anywhere]">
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
              <SitePreview site={featuredSite} source="public" height={compact ? 196 : 236} framed={false} />
            </Link>
          </section>
        )}

        {error && (
          <div role="alert" className="studio-status-danger mb-5 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <section aria-label={t('Discover ideas')}>
          {feedError ? (
            <div role="alert" className="dashboard-section-card p-8 text-center">
              <p className="mb-4 text-sm text-[var(--studio-text-muted)]">{feedError}</p>
              <button type="button" onClick={retryFeed} className="studio-btn studio-btn-secondary px-4">{t('Try again')}</button>
            </div>
          ) : loading ? (
            <p role="status" className="py-10 text-sm text-[var(--studio-text-muted)]">{t('Loading…')}</p>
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
              <div className="studio-card-grid">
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
      {guestDialog}
    </div>
  )
}
