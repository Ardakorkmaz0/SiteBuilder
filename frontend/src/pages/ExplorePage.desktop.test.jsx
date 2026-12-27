// Explore from 1024px up: Studio desktop spotlight and underline category tabs.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listExplore } from '../api/explore.js'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import ExplorePage from './ExplorePage.jsx'
import { useAuthStore } from '../store/authStore.js'
import { setDesktopViewport } from '../test/desktopViewport.js'

vi.mock('../api/explore.js', () => ({ listExplore: vi.fn(), addFavorite: vi.fn(), removeFavorite: vi.fn() }))
vi.mock('../api/sites.js', () => ({ cloneSite: vi.fn() }))
vi.mock('../components/dashboard/DashboardHeader.jsx', () => ({ default: () => <header>Dashboard</header> }))
vi.mock('../components/dashboard/SitePreview.jsx', () => ({ default: () => <div /> }))

const site = {
  id: 7, slug: 'explore-site', title: 'Explore site', owner_display_name: 'Ada',
  view_count: 12, favorite_count: 4, is_favorited: false,
}

let restoreViewport
afterEach(() => restoreViewport())

beforeEach(() => {
  restoreViewport = setDesktopViewport()
  localStorage.setItem('pwb_language', 'en')
  useAuthStore.getState().logout()
  useAuthStore.setState({ user: { id: 100, username: 'ada' }, token: 'test-session' })
  vi.mocked(listExplore).mockReset().mockResolvedValue({ results: [site], next: null })
})

describe('ExplorePage spotlight on a desktop', () => {
  it('shows the first community site with a single named link and category tabs', async () => {
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    const spotlight = await screen.findByRole('region', { name: 'Explore site' })
    expect(spotlight).toHaveTextContent('Community spotlight')
    expect(spotlight).toHaveTextContent('Made by Ada')
    const links = within(spotlight).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAccessibleName('View featured site: Explore site')
    expect(links[0]).toHaveAttribute('href', '/site/explore-site')

    const categories = screen.getByRole('group', { name: 'Site categories' })
    expect(within(categories).getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(categories).getByRole('button', { name: 'Portfolio', exact: true }))
    expect(within(categories).getByRole('button', { name: 'Portfolio', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })
})
