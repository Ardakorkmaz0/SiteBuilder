// My sites from 921px up: the filters are a row of tabs with their counts.
// Phones and tablets are covered in SitesPage.test.jsx.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listSites } from '../api/sites.js'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import { useAuthStore } from '../store/authStore.js'
import { setDesktopViewport } from '../test/desktopViewport.js'
import SitesPage from './SitesPage.jsx'

vi.mock('../api/sites.js', () => ({
  listSites: vi.fn(),
  deleteSite: vi.fn(),
  cloneSite: vi.fn(),
  getSite: vi.fn(),
}))
vi.mock('../components/dashboard/DashboardHeader.jsx', () => ({ default: () => <header>Dashboard</header> }))
vi.mock('../components/dashboard/SitePreview.jsx', () => ({ default: () => <div /> }))
vi.mock('../components/dashboard/CreateSiteWizard.jsx', () => ({
  default: ({ open }) => (open ? <div role="dialog" aria-label="Create a site" /> : null),
}))

const bakery = { id: 1, title: 'Bakery', slug: 'bakery', published: true, view_count: 40, favorite_count: 2, updated_at: '2026-10-20T09:00:00Z' }
const atelier = { id: 2, title: 'Atelier', slug: 'atelier', published: false, view_count: 5, favorite_count: 0, updated_at: '2026-10-20T11:00:00Z' }

function renderPage() {
  return render(<LanguageProvider><MemoryRouter><SitesPage /></MemoryRouter></LanguageProvider>)
}

let restoreViewport
beforeEach(() => {
  restoreViewport = setDesktopViewport()
  localStorage.clear()
  localStorage.setItem('pwb_language', 'en')
  useAuthStore.setState({ user: { id: 100, username: 'ada' }, token: 'test-session' })
  globalThis.IntersectionObserver ??= class { observe() {} disconnect() {} }
  globalThis.ResizeObserver ??= class { observe() {} disconnect() {} }
  vi.mocked(listSites).mockReset().mockResolvedValue([bakery, atelier])
})

afterEach(() => {
  restoreViewport()
  vi.restoreAllMocks()
})

describe('My sites on a desktop', () => {
  it('counts each status on its tab and shows only the chosen one', async () => {
    renderPage()
    const filters = await screen.findByRole('group', { name: 'Filter projects' })
    expect(within(filters).getByRole('button', { name: 'Drafts 1' })).toBeInTheDocument()
    expect(within(filters).getByRole('button', { name: 'All 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(filters).getByRole('button', { name: 'Published 1' })).toBeInTheDocument()

    fireEvent.click(within(filters).getByRole('button', { name: 'Drafts 1' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Atelier'])
  })
})
