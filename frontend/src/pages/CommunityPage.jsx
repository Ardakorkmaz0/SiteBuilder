// The community library: blocks people lifted off their own pages.
//
// Every card renders the REAL component, not a screenshot of one — the
// artefact travels with the listing, so a sandboxed frame can show exactly
// what taking it would give you. That is the difference between browsing and
// guessing, and it is the reason the extraction pipeline had to be honest
// before any of this was worth building.
//
// The frames get no scripts. v1 only accepts static blocks, but the grid must
// not be the place that assumption is tested — a preview should never be able
// to run something the library was supposed to have refused.

import { useEffect, useId, useState } from 'react'
import {
  countComponentView,
  listComponents,
  setComponentVisibility,
  withdrawComponent,
} from '../api/community.js'
import BlockThumbnail from '../components/community/BlockThumbnail.jsx'
import ComponentPreviewDialog from '../components/community/ComponentPreviewDialog.jsx'
import ReportComponentDialog from '../components/community/ReportComponentDialog.jsx'
import UseComponentDialog from '../components/community/UseComponentDialog.jsx'
import { dialogOrigin } from '../utils/dialogOrigin.js'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import {
  EmptyState, ExploreTabs, LoadingCards, Notice, SearchField, SelectBox, Tabs,
} from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useAuthStore } from '../store/authStore.js'
import { apiError } from '../utils/errors.js'
import { useCompactDashboard } from '../utils/useCompactDashboard.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'

const CATEGORIES = [
  ['', 'All'],
  ['business', 'Business'],
  ['portfolio', 'Portfolio'],
  ['blog', 'Blog'],
  ['shop', 'Shop'],
  ['event', 'Event'],
  ['other', 'Other'],
]

function CardAction({ name, label, size = 15, describedBy, onClick }) {
  return (
    <button type="button" className="st-iconbtn" aria-label={label} title={label} aria-describedby={describedBy} onClick={onClick}>
      <StudioIcon name={name} size={size} />
    </button>
  )
}

// One card = one real component, rendered in isolation at a readable size.
function ComponentCard({ component, onUse, onWithdraw, onReport, onPreview, onVisibility, mine }) {
  const { t } = useLanguage()
  const isPrivate = component.visibility === 'private'
  // Every card has the same buttons: each one names its block as well.
  const titleId = useId()

  useEffect(() => {
    // Counted once per card that actually appears, and by POST — a render or a
    // second visit must not inflate it. A private block has no audience to
    // count, so it is not asked about.
    if (!isPrivate) countComponentView(component.id)
  }, [component.id, isPrivate])

  return (
    <article className="st-tile" aria-labelledby={titleId}>
      {/* Said on the card, because "is this one out there?" is the question
          you ask about your own shelf. */}
      {isPrivate && <span className="st-private-tag">{t('Private')}</span>}
      {/* The whole preview is the button — clicking the picture is what people
          try first. The frame itself takes no pointer events, so the click
          lands here instead of disappearing into the iframe. */}
      <button
        type="button"
        className="st-cover"
        aria-label={t('Preview {title}', { title: component.title })}
        onClick={(event) => onPreview(component, dialogOrigin(event.currentTarget))}
      >
        <BlockThumbnail component={component} />
      </button>
      <div className="st-tileinfo">
        <div className="st-tiletitle">
          <h3 id={titleId}>{component.title}</h3>
          <div className="st-row st-card-actions">
            {mine ? (
              <>
                <CardAction
                  name={isPrivate ? 'globe' : 'lock'}
                  label={isPrivate ? t('Make public') : t('Make private')}
                  describedBy={titleId}
                  onClick={() => onVisibility(component, isPrivate ? 'public' : 'private')}
                />
                <CardAction name="trash" label={t('Withdraw')} describedBy={titleId} onClick={() => onWithdraw(component)} />
              </>
            ) : (
              <CardAction name="flag" label={t('Report this block')} describedBy={titleId} onClick={(event) => onReport(component, dialogOrigin(event.currentTarget))} />
            )}
            <CardAction name="plus" size={16} label={t('Use this')} describedBy={titleId} onClick={(event) => onUse(component, dialogOrigin(event.currentTarget))} />
          </div>
        </div>
        <div className="st-subline">
          {component.description
            || `${component.author_display_name || component.author_username || t('Unknown')} · ${t('{count} uses', { count: component.use_count })}`}
        </div>
      </div>
    </article>
  )
}

export default function CommunityPage() {
  const { t } = useLanguage()
  const user = useAuthStore((state) => state.user)
  const compact = useCompactDashboard()
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // A withdraw or visibility change that failed. Separate from `error`, which
  // means the library itself did not load and hides the grid.
  const [actionError, setActionError] = useState('')
  const [using, setUsing] = useState(null)
  const [reporting, setReporting] = useState(null)
  const [previewing, setPreviewing] = useState(null)
  // '' = the community grid, 'mine' = your own shelf, the only place a private
  // block is visible at all.
  const [scope, setScope] = useState('')
  useDocumentTitle(scope === 'mine' ? t('My blocks') : t('Community blocks'))

  useEffect(() => {
    let current = true
    // Typing should not fire a request per keystroke. A superseded request
    // must not replace the new shelf, its error, or its loading state.
    const timer = setTimeout(() => {
      setLoading(true)
      setError('')
      listComponents({ category, q: query, scope })
        .then((data) => { if (current) setItems(data?.results || []) })
        .catch(() => { if (current) setError(t('Could not load the community library.')) })
        .finally(() => { if (current) setLoading(false) })
    }, query ? 350 : 0)
    return () => { current = false; clearTimeout(timer) }
  }, [category, query, scope, t])

  // A failed request used to be swallowed and the card changed anyway, so the
  // page said a block was gone (or private) while the library still offered it.
  const withdraw = async (component) => {
    // The author cannot undo this one: there is no way back into the library.
    if (!window.confirm(t('Withdraw “{title}”? It stops being offered, copies already taken stay where they are, and it cannot be put back.', { title: component.title }))) return
    setActionError('')
    try {
      await withdrawComponent(component.id)
    } catch (e) {
      setActionError(apiError(e, t('Could not withdraw this block.')))
      return
    }
    setItems((rows) => rows.filter((row) => row.id !== component.id))
  }

  const changeVisibility = async (component, visibility) => {
    setActionError('')
    try {
      await setComponentVisibility(component.id, visibility)
    } catch (e) {
      setActionError(apiError(e, t('Could not change who can see this block.')))
      return
    }
    // On the community grid a block that just went private no longer belongs
    // there; on your own shelf it stays, wearing the badge.
    setItems((rows) => (scope === 'mine'
      ? rows.map((row) => (row.id === component.id ? { ...row, visibility } : row))
      : rows.filter((row) => row.id !== component.id || visibility === 'public')))
  }

  const isMine = (component) => !!user && component.author_id === user.id
  const categories = CATEGORIES.map(([value, label]) => [value, t(label)])
  const search = <SearchField value={query} onChange={setQuery} label={t('Search blocks…')} />
  const scopeSwitch = (
    <div className="st-scope-switch" role="group" aria-label={t('Block library')}>
      {[['', 'Community'], ['mine', 'My blocks']].map(([value, label]) => (
        <button
          key={value || 'all'}
          type="button"
          onClick={() => setScope(value)}
          aria-pressed={scope === value}
          className={scope === value ? 'st-on' : undefined}
        >
          {t(label)}
        </button>
      ))}
    </div>
  )
  const badge = <span className="st-dev-badge">{t('In development')}</span>

  return (
    <>
      <StudioShell current="community" id="community-main">
        <section className={compact ? 'st-phone-explore st-phone-blocks' : undefined} aria-labelledby="blocks-heading">
          {compact ? (
            <>
              <div className="st-phone-title"><h1 id="blocks-heading">{t('Explore')}</h1><ExploreTabs current="community" /></div>
              <div className="st-row st-phone-scope">{scopeSwitch}</div>
              <div className="st-phone-search">{search}</div>
              <div className="st-phone-filters">
                <SelectBox
                  icon="filter"
                  label={t('Block categories')}
                  value={category}
                  options={[['', t('All categories')], ...categories.slice(1)]}
                  onChange={setCategory}
                />
              </div>
            </>
          ) : (
            <>
              <div className="st-row st-section-title">
                <div className="st-row">
                  <h1 id="blocks-heading">{scope === 'mine' ? t('My blocks') : t('Community blocks')}</h1>
                  {badge}
                </div>
                <div className="st-spacer" />
                {scopeSwitch}
              </div>
              <p className="st-lead">
                {scope === 'mine'
                  ? t('Everything you shared, public and private.')
                  : t('Blocks other people made, ready to drop into a site of your own.')}
              </p>
              <div className="st-tools">
                <Tabs label={t('Block categories')} options={categories} value={category} onChange={setCategory} />
                <div className="st-toolsright">{search}</div>
              </div>
            </>
          )}

          {error && <Notice>{error}</Notice>}
          {actionError && <Notice>{actionError}</Notice>}

          {loading ? <LoadingCards /> : error ? null : items.length === 0 ? (
            <EmptyState
              icon="blocks"
              title={t('Nothing here yet.')}
              text={scope === 'mine'
                ? t('Blocks you share, public or private, land here.')
                : t('Share a block from one of your own sites to start the library.')}
            >
              {(query || category) && (
                <button type="button" className="st-btn st-outline" onClick={() => { setQuery(''); setCategory('') }}>
                  {t('Clear filters')}
                </button>
              )}
            </EmptyState>
          ) : (
            <div className="st-cards">
              {items.map((component) => (
                <ComponentCard
                  key={component.id}
                  component={component}
                  onUse={(target, origin) => setUsing({ component: target, origin })}
                  onWithdraw={withdraw}
                  onReport={(target, origin) => setReporting({ component: target, origin })}
                  onPreview={(target, origin) => setPreviewing({ component: target, origin })}
                  onVisibility={changeVisibility}
                  mine={isMine(component)}
                />
              ))}
            </div>
          )}
        </section>
      </StudioShell>

      {previewing && (
        <ComponentPreviewDialog
          component={previewing.component}
          origin={previewing.origin}
          mine={isMine(previewing.component)}
          onClose={() => setPreviewing(null)}
          onUse={(component) => { setPreviewing(null); setUsing({ component, origin: previewing.origin }) }}
          onReport={(component) => { setPreviewing(null); setReporting({ component, origin: previewing.origin }) }}
        />
      )}
      {using && <UseComponentDialog {...using} onClose={() => setUsing(null)} />}
      {reporting && <ReportComponentDialog {...reporting} onClose={() => setReporting(null)} />}
    </>
  )
}
