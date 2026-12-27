import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listFavorites, addFavorite, removeFavorite } from '../api/explore.js'
import { cloneSite } from '../api/sites.js'
import { apiError } from '../utils/errors.js'
import { useGuestGate } from '../utils/useGuestGate.jsx'
import { useScrollRestore } from '../utils/useScrollRestore.js'
import DashboardHeader from '../components/dashboard/DashboardHeader.jsx'
import DashboardSearch from '../components/dashboard/DashboardSearch.jsx'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import { StarIcon } from '../components/icons.jsx'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import '../ui/studio-pages.css'

export default function FavoritesPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('Favorites'))
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [favoritingIds, setFavoritingIds] = useState(new Set())
  const pendingFavorites = useRef(new Set())
  const [searchQuery, setSearchQuery] = useState('')
  const [remixingId, setRemixingId] = useState(null)
  const navigate = useNavigate()
  const compact = useCompactDashboard()
  useScrollRestore(items !== null)

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase()
    if (!query) return items || []
    return (items || []).filter((site) => [
      site.title,
      site.owner_display_name,
      site.owner_username,
      site.category,
    ].some((value) => String(value || '').toLocaleLowerCase().includes(query)))
  }, [items, searchQuery])

  useEffect(() => {
    let alive = true
    listFavorites()
      .then((d) => alive && setItems(d))
      .catch((e) => {
        if (!alive) return
        setLoadError(apiError(e))
        setItems([])
      })
    return () => { alive = false }
  }, [loadAttempt])

  async function onToggleFav(site) {
    if (pendingFavorites.current.has(site.id)) return
    pendingFavorites.current.add(site.id)
    setFavoritingIds(new Set(pendingFavorites.current))
    setError('')
    const next = !site.is_favorited
    try {
      if (next) await addFavorite(site.id)
      else await removeFavorite(site.id)
      setItems((previous) => (previous || [])
        .map((item) => item.id === site.id ? {
          ...item,
          is_favorited: next,
          favorite_count: Math.max(0, (item.favorite_count || 0) + (next ? 1 : -1)),
        } : item)
        .filter((item) => !(item.id === site.id && !next)))
    } catch (e) {
      setError(apiError(e))
    } finally {
      pendingFavorites.current.delete(site.id)
      setFavoritingIds(new Set(pendingFavorites.current))
    }
  }

  const { gate: guestGate, dialog: guestDialog } = useGuestGate()

  async function onRemix(site) {
    if (remixingId) return
    setRemixingId(site.id)
    setError('')
    try {
      const copy = await cloneSite(site.slug)
      navigate(`/editor/${copy.id}`)
    } catch (e) {
      setRemixingId(null)
      if (e?.response?.data?.code === 'guest_forbidden' && guestGate('limit')) return
      setError(apiError(e))
    }
  }

  return (
    <div className="dashboard-page">
      <a href="#favorites-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--studio-panel-raised)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--studio-accent-hover)] focus:shadow-lg">
        {t('Skip to content')}
      </a>
      <DashboardHeader current="favorites" />

      <main id="favorites-main" className={compact ? 'studio-mobile-main' : 'studio-main'}>
        <section aria-labelledby="favorites-heading">
          <div className={compact ? 'studio-mobile-head' : 'studio-page-head'}>
            <div className="min-w-0">
              <h1 id="favorites-heading">{t('Favorites')}</h1>
              {!compact && <p>{t('Sites you starred on Explore.')}</p>}
            </div>
            {!compact && (
              <DashboardSearch
                value={searchQuery}
                onChange={setSearchQuery}
                label={t('Search favorites')}
                placeholder={t('Search your favorites…')}
                className="w-64"
              />
            )}
          </div>

          {compact && (
            <div className="mb-4">
              <DashboardSearch
                value={searchQuery}
                onChange={setSearchQuery}
                label={t('Search favorites')}
                placeholder={t('Search your favorites…')}
                className="w-full"
              />
            </div>
          )}

          {error && (
            <div role="alert" className="studio-status-danger mb-5 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
              {error}
            </div>
          )}

          {loadError ? (
            <div role="alert" className="dashboard-section-card p-8 text-center">
              <p className="mb-4 text-sm text-[var(--studio-text-muted)]">{loadError}</p>
              <button
                type="button"
                className="studio-btn studio-btn-secondary px-4"
                onClick={() => {
                  setLoadError('')
                  setItems(null)
                  setLoadAttempt((attempt) => attempt + 1)
                }}
              >
                {t('Try again')}
              </button>
            </div>
          ) : items === null ? (
            <div role="status" className="studio-card-grid" aria-label={t('Loading…')}>
              {[0, 1, 2].map((item) => (
                <div key={item} className="dashboard-site-card">
                  <div className="dashboard-site-card-media"><div className="h-44 rounded-[9px] bg-[var(--studio-control)]" /></div>
                  <div className="dashboard-site-card-body">
                    <div className="h-4 w-2/3 rounded bg-[var(--studio-control)]" />
                    <div className="mt-3 h-3 w-1/2 rounded bg-[var(--studio-control)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="dashboard-section-card border-dashed py-16 text-center">
              <div className="mx-auto mb-3 grid place-items-center text-[var(--studio-text-faint)]"><StarIcon size={24} filled /></div>
              <p className="font-medium text-[var(--studio-text)]">{t('No favorites yet')}</p>
              <p className="mt-1 text-sm text-[var(--studio-text-muted)]">
                {t('Star sites on Explore to keep them here.')}
              </p>
              <Link to="/explore" className="studio-btn studio-btn-secondary mt-5 min-h-9 px-4">
                {t('Explore')}
              </Link>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="dashboard-section-card border-dashed py-16 text-center">
              <div className="mx-auto mb-3 grid place-items-center text-[var(--studio-text-faint)]">
                <StarIcon size={24} />
              </div>
              <p className="font-medium text-[var(--studio-text)]">{t('No favorites match your search.')}</p>
              <p className="mt-1 text-sm text-[var(--studio-text-muted)]">{t('Try a different site or creator name.')}</p>
            </div>
          ) : (
            <div className="studio-card-grid">
              {filteredItems.map((site) => (
                <ExploreCard
                  key={site.id}
                  redesigned={compact}
                  site={site}
                  onToggleFav={onToggleFav}
                  onRemix={onRemix}
                  remixing={remixingId === site.id}
                  favoriting={favoritingIds.has(site.id)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
      {guestDialog}
    </div>
  )
}
