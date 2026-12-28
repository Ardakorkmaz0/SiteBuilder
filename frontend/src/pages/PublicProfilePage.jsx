import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getPublicProfile } from '../api/profile.js'
import CreatorIdentity from '../components/dashboard/CreatorIdentity.jsx'
import { StudioLogo, ThemeAndLanguage } from '../components/dashboard/DashboardHeader.jsx'
import ExploreCard from '../components/dashboard/ExploreCard.jsx'
import StudioAvatar from '../components/dashboard/StudioAvatar.jsx'
import StudioIcon from '../components/dashboard/StudioIcon.jsx'
import { EmptyState, LoadingCards, Notice } from '../components/dashboard/studioParts.jsx'
import { useLanguage } from '../i18n/useLanguage.js'
import { useAuthStore } from '../store/authStore.js'
import '../ui/studio.css'
import { apiError } from '../utils/errors.js'
import { useDocumentTitle } from '../utils/useDocumentTitle.js'
import { useFavoriteToggle } from '../utils/useFavoriteToggle.js'
import { useGoBack } from '../utils/useGoBack.js'
import { useScrollRestore } from '../utils/useScrollRestore.js'

// A creator's PUBLIC profile (`/u/:id`): their avatar / name / bio + a grid of
// their published sites — exactly what a normal visitor sees. Linked from the
// admin panel so a moderator can inspect an account the way the public does.
export default function PublicProfilePage() {
  const { t, language } = useLanguage()
  const { id } = useParams()
  const navigate = useNavigate()
  const token = useAuthStore((s) => s.token)
  // Tag the loaded result with the id it belongs to, so switching profiles shows
  // "loading" without a synchronous reset inside the effect (which React 19's
  // lint — rightly — flags).
  const [state, setState] = useState({ id: null, data: null, error: '' })
  const [favoriteError, setFavoriteError] = useState({ id: null, message: '' })

  useEffect(() => {
    let alive = true
    getPublicProfile(id)
      .then((d) => alive && setState({ id, data: d, error: '' }))
      .catch((e) => alive && setState({ id, data: null, error: apiError(e, t('This profile is unavailable.')) }))
    return () => { alive = false }
  }, [id, t])

  const ready = state.id === id
  const data = ready ? state.data : null
  useDocumentTitle(data?.display_name || null)
  const error = ready ? state.error : ''
  const goBack = useGoBack('/')
  useScrollRestore(!!data) // restore scroll once the profile + sites have loaded

  // A late save belongs to the profile that started it, not to the one that is
  // open by then.
  const { favoritingIds, toggleFavorite } = useFavoriteToggle({
    onStart: () => setFavoriteError({ id, message: '' }),
    onSaved: (change) => setState((previous) => (previous.id !== id || !previous.data ? previous : {
      ...previous,
      data: { ...previous.data, sites: previous.data.sites.map(change) },
    })),
    onFailed: (requestError) => setFavoriteError((previous) => (
      previous.id === id ? { id, message: apiError(requestError) } : previous
    )),
  })
  const onToggleFav = (site) => (token ? toggleFavorite(site) : navigate('/login'))

  return (
    <div className="st st-solo">
      <a href="#public-profile-main" className="st-skip">{t('Skip to content')}</a>
      <div className="st-desk">
        <header className="st-bar">
          <div className="st-inner">
            <StudioLogo />
            <button type="button" onClick={goBack} className="st-textbtn st-back">
              <StudioIcon name="left" size={16} />{t('Back')}
            </button>
            <span className="st-spacer" />
            <ThemeAndLanguage />
          </div>
        </header>
        <main id="public-profile-main" tabIndex={-1}>
          {favoriteError.id === id && favoriteError.message && <Notice>{favoriteError.message}</Notice>}
          {error ? (
            <EmptyState icon="user-round" title={error}>
              <Link to="/explore" className="st-btn st-outline">{t('Back to Explore')}</Link>
            </EmptyState>
          ) : !data ? <LoadingCards /> : (
            <section className="st-personal" aria-labelledby="public-profile-name">
              <div className="st-identity">
                <span className="st-portrait"><StudioAvatar name={data.display_name} url={data.avatar_url} /></span>
                <CreatorIdentity
                  profile={data}
                  name={data.display_name}
                  handle={data.username}
                  bio={data.bio}
                  heading="h1"
                  headingId="public-profile-name"
                >
                  {data.date_joined && (
                    <p className="st-joined">
                      {t('Joined {date}', { date: new Date(data.date_joined).toLocaleDateString(language === 'tr' ? 'tr-TR' : 'en-US') })}
                    </p>
                  )}
                </CreatorIdentity>
              </div>
              <div className="st-published-heading">
                <h2>{t('Published sites')}</h2>
                <span className="st-badge">{data.sites.length}</span>
              </div>
              {data.sites.length === 0 ? (
                <EmptyState
                  icon="globe"
                  title={t('No published sites yet')}
                  text={t('When {name} publishes a site, it shows up here.', { name: data.display_name })}
                />
              ) : (
                <div className="st-cards">
                  {data.sites.map((site) => (
                    <ExploreCard key={site.id} site={site} onToggleFav={onToggleFav} favoriting={favoritingIds.has(site.id)} />
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
