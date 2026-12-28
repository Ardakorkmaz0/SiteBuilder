// Favorites from 921px up: the categories are tabs beside the search.
// Phones and tablets are covered in FavoritesPage.test.jsx.
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listFavorites } from '../api/explore.js'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import FavoritesPage from './FavoritesPage.jsx'
import { setDesktopViewport } from '../test/desktopViewport.js'

vi.mock('../api/explore.js', () => ({ listFavorites: vi.fn(), addFavorite: vi.fn(), removeFavorite: vi.fn() }))
vi.mock('../components/dashboard/DashboardHeader.jsx', () => ({ default: () => <header>Dashboard</header> }))
vi.mock('../components/dashboard/SitePreview.jsx', () => ({ default: () => <div /> }))

const site = {
  id: 7, slug: 'favorite-site', title: 'Favorite site', owner_display_name: 'Ada',
  view_count: 12, favorite_count: 4, is_favorited: true,
}

function renderFavorites() {
  return render(<LanguageProvider><MemoryRouter><FavoritesPage /></MemoryRouter></LanguageProvider>)
}

let restoreViewport
afterEach(() => restoreViewport())

beforeEach(() => {
  restoreViewport = setDesktopViewport()
  localStorage.setItem('pwb_language', 'en')
  vi.mocked(listFavorites).mockReset().mockResolvedValue([site])
})

describe('FavoritesPage filters on a desktop', () => {
  it('filters by category tab and by search, and sorts', async () => {
    vi.mocked(listFavorites).mockResolvedValue([
      { ...site, category: 'portfolio' },
      { ...site, id: 8, slug: 'busy-shop', title: 'Busy shop', category: 'business', view_count: 90 },
    ])
    renderFavorites()
    const titles = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    await screen.findByRole('link', { name: 'Favorite site' })
    expect(titles()).toEqual(['Favorite site', 'Busy shop'])
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort projects' }), { target: { value: 'views' } })
    expect(titles()).toEqual(['Busy shop', 'Favorite site'])
    fireEvent.click(screen.getByRole('button', { name: 'Portfolio' }))
    expect(titles()).toEqual(['Favorite site'])
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search favorites' }), { target: { value: 'busy' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(titles()).toEqual(['Busy shop', 'Favorite site'])
  })
})
