import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addFavorite, listExplore, removeFavorite } from '../api/explore.js'
import { cloneSite } from '../api/sites.js'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import ExplorePage from './ExplorePage.jsx'
import { useAuthStore } from '../store/authStore.js'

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

// The site is in the spotlight and in the grid below it; these are the grid's.
const card = () => screen.findByRole('article', { name: 'Explore site' })
const heart = async (name) => within(await card()).getByRole('button', { name })

beforeEach(() => {
  localStorage.setItem('pwb_language', 'en')
  useAuthStore.getState().logout()
  useAuthStore.setState({ user: { id: 100, username: 'ada' }, token: 'test-session' })
  vi.mocked(listExplore).mockReset().mockResolvedValue({ results: [site], next: null })
  vi.mocked(addFavorite).mockReset()
  vi.mocked(removeFavorite).mockReset()
})

describe('ExplorePage favorite saves', () => {
  it('reloads account-specific favorite state after logging out and switching accounts', async () => {
    useAuthStore.setState({ user: { id: 200, username: 'first' }, token: 'first-session' })
    const first = render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    await heart('Favorite')
    first.unmount()
    const returned = render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    expect(await heart('Favorite')).toHaveAttribute('aria-pressed', 'false')
    expect(listExplore).toHaveBeenCalledTimes(1)
    returned.unmount()
    useAuthStore.getState().logout()
    useAuthStore.setState({ user: { id: 201, username: 'second' }, token: 'second-session' })
    vi.mocked(listExplore).mockResolvedValueOnce({ results: [{ ...site, is_favorited: true }], next: null })

    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    expect(await heart('Unfavorite')).toHaveAttribute('aria-pressed', 'true')
    expect(listExplore).toHaveBeenCalledTimes(2)
  })

  it('keeps confirmed hearts and counts on failure, prevents overlapping saves, and supports retry in both directions', async () => {
    let rejectSave
    vi.mocked(addFavorite).mockImplementationOnce(() => new Promise((_, reject) => { rejectSave = reject }))
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    const button = await heart('Favorite')
    fireEvent.click(button)
    fireEvent.click(button)
    expect(addFavorite).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveTextContent('4')
    await act(async () => rejectSave(new Error('Save unavailable')))

    expect(screen.getByRole('alert')).toHaveTextContent('Save unavailable')
    expect(button).toBeEnabled()
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).toHaveTextContent('4')
    vi.mocked(addFavorite).mockResolvedValueOnce({})
    fireEvent.click(button)
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'))
    expect(button).toHaveTextContent('5')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    // The spotlight shows the same site: its heart agrees.
    expect(within(screen.getByRole('region', { name: 'Explore site' })).getByRole('button', { name: 'Unfavorite' })).toHaveTextContent('5')

    vi.mocked(removeFavorite).mockRejectedValueOnce(new Error('Removal unavailable'))
    fireEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Removal unavailable')
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveTextContent('5')
    vi.mocked(removeFavorite).mockResolvedValueOnce({})
    fireEvent.click(button)
    await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'false'))
    expect(button).toHaveTextContent('4')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(addFavorite).toHaveBeenCalledTimes(2)
    expect(removeFavorite).toHaveBeenCalledTimes(2)
  })
})

describe('ExplorePage feed recovery', () => {
  it('retries the failed feed and settles loading after success', async () => {
    let resolveRetry
    vi.mocked(listExplore)
      .mockRejectedValueOnce(new Error('Feed unavailable'))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRetry = resolve }))
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Feed unavailable')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(listExplore).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Loading…')
    await act(async () => resolveRetry({ results: [site], next: null }))
    expect(screen.getByRole('link', { name: 'Explore site' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText('Nothing here yet')).not.toBeInTheDocument()
  })

  it('does not present a feed failure as an empty community', async () => {
    vi.mocked(listExplore).mockRejectedValueOnce(new Error('Feed unavailable'))
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Feed unavailable')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText('Nothing here yet')).not.toBeInTheDocument()
  })
})

describe('ExplorePage templates and discovery', () => {
  it('tells a guest at the site limit what an account changes, not a line of red text', async () => {
    useAuthStore.setState({ user: { id: 300, username: 'guest-x7k2m4pq', is_guest: true }, token: 'guest-session' })
    vi.mocked(cloneSite).mockReset().mockRejectedValue({
      response: { status: 403, data: { code: 'guest_forbidden', action: 'site_limit', detail: 'Create an account to make more sites — the ones you have are kept.' } },
    })
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)

    fireEvent.click(within(await card()).getByRole('button', { name: 'Preview site: Explore site' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use as template' }))

    expect(await screen.findByRole('dialog', { name: 'An account is needed' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says in the open preview that a copy failed', async () => {
    vi.mocked(cloneSite).mockRejectedValue(new Error('Copy unavailable'))
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    fireEvent.click(within(await card()).getByRole('button', { name: 'Preview site: Explore site' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use as template' }))
    expect(await within(screen.getByRole('dialog', { name: 'Explore site' })).findByRole('alert')).toHaveTextContent('Copy unavailable')
    expect(screen.getByRole('button', { name: 'Use as template' })).toBeEnabled()
  })

  it('keeps the featured site while the category below it changes', async () => {
    vi.mocked(listExplore)
      .mockResolvedValueOnce({ results: [{ ...site, category: 'portfolio' }], next: null })
      .mockResolvedValueOnce({ results: [], next: null })
    render(<LanguageProvider><MemoryRouter><ExplorePage /></MemoryRouter></LanguageProvider>)
    const featured = () => screen.findByRole('link', { name: 'View featured site: Explore site' })
    expect(await featured()).toHaveAttribute('href', '/site/explore-site')
    fireEvent.change(screen.getByRole('combobox', { name: 'Site categories' }), { target: { value: 'portfolio' } })
    await screen.findByText('No published sites in this category.')
    expect(listExplore).toHaveBeenLastCalledWith({ category: 'portfolio', search: '', page: 1 })
    expect(await featured()).toBeInTheDocument()
  })
})
