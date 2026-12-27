import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { cloneSite, deleteSite, getSite, listSites } from '../api/sites.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { GUEST_SITE_LIMIT, useGuestGate } from '../utils/useGuestGate.jsx'
import { orderSites } from '../utils/siteSort.js'
import { readPinnedProjectIds, syncPinnedSummaries, writePinnedProjectIds } from '../utils/pinnedProjects.js'
import { useScrollRestore } from '../utils/useScrollRestore.js'
import DashboardHeader from '../components/dashboard/DashboardHeader.jsx'
import DashboardSearch from '../components/dashboard/DashboardSearch.jsx'
import OwnerSiteCard from '../components/dashboard/OwnerSiteCard.jsx'
import CreateSiteWizard from '../components/dashboard/CreateSiteWizard.jsx'
import {
  FolderOpenIcon,
  LayoutGridIcon,
  ListIcon,
  PlusIcon,
} from '../components/icons.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import '../ui/sites-design.css'
import '../ui/studio-pages.css'

const SORT_STORAGE_KEY = 'pwb_sites_sort'
const VIEW_STORAGE_KEY = 'pwb_sites_view'
const SORTS = new Set(['updated', 'name', 'views', 'favorites'])
const VIEWS = new Set(['grid', 'list'])
const FILTERS = [
  ['all', 'All'],
  ['published', 'Published'],
  ['draft', 'Drafts'],
  ['pinned', 'Pinned'],
]

function readSavedSort() {
  try {
    const saved = localStorage.getItem(SORT_STORAGE_KEY)
    return SORTS.has(saved) ? saved : 'updated'
  } catch {
    return 'updated'
  }
}

function readSavedView() {
  try {
    const saved = localStorage.getItem(VIEW_STORAGE_KEY)
    return VIEWS.has(saved) ? saved : 'grid'
  } catch {
    return 'grid'
  }
}

export default function SitesPage() {
  const { t } = useLanguage()
  useDocumentTitle(t('My sites'))
  const user = useAuthStore((state) => state.user)
  const [sites, setSites] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [siteFilter, setSiteFilter] = useState('all')
  const [siteSort, setSiteSort] = useState(readSavedSort)
  const [siteView, setSiteView] = useState(readSavedView)
  const [pinnedIds, setPinnedIds] = useState(readPinnedProjectIds)
  const [busyAction, setBusyAction] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [createOrigin, setCreateOrigin] = useState(null)
  const navigate = useNavigate()
  const compact = useCompactDashboard()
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

  const allSites = useMemo(() => sites || [], [sites])
  const counts = useMemo(() => ({
    all: allSites.length,
    published: allSites.filter((site) => site.published).length,
    draft: allSites.filter((site) => !site.published).length,
    pinned: allSites.filter((site) => pinnedIds.has(site.id)).length,
  }), [allSites, pinnedIds])
  const stats = useMemo(() => ({
    views: allSites.reduce((total, site) => total + (site.view_count || 0), 0),
    favorites: allSites.reduce((total, site) => total + (site.favorite_count || 0), 0),
  }), [allSites])
  const visibleSites = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    const filtered = allSites.filter((site) => {
      if (siteFilter === 'published' && !site.published) return false
      if (siteFilter === 'draft' && site.published) return false
      if (siteFilter === 'pinned' && !pinnedIds.has(site.id)) return false
      if (!normalized) return true
      return [site.title, site.slug, site.category]
        .some((value) => String(value || '').toLocaleLowerCase().includes(normalized))
    })
    return orderSites(filtered, '', { sort: siteSort, pinnedIds })
  }, [allSites, pinnedIds, query, siteFilter, siteSort])

  const { gate: guestGate, dialog: guestDialog } = useGuestGate()

  function openCreate(event) {
    if (user?.is_guest && allSites.length >= GUEST_SITE_LIMIT && guestGate('limit')) return
    setCreateOrigin(event?.currentTarget || null)
    setCreateOpen(true)
  }

  function chooseSort(next) {
    setSiteSort(next)
    try {
      localStorage.setItem(SORT_STORAGE_KEY, next)
    } catch {
      // Ignore blocked storage.
    }
  }

  function chooseView(next) {
    setSiteView(next)
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next)
    } catch {
      // Ignore blocked storage.
    }
  }

  async function onDelete(site) {
    if (!window.confirm(t('Delete “{title}”? This cannot be undone.', { title: site.title }))) return
    setError('')
    try {
      await deleteSite(site.id)
      const remaining = (sites || []).filter((item) => item.id !== site.id)
      setSites(remaining)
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

  function onTogglePin(site) {
    setPinnedIds((previous) => {
      const next = new Set(previous)
      if (next.has(site.id)) next.delete(site.id)
      else next.add(site.id)
      writePinnedProjectIds(next)
      syncPinnedSummaries(allSites, next)
      return next
    })
  }

  async function onDuplicate(site) {
    setBusyAction(`duplicate-${site.id}`)
    setError('')
    try {
      const copy = await cloneSite(site.slug)
      setSites((previous) => [{ ...copy, favorite_count: 0 }, ...(previous || [])])
    } catch (requestError) {
      if (requestError?.response?.data?.code === 'guest_forbidden' && guestGate('limit')) return
      setError(apiError(requestError))
    } finally {
      setBusyAction('')
    }
  }

  async function onExport(site) {
    setBusyAction(`export-${site.id}`)
    setError('')
    try {
      const project = await getSite(site.id)
      const blob = new Blob([
        JSON.stringify({ format: 'sitebuilder-project', version: 1, site: project }, null, 2),
      ], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${site.slug || 'site'}.sitebuilder.json`
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (requestError) {
      setError(apiError(requestError))
    } finally {
      setBusyAction('')
    }
  }

  const trimmedQuery = query.trim()
  const emptyViewText = trimmedQuery
    ? t('No sites match “{query}”.', { query: trimmedQuery })
    : siteFilter === 'published'
      ? t('None of your sites is published yet.')
      : siteFilter === 'draft'
        ? t('Every site of yours is published.')
        : t('Pin a site from its menu to keep it at the top.')

  return (
    <div className="dashboard-page sites-design">
      <a href="#sites-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--studio-panel-raised)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--studio-accent-hover)] focus:shadow-lg">
        {t('Skip to content')}
      </a>
      <DashboardHeader current="projects" />

      <main id="sites-main" className={compact ? 'studio-mobile-main' : 'studio-main'}>
        <section aria-labelledby="sites-heading">
          <div className={compact ? 'studio-mobile-head' : 'studio-page-head'}>
            <h1 id="sites-heading">{t('My sites')}</h1>
            <div className="studio-head-actions">
              {!compact && (
                <Link to="/code" className="studio-ghost-btn">
                  <FolderOpenIcon size={15} /> {t('Open local project')}
                </Link>
              )}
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

          <dl className="studio-stats-row" aria-label={t('Workspace')} aria-busy={sites === null}>
            {[
              ['Sites', counts.all],
              ['Published', counts.published],
              ['Total views', stats.views],
              ['Favorites', stats.favorites],
            ].map(([label, value]) => (
              <div key={label} className="studio-stat-cell">
                <dt>{t(label)}</dt>
                <dd>{sites === null ? '…' : Number(value).toLocaleString()}</dd>
              </div>
            ))}
          </dl>

          {error && (
            <div role="alert" className="studio-status-danger mb-5 rounded-[var(--studio-radius)] border px-4 py-3 text-sm">
              {error}
            </div>
          )}

          {allSites.length > 0 && (
            <div className="studio-tools-bar">
              <div role="group" aria-label={t('Filter projects')} className="studio-tab-rail">
                {FILTERS.filter(([id]) => id !== 'pinned' || counts.pinned > 0 || siteFilter === 'pinned').map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSiteFilter(id)}
                    aria-pressed={siteFilter === id}
                    className="studio-tab-btn"
                  >
                    {t(label)}{' '}
                    <span className="studio-tab-count">{counts[id]}</span>
                  </button>
                ))}
              </div>
              <div className="studio-tools-right">
                <DashboardSearch
                  value={query}
                  onChange={setQuery}
                  label={t('Search your sites…')}
                  placeholder={t('Search your sites…')}
                  className={compact ? 'min-w-0 flex-1 [&_input]:pr-3' : 'w-48 [&_input]:pr-3'}
                />
                <select
                  aria-label={t('Sort projects')}
                  value={siteSort}
                  onChange={(event) => chooseSort(event.target.value)}
                  className="studio-sort-select"
                >
                  <option value="updated">{t('Recently updated')}</option>
                  <option value="name">{t('Name')}</option>
                  <option value="views">{t('Most viewed')}</option>
                  <option value="favorites">{t('Most favorited')}</option>
                </select>
                <div role="group" aria-label={t('View mode')} className="studio-device-modes">
                  <button
                    type="button"
                    aria-label={t('Card view')}
                    title={t('Card view')}
                    aria-pressed={siteView === 'grid'}
                    onClick={() => chooseView('grid')}
                  >
                    <LayoutGridIcon size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={t('List view')}
                    title={t('List view')}
                    aria-pressed={siteView === 'list'}
                    onClick={() => chooseView('list')}
                  >
                    <ListIcon size={15} />
                  </button>
                </div>
              </div>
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
                  setSites(null)
                  setLoadAttempt((attempt) => attempt + 1)
                }}
              >
                {t('Try again')}
              </button>
            </div>
          ) : sites === null ? (
            <div role="status" aria-label={t('Loading…')} className="studio-card-grid">
              {[0, 1, 2].map((item) => (
                <div key={item} className="owner-site-card">
                  <div className="aspect-[16/10] rounded-[9px] bg-[var(--studio-control)]" />
                  <div className="mt-3 h-4 w-2/3 rounded bg-[var(--studio-control)]" />
                  <div className="mt-2 h-3 w-1/2 rounded bg-[var(--studio-control)]" />
                </div>
              ))}
            </div>
          ) : allSites.length === 0 ? (
            <div className="dashboard-section-card border-dashed py-16 text-center">
              <h2 className="text-lg font-semibold text-[var(--studio-text)]">{t('No sites yet')}</h2>
              <p className="mt-1 text-sm text-[var(--studio-text-muted)]">{t('Choose a template, use AI, or bring your own HTML.')}</p>
              <button
                type="button"
                onClick={openCreate}
                aria-haspopup="dialog"
                aria-expanded={createOpen}
                className="studio-btn studio-btn-primary studio-create-trigger mt-5 min-h-9 px-4"
              >
                <PlusIcon size={15} /> {t('Create your first project')}
              </button>
            </div>
          ) : visibleSites.length === 0 ? (
            <div className="dashboard-section-card border-dashed py-14 text-center">
              <p className="text-sm font-medium text-[var(--studio-text)]">{emptyViewText}</p>
              <button
                type="button"
                onClick={() => { setSiteFilter('all'); setQuery('') }}
                className="studio-btn studio-btn-secondary mt-4 min-h-9 px-4"
              >
                {t('Show all sites')}
              </button>
            </div>
          ) : (
            <div className={siteView === 'list' ? 'owner-sites-list' : 'studio-card-grid'}>
              {visibleSites.map((site) => (
                <OwnerSiteCard
                  key={site.id}
                  site={site}
                  view={siteView}
                  isPinned={pinnedIds.has(site.id)}
                  onTogglePin={onTogglePin}
                  onDelete={onDelete}
                  onDuplicate={onDuplicate}
                  onExport={onExport}
                  busyAction={busyAction}
                />
              ))}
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
