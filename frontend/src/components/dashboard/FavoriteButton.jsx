import { useLanguage } from '../../i18n/useLanguage.js'
import StudioIcon from './StudioIcon.jsx'
import { formatCount } from '../../utils/formatCount.js'

export default function FavoriteButton({ site, busy = false, onToggle, describedBy, className = '' }) {
  const { language, t } = useLanguage()
  const on = !!site.is_favorited
  const label = on ? t('Unfavorite') : t('Favorite')
  return (
    <button
      type="button"
      className={`st-fav ${className} ${on ? 'st-red' : ''}`}
      aria-label={label}
      aria-describedby={describedBy}
      aria-pressed={on}
      aria-busy={busy}
      disabled={busy}
      title={label}
      onClick={() => onToggle?.(site)}
    >
      <StudioIcon name="heart" size={17} filled={on} />
      <span>{formatCount(site.favorite_count, language)}</span>
    </button>
  )
}
