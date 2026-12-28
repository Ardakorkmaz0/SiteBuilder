import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listSites } from '../api/sites.js'
import GuestStorageWarning from '../components/auth/GuestStorageWarning.jsx'
import { OwnerSiteCard, OwnerSiteTable } from '../components/dashboard/OwnerSiteCard.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import {
  EmptyState, LoadFailed, LoadingCards, Notice, SearchField, SelectBox, StatsRow, Tabs, ToggleIcon,
} from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { apiError } from '../utils/errors.js'
import { syncPinnedSummaries } from '../utils/pinnedProjects.js'
import { orderSites } from '../utils/siteSort.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useCreateSite } from '../utils/useCreateSite.jsx'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useScrollRestore } from '../utils/useScrollRestore.js'
import { useSiteActions } from '../utils/useSiteActions.jsx'

const SORT_STORAGE_KEY = 'pwb_sites_sort'
const VIEW_STORAGE_KEY = 'pwb_sites_view'
const SORTS = [
  ['updated', 'Recently updated'],
  ['name', 'Site name'],
  ['views', 'Most viewed'],
  ['favorites', 'Most favorited'],
]
const VIEWS = ['grid', 'list']
const FILTERS = [
  ['all', 'All'],
  ['published', 'Published'],
  ['draft', 'Drafts'],
  ['pinned', 'Pinned projects'],
]

// A choice this browser remembers; anything unknown in storage is the default.
function useSavedChoice(key, allowed) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      return allowed.includes(saved) ? saved : allowed[0]
    } catch {
      return allowed[0]
    }
  })
  function choose(next) {
    setValue(next)
    try {
      localStorage.setItem(key, next)
    } catch {
      // Blocked storage: the choice lasts until the page is left.
    }
  }
  return [value, choose]
}

export default function SitesPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('My sites'))
  const compact = useCompactDashboard()
  const [sites, setSites] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, chooseSort] = useSavedChoice(SORT_STORAGE_KEY, SORTS.map(([id]) => id))
  const [view, chooseView] = useSavedChoice(VIEW_STORAGE_KEY, VIEWS)
  const allSites = useMemo(() => sites || [], [sites])
  const { createButton, guestGate, dialogs: createDialogs } = useCreateSite(allSites.length)
  const {
    actions, busyAction, pinnedIds, error, dialogs: siteDialogs,
  } = useSiteActions({ sites: allSites, setSites, guestGate })
  useScrollRestore(sites !== null)

  useEffect(() => {
    let alive = true
    listSites()
      .then((list) => {
        if (!alive) return
        setSites(list)
        syncPinnedSummaries(list)
      })
      .catch((requestError) => {
        if (!alive) return
        setLoadError(apiError(requestError))
        setSites([])
      })
    return () => { alive = false }
  }, [loadAttempt])

  const counts = {
    all: allSites.length,
    published: allSites.filter((site) => site.published).length,
    draft: allSites.filter((site) => !site.published).length,
    pinned: allSites.filter((site) => pinnedIds.has(site.id)).length,
  }
  const trimmed = query.trim()
  const visible = useMemo(() => {
    const wanted = trimmed.toLocaleLowerCase()
    const matching = wanted
      ? allSites.filter((site) => [site.title, site.slug, site.category]
        .some((value) => String(value || '').toLocaleLowerCase().includes(wanted)))
      : allSites
    return orderSites(matching, '', { filter, sort, pinnedIds })
  }, [allSites, filter, pinnedIds, sort, trimmed])

  const emptyText = trimmed
    ? t('No sites match “{query}”.', { query: trimmed })
    : filter === 'published'
      ? t('None of your sites is published yet.')
      : filter === 'draft'
        ? t('Every site of yours is published.')
        : t('Pin a site from its menu to keep it at the top.')

  const translated = (options) => options.map(([id, label]) => [id, t(label)])
  const tools = (
    <>
      <SearchField value={query} onChange={setQuery} label={t('Search your sites…')} />
      <SelectBox label={t('Sort projects')} value={sort} options={translated(SORTS)} onChange={chooseSort} />
      <div className="st-modes" role="group" aria-label={t('View mode')}>
        <ToggleIcon name="grid" label={t('Card view')} on={view === 'grid'} onClick={() => chooseView('grid')} />
        <ToggleIcon name="list" label={t('List view')} on={view === 'list'} onClick={() => chooseView('list')} />
      </div>
    </>
  )

  return (
    <>
      <StudioShell current="projects" id="sites-main">
        <section className={compact ? 'st-mobile-sites' : 'st-manage'} aria-labelledby="sites-heading">
          <GuestStorageWarning />
          {compact ? (
            <div className="st-phone-title"><h1 id="sites-heading">{t('My sites')}</h1>{createButton()}</div>
          ) : (
            <div className="st-row st-section-title">
              <h1 id="sites-heading">{t('My sites')}</h1>
              <div className="st-spacer" />
              <div className="st-row">
                <Link to="/code" className="st-btn st-outline st-import"><span>{t('Open local project')}</span></Link>
                {createButton()}
              </div>
            </div>
          )}
          <StatsRow sites={allSites} loading={sites === null} />
          {error && <Notice>{error}</Notice>}

          {allSites.length > 0 && (compact ? (
            <>
              <div className="st-status-tabs" role="group" aria-label={t('Filter projects')}>
                {FILTERS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={filter === id ? 'st-current' : undefined}
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <div className="st-site-actions">{tools}</div>
            </>
          ) : (
            <div className="st-tools">
              <Tabs label={t('Filter projects')} options={translated(FILTERS)} value={filter} onChange={setFilter} counts={counts} />
              <div className="st-toolsright">{tools}</div>
            </div>
          ))}

          {loadError ? (
            <LoadFailed
              message={loadError}
              onRetry={() => {
                setLoadError('')
                setSites(null)
                setLoadAttempt((attempt) => attempt + 1)
              }}
            />
          ) : sites === null ? <LoadingCards />
            : allSites.length === 0 ? (
              <EmptyState icon="sites" title={t('No sites yet')} text={t('Choose a template, use AI, or bring your own HTML.')}>
                {createButton(t('Create your first project'))}
              </EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState title={emptyText}>
                <button type="button" className="st-btn st-outline" onClick={() => { setFilter('all'); setQuery('') }}>
                  {t('Clear filters')}
                </button>
              </EmptyState>
            ) : view === 'list' ? (
              <OwnerSiteTable sites={visible} pinnedIds={pinnedIds} busyAction={busyAction} actions={actions} />
            ) : (
              <div className="st-cards">
                {visible.map((site) => (
                  <OwnerSiteCard
                    key={site.id}
                    site={site}
                    isPinned={pinnedIds.has(site.id)}
                    busyAction={busyAction}
                    actions={actions}
                    showReadiness
                  />
                ))}
              </div>
            )}
        </section>
      </StudioShell>
      {createDialogs}
      {siteDialogs}
    </>
  )
}
