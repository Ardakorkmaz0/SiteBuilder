import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { fetchMe } from '../api/auth.js'
import { getProfile } from '../api/profile.js'
import { listSites } from '../api/sites.js'
import AppInfo from '../components/dashboard/AppInfo.jsx'
import CreatorIdentity from '../components/dashboard/CreatorIdentity.jsx'
import EditProfileDialog from '../components/dashboard/EditProfileDialog.jsx'
import { OwnerSiteCard } from '../components/dashboard/OwnerSiteCard.jsx'
import StudioAvatar from '../components/dashboard/StudioAvatar.jsx'
import { dialogOrigin } from '../utils/dialogOrigin.js'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import StudioShell from '../components/dashboard/StudioShell.jsx'
import { Notice, StatsRow } from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useAuthStore } from '../store/authStore.js'
import { nextTheme } from '../ui/nextTheme.js'
import { useUiTheme } from '../ui/useUiTheme.js'
import { syncPinnedSummaries } from '../utils/pinnedProjects.js'
import { accountName } from '../utils/accountName.js'
import { apiError } from '../utils/errors.js'
import { orderSites } from '../utils/siteSort.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useGuestGate } from '../utils/useGuestGate.jsx'
import { useLogOut } from '../utils/useLogOut.js'
import { useScrollRestore } from '../utils/useScrollRestore.js'
import { useSiteActions } from '../utils/useSiteActions.jsx'

// The sites used to live on this page, under #projects. An address kept from
// then (a bookmark, an open tab's menu) still reaches them.
export default function ProfilePage() {
  const { hash } = useLocation()
  if (hash === '#projects') return <Navigate to="/sites" replace />
  return <Profile />
}

// The account's own controls. A phone has no other place for most of them.
function PersonalActions({ user }) {
  const { language, setLanguage, t } = useLanguage()
  const { preference, setPreference } = useUiTheme()
  const logOut = useLogOut()
  const theme = nextTheme(preference)
  return (
    <div className="st-personal-actions">
      <button type="button" className="st-account-link" onClick={() => setPreference(theme.id)}>
        <StudioIcon name={theme.icon} size={17} />{t(theme.label)}
      </button>
      <button type="button" className="st-account-link" onClick={() => setLanguage(language === 'tr' ? 'en' : 'tr')}>
        <StudioIcon name="globe" size={17} />{language === 'tr' ? 'English (EN)' : 'Türkçe (TR)'}
      </button>
      <AppInfo className="st-account-link" iconSize={17} />
      {user?.is_guest && (
        <Link to="/register" className="st-account-link"><StudioIcon name="plus" size={17} />{t('Create my account')}</Link>
      )}
      {user?.is_staff && (
        <Link to="/admin" className="st-account-link"><StudioIcon name="shield" size={17} />{t('Admin')}</Link>
      )}
      <button type="button" className="st-account-link" onClick={logOut}>
        <StudioIcon name="logout" size={17} />{t('Log out')}
      </button>
    </div>
  )
}

function Checklist({ steps }) {
  const { t } = useLanguage()
  const done = steps.filter((step) => step.done).length
  return (
    <section className="st-checklist-box" aria-labelledby="launch-checklist-heading">
      <div className="st-checklist-head">
        <h3 id="launch-checklist-heading">{t('Make your workspace ready')}</h3>
        <strong>{done}/{steps.length}</strong>
      </div>
      <div className="st-readiness-track"><span style={{ width: `${done / steps.length * 100}%` }} /></div>
      <div className="st-checklist-items">
        {steps.map((step) => (
          <div key={step.label} className={step.done ? 'st-check-item st-done' : 'st-check-item'}>
            <span className="st-check-dot" aria-hidden="true">{step.done && <StudioIcon name="check" size={11} />}</span>
            <span>{t(step.label)}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function Profile() {
  const { t } = useLanguage()
  useDocumentTitle(t('Profile'))
  const user = useAuthStore((state) => state.user)
  const setUser = useAuthStore((state) => state.setUser)
  const [profile, setProfile] = useState(null)
  const [sites, setSites] = useState([])
  const [loading, setLoading] = useState(true)
  const [sitesLoading, setSitesLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState(null)
  const { gate: guestGate, dialog: guestDialog } = useGuestGate()
  const {
    actions, busyAction, pinnedIds, error, toast, dialogs: siteDialogs,
  } = useSiteActions({ sites, setSites, guestGate })

  useEffect(() => {
    let alive = true
    const failed = (requestError) => { if (alive) setLoadError(apiError(requestError)) }
    getProfile()
      .then((result) => { if (alive) setProfile(result) })
      .catch(failed)
      .finally(() => { if (alive) setLoading(false) })
    listSites()
      .then((list) => {
        if (!alive) return
        setSites(list)
        syncPinnedSummaries(list)
      })
      .catch(failed)
      .finally(() => { if (alive) setSitesLoading(false) })
    return () => { alive = false }
  }, [])

  const published = useMemo(() => orderSites(sites.filter((site) => site.published)), [sites])
  useScrollRestore(!loading && !sitesLoading)

  async function onProfileChange(next) {
    setProfile(next)
    try {
      setUser(await fetchMe())
    } catch {
      // Updating the profile succeeded; a header refresh failure is non-fatal.
    }
  }

  const openEditor = (event) => setEditing({ origin: dialogOrigin(event.currentTarget) })
  const username = profile?.username || user?.username
  const name = accountName({
    ...user, username, display_name: profile?.display_name || user?.display_name,
  }, t, t('Creator'))
  const avatarUrl = profile?.avatar_url || user?.avatar_url
  const steps = [
    { done: Boolean(profile?.display_name && profile?.bio), label: 'Complete your public profile' },
    { done: sites.length > 0, label: 'Create your first project' },
    { done: published.length > 0, label: 'Publish a site' },
    { done: sites.some((site) => site.view_count > 0), label: 'Get your first visitor' },
  ]

  return (
    <>
      <StudioShell current="profile" id="profile-main">
        <section className="st-personal" aria-labelledby="profile-heading">
          <div className="st-profile-title">
            <h1 id="profile-heading">{t('My profile')}</h1>
            <div className="st-row">
              {user?.id && (
                <Link to={`/u/${user.id}`} className="st-btn st-outline">
                  <StudioIcon name="globe" size={15} />{t('View public profile')}
                </Link>
              )}
              <button type="button" className="st-btn st-primary" disabled={!profile} aria-haspopup="dialog" onClick={openEditor}>
                {t('Edit profile')}
              </button>
            </div>
          </div>
          {(error || loadError) && <Notice>{error || loadError}</Notice>}

          <div className="st-identity" aria-busy={loading}>
            <button
              type="button"
              className="st-portrait"
              aria-label={avatarUrl ? t('Change photo') : t('Upload photo')}
              title={avatarUrl ? t('Change photo') : t('Upload photo')}
              aria-haspopup="dialog"
              disabled={!profile}
              onClick={openEditor}
            >
              <StudioAvatar name={name} url={avatarUrl} />
              <i><StudioIcon name="camera" size={15} /></i>
            </button>
            <CreatorIdentity
              profile={profile}
              name={name}
              handle={user?.is_guest ? '' : username}
              bio={loading ? '' : profile?.bio || t('Add a short bio so visitors know who is behind your sites.')}
            />
            <PersonalActions user={user} />
          </div>

          <StatsRow sites={sites} loading={sitesLoading} />
          <Checklist steps={steps} />

          <div className="st-published-heading">
            <h2>{t('Published sites')}</h2>
            <Link to="/sites" className="st-textbtn">{t('My sites')} <StudioIcon name="arrow" size={15} /></Link>
          </div>
          {published.length > 0 ? (
            <div className="st-cards">
              {published.map((site) => (
                <OwnerSiteCard
                  key={site.id}
                  site={site}
                  isPinned={pinnedIds.has(site.id)}
                  busyAction={busyAction}
                  actions={actions}
                />
              ))}
            </div>
          ) : !sitesLoading && <p className="st-no-sites">{t('No published sites yet')}</p>}
        </section>
      </StudioShell>
      {editing && (
        <EditProfileDialog
          profile={profile}
          name={name}
          namePlaceholder={user?.is_guest ? t('Your name') : username}
          origin={editing.origin}
          onChange={onProfileChange}
          onSaved={() => { setEditing(null); toast(t('Profile saved')) }}
          onClose={() => setEditing(null)}
        />
      )}
      {guestDialog}
      {siteDialogs}
    </>
  )
}
