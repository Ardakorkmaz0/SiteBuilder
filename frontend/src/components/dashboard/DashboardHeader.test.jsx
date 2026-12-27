import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import LanguageProvider from '../../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../../ui/UiThemeProvider.jsx'
import { useAuthStore } from '../../store/authStore.js'
import { useMediaQuery } from '../../utils/useMediaQuery.js'
import DashboardHeader from './DashboardHeader.jsx'

vi.mock('./DashboardGlobalSearch.jsx', () => ({ default: () => <input type="search" aria-label="Search sites and creators" /> }))
vi.mock('./AppInfo.jsx', () => ({ default: () => null }))
// The header asks whether this is a desktop (utils/useCompactDashboard.js):
// false is the compact face (phones and tablets), true the desktop one.
vi.mock('../../utils/useMediaQuery.js', () => ({ useMediaQuery: vi.fn(() => false) }))

beforeEach(() => {
  localStorage.setItem('pwb_language', 'en')
  vi.mocked(useMediaQuery).mockReturnValue(false)
  useAuthStore.setState({ user: { id: 700, username: 'tester' }, token: 'test-session' })
})

function renderHeader(current, props = {}) {
  return render(<UiThemeProvider><LanguageProvider><MemoryRouter>
    <DashboardHeader current={current} {...props} />
    <input aria-label="Outside the header" />
  </MemoryRouter></LanguageProvider></UiThemeProvider>)
}

describe('DashboardHeader Escape focus', () => {
  it('returns focus to the account trigger when Escape closes its focused menu', async () => {
    const user = userEvent.setup()
    renderHeader()
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    await user.click(trigger)
    await user.tab()
    // The menu's first entry, not the Profile tab in the navigation.
    const entry = document.activeElement
    expect(entry).toHaveAccessibleName('Profile')
    expect(entry.closest('nav')).toBeNull()
    await user.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(entry).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('returns focus to the mobile trigger when Escape closes a focused navigation link', async () => {
    const user = userEvent.setup()
    renderHeader()
    const trigger = screen.getByRole('button', { name: 'Open menu' })
    await user.click(trigger)
    const menu = screen.getByRole('navigation', { name: 'Mobile navigation' })
    within(menu).getByRole('link', { name: 'Favorites' }).focus()
    await user.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('does not steal focus from outside the header when Escape dismisses an open menu', async () => {
    const user = userEvent.setup()
    renderHeader()
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    await user.click(trigger)
    const outside = screen.getByRole('textbox', { name: 'Outside the header' })
    outside.focus()
    await user.keyboard('{Escape}')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(outside).toHaveFocus()
  })
})

// The sites used to share a page with the profile (/profile#projects). Each is
// its own tab now, and the tab of the page you are on says so.
describe('DashboardHeader tabs', () => {
  it('sends My sites and Profile to their own pages', () => {
    renderHeader('profile')
    const nav = screen.getByRole('navigation', { name: 'Navigation' })
    expect(within(nav).getByRole('link', { name: 'My sites' })).toHaveAttribute('href', '/sites')
    const profile = within(nav).getByRole('link', { name: 'Profile' })
    expect(profile).toHaveAttribute('href', '/profile')
    expect(profile).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'My sites' })).not.toHaveAttribute('aria-current')
  })

  it('lists each page once in the phone menu', async () => {
    const user = userEvent.setup()
    renderHeader('projects')
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const menu = screen.getByRole('navigation', { name: 'Mobile navigation' })
    expect(within(menu).getAllByRole('link', { name: 'Profile' })).toHaveLength(1)
    expect(within(menu).getByRole('link', { name: 'My sites' })).toHaveAttribute('aria-current', 'page')
  })

  it('lists all primary destinations in the phone bottom navigation', () => {
    renderHeader('projects')
    const nav = screen.getByRole('navigation', { name: 'Quick navigation' })
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/', '/sites', '/explore', '/favorites', '/profile',
    ])
    expect(within(nav).getByRole('link', { name: 'My sites' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current')
  })

  it('does not mount the phone bottom navigation on a desktop', () => {
    vi.mocked(useMediaQuery).mockReturnValue(true)
    renderHeader('explore')
    expect(screen.queryByRole('navigation', { name: 'Quick navigation' })).not.toBeInTheDocument()
  })
})

// From 1024px up the original header stays: the search field in view, the
// page tabs, no bottom bar.
describe('the desktop header', () => {
  beforeEach(() => { vi.mocked(useMediaQuery).mockReturnValue(true) })

  it('keeps the search field in view and the tabs on their own pages', () => {
    renderHeader('explore')
    expect(screen.getByRole('searchbox', { name: 'Search sites and creators' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Search', exact: true })).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Navigation' })
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(nav).getByRole('link', { name: 'My sites' })).toHaveAttribute('href', '/sites')
    expect(within(nav).getByRole('link', { name: 'Explore' })).toHaveAttribute('href', '/explore')
    expect(within(nav).getByRole('link', { name: 'Explore' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Blocks' })).toHaveAttribute('href', '/community')
  })

  it('closes the account menu on Esc and gives the keyboard back to its button', async () => {
    const user = userEvent.setup()
    renderHeader()
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    await user.click(trigger)
    await user.tab()
    const entry = document.activeElement
    expect(entry).toHaveAccessibleName('Profile')
    await user.keyboard('{Escape}')
    expect(entry).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })

  it('collapses and expands the Studio left sidebar while keeping the logo link accessible', async () => {
    const user = userEvent.setup()
    renderHeader('explore')
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    const expand = screen.getByRole('button', { name: 'Expand sidebar' })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('link', { name: 'Sitebuilder home' })).toHaveAttribute('href', '/')
    await user.click(expand)
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true')
  })
})

describe('DashboardHeader collapsed search', () => {
  it('opens from its icon, focuses the field and returns focus on Escape', async () => {
    const user = userEvent.setup()
    renderHeader()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: 'Search', exact: true })
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('searchbox', { name: 'Search sites and creators' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('preserves outside focus when an open search is dismissed', async () => {
    const user = userEvent.setup()
    renderHeader()
    await user.click(screen.getByRole('button', { name: 'Search', exact: true }))
    const outside = screen.getByRole('textbox', { name: 'Outside the header' })
    outside.focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(outside).toHaveFocus()
  })

  it('closes when the person clicks elsewhere on the page', async () => {
    const user = userEvent.setup()
    renderHeader()
    await user.click(screen.getByRole('button', { name: 'Search', exact: true }))
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    await user.click(screen.getByRole('textbox', { name: 'Outside the header' }))
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('omits the header search when the page has its own search', () => {
    renderHeader('', { showSearch: false })
    expect(screen.queryByRole('button', { name: 'Search', exact: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })
})
