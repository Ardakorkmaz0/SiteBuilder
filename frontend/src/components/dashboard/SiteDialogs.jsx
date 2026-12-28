import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../i18n/useLanguage.js'
import { useCompactDashboard } from '../../utils/useCompactDashboard.js'
import SiteActions from './SiteActions.jsx'
import SitePreview from './SitePreview.jsx'
import StudioAvatar from './StudioAvatar.jsx'
import StudioDialog from './StudioDialog.jsx'
import StudioIcon from './StudioIcon.jsx'
import FavoriteButton from './FavoriteButton.jsx'
import { StatusBadge, ToggleIcon } from './studioParts.jsx'
import { apiError } from '../../utils/errors.js'
import { categoryLabel } from '../../utils/siteCategories.js'

// `error` is said here: the page's own notice is behind the dialog.
function PreviewStage({ site, source, startOnPhone, byline, error, children, origin, onClose }) {
  const { t } = useLanguage()
  const compact = useCompactDashboard()
  const [phone, setPhone] = useState(compact || !!startOnPhone)
  return (
    <StudioDialog kind="preview" title={site.title} origin={origin} onClose={onClose}>
      <div className="st-row st-previewbar">
        {byline}
        <span className="st-spacer" />
        <div className="st-modes" role="group" aria-label={t('Preview')}>
          <ToggleIcon name="desktop" label={t('Desktop preview')} on={!phone} onClick={() => setPhone(false)} />
          <ToggleIcon name="phone" label={t('Mobile preview')} on={phone} onClick={() => setPhone(true)} />
        </div>
      </div>
      <div className={phone ? 'st-stage st-phone' : 'st-stage'}>
        <div className="st-shot"><SitePreview site={site} source={source} fill mobile={phone} /></div>
      </div>
      <div className="st-previewend">{children}</div>
      {error && <p role="alert" className="st-field-error">{error}</p>}
    </StudioDialog>
  )
}

// One of your own sites, seen large, with the way into the editor.
export function OwnerPreviewDialog({ site, isPinned, busyAction, error, actions, startOnPhone, origin, onClose }) {
  const { t } = useLanguage()
  // The dialog's own menu has no use for "Preview", and what it opens takes the
  // dialog's place.
  const inside = { ...actions, preview: undefined }
  for (const name of ['rename', 'remove']) {
    inside[name] = (target, from) => { onClose(); actions[name](target, from) }
  }
  return (
    <PreviewStage site={site} source="owner" startOnPhone={startOnPhone} error={error} origin={origin} onClose={onClose}
      byline={<StatusBadge published={site.published} />}>
      <p />
      <div className="st-row">
        <SiteActions site={site} isPinned={isPinned} busyAction={busyAction} actions={inside} className="st-btn st-outline">
          <StudioIcon name="dot" />{t('Actions')}
        </SiteActions>
        <Link to={`/editor/${site.id}`} className="st-btn st-primary">
          {t('Continue editing')} <StudioIcon name="arrow" size={15} />
        </Link>
      </div>
    </PreviewStage>
  )
}

// The feed has no description of a site: its category and tags say what it is.
function publicContext(site, translate) {
  const tags = Array.isArray(site.tags) ? site.tags.filter((tag) => typeof tag === 'string') : []
  return [site.category !== 'other' && categoryLabel(site.category, translate), ...tags.slice(0, 3)].filter(Boolean).join(' · ')
}

// Somebody's published site. `onRemix` is left out where a copy is not offered.
export function PublicPreviewDialog({ site, onToggleFav, favoriting, onRemix, remixing, origin, onClose }) {
  const { t } = useLanguage()
  const [error, setError] = useState('')
  const owner = site.owner_display_name || site.owner_username || ''
  const run = async (action) => {
    setError('')
    const failure = await action(site)
    if (failure) setError(apiError(failure))
  }
  const byline = owner && (
    <div className="st-by">
      <StudioAvatar small name={owner} url={site.owner_avatar_url} />
      {site.owner_id ? <Link to={`/u/${site.owner_id}`}>{owner}</Link> : <span>{owner}</span>}
    </div>
  )
  return (
    <PreviewStage site={site} source="public" byline={byline} error={error} origin={origin} onClose={onClose}>
      <p>{publicContext(site, t)}</p>
      <div className="st-row">
        {onToggleFav && <FavoriteButton site={site} busy={favoriting} onToggle={() => run(onToggleFav)} />}
        <Link to={`/site/${site.slug}`} className="st-btn st-outline">{t('View site')} <StudioIcon name="open" size={16} /></Link>
        {onRemix && (
          <button type="button" className="st-btn st-primary" disabled={remixing} aria-busy={remixing} onClick={() => run(onRemix)}>
            <StudioIcon name="copy" size={17} /> {remixing ? t('Creating copy…') : t('Use as template')}
          </button>
        )}
      </div>
    </PreviewStage>
  )
}

export function RenameDialog({ site, origin, onRename, onClose }) {
  const { t } = useLanguage()
  const [title, setTitle] = useState(site.title)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const wanted = title.trim()

  async function submit(event) {
    event.preventDefault()
    if (!wanted || saving) return
    if (wanted === site.title) { onClose(); return }
    setSaving(true)
    setError('')
    const failure = await onRename(site, wanted)
    if (!failure) { onClose(); return }
    setError(failure)
    setSaving(false)
  }

  return (
    <StudioDialog title={t('Rename')} origin={origin} disabled={saving} onClose={onClose}>
      {(requestClose) => (
        <form onSubmit={submit}>
          <label className="st-formlabel">
            {t('Site name')}
            <input value={title} maxLength={100} required autoComplete="off" onChange={(event) => setTitle(event.target.value)} />
          </label>
          {error && <p role="alert" className="st-field-error">{error}</p>}
          <div className="st-formend">
            <button type="button" className="st-btn st-outline st-quiet" disabled={saving} onClick={requestClose}>{t('Cancel')}</button>
            <button type="submit" className="st-btn st-primary" disabled={!wanted || saving}>{saving ? t('Saving…') : t('Save')}</button>
          </div>
        </form>
      )}
    </StudioDialog>
  )
}
