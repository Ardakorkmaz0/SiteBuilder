// Explore from 921px up: the spotlight steps through the first sites of the
// feed, and the categories are tabs.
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
// The spotlight looks for a photo in the site's page.
vi.mock('../utils/sitePreviewDocument.js', () => ({ loadPreview: vi.fn(() => Promise.resolve('')) }))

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
  vi.mocked(listExplore).mockReset().mockResolvedValue({ results: [site, { ...site, id: 8, slug: 'second-site', title: 'Second site' }], next: null })
})

describe('ExplorePage spotlight on a desktop', () => {
  it('steps through the first community sites, over the category tabs', async () => {
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    const spotlight = await screen.findByRole('region', { name: 'Explore site' })
    expect(spotlight).toHaveTextContent('Community spotlight')
    expect(spotlight).toHaveTextContent('Ada')
    expect(within(spotlight).getByRole('link', { name: 'View featured site: Explore site' })).toHaveAttribute('href', '/site/explore-site')
    fireEvent.click(within(spotlight).getByRole('button', { name: 'Next site' }))
    const second = screen.getByRole('region', { name: 'Second site' })
    expect(within(second).getByRole('link', { name: 'View featured site: Second site' })).toHaveAttribute('href', '/site/second-site')
    fireEvent.click(within(second).getByRole('button', { name: 'Next site' }))
    expect(screen.getByRole('region', { name: 'Explore site' })).toBeInTheDocument()

    const categories = screen.getByRole('group', { name: 'Site categories' })
    expect(within(categories).getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(categories).getByRole('button', { name: 'Portfolio', exact: true }))
    expect(within(categories).getByRole('button', { name: 'Portfolio', exact: true })).toHaveAttribute('aria-pressed', 'true')
  })
})
