import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthStore, useIsGuest } from '../../store/authStore.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import { nextTheme } from '../../ui/nextTheme.js'
import { useUiTheme } from '../../ui/useUiTheme.js'
import { accountName } from '../../utils/accountName.js'
import { useEscapeToClose } from '../../ui/useEscapeToClose.js'
import { closeWhenFocusLeaves } from '../../ui/closeWhenFocusLeaves.js'
import { useCompactDashboard } from '../../utils/useCompactDashboard.js'
import { useFavoriteCount } from '../../utils/favoriteCount.js'
import { readPinnedSummaries, subscribePinnedProjects } from '../../utils/pinnedProjects.js'
import { builtPreview } from '../../utils/sitePreviewDocument.js'
import { setSidebarCollapsed, useSidebarCollapsed } from '../../utils/sidebarCollapsed.js'
import { useLogOut } from '../../utils/useLogOut.js'
import AppInfo from './AppInfo.jsx'
import DashboardGlobalSearch from './DashboardGlobalSearch.jsx'
import SitePreview from './SitePreview.jsx'
import StudioAvatar from './StudioAvatar.jsx'
import StudioDialog from './StudioDialog.jsx'
import { dialogOrigin } from '../../utils/dialogOrigin.js'
import StudioIcon from './StudioIcon.jsx'

export function StudioLogo() {
  const { t } = useLanguage()
  return (
    <Link to="/" className="st-product-logo" aria-label={t('Sitebuilder home')} title="SiteBuilder">
      <i className="st-sb" aria-hidden="true" />
      <strong>SiteBuilder</strong>
    </Link>
  )
}

const PAGES = {
  home: { label: 'Home', to: '/', icon: 'home' },
  projects: { label: 'My sites', to: '/sites', icon: 'sites' },
  favorites: { label: 'Favorites', to: '/favorites', icon: 'heart' },
  explore: { label: 'Explore', to: '/explore', icon: 'compass' },
  community: { label: 'Blocks', to: '/community', icon: 'blocks' },
  profile: { label: 'Profile', place: 'My profile', to: '/profile', icon: 'user-round' },
  admin: { label: 'Admin', to: '/admin', icon: 'shield' },
  search: { label: 'Search results' },
}
const WORKSPACE_PAGES = ['home', 'projects', 'favorites']
const COMMUNITY_PAGES = ['explore', 'community']
const PHONE_PAGES = ['home', 'projects', 'explore', 'favorites', 'profile']

const GUEST_NOTE = 'You are browsing as a guest: your work lives in this browser only. Create an account to publish it and to reach it from anywhere.'

// The dashboard's navigation. A desktop gets the sidebar and a top bar; phones
// and small tablets a top bar and five tabs along the bottom edge.
export default function DashboardHeader(props) {
  return useCompactDashboard() ? <PhoneHeader {...props} /> : <DesktopHeader {...props} />
}

function SearchDialog({ origin, onClose }) {
  const { t } = useLanguage()
  return (
    <StudioDialog kind="finder" title={t('Search')} origin={origin} onClose={onClose}>
      <DashboardGlobalSearch inDialog onNavigate={onClose} />
    </StudioDialog>
  )
}

function PhoneHeader({ current = '', showSearch = true }) {
  const { language, setLanguage, t } = useLanguage()
  const user = useAuthStore((state) => state.user)
  const [searchOrigin, setSearchOrigin] = useState(null)
  return (
    <>
      <header className="st-bar st-mobile-bar">
        <div className="st-inner">
          <StudioLogo />
          <span className="st-spacer" />
          <button
            type="button"
            className="st-mobile-lang-btn"
            aria-label={`${t('Language')}: ${language.toUpperCase()}`}
            onClick={() => setLanguage(language === 'tr' ? 'en' : 'tr')}
          >
            {language.toUpperCase()}
          </button>
          <AppInfo className="st-iconbtn" iconSize={20} iconOnly />
          {showSearch && (
            <button
              type="button"
              className="st-iconbtn st-global-find"
              aria-label={t('Search')}
              title={t('Search')}
              aria-haspopup="dialog"
              onClick={(event) => setSearchOrigin(dialogOrigin(event.currentTarget))}
            >
              <StudioIcon name="search" size={20} />
            </button>
          )}
        </div>
      </header>
      <nav className="st-bottom st-phone-nav" aria-label={t('Quick navigation')}>
        {PHONE_PAGES.map((id) => {
          const { label, to, icon } = PAGES[id]
          const on = current === id || (id === 'explore' && current === 'community')
          return (
            <Link key={id} to={to} className={on ? 'st-navitem st-on' : 'st-navitem'} aria-current={on ? 'page' : undefined}>
              {id === 'profile'
                ? <StudioAvatar name={accountName(user, t)} url={user?.avatar_url} />
                : <StudioIcon name={icon} size={21} />}
              <span>{t(label)}</span>
            </Link>
          )
        })}
      </nav>
      {searchOrigin && <SearchDialog origin={searchOrigin} onClose={() => setSearchOrigin(null)} />}
    </>
  )
}

// A pinned project's picture in the sidebar: its page where another thumbnail
// already built it, its first letter otherwise. A site can weigh megabytes: too
// much to fetch for 21 pixels.
function PinThumb({ site }) {
  return (
    <span className="st-thumb" aria-hidden="true">
      {builtPreview(site.id)
        ? <SitePreview site={site} fill />
        : <span className="st-thumb-letter">{(site.title || '?').trim().charAt(0).toLocaleUpperCase()}</span>}
    </span>
  )
}

function Sidebar({ current }) {
  const { t } = useLanguage()
  const user = useAuthStore((state) => state.user)
  const favoriteCount = useFavoriteCount()
  const [pinned, setPinned] = useState(readPinnedSummaries)
  useEffect(() => subscribePinnedProjects(() => setPinned(readPinnedSummaries())), [])

  const links = (ids) => (
    <div className="st-vertical">
      {ids.map((id) => {
        const { label, to, icon } = PAGES[id]
        return (
          <Link
            key={id}
            to={to}
            title={t(label)}
            aria-label={t(label)}
            aria-current={current === id ? 'page' : undefined}
            className={current === id ? 'st-navitem st-on' : 'st-navitem'}
          >
            <StudioIcon name={icon} />
            <span>{t(label)}</span>
            {id === 'favorites' && favoriteCount !== null && <b aria-hidden="true">{favoriteCount}</b>}
          </Link>
        )
      })}
    </div>
  )

  return (
    <aside id="dashboard-sidebar" aria-label={t('Sidebar')}>
      <div className="st-side-brand"><StudioLogo /></div>
      <nav aria-label={t('Navigation')}>
        <div className="st-overline">{t('Workspace')}</div>
        {links(WORKSPACE_PAGES)}
        <div className="st-overline">{t('Community')}</div>
        {links(user?.is_staff ? [...COMMUNITY_PAGES, 'admin'] : COMMUNITY_PAGES)}
      </nav>
      <div className="st-aside-pins">
        <div className="st-overline">{t('Pinned projects')}</div>
        {pinned.length ? pinned.map((site) => (
          <Link key={site.id} to={`/editor/${site.id}`} title={site.title} className="st-pinlink">
            <PinThumb site={site} />
            <span>{site.title}</span>
          </Link>
        )) : <small>{t('Pin a site from its menu.')}</small>}
      </div>
      <div className="st-asidelow"><AppInfo /></div>
    </aside>
  )
}

export function ThemeAndLanguage() {
  const { language, setLanguage, t } = useLanguage()
  const { preference, setPreference } = useUiTheme()
  const theme = nextTheme(preference)
  return (
    <div className="st-lang-utility">
      <button type="button" className="st-iconbtn" aria-label={t(theme.label)} title={t(theme.label)} onClick={() => setPreference(theme.id)}>
        <StudioIcon name={theme.icon} size={16} />
      </button>
      <span className="st-lang-sep" aria-hidden="true" />
      <select
        className="st-lang-select"
        aria-label={t('Language')}
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
      >
        <option value="tr">TR</option>
        <option value="en">EN</option>
      </select>
    </div>
  )
}

function AccountMenu({ current }) {
  const { t } = useLanguage()
  const user = useAuthStore((state) => state.user)
  const isGuest = useIsGuest()
  const logOut = useLogOut()
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const menuId = useId()
  const name = accountName(user, t, t('Account'))
  const close = () => setOpen(false)
  useEscapeToClose(open, close)

  useEffect(() => {
    if (!open) return undefined
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  return (
    <div ref={rootRef} className="st-account" onBlur={(event) => closeWhenFocusLeaves(event.currentTarget, close)}>
      <button
        type="button"
        className={current === 'profile' ? 'st-profile-button st-current' : 'st-profile-button'}
        aria-label={t('Account menu')}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={name}
        onClick={() => setOpen((previous) => !previous)}
      >
        <StudioAvatar name={name} url={user?.avatar_url} />
        <span>{t('My profile')}</span>
      </button>
      {open && (
        <div id={menuId} className="st-menu st-account-menu">
          <Link to="/profile" onClick={close} className="st-command"><StudioIcon name="user-round" size={15} />{t('Profile')}</Link>
          <Link to="/sites" onClick={close} className="st-command"><StudioIcon name="sites" size={15} />{t('My sites')}</Link>
          {isGuest && <Link to="/register" onClick={close} className="st-command"><StudioIcon name="plus" size={15} />{t('Create my account')}</Link>}
          {user?.is_staff && <Link to="/admin" onClick={close} className="st-command"><StudioIcon name="shield" size={15} />{t('Admin')}</Link>}
          <button type="button" onClick={logOut} className="st-command st-danger"><StudioIcon name="logout" size={15} />{t('Log out')}</button>
        </div>
      )}
    </div>
  )
}

function DesktopHeader({ current = '', showSearch = true }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const isGuest = useIsGuest()
  const collapsed = useSidebarCollapsed()
  const [searchOrigin, setSearchOrigin] = useState(null)
  const searchRef = useRef(null)
  const page = PAGES[current] || PAGES.home
  const railLabel = collapsed ? t('Expand sidebar') : t('Collapse sidebar')

  useEffect(() => {
    if (!showSearch) return undefined
    const openSearch = (event) => {
      const target = event.target
      const typing = target instanceof HTMLElement && (
        target.matches('input, textarea, select') || target.isContentEditable
      )
      const slash = event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !typing
      const ctrlK = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.altKey
      if (!slash && !ctrlK) return
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      setSearchOrigin(dialogOrigin(searchRef.current))
    }
    document.addEventListener('keydown', openSearch)
    return () => document.removeEventListener('keydown', openSearch)
  }, [showSearch])

  return (
    <>
      <Sidebar current={current} />
      <header className="st-bar">
        <div className="st-inner">
          <button
            type="button"
            className="st-iconbtn st-rail-toggle"
            aria-label={railLabel}
            title={railLabel}
            aria-controls="dashboard-sidebar"
            aria-expanded={!collapsed}
            onClick={() => setSidebarCollapsed(!collapsed)}
          >
            <StudioIcon name="collapse" />
          </button>
          <div className="st-location"><span>{t(page.place || page.label)}</span></div>
          <span className="st-spacer" />
          {showSearch && (
            <button
              ref={searchRef}
              type="button"
              className="st-quick"
              aria-label={t('Search')}
              aria-haspopup="dialog"
              onClick={(event) => setSearchOrigin(dialogOrigin(event.currentTarget))}
            >
              <StudioIcon name="search" />
              <span>{t('Search sites or creators')}</span>
              <kbd>Ctrl K</kbd>
            </button>
          )}
          {isGuest && (
            <button type="button" className="st-guest-nudge" title={t(GUEST_NOTE)} onClick={() => navigate('/register')}>
              {t('Guest')} · {t('Create my account')}
            </button>
          )}
          <ThemeAndLanguage />
          <AccountMenu current={current} />
        </div>
      </header>
      {searchOrigin && <SearchDialog origin={searchOrigin} onClose={() => setSearchOrigin(null)} />}
    </>
  )
}
