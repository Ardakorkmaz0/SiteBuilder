import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listFavorites } from '../api/explore.js'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import {
  EmptyState, LoadFailed, LoadingCards, Notice, SearchField, SelectBox, Tabs,
} from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { apiError } from '../utils/errors.js'
import { setFavoriteCount } from '../utils/favoriteCount.js'
import { SITE_CATEGORIES } from '../utils/siteCategories.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useFavoriteToggle } from '../utils/useFavoriteToggle.js'
import { useGuestGate } from '../utils/useGuestGate.jsx'
import { useRemix } from '../utils/useRemix.js'
import { useScrollRestore } from '../utils/useScrollRestore.js'

// The server sends the favourites newest first.
const SORTS = [
  ['recent', 'Recently added'],
  ['views', 'Most viewed'],
  ['favorites', 'Most favorited'],
]
const COMPARE = {
  views: (a, b) => (b.view_count || 0) - (a.view_count || 0),
  favorites: (a, b) => (b.favorite_count || 0) - (a.favorite_count || 0),
}

export default function FavoritesPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('Favorites'))
  const compact = useCompactDashboard()
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState('recent')
  const { gate: guestGate, dialog: guestDialog } = useGuestGate()
  const actionHandlers = {
    onStart: () => setError(''),
    onFailed: (requestError) => setError(apiError(requestError)),
  }
  const { favoritingIds, toggleFavorite } = useFavoriteToggle({
    ...actionHandlers,
    onSaved: (change, site, next) => setItems((previous) => (previous || [])
      .map(change)
      .filter((item) => item.id !== site.id || next)),
  })
  const { remixingId, remix } = useRemix({ guestGate })
  useScrollRestore(items !== null)

  useEffect(() => {
    let alive = true
    listFavorites()
      .then((sites) => {
        if (!alive) return
        setItems(sites)
        setFavoriteCount(sites.length)
      })
      .catch((requestError) => {
        if (!alive) return
        setLoadError(apiError(requestError))
        setItems([])
      })
    return () => { alive = false }
  }, [loadAttempt])

  const shown = useMemo(() => {
    const wanted = query.trim().toLocaleLowerCase()
    const found = (items || []).filter((site) => (!category || site.category === category) && (
      !wanted || [site.title, site.owner_display_name, site.owner_username, site.category]
        .some((value) => String(value || '').toLocaleLowerCase().includes(wanted))
    ))
    return COMPARE[sort] ? [...found].sort(COMPARE[sort]) : found
  }, [category, items, query, sort])

  const categories = SITE_CATEGORIES.map(([id, label]) => [id, t(label)])
  const search = <SearchField value={query} onChange={setQuery} label={t('Search favorites')} />
  const sortBox = (
    <SelectBox label={t('Sort projects')} value={sort} options={SORTS.map(([id, label]) => [id, t(label)])} onChange={setSort} />
  )

  return (
    <>
      <StudioShell current="favorites" id="favorites-main">
        <section
          className={compact ? 'st-phone-explore' : 'st-community st-desk-community st-bookmarks'}
          aria-labelledby="favorites-heading"
        >
          <div className={compact ? 'st-phone-title' : 'st-section-title'}>
            <h1 id="favorites-heading">{t('Favorites')}</h1>
          </div>
          {items?.length > 0 && (compact ? (
            <>
              <div className="st-phone-search">{search}</div>
              <div className="st-phone-filters">
                <SelectBox
                  icon="filter"
                  label={t('Site categories')}
                  value={category}
                  options={[['', t('All categories')], ...categories.slice(1)]}
                  onChange={setCategory}
                />
                {sortBox}
              </div>
            </>
          ) : (
            <div className="st-tools">
              <Tabs label={t('Site categories')} options={categories} value={category} onChange={setCategory} />
              <div className="st-toolsright">{search}{sortBox}</div>
            </div>
          ))}
          {error && <Notice>{error}</Notice>}

          {loadError ? (
            <LoadFailed
              message={loadError}
              onRetry={() => {
                setLoadError('')
                setItems(null)
                setLoadAttempt((attempt) => attempt + 1)
              }}
            />
          ) : items === null ? <LoadingCards />
            : items.length === 0 ? (
              <EmptyState icon="heart" title={t('No favorites yet')}>
                <Link to="/explore" className="st-btn st-outline">{t('Go to Explore')}</Link>
              </EmptyState>
            ) : shown.length === 0 ? (
              <EmptyState title={t('No favorites match your search.')}>
                <button type="button" className="st-btn st-outline" onClick={() => { setQuery(''); setCategory('') }}>
                  {t('Clear filters')}
                </button>
              </EmptyState>
            ) : (
              <div className="st-cards">
                {shown.map((site) => (
                  <ExploreCard
                    key={site.id}
                    site={site}
                    onToggleFav={toggleFavorite}
                    onRemix={remix}
                    remixing={remixingId === site.id}
                    favoriting={favoritingIds.has(site.id)}
                  />
                ))}
              </div>
            )}
        </section>
      </StudioShell>
      {guestDialog}
    </>
  )
}
