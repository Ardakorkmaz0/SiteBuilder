import { Link } from 'react-router-dom'
import { useLanguage } from '../../i18n/useLanguage.js'
import { categoryLabel } from '../../utils/siteCategories.js'
import { formatRelativeActivity } from '../../utils/siteSort.js'
import SiteActions from './SiteActions.jsx'
import SitePreview from './SitePreview.jsx'
import StudioIcon from './StudioIcon.jsx'
import { dialogOrigin } from '../../utils/dialogOrigin.js'
import { StatusBadge } from './studioParts.jsx'
import { formatCount } from '../../utils/formatCount.js'

function projectHealth(site) {
  return site.project_health || {
    score: site.published ? 45 : 20,
    mobile_ready: false,
    seo_ready: false,
    domain_ready: site.domain_status === 'connected',
  }
}

function Readiness({ site }) {
  const { t } = useLanguage()
  const health = projectHealth(site)
  const pills = [['Mobile', health.mobile_ready], ['SEO', health.seo_ready]]
  if (site.custom_domain) pills.push(['Domain', health.domain_ready])
  return (
    <div className="st-readiness">
      <div className="st-readiness-top"><span>{t('Project readiness')}</span><strong>{health.score}%</strong></div>
      <div className="st-readiness-track"><span style={{ width: `${health.score}%` }} /></div>
      <div className="st-readiness-pills">
        {pills.map(([label, ready]) => (
          <span key={label} className={ready ? 'st-rpill st-ok' : 'st-rpill'}>{t(label)}</span>
        ))}
      </div>
    </div>
  )
}

function EditLink({ site, className, children }) {
  const { t } = useLanguage()
  return (
    <Link to={`/editor/${site.id}`} className={className} aria-label={`${t('Continue editing')}: ${site.title}`} title={site.title}>
      {children}
    </Link>
  )
}

function Age({ site }) {
  const { language } = useLanguage()
  return site.updated_at ? formatRelativeActivity(site.updated_at, language) : '—'
}

// One of your own sites. The picture opens the large preview; the name goes
// straight to the editor. `actions` and `busyAction` come from useSiteActions().
export function OwnerSiteCard({ site, isPinned, busyAction, actions, showReadiness = false }) {
  const { t } = useLanguage()
  return (
    <article className="st-tile" aria-label={site.title}>
      <button
        type="button"
        className="st-cover"
        aria-label={t('Preview site: {title}', { title: site.title })}
        onClick={(event) => actions.preview(site, dialogOrigin(event.currentTarget))}
      >
        <SitePreview site={site} source="owner" fill />
        <span className="st-hover-peek"><StudioIcon name="eye" /> {t('Preview')}</span>
      </button>
      <div className="st-tileinfo">
        <div className="st-tiletitle">
          <h3><EditLink site={site} className="st-tilelink">{site.title}</EditLink></h3>
          <SiteActions site={site} isPinned={isPinned} busyAction={busyAction} actions={actions} />
        </div>
        <div className="st-subline">
          <StatusBadge published={site.published} />
          <span><Age site={site} /></span>
          {isPinned && <StudioIcon name="pin" size={14} />}
        </div>
        {showReadiness && <Readiness site={site} />}
      </div>
    </article>
  )
}

export function OwnerSiteTable({ sites, pinnedIds, busyAction, actions }) {
  const { language, t } = useLanguage()
  return (
    <div className="st-table">
      <div className="st-listrow st-tablehead" aria-hidden="true">
        <span>{t('Site name')}</span><span>{t('Status')}</span><span>{t('Views')}</span><span>{t('Last edited')}</span><span />
      </div>
      {sites.map((site) => (
        <article key={site.id} className="st-listrow" aria-label={site.title}>
          <EditLink site={site} className="st-rowtitle">
            <span className="st-thumb" aria-hidden="true"><SitePreview site={site} source="owner" fill /></span>
            <span>
              {site.title}
              <small>{categoryLabel(site.category, t)}</small>
            </span>
          </EditLink>
          <StatusBadge published={site.published} />
          <span className="st-viewnumber">{site.published ? formatCount(site.view_count, language) : '—'}</span>
          <span className="st-age"><Age site={site} /></span>
          <SiteActions site={site} isPinned={pinnedIds.has(site.id)} busyAction={busyAction} actions={actions} />
        </article>
      ))}
    </div>
  )
}

export default OwnerSiteCard
