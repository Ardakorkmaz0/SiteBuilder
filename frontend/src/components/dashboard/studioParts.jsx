import { formatCount } from '../../utils/formatCount.js'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../i18n/useLanguage.js'
import StudioIcon from './StudioIcon.jsx'

// Small pieces more than one dashboard page is made of.

export function SearchField({ value, onChange, label, placeholder = label }) {
  return (
    <label className="st-inline-search">
      <StudioIcon name="search" size={17} />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck="false"
      />
    </label>
  )
}

export function SelectBox({ icon = 'sort', label, value, options, onChange }) {
  return (
    <label className="st-sortbox">
      <StudioIcon name={icon} size={16} />
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
      <StudioIcon name="down" size={14} />
    </label>
  )
}

// A row of tabs; `counts` puts a number after each name.
export function Tabs({ label, options, value, onChange, counts }) {
  return (
    <div className="st-pills" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button
          key={id || 'all'}
          type="button"
          className={value === id ? 'st-chip st-chosen' : 'st-chip'}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {text}{counts && <>{' '}<span>{counts[id]}</span></>}
        </button>
      ))}
    </div>
  )
}

// Explore and Blocks are two pages of one place on a phone.
export function ExploreTabs({ current }) {
  const { t } = useLanguage()
  return (
    <nav className="st-explore-tabs" aria-label={t('Community')}>
      {[['explore', '/explore', 'Sites'], ['community', '/community', 'Blocks']].map(([id, to, label]) => (
        <Link
          key={id}
          to={to}
          className={current === id ? 'st-explore-tab st-active' : 'st-explore-tab'}
          aria-current={current === id ? 'page' : undefined}
        >
          {t(label)}
        </Link>
      ))}
    </nav>
  )
}

export function ToggleIcon({ name, label, on, onClick }) {
  return (
    <button
      type="button"
      className={on ? 'st-iconbtn st-selected' : 'st-iconbtn'}
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={onClick}
    >
      <StudioIcon name={name} size={17} />
    </button>
  )
}

export function StatsRow({ loading = false, sites }) {
  const { language, t } = useLanguage()
  const total = (field) => sites.reduce((sum, site) => sum + (site[field] || 0), 0)
  const stats = [
    ['Sites', sites.length],
    ['Published', sites.filter((site) => site.published).length],
    ['Total views', total('view_count')],
    ['Favorites', total('favorite_count')],
  ]
  return (
    <dl className="st-stats-row" aria-label={t('Workspace')} aria-busy={loading}>
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{loading ? '…' : formatCount(value, language)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Notice({ tone = 'danger', onDismiss, children }) {
  const { t } = useLanguage()
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`st-guest-banner st-notice-${tone}`}>
      <span>{children}</span>
      {onDismiss && (
        <button type="button" className="st-iconbtn" aria-label={t('Dismiss')} onClick={onDismiss}>
          <StudioIcon name="x" size={16} />
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon = 'search', title, text, alert = false, children }) {
  return (
    <div className="st-empty" role={alert ? 'alert' : undefined}>
      <StudioIcon name={icon} size={28} />
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children && <div className="st-empty-actions">{children}</div>}
    </div>
  )
}

export function LoadFailed({ message, onRetry }) {
  const { t } = useLanguage()
  return (
    <EmptyState alert title={message}>
      <button type="button" className="st-btn st-outline" onClick={onRetry}>{t('Try again')}</button>
    </EmptyState>
  )
}

export function LoadingCards() {
  const { t } = useLanguage()
  return (
    <div role="status" aria-label={t('Loading…')} className="st-cards">
      {[0, 1, 2].map((item) => (
        <div key={item} className="st-tile">
          <div className="st-cover st-skeleton" />
          <div className="st-tileinfo"><span className="st-skeleton-line" /><span className="st-skeleton-line st-skeleton-short" /></div>
        </div>
      ))}
    </div>
  )
}

export function StatusBadge({ published }) {
  const { t } = useLanguage()
  return <span className={published ? 'st-badge st-published' : 'st-badge'}>{published ? t('Published') : t('Draft')}</span>
}

// Said for a moment at the foot of the screen after something was done.
// Rendered beside the page's `st` root, so it brings its own: without one the
// message has neither its colours nor its place above the phone's tab bar.
export function Toast({ message }) {
  return (
    <div className="st st-toast-root">
      <div aria-live="polite" className={message ? 'st-toast st-show' : 'st-toast'}>{message}</div>
    </div>
  )
}
