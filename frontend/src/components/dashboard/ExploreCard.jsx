import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../i18n/useLanguage.js'
import FavoriteButton from './FavoriteButton.jsx'
import { PublicPreviewDialog } from './SiteDialogs.jsx'
import SitePreview from './SitePreview.jsx'
import StudioAvatar from './StudioAvatar.jsx'
import { dialogOrigin } from '../../utils/dialogOrigin.js'
import StudioIcon from './StudioIcon.jsx'
import { formatCount } from '../../utils/formatCount.js'

// One published site on Explore, Favorites, search and a creator's profile. The
// picture opens a large preview, which is where a copy is made from it; the
// name goes to the site's page.
//
// `onTogglePin` is passed only for a superuser (the server refuses anyone
// else). The "Pinned" badge is shown to everybody, because a site sitting above
// the ranking should say why it is there rather than look like the most popular
// thing today.
export default function ExploreCard({
  site, onToggleFav, onRemix, onTogglePin,
  remixing = false, favoriting = false, pinning = false,
}) {
  const { language, t } = useLanguage()
  const [origin, setOrigin] = useState(null)
  const pinLabel = site.pinned ? t('Unpin from the home page') : t('Pin to the home page')
  // Every card has the same controls: each one names its site as well.
  const titleId = useId()
  const owner = site.owner_display_name || site.owner_username || ''

  return (
    <article className="st-tile" aria-labelledby={titleId}>
      {site.pinned && <span className="st-private-tag"><StudioIcon name="pin" size={12} /> {t('Pinned')}</span>}
      <button
        type="button"
        className="st-cover"
        aria-label={t('Preview site: {title}', { title: site.title })}
        onClick={(event) => setOrigin(dialogOrigin(event.currentTarget))}
      >
        <SitePreview site={site} source="public" fill />
        <span className="st-hover-peek"><StudioIcon name="eye" /> {t('Preview')}</span>
      </button>
      <div className="st-tileinfo">
        <div className="st-tiletitle">
          <h3 id={titleId}><Link to={`/site/${site.slug}`} className="st-tilelink" title={site.title}>{site.title}</Link></h3>
          <div className={onTogglePin ? 'st-row st-pair-actions' : 'st-row'}>
            {onTogglePin && (
              <button
                type="button"
                className={site.pinned ? 'st-iconbtn st-pin-active' : 'st-iconbtn'}
                disabled={pinning}
                aria-busy={pinning}
                aria-pressed={!!site.pinned}
                title={pinLabel}
                aria-label={pinLabel}
                aria-describedby={titleId}
                onClick={() => onTogglePin(site)}
              >
                <StudioIcon name={site.pinned ? 'unpin' : 'pin'} size={16} />
              </button>
            )}
            <FavoriteButton site={site} busy={favoriting} onToggle={onToggleFav} describedBy={titleId} />
          </div>
        </div>
        <div className="st-subline">
          <StudioAvatar small name={owner} url={site.owner_avatar_url} />
          {site.owner_id
            ? <Link to={`/u/${site.owner_id}`} title={t('Profile')} className="st-owner">{owner}</Link>
            : <span className="st-owner">{owner}</span>}
          <span className="st-spacer" />
          <span className="st-views" title={t('Views')}>
            <StudioIcon name="eye" size={15} />
            <span className="sr-only">{t('Views')}: </span>{formatCount(site.view_count, language)}
          </span>
        </div>
      </div>
      {origin && (
        <PublicPreviewDialog
          site={site}
          onToggleFav={onToggleFav}
          favoriting={favoriting}
          onRemix={onRemix}
          remixing={remixing}
          origin={origin}
          onClose={() => setOrigin(null)}
        />
      )}
    </article>
  )
}
