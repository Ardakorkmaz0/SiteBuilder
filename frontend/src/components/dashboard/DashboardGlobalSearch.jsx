import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { searchDashboard } from '../../api/search.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import { categoryLabel } from '../../utils/siteCategories.js'
import SitePreview from './SitePreview.jsx'
import StudioAvatar from './StudioAvatar.jsx'
import StudioIcon from './StudioIcon.jsx'

// How many matches of each kind are listed. Each site renders a live
// thumbnail, so the lists stay short on purpose.
const SUGGESTED_PEOPLE = 4
const SUGGESTED_SITES = 3

// Search with suggestions as you type. On the results page they drop down under
// the field; in the search dialog (`inDialog`) they are the dialog's content.
export default function DashboardGlobalSearch({
  inDialog = false, onNavigate, initialQuery = '', resultType = 'all', label, formLabel,
}) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState({ query: '', users: [], sites: [], failed: false })
  const [focused, setFocused] = useState(false)
  const rootRef = useRef(null)
  const inputRef = useRef(null)
  const suggestionsId = useId()
  const normalized = query.trim().slice(0, 80)
  const inputLabel = label || t('Search sites and creators')

  useEffect(() => {
    if (normalized.length < 2) return undefined
    let alive = true
    const timer = window.setTimeout(() => {
      searchDashboard(normalized, { type: 'all' })
        .then((data) => {
          if (alive) setResults({ query: normalized, users: data.users || [], sites: data.sites || [], failed: false })
        })
        .catch(() => {
          if (alive) setResults({ query: normalized, users: [], sites: [], failed: true })
        })
    }, 220)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [normalized])

  useEffect(() => {
    if (inDialog) return undefined
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setFocused(false)
    }
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      if (rootRef.current?.contains(document.activeElement)) inputRef.current?.focus()
      setFocused(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [inDialog])

  const open = inDialog || (focused && normalized.length > 0)
  const canSearch = normalized.length >= 2
  const loading = canSearch && results.query !== normalized
  const resultsUrl = `/search?${new URLSearchParams({ q: normalized, type: resultType })}`
  const finishNavigation = () => {
    setFocused(false)
    onNavigate?.()
  }
  const submitSearch = (event) => {
    event.preventDefault()
    if (!canSearch) return
    finishNavigation()
    navigate(resultsUrl)
  }

  return (
    <form
      ref={rootRef}
      className="st-find-form"
      role="search"
      aria-label={formLabel}
      onSubmit={submitSearch}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <label className="st-find">
        <StudioIcon name="search" />
        <input
          ref={inputRef}
          type="search"
          autoComplete="off"
          spellCheck="false"
          maxLength={80}
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(event) => {
            setQuery(event.target.value)
            setFocused(true)
          }}
          onKeyDown={(event) => {
            // Dismiss the suggestions before the browser clears a search input.
            if (event.key === 'Escape' && open) event.preventDefault()
            if (event.key !== 'ArrowDown' || !open) return
            const firstResult = document.getElementById(suggestionsId)?.querySelector('a[href]')
            if (firstResult) {
              event.preventDefault()
              firstResult.focus()
            }
          }}
          aria-label={inputLabel}
          aria-controls={open ? suggestionsId : undefined}
          aria-expanded={open}
          placeholder={t('Search sites or creators…')}
        />
        {query ? (
          <button
            type="button"
            className="st-find-clear"
            onClick={() => { setQuery(''); inputRef.current?.focus() }}
            aria-label={t('Clear search')}
          >
            <StudioIcon name="x" size={15} />
          </button>
        ) : null}
        {inDialog && <kbd aria-hidden="true">Esc</kbd>}
      </label>
      <button type="submit" disabled={!canSearch} className={inDialog ? 'sr-only' : 'st-btn st-primary'}>
        {t('Search')}
      </button>

      {open && (
        <div id={suggestionsId} className={inDialog ? 'st-matches' : 'st-matches st-matches-drop'}>
          {!canSearch ? (
            <p className="st-lead">{t('Type at least 2 characters to search.')}</p>
          ) : loading ? (
            <p role="status" className="st-lead">{t('Searching…')}</p>
          ) : results.failed ? (
            <p role="status" className="st-lead">{t('Search could not be completed.')}</p>
          ) : !results.users.length && !results.sites.length ? (
            <p className="st-lead">{t('No results found.')}</p>
          ) : (
            <>
              {results.users.length > 0 && (
                <section aria-labelledby={`${suggestionsId}-people`}>
                  <h3 id={`${suggestionsId}-people`} className="st-match-head">{t('People')}</h3>
                  {results.users.slice(0, SUGGESTED_PEOPLE).map((person) => {
                    const name = person.display_name || person.username
                    return (
                      <Link key={person.id} to={`/u/${person.id}`} onClick={finishNavigation} className="st-result">
                        <StudioAvatar name={name} url={person.avatar_url} />
                        <span>{name}<small>@{person.username}</small></span>
                        <StudioIcon name="right" size={16} />
                      </Link>
                    )
                  })}
                </section>
              )}
              {results.sites.length > 0 && (
                <section aria-labelledby={`${suggestionsId}-sites`}>
                  <h3 id={`${suggestionsId}-sites`} className="st-match-head">{t('Sites')}</h3>
                  {results.sites.slice(0, SUGGESTED_SITES).map((site) => (
                    <Link key={site.id} to={`/site/${site.slug}`} onClick={finishNavigation} className="st-result">
                      <span className="st-thumb"><SitePreview site={site} source="public" fill /></span>
                      <span>{site.title}<small>{[site.owner_display_name, categoryLabel(site.category, t)].filter(Boolean).join(' · ')}</small></span>
                      <StudioIcon name="right" size={16} />
                    </Link>
                  ))}
                </section>
              )}
            </>
          )}
          {canSearch && (
            <Link to={resultsUrl} onClick={finishNavigation} className="st-textbtn st-all-results">
              {t('See all results')}
            </Link>
          )}
        </div>
      )}
    </form>
  )
}
