import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { searchDashboard } from '../api/search.js'
import DashboardGlobalSearch from '../components/dashboard/DashboardGlobalSearch.jsx'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import SearchPeople from '../components/dashboard/SearchPeople.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import { EmptyState, LoadFailed, Notice } from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useFavoriteToggle } from '../utils/useFavoriteToggle.js'

const FILTERS = [['all', 'All'], ['users', 'Users'], ['sites', 'Sites']]

const addNew = (current, added) => [
  ...current, ...added.filter((item) => !current.some((previous) => previous.id === item.id)),
]

function SearchResults({ query, type, filterProps }) {
  const { t } = useLanguage()
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreFailed, setMoreFailed] = useState(false)
  const [favoriteFailed, setFavoriteFailed] = useState(false)
  const pendingPage = useRef(false)
  const validQuery = query.length >= 2
  const { favoritingIds, toggleFavorite } = useFavoriteToggle({
    onStart: () => setFavoriteFailed(false),
    onSaved: (change) => setData((current) => ({ ...current, sites: current.sites.map(change) })),
    onFailed: () => setFavoriteFailed(true),
  })

  useEffect(() => {
    if (!validQuery) return
    let alive = true
    searchDashboard(query, { mode: 'results', type, page: 1 })
      .then((response) => { if (alive) setData(response) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [query, type, validQuery, retry])

  async function loadMore() {
    if (pendingPage.current || !data?.has_more) return
    pendingPage.current = true
    setLoadingMore(true)
    setMoreFailed(false)
    try {
      const response = await searchDashboard(query, { mode: 'results', type, page: data.page + 1 })
      setData((current) => ({
        ...response,
        users: addNew(current.users, response.users),
        sites: addNew(current.sites, response.sites),
      }))
    } catch {
      setMoreFailed(true)
    } finally {
      pendingPage.current = false
      setLoadingMore(false)
    }
  }

  const counts = data?.counts && { ...data.counts, all: data.counts.users + data.counts.sites }
  return (
    <>
      <div className="st-tools">
        <div className="st-pills" role="group" aria-label={t('Search filters')}>
          {FILTERS.map(([value, label]) => (
            <button key={value} type="button" {...filterProps(value)} className={type === value ? 'st-chip st-chosen' : 'st-chip'}>
              {t(label)}{counts && <>{' '}<span>{counts[value]}</span></>}
            </button>
          ))}
        </div>
      </div>

      {!validQuery ? <EmptyState title={t('Type at least 2 characters to search.')} />
        : failed ? (
          <LoadFailed
            message={t('Search could not be completed.')}
            onRetry={() => { setFailed(false); setRetry((value) => value + 1) }}
          />
        ) : !data ? <p role="status" className="st-lead">{t('Searching…')}</p>
          : (
            <>
              {favoriteFailed && <Notice>{t('Could not update favorite. Please try again.')}</Notice>}
              {type !== 'sites' && (
                <section className="st-result-group" aria-labelledby="search-people-heading">
                  <h2 id="search-people-heading">{t('People')}</h2>
                  {data.users.length ? <SearchPeople users={data.users} /> : <p className="st-lead">{t('No users found.')}</p>}
                </section>
              )}
              {type !== 'users' && (
                <section className="st-result-group" aria-labelledby="search-sites-heading">
                  <h2 id="search-sites-heading">{t('Sites')}</h2>
                  {data.sites.length ? (
                    <div className="st-cards">
                      {data.sites.map((site) => (
                        <ExploreCard key={site.id} site={site} onToggleFav={toggleFavorite} favoriting={favoritingIds.has(site.id)} />
                      ))}
                    </div>
                  ) : <p className="st-lead">{t('No sites found.')}</p>}
                </section>
              )}
              {moreFailed && <Notice>{t('Search could not be completed.')}</Notice>}
              {data.has_more && (
                <div className="st-more-row">
                  <button type="button" className="st-btn st-outline" onClick={loadMore} disabled={loadingMore}>
                    {loadingMore ? t('Loading…') : moreFailed ? t('Try again') : t('Load more')}
                  </button>
                </div>
              )}
            </>
          )}
    </>
  )
}

export default function SearchPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('Search results'))
  const [params, setParams] = useSearchParams()
  const query = (params.get('q') || '').trim().slice(0, 80)
  const requestedType = params.get('type')
  const type = ['users', 'sites'].includes(requestedType) ? requestedType : 'all'
  // Switching filters remounts the results. Give focus to the replacement
  // button before focus rescue can reopen the search suggestions.
  const pendingFilter = useRef(null)
  function filterProps(value) {
    return {
      'aria-pressed': type === value,
      onClick: () => {
        if (value === type) return
        pendingFilter.current = value
        setParams({ q: query, type: value })
      },
      ref: (button) => {
        if (!button || type !== value || pendingFilter.current !== value) return
        pendingFilter.current = null
        button.focus({ preventScroll: true })
      },
    }
  }

  return (
    <StudioShell current="search" id="search-main" showSearch={false}>
      <section className="st-manage st-search-page" aria-labelledby="search-heading">
        <div className="st-section-title"><h1 id="search-heading">{t('Search results')}</h1></div>
        <DashboardGlobalSearch
          key={`${query}:${type}`}
          initialQuery={query}
          resultType={type}
          label={t('Search query')}
          formLabel={t('Search results')}
        />
        <SearchResults key={`results:${query}:${type}`} query={query} type={type} filterProps={filterProps} />
      </section>
    </StudioShell>
  )
}
