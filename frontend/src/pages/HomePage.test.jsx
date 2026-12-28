import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listSites } from '../api/sites.js'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import HomePage from './HomePage.jsx'
import { useAuthStore } from '../store/authStore.js'
import { setDesktopViewport } from '../test/desktopViewport.js'

vi.mock('../api/sites.js', () => ({ listSites: vi.fn(), cloneSite: vi.fn(), deleteSite: vi.fn() }))
vi.mock('../components/dashboard/DashboardHeader.jsx', () => ({ default: () => <header>Dashboard</header> }))
vi.mock('../components/dashboard/CreateSiteWizard.jsx', () => ({ default: () => null }))
vi.mock('../components/dashboard/SitePreview.jsx', () => ({ default: () => <div /> }))

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('pwb_language', 'en')
  useAuthStore.setState({ user: { id: 100, username: 'ada' }, token: 'test-session' })
  vi.mocked(listSites).mockReset().mockResolvedValue([
    { id: 11, title: 'Studio Alpha', slug: 'studio-alpha', published: true, view_count: 24, favorite_count: 5, updated_at: '2026-10-02T10:00:00Z' },
    { id: 12, title: 'Draft Beta', slug: 'draft-beta', published: false, view_count: 0, favorite_count: 0, updated_at: '2026-10-01T10:00:00Z' },
  ])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('HomePage Studio recent projects', () => {
  it('switches the desktop live inspector when another project is selected and toggles preview width', async () => {
    const restore = setDesktopViewport()
    try {
      render(<LanguageProvider><MemoryRouter><HomePage /></MemoryRouter></LanguageProvider>)
      expect(await screen.findByRole('heading', { name: 'Studio Alpha' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Draft Beta/ }))
      expect(screen.getByRole('heading', { name: 'Draft Beta' })).toBeInTheDocument()
      const mobileBtn = screen.getByRole('button', { name: 'Mobile preview' })
      expect(mobileBtn).toHaveAttribute('aria-pressed', 'false')
      fireEvent.click(mobileBtn)
      expect(mobileBtn).toHaveAttribute('aria-pressed', 'true')
    } finally {
      restore()
    }
  })

  it('lists the projects on mobile and filters cleanly by status', async () => {
    render(<LanguageProvider><MemoryRouter><HomePage /></MemoryRouter></LanguageProvider>)
    expect(await screen.findByRole('article', { name: 'Studio Alpha' })).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Draft Beta' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by status' }), { target: { value: 'draft' } })
    expect(screen.queryByText('Studio Alpha')).not.toBeInTheDocument()
    expect(screen.getByText('Draft Beta')).toBeInTheDocument()
  })

  it('stops a guest at the three-site limit before opening the wizard', async () => {
    useAuthStore.setState({ user: { id: 300, username: 'guest-x7k2m4pq', is_guest: true }, token: 'guest-session' })
    vi.mocked(listSites).mockResolvedValue([1, 2, 3].map((id) => ({ id, title: `Site ${id}`, slug: `site-${id}`, updated_at: '2026-10-01T10:00:00Z' })))
    render(<LanguageProvider><MemoryRouter><HomePage /></MemoryRouter></LanguageProvider>)
    await screen.findByText('Site 1')
    fireEvent.click(screen.getByRole('button', { name: 'New site' }))
    expect(await screen.findByRole('dialog', { name: 'An account is needed' })).toBeInTheDocument()
  })
})
