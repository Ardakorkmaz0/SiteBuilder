import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuthStore, useIsGuest } from '../../store/authStore.js'
import { useLanguage } from '../../i18n/useLanguage.js'
import { accountName } from '../../utils/accountName.js'
import { useEscapeToClose } from '../../ui/useEscapeToClose.js'
import { useCompactDashboard } from '../../utils/useCompactDashboard.js'
import { readPinnedSummaries, subscribePinnedProjects } from '../../utils/pinnedProjects.js'
import LanguageSwitcher from '../LanguageSwitcher.jsx'
import DashboardGlobalSearch from './DashboardGlobalSearch.jsx'
import AppInfo from './AppInfo.jsx'
import './dashboard-navigation.css'
import '../../ui/dashboard-theme.css'
import {
  ChevronDownIcon,
  CompassIcon,
  FolderIcon,
  HomeIcon,
  LayersIcon,
  LogOutIcon,
  MoreHorizontalIcon,
  PanelLeftIcon,
  SearchIcon,
  ShieldIcon,
  StarIcon,
  UserIcon,
} from '../icons.jsx'

const SIDEBAR_STORAGE_KEY = 'pwb_sidebar_collapsed'

function readSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function DashboardAvatar({ user, size = 32 }) {
  const { t } = useLanguage()
  const letter = (accountName(user, t) || '?').trim().charAt(0).toLocaleUpperCase()
  if (user?.avatar_url) {
    return <img src={user.avatar_url} alt="" className="rounded-full object-cover" style={{ width: size, height: size }} />
  }
  return (
    <span className="dashboard-avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {letter}
    </span>
  )
}

export function BrandLogoMark({ size = 30 }) {
  return (
    <span className="studio-brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <img src="/sitebuilder-logo-128.webp" alt="" width={size} height={size} />
    </span>
  )
}

const WORKSPACE_NAV = [
  { id: 'home', label: 'Home', to: '/', icon: HomeIcon },
  { id: 'projects', label: 'My sites', to: '/sites', icon: FolderIcon },
  { id: 'favorites', label: 'Favorites', to: '/favorites', icon: StarIcon },
]

const COMMUNITY_NAV = [
  { id: 'explore', label: 'Explore', to: '/explore', icon: CompassIcon },
  { id: 'community', label: 'Blocks', to: '/community', icon: LayersIcon },
]

const NAV_ITEMS = [
  { id: 'home', label: 'Home', to: '/', icon: HomeIcon },
  { id: 'projects', label: 'My sites', to: '/sites', icon: FolderIcon },
  { id: 'explore', label: 'Explore', to: '/explore', icon: CompassIcon },
  { id: 'favorites', label: 'Favorites', to: '/favorites', icon: StarIcon },
  { id: 'profile', label: 'Profile', to: '/profile', icon: UserIcon },
]

const MOBILE_MENU_ITEMS = [
  { id: 'home', label: 'Home', to: '/', icon: HomeIcon },
  { id: 'projects', label: 'My sites', to: '/sites', icon: FolderIcon },
  { id: 'explore', label: 'Explore', to: '/explore', icon: CompassIcon },
  { id: 'community', label: 'Blocks', to: '/community', icon: LayersIcon },
  { id: 'favorites', label: 'Favorites', to: '/favorites', icon: StarIcon },
  { id: 'profile', label: 'Profile', to: '/profile', icon: UserIcon },
]

const PAGE_LABELS = {
  home: 'Home',
  explore: 'Explore',
  projects: 'My sites',
  community: 'Blocks',
  favorites: 'Favorites',
  profile: 'Profile',
  search: 'Search results',
}

// The dashboard shell has two layouts (utils/useCompactDashboard.js):
// mobile/tablet (< 1024px) gets the sticky top bar + 5-tab bottom navigation;
// desktop (>= 1024px) gets the collapsible Studio left sidebar + Pano top bar.
export default function DashboardHeader(props) {
  return useCompactDashboard() ? <CompactHeader {...props} /> : <DesktopHeader {...props} />
}

function CompactHeader({ current = '', showSearch = true }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const isGuest = useIsGuest()
  const logout = useAuthStore((state) => state.logout)
  const [accountOpen, setAccountOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const accountRef = useRef(null)
  const accountTriggerRef = useRef(null)
  const mobileMenuRef = useRef(null)
  const mobileTriggerRef = useRef(null)
  const searchRef = useRef(null)
  const searchTriggerRef = useRef(null)
  const searchId = useId()
  const accountId = useId()
  const menuId = useId()
  const displayName = accountName(user, t, t('Account'))

  useEscapeToClose(accountOpen, () => setAccountOpen(false))
  useEscapeToClose(mobileOpen, () => setMobileOpen(false))
  useEscapeToClose(searchOpen, () => setSearchOpen(false))

  useEffect(() => {
    const closeOutside = (event) => {
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false)
      if (!mobileMenuRef.current?.contains(event.target) && !mobileTriggerRef.current?.contains(event.target)) setMobileOpen(false)
      if (!searchRef.current?.contains(event.target) && !searchTriggerRef.current?.contains(event.target)) setSearchOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  useEffect(() => {
    if (searchOpen) searchRef.current?.querySelector('input[type="search"]')?.focus()
  }, [searchOpen])

  function onLogout() {
    if (isGuest && !window.confirm(t('Signing out of a guest session cannot be undone: there is no password to come back with, and what you made stays behind. Create an account first?'))) return
    logout()
    navigate('/login')
  }

  function closeNavigation() {
    setAccountOpen(false)
    setMobileOpen(false)
    setSearchOpen(false)
  }

  return (
    <>
      <header className="dashboard-header dashboard-compact">
        <div data-testid="explore-header-inner" className="dashboard-header-inner">
          <Link to="/" aria-label={t('Sitebuilder home')} className="dashboard-brand" onClick={closeNavigation}>
            <BrandLogoMark size={29} />
            <span className="dashboard-brand-name">SiteBuilder</span>
          </Link>

          <nav aria-label={t('Navigation')} className="dashboard-primary-nav">
            {NAV_ITEMS.map(({ id, label, to, icon: NavIcon }) => (
              <Link
                key={id}
                to={to}
                onClick={closeNavigation}
                aria-current={current === id ? 'page' : undefined}
                className={`dashboard-nav-link ${current === id ? 'dashboard-nav-link-active' : ''}`}
              >
                <NavIcon size={16} {...(id === 'favorites' ? { filled: current === id } : {})} />
                {t(label)}
              </Link>
            ))}
          </nav>

          <div className="dashboard-header-tools">
            {isGuest && (
              <Link
                to="/register"
                className="dashboard-guest-link"
                title={t('You are browsing as a guest: your work lives in this browser only. Create an account to publish it and to reach it from anywhere.')}
              >
                {t('Guest')} · {t('Create my account')}
              </Link>
            )}
            {showSearch && (
              <button
                ref={searchTriggerRef}
                type="button"
                aria-label={t('Search')}
                aria-expanded={searchOpen}
                aria-controls={searchOpen ? searchId : undefined}
                className="studio-icon-btn dashboard-search-trigger"
                onClick={() => { setAccountOpen(false); setMobileOpen(false); setSearchOpen((open) => !open) }}
              >
                <SearchIcon size={19} />
              </button>
            )}
            <div className="dashboard-guide-control"><AppInfo /></div>
            <LanguageSwitcher className="dashboard-header-language" />
            <div ref={accountRef} className="dashboard-account">
              <button
                ref={accountTriggerRef}
                type="button"
                className="dashboard-account-trigger"
                aria-label={t('Account menu')}
                aria-expanded={accountOpen}
                aria-controls={accountOpen ? accountId : undefined}
                onClick={() => { setMobileOpen(false); setSearchOpen(false); setAccountOpen((open) => !open) }}
              >
                <DashboardAvatar user={user} size={30} />
                <span className="dashboard-account-name">{displayName}</span>
                <ChevronDownIcon size={14} className={`dashboard-account-chevron ${accountOpen ? 'rotate-180' : ''}`} />
              </button>
              {accountOpen && (
                <div id={accountId} className="studio-menu dashboard-account-menu">
                  <div className="flex items-center gap-3 px-2 py-2.5">
                    <DashboardAvatar user={user} size={40} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--studio-text)]">{displayName}</p>
                      {!isGuest && <p className="truncate text-xs text-[var(--studio-text-muted)]">@{user?.username}</p>}
                    </div>
                  </div>
                  <div className="my-1 border-t studio-divider" />
                  <Link to="/profile" onClick={closeNavigation} className="studio-menu-item"><UserIcon size={16} /> {t('Profile')}</Link>
                  <Link to="/sites" onClick={closeNavigation} className="studio-menu-item"><FolderIcon size={16} /> {t('My sites')}</Link>
                  {isGuest && <Link to="/register" onClick={closeNavigation} className="studio-menu-item">{t('Create my account')}</Link>}
                  {user?.is_staff && <Link to="/admin" onClick={closeNavigation} className="studio-menu-item"><ShieldIcon size={16} /> {t('Admin')}</Link>}
                  <div className="my-1 border-t studio-divider" />
                  <button type="button" onClick={onLogout} className="studio-menu-item text-[var(--studio-danger)]"><LogOutIcon size={16} /> {t('Log out')}</button>
                </div>
              )}
            </div>
            <button
              ref={mobileTriggerRef}
              type="button"
              aria-label={t('Open menu')}
              aria-expanded={mobileOpen}
              aria-controls={mobileOpen ? menuId : undefined}
              className="studio-icon-btn dashboard-overflow-trigger"
              onClick={() => { setAccountOpen(false); setSearchOpen(false); setMobileOpen((open) => !open) }}
            >
              <MoreHorizontalIcon size={20} />
            </button>
          </div>
        </div>

        {searchOpen && showSearch && (
          <div ref={searchRef} id={searchId} className="dashboard-search-panel">
            <DashboardGlobalSearch onNavigate={() => setSearchOpen(false)} />
            <button type="button" onClick={() => setSearchOpen(false)} aria-label={t('Close search')} className="studio-icon-btn">×</button>
          </div>
        )}

        {mobileOpen && (
          <div ref={mobileMenuRef} id={menuId} className="dashboard-mobile-menu">
            <nav aria-label={t('Mobile navigation')} className="grid gap-1">
              {MOBILE_MENU_ITEMS.map(({ id, label, to, icon: NavIcon }) => (
                <Link
                  key={id}
                  to={to}
                  onClick={closeNavigation}
                  aria-current={current === id ? 'page' : undefined}
                  className={`studio-menu-item ${current === id ? 'dashboard-mobile-link-active' : ''}`}
                >
                  <NavIcon size={16} /> {t(label)}
                </Link>
              ))}
              {user?.is_staff && <Link to="/admin" onClick={closeNavigation} className="studio-menu-item"><ShieldIcon size={16} /> {t('Admin')}</Link>}
              <div className="my-1 border-t studio-divider" />
              <div className="dashboard-mobile-preferences">
                <span>{t('Appearance')} · {t('Language')}</span>
                <LanguageSwitcher />
              </div>
              <div className="dashboard-mobile-guide"><AppInfo /></div>
              <button type="button" onClick={onLogout} className="studio-menu-item text-[var(--studio-danger)]"><LogOutIcon size={16} /> {t('Log out')}</button>
            </nav>
          </div>
        )}
      </header>
      <nav aria-label={t('Quick navigation')} className="dashboard-bottom-nav">
        {NAV_ITEMS.map(({ id, label, to, icon: NavIcon }) => (
          <Link key={id} to={to} onClick={closeNavigation} aria-current={current === id ? 'page' : undefined}>
            {id === 'profile' ? (
              <DashboardAvatar user={user} size={22} />
            ) : (
              <NavIcon size={20} {...(id === 'favorites' ? { filled: current === id } : {})} />
            )}
            <span>{t(label)}</span>
          </Link>
        ))}
      </nav>
    </>
  )
}

function DesktopHeader({ current = '', showSearch = true }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const isGuest = useIsGuest()
  const logout = useAuthStore((state) => state.logout)
  const [accountOpen, setAccountOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed)
  const [pinnedProjects, setPinnedProjects] = useState(readPinnedSummaries)
  const accountRef = useRef(null)
  const accountTriggerRef = useRef(null)
  const accountId = useId()
  const displayName = accountName(user, t, t('Account'))
  const currentTitle = PAGE_LABELS[current] ? t(PAGE_LABELS[current]) : 'SiteBuilder'

  useEscapeToClose(accountOpen, () => setAccountOpen(false))

  useEffect(() => {
    const closeOutside = (event) => {
      if (!accountRef.current?.contains(event.target)) setAccountOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  useEffect(() => subscribePinnedProjects(() => setPinnedProjects(readPinnedSummaries())), [])

  function toggleSidebar() {
    setCollapsed((previous) => {
      const next = !previous
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // Ignore blocked storage.
      }
      return next
    })
  }

  function onLogout() {
    if (isGuest && !window.confirm(t('Signing out of a guest session cannot be undone: there is no password to come back with, and what you made stays behind. Create an account first?'))) {
      return
    }
    logout()
    navigate('/login')
  }

  return (
    <>
      <aside className="studio-sidebar" data-collapsed={collapsed || undefined}>
        <div className="studio-side-brand">
          <Link
            to="/"
            aria-label={t('Sitebuilder home')}
            title="SiteBuilder"
            className="studio-side-logo"
          >
            <BrandLogoMark size={30} />
            <span className="studio-brand-word">SiteBuilder</span>
          </Link>
        </div>

        <nav aria-label={t('Navigation')} className="studio-side-nav">
          <p className="studio-side-overline">{t('Workspace')}</p>
          <div className="studio-side-group">
            {WORKSPACE_NAV.map(({ id, label, to, icon: NavIcon }) => (
              <Link
                key={id}
                to={to}
                title={collapsed ? t(label) : undefined}
                aria-current={current === id ? 'page' : undefined}
                className={`studio-side-link ${current === id ? 'studio-side-link-active' : ''}`}
              >
                <NavIcon size={17} {...(id === 'favorites' ? { filled: current === id } : {})} />
                <span className="studio-side-label">{t(label)}</span>
              </Link>
            ))}
          </div>

          <p className="studio-side-overline">{t('Community')}</p>
          <div className="studio-side-group">
            {COMMUNITY_NAV.map(({ id, label, to, icon: NavIcon }) => (
              <Link
                key={id}
                to={to}
                title={collapsed ? t(label) : undefined}
                aria-current={current === id ? 'page' : undefined}
                className={`studio-side-link ${current === id ? 'studio-side-link-active' : ''}`}
              >
                <NavIcon size={17} />
                <span className="studio-side-label">{t(label)}</span>
              </Link>
            ))}
            {user?.is_staff && (
              <Link
                to="/admin"
                title={collapsed ? t('Admin') : undefined}
                aria-current={current === 'admin' ? 'page' : undefined}
                className={`studio-side-link ${current === 'admin' ? 'studio-side-link-active' : ''}`}
              >
                <ShieldIcon size={17} />
                <span className="studio-side-label">{t('Admin')}</span>
              </Link>
            )}
          </div>

          {!collapsed && pinnedProjects.length > 0 && (
            <div className="studio-side-pins">
              <p className="studio-side-overline">{t('Pinned projects')}</p>
              <div className="studio-side-group">
                {pinnedProjects.map((site) => (
                  <Link
                    key={site.id}
                    to={`/editor/${site.id}`}
                    className="studio-side-pin-link"
                    title={site.title}
                  >
                    <span className="studio-side-pin-badge" aria-hidden="true">
                      {(site.title || '?').trim().charAt(0).toLocaleUpperCase()}
                    </span>
                    <span className="studio-side-pin-title">{site.title}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </nav>

        <div className="studio-side-footer">
          <AppInfo className="studio-side-guide" />
        </div>
      </aside>

      <header className="dashboard-header studio-desktop-bar">
        <div data-testid="explore-header-inner" className="dashboard-header-inner studio-bar-inner">
          <div className="studio-bar-left">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
              aria-expanded={!collapsed}
              title={collapsed ? t('Expand sidebar') : t('Collapse sidebar')}
              className="studio-icon-btn studio-rail-toggle"
            >
              <PanelLeftIcon size={17} />
            </button>
            <span className="studio-bar-location">{currentTitle}</span>
          </div>

          <div className="studio-bar-right">
            {showSearch && (
              <div className="studio-bar-search">
                <DashboardGlobalSearch compactBar />
              </div>
            )}

            {isGuest && (
              <Link
                to="/register"
                className="studio-status-warning studio-guest-pill"
                title={t('You are browsing as a guest: your work lives in this browser only. Create an account to publish it and to reach it from anywhere.')}
              >
                {t('Guest')} · {t('Create my account')}
              </Link>
            )}

            <LanguageSwitcher className="studio-bar-utility" />

            <div ref={accountRef} className="studio-account-root">
              <button
                ref={accountTriggerRef}
                type="button"
                className="dashboard-account-trigger studio-profile-btn"
                aria-label={t('Account menu')}
                aria-expanded={accountOpen}
                aria-controls={accountOpen ? accountId : undefined}
                onClick={() => setAccountOpen((open) => !open)}
              >
                <DashboardAvatar user={user} size={28} />
                <span className="studio-profile-name">{displayName}</span>
                <ChevronDownIcon size={13} className={`transition-transform ${accountOpen ? 'rotate-180' : ''}`} />
              </button>

              {accountOpen && (
                <div id={accountId} className="studio-menu studio-account-menu">
                  <div className="flex items-center gap-3 px-2 py-2.5">
                    <DashboardAvatar user={user} size={38} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--studio-text)]">{displayName}</p>
                      {!isGuest && <p className="truncate text-xs text-[var(--studio-text-muted)]">@{user?.username}</p>}
                    </div>
                  </div>
                  <div className="my-1 border-t studio-divider" />
                  <Link to="/profile" onClick={() => setAccountOpen(false)} className="studio-menu-item">
                    <UserIcon size={16} /> {t('Profile')}
                  </Link>
                  <Link to="/sites" onClick={() => setAccountOpen(false)} className="studio-menu-item">
                    <FolderIcon size={16} /> {t('My sites')}
                  </Link>
                  {isGuest && (
                    <Link to="/register" onClick={() => setAccountOpen(false)} className="studio-menu-item">
                      {t('Create my account')}
                    </Link>
                  )}
                  {user?.is_staff && (
                    <Link to="/admin" onClick={() => setAccountOpen(false)} className="studio-menu-item">
                      <ShieldIcon size={16} /> {t('Admin')}
                    </Link>
                  )}
                  <div className="my-1 border-t studio-divider" />
                  <button type="button" onClick={onLogout} className="studio-menu-item text-[var(--studio-danger)]">
                    <LogOutIcon size={16} /> {t('Log out')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
    </>
  )
}
