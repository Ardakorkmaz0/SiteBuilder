import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { listSites } from '../api/sites.js'
import GuestStorageWarning from '../components/auth/GuestStorageWarning.jsx'
import SiteActions from '../components/dashboard/SiteActions.jsx'
import SitePreview from '../components/dashboard/SitePreview.jsx'
import { dialogOrigin } from '../utils/dialogOrigin.js'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import { EmptyState, Notice, StatusBadge, ToggleIcon } from '../components/dashboard/studioParts.jsx'
import { formatCount } from '../utils/formatCount.js'
import { useLanguage } from '../i18n/useLanguage.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { syncPinnedSummaries } from '../utils/pinnedProjects.js'
import { categoryLabel } from '../utils/siteCategories.js'
import { formatRelativeActivity, orderSites } from '../utils/siteSort.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useCreateSite } from '../utils/useCreateSite.jsx'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useSiteActions } from '../utils/useSiteActions.jsx'

const SCOPES = [
  ['all', 'All'],
  ['published', 'Published'],
  ['draft', 'Drafts'],
  ['pinned', 'Pinned projects'],
]
// The list beside the preview is for picking up recent work; My sites has them all.
const RECENT_LIMIT = 6

function StateDot({ site }) {
  return <i className={site.published ? 'st-state st-live' : 'st-state'} aria-hidden="true" />
}

function FilterLine({ query, onQuery, scope, onScope }) {
  const { t } = useLanguage()
  return (
    <div className="st-filterline">
      <label className="st-projectquery">
        <StudioIcon name="search" size={16} />
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={t('Search projects…')}
          aria-label={t('Search projects…')}
          autoComplete="off"
        />
      </label>
      <label className="st-projectscope">
        <span aria-hidden="true">{t(SCOPES.find(([id]) => id === scope)[1])}</span>
        <StudioIcon name="down" size={14} />
        <select aria-label={t('Filter by status')} value={scope} onChange={(event) => onScope(event.target.value)}>
          {SCOPES.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
      </label>
    </div>
  )
}

function Inspector({ site, isPinned, busyAction, actions }) {
  const { language, t } = useLanguage()
  const [phone, setPhone] = useState(false)
  const openPreview = (event) => actions.preview(site, dialogOrigin(event.currentTarget), { startOnPhone: phone })
  const details = [
    ['Status', <StatusBadge key="status" published={site.published} />],
    ['Category', categoryLabel(site.category, t) || '—'],
    ['Last edited', site.updated_at ? formatRelativeActivity(site.updated_at, language) : '—'],
    ['Views', site.published ? formatCount(site.view_count, language) : '—'],
  ]
  return (
    <section className="st-inspector" aria-label={t('Preview')}>
      <div className="st-row st-inspectorhead">
        <h2>
          <button
            type="button"
            className="st-rename-link"
            aria-label={site.title}
            aria-description={t('Rename')}
            title={t('Rename')}
            onClick={(event) => actions.rename(site, dialogOrigin(event.currentTarget))}
          >
            <span>{site.title}</span><StudioIcon name="pen" size={14} />
          </button>
        </h2>
        <span className="st-spacer" />
        <div className="st-modes" role="group" aria-label={t('Preview width')}>
          <ToggleIcon name="desktop" label={t('Desktop preview')} on={!phone} onClick={() => setPhone(false)} />
          <ToggleIcon name="phone" label={t('Mobile preview')} on={phone} onClick={() => setPhone(true)} />
        </div>
        <button type="button" className="st-btn st-outline st-showfull" onClick={openPreview}>
          {t('Preview')}<StudioIcon name="expand" size={14} />
        </button>
        <SiteActions
          site={site}
          isPinned={isPinned}
          busyAction={busyAction}
          actions={{ ...actions, preview: undefined }}
          className="st-iconbtn st-morebutton"
        />
      </div>
      {/* A larger way into the same preview as the button above it. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className={phone ? 'st-stage st-showcase st-phone' : 'st-stage st-showcase'}
        onClick={openPreview}
      >
        <span className="st-shot"><SitePreview site={site} source="owner" fill mobile={phone} /></span>
      </button>
      <dl>
        {details.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  )
}

function EntryState({ site }) {
  const { language, t } = useLanguage()
  return (
    <>
      <StateDot site={site} />
      {site.published ? t('Published') : t('Draft')}
      {site.updated_at && (
        <><span className="st-middot" aria-hidden="true">·</span>{formatRelativeActivity(site.updated_at, language)}</>
      )}
    </>
  )
}

function DesktopEntry({ site, selected, isPinned, onSelect }) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      className={selected ? 'st-entry st-active' : 'st-entry'}
      aria-pressed={selected}
      title={site.title}
      onClick={() => onSelect(site.id)}
    >
      <span className="st-thumb" aria-hidden="true"><SitePreview site={site} source="owner" fill /></span>
      <span className="st-entryname">
        <span className="st-nameline">{site.title}</span>
        <small><EntryState site={site} /></small>
      </span>
      {isPinned && <span className="st-rowpin" title={t('Pinned')}><StudioIcon name="pin" size={14} /></span>}
    </button>
  )
}

function PhoneEntry({ site, lead, isPinned, busyAction, actions }) {
  const { t } = useLanguage()
  return (
    <article className={lead ? 'st-phone-row st-recent-lead' : 'st-phone-row'} aria-label={site.title}>
      <button
        type="button"
        className="st-open-project"
        aria-label={t('Preview site: {title}', { title: site.title })}
        onClick={(event) => actions.preview(site, dialogOrigin(event.currentTarget))}
      >
        <span className={lead ? 'st-recent-art' : 'st-thumb'} aria-hidden="true">
          <SitePreview site={site} source="owner" fill />
        </span>
        <span className="st-phone-text">
          <strong>{site.title}</strong>
          <span className="st-phone-info"><EntryState site={site} /></span>
        </span>
        {isPinned && <i className="st-phone-pin"><StudioIcon name="pin" size={15} /></i>}
      </button>
      <SiteActions
        site={site}
        isPinned={isPinned}
        busyAction={busyAction}
        actions={actions}
        className="st-iconbtn st-project-options"
        iconSize={20}
      />
    </article>
  )
}

export default function HomePage() {
  const { t } = useLanguage()
  const compact = useCompactDashboard()
  useDocumentTitle(t('Home'))
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  const [movedNotice, setMovedNotice] = useState(location.state?.guestWorkMoved || null)
  const [sites, setSites] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('all')
  const [selectedId, setSelectedId] = useState(null)
  const { createButton, guestGate, dialogs: createDialogs } = useCreateSite(sites.length)
  const {
    actions, busyAction, pinnedIds, error, dialogs: siteDialogs,
  } = useSiteActions({ sites, setSites, guestGate, onDuplicated: (copy) => setSelectedId(copy.id) })

  useEffect(() => {
    let alive = true
    listSites()
      .then((list) => {
        if (!alive) return
        setSites(list)
        syncPinnedSummaries(list)
      })
      .catch((requestError) => { if (alive) setLoadError(apiError(requestError)) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [user?.id])

  const recent = useMemo(() => orderSites(sites), [sites])
  const trimmed = query.trim().toLocaleLowerCase()
  const found = recent.filter((site) => {
    if (scope === 'published' && !site.published) return false
    if (scope === 'draft' && site.published) return false
    if (scope === 'pinned' && !pinnedIds.has(site.id)) return false
    return !trimmed || `${site.title} ${site.slug || ''}`.toLocaleLowerCase().includes(trimmed)
  })
  const shown = compact ? found : found.slice(0, RECENT_LIMIT)
  const active = shown.find((site) => site.id === selectedId) || shown[0]
  const filtering = scope !== 'all' || !!trimmed

  function clearFilters() {
    setQuery('')
    setScope('all')
  }

  const filterLine = <FilterLine query={query} onQuery={setQuery} scope={scope} onScope={setScope} />
  const nothing = (
    <div className={compact ? 'st-phone-empty' : 'st-nothing'}>
      <p>{t('No matching projects')}</p>
      <button type="button" className="st-textbtn" onClick={clearFilters}>{t('Clear filters')}</button>
    </div>
  )

  return (
    <>
      <StudioShell current="home" id="home-main">
        <section className={compact ? 'st-phone-home' : undefined} aria-labelledby="workspace-heading">
          <GuestStorageWarning />
          {movedNotice && (
            <Notice tone="success" onDismiss={() => setMovedNotice(null)}>
              {t('The {count} sites you made before signing in are now in this account.', { count: movedNotice.sites })}
            </Notice>
          )}
          {(error || loadError) && <Notice>{error || loadError}</Notice>}

          {compact ? (
            <div className="st-phone-title"><h1 id="workspace-heading">{t('Recent projects')}</h1>{createButton()}</div>
          ) : (
            <div className="st-welcome">
              <h1 id="workspace-heading">{t('Recent projects')}</h1>
              <div className="st-row">
                <Link to="/code" className="st-btn st-outline st-import"><span>{t('Open local project')}</span></Link>
                {createButton()}
              </div>
            </div>
          )}

          {loading ? (
            <p role="status" className="st-lead">{t('Loading…')}</p>
          ) : sites.length === 0 ? (
            <EmptyState icon="sites" title={t('Create your first project')} text={t('Choose a template, use AI, or bring your own HTML.')}>
              {createButton(t('Create new site'))}
              <Link to="/explore" className="st-btn st-outline">{t('Explore')}</Link>
            </EmptyState>
          ) : compact ? (
            <>
              {filterLine}
              <div className="st-phone-projects">
                {shown.length ? shown.map((site, index) => (
                  <PhoneEntry
                    key={site.id}
                    site={site}
                    lead={index === 0 && !filtering}
                    isPinned={pinnedIds.has(site.id)}
                    busyAction={busyAction}
                    actions={actions}
                  />
                )) : nothing}
              </div>
            </>
          ) : (
            <div className="st-split">
              <div className="st-picker">
                {filterLine}
                <div className="st-entries">
                  {shown.length ? shown.map((site) => (
                    <DesktopEntry
                      key={site.id}
                      site={site}
                      selected={site.id === active.id}
                      isPinned={pinnedIds.has(site.id)}
                      onSelect={setSelectedId}
                    />
                  )) : nothing}
                </div>
                {found.length > shown.length && (
                  <Link to="/sites" className="st-textbtn st-all-sites">
                    {t('All sites')} ({found.length}) <StudioIcon name="arrow" size={15} />
                  </Link>
                )}
              </div>
              {active && (
                <Inspector site={active} isPinned={pinnedIds.has(active.id)} busyAction={busyAction} actions={actions} />
              )}
            </div>
          )}
        </section>
      </StudioShell>
      {createDialogs}
      {siteDialogs}
    </>
  )
}
