import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { pinSite } from '../api/admin.js'
import { listExplore } from '../api/explore.js'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import FavoriteButton from '../components/dashboard/FavoriteButton.jsx'
import SitePreview from '../components/dashboard/SitePreview.jsx'
import StudioAvatar from '../components/dashboard/StudioAvatar.jsx'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import {
  EmptyState, ExploreTabs, LoadFailed, LoadingCards, Notice, SelectBox, Tabs,
} from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { categoryLabel, SITE_CATEGORIES } from '../utils/siteCategories.js'
import { findPhoto } from '../utils/pagePhotos.js'
import { loadPreview } from '../utils/sitePreviewDocument.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useFavoriteToggle } from '../utils/useFavoriteToggle.js'
import { useGuestGate } from '../utils/useGuestGate.jsx'
import { useRemix } from '../utils/useRemix.js'
import { forgetScroll, useScrollRestore } from '../utils/useScrollRestore.js'

// Keep the feed across navigation within one account, including its favorite state.
let feedCache = null
const unsubscribeFeedCache = useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id || state.token !== previous.token) feedCache = null
})
if (import.meta.hot) import.meta.hot.dispose(unsubscribeFeedCache)

// How many sites from the top of the whole feed the spotlight steps through.
const FEATURED = 3

// Behind the title: a photo from the site itself. A site without one (or whose
// page is not there yet) shows as a whole, blurred, so that its own words do
// not run into the title.
function SpotlightArt({ site }) {
  const [photo, setPhoto] = useState('')
  useEffect(() => {
    let alive = true
    loadPreview(site, 'public').then(findPhoto).then((found) => { if (alive) setPhoto(found) }).catch(() => {})
    return () => { alive = false }
  }, [site])
  return (
    <span className={photo ? 'st-feature-art' : 'st-feature-art st-blurred'} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : <SitePreview site={site} source="public" fill />}
    </span>
  )
}

function Spotlight({ sites, onToggleFav, favoritingIds }) {
  const { t } = useLanguage()
  const [step, setStep] = useState(0)
  const slide = step % sites.length
  const site = sites[slide]
  const owner = site.owner_display_name || site.owner_username || t('Creator')
  const category = site.category !== 'other' && categoryLabel(site.category, t)
  const move = (by) => setStep((slide + by + sites.length) % sites.length)
  return (
    <section className="st-feature" aria-labelledby="featured-heading">
      <SpotlightArt key={site.id} site={site} />
      <div className="st-featuretext">
        <div className="st-eyeline"><StudioIcon name="spark" size={17} />{t('Community spotlight')}</div>
        <h2 id="featured-heading">{site.title}</h2>
        <div className="st-by">
          <StudioAvatar small name={owner} url={site.owner_avatar_url} />
          {site.owner_id
            ? <Link to={`/u/${site.owner_id}`} aria-label={t('Made by {name}', { name: owner })}>{owner}</Link>
            : <span>{owner}</span>}
          {category && <><i aria-hidden="true" />{category}</>}
        </div>
        <div className="st-row">
          <Link
            to={`/site/${site.slug}`}
            className="st-btn st-ivory"
            aria-label={t('View featured site: {title}', { title: site.title })}
          >
            {t('View site')} <StudioIcon name="open" size={17} />
          </Link>
          <FavoriteButton
            site={site}
            className="st-onphoto"
            describedBy="featured-heading"
            busy={favoritingIds.has(site.id)}
            onToggle={onToggleFav}
          />
        </div>
      </div>
      {sites.length > 1 && (
        <div className="st-stepper">
          <span>{String(slide + 1).padStart(2, '0')} <small>/ {String(sites.length).padStart(2, '0')}</small></span>
          <button type="button" className="st-iconbtn" aria-label={t('Previous site')} title={t('Previous site')} onClick={() => move(-1)}>
            <StudioIcon name="left" />
          </button>
          <button type="button" className="st-iconbtn" aria-label={t('Next site')} title={t('Next site')} onClick={() => move(1)}>
            <StudioIcon name="right" />
          </button>
        </div>
      )}
    </section>
  )
}

export default function ExplorePage() {
  const { t } = useLanguage()
  const compact = useCompactDashboard()
  useDocumentTitle(t('Explore'))
  const user = useAuthStore((state) => state.user)
  const userId = user?.id ?? null
  const cachedFeed = userId !== null && feedCache?.userId === userId ? feedCache : null
  const [category, setCategory] = useState(cachedFeed?.category ?? '')
  const [data, setData] = useState(cachedFeed ?? {
    userId, category: null, items: [], featured: [], page: 1, hasMore: false,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [feedError, setFeedError] = useState('')
  const [feedAttempt, setFeedAttempt] = useState(0)
  const [pinningId, setPinningId] = useState(null)

  const feedIsCurrent = data.userId === userId && data.category === category
  const items = feedIsCurrent ? data.items : []
  const loading = !feedIsCurrent && !feedError
  // The spotlight belongs to the page, not to the category below it.
  const featured = data.userId === userId ? data.featured : []

  const { gate: guestGate, dialog: guestDialog } = useGuestGate()
  const actionHandlers = {
    onStart: () => setError(''),
    onFailed: (requestError) => setError(apiError(requestError)),
  }
  const changeSites = (change) => setData((previous) => ({
    ...previous, items: previous.items.map(change), featured: previous.featured.map(change),
  }))
  const { favoritingIds, toggleFavorite } = useFavoriteToggle({ ...actionHandlers, onSaved: changeSites })
  const { remixingId, remix } = useRemix({ guestGate })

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
        const next = {
          userId,
          category,
          items: result.results,
          featured: category ? (data.userId === userId ? data.featured : []) : result.results.slice(0, FEATURED),
          page: 1,
          hasMore: !!result.next,
        }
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

  async function onTogglePin(site) {
    if (pinningId) return
    setPinningId(site.id)
    setError('')
    const next = !site.pinned
    try {
      await pinSite(site.id, next)
      changeSites((item) => (item.id === site.id ? { ...item, pinned: next } : item))
    } catch (requestError) {
      setError(apiError(requestError))
    } finally {
      setPinningId(null)
    }
  }

  const spotlight = featured.length > 0 && (
    <Spotlight sites={featured} onToggleFav={toggleFavorite} favoritingIds={favoritingIds} />
  )
  const categories = SITE_CATEGORIES.map(([id, label]) => [id, t(label)])

  const feed = (
    <>
      {error && <Notice>{error}</Notice>}
      {feedError ? <LoadFailed message={feedError} onRetry={retryFeed} />
        : loading ? <LoadingCards />
          : items.length === 0 ? (
            <EmptyState
              icon="compass"
              title={t('Nothing here yet')}
              text={category ? t('No published sites in this category.') : t('Publish a site to share it here.')}
            >
              {category && (
                <button type="button" className="st-btn st-outline" onClick={() => selectCategory('')}>{t('Clear filters')}</button>
              )}
            </EmptyState>
          ) : (
            <>
              <div className="st-cards">
                {items.map((site) => (
                  <ExploreCard
                    key={site.id}
                    site={site}
                    onToggleFav={toggleFavorite}
                    onRemix={remix}
                    onTogglePin={user?.is_superuser ? onTogglePin : undefined}
                    remixing={remixingId === site.id}
                    favoriting={favoritingIds.has(site.id)}
                    pinning={pinningId === site.id}
                  />
                ))}
              </div>
              {data.hasMore && (
                <div className="st-more-row">
                  <button type="button" onClick={loadMore} disabled={loadingMore} className="st-btn st-outline">
                    {loadingMore ? t('Loading…') : t('Load more')}
                  </button>
                </div>
              )}
            </>
          )}
    </>
  )

  return (
    <>
      <StudioShell current="explore" id="explore-main">
        {compact ? (
          <section className="st-phone-explore" aria-labelledby="discover-heading">
            <div className="st-phone-title"><h1 id="discover-heading">{t('Explore')}</h1><ExploreTabs current="explore" /></div>
            {spotlight}
            <div className="st-phone-filters">
              <SelectBox
                icon="filter"
                label={t('Site categories')}
                value={category}
                options={[['', t('All categories')], ...categories.slice(1)]}
                onChange={selectCategory}
              />
            </div>
            {feed}
          </section>
        ) : (
          <>
            {spotlight}
            <section className="st-community st-desk-community" aria-labelledby="discover-heading">
              <div className="st-section-title"><h1 id="discover-heading" className="st-h2">{t('Explore')}</h1></div>
              <div className="st-tools">
                <Tabs label={t('Site categories')} options={categories} value={category} onChange={selectCategory} />
              </div>
              {feed}
            </section>
          </>
        )}
      </StudioShell>
      {guestDialog}
    </>
  )
}
