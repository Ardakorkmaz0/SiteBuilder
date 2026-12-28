// Every field on the profile page has a name a screen reader can read. The
// visible labels used to sit beside their fields without naming them, so the
// form read as a row of unnamed text boxes.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import LanguageProvider from '../i18n/LanguageProvider.jsx'
import UiThemeProvider from '../ui/UiThemeProvider.jsx'
import ProfilePage from './ProfilePage.jsx'
import { useAuthStore } from '../store/authStore.js'
import { updateProfile, uploadAvatar } from '../api/profile.js'
import { setDesktopViewport } from '../test/desktopViewport.js'

vi.mock('../api/profile.js', () => ({
  getProfile: vi.fn(() => Promise.resolve({ display_name: 'Ada', bio: '', headline: '', location: '', website: '', github: '', twitter: '', instagram: '' })),
  updateProfile: vi.fn(),
  uploadAvatar: vi.fn(),
}))
vi.mock('../api/auth.js', () => ({ fetchMe: vi.fn(() => Promise.resolve({ id: 1, username: 'ada' })) }))
vi.mock('../api/sites.js', () => ({
  listSites: vi.fn(() => Promise.resolve([{ id: 7, title: 'Portfolio', slug: 'portfolio', published: false, updated_at: '2026-09-27T10:00:00Z' }])),
  createSite: vi.fn(), deleteSite: vi.fn(), cloneSite: vi.fn(), getSite: vi.fn(() => new Promise(() => {})),
}))

beforeEach(() => {
  localStorage.setItem('pwb_language', 'en')
  useAuthStore.setState({ token: 't', user: { id: 1, username: 'ada' } })
  globalThis.IntersectionObserver = class { observe() {} disconnect() {} }
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }
})

async function openForm() {
  const edit = await screen.findByRole('button', { name: 'Edit profile' })
  // It stays disabled until the profile has loaded; a click before that is lost.
  await waitFor(() => expect(edit).toBeEnabled())
  fireEvent.click(edit)
}

describe('the profile form', () => {
  it('names every field', async () => {
    render(
      <MemoryRouter>
        <UiThemeProvider>
          <LanguageProvider>
            <ProfilePage />
          </LanguageProvider>
        </UiThemeProvider>
      </MemoryRouter>,
    )

    await openForm()
    for (const name of ['Display name', 'Headline', 'Bio', 'Location', 'Website', 'GitHub', 'X (Twitter)', 'Instagram']) {
      expect(screen.getByRole('textbox', { name })).toBeInTheDocument()
    }
  })
})

// The sidebar lists pinned projects from a stored summary. Only Home and My
// sites filled it, so a visit that began on the profile showed no pins.
describe('the pinned projects in the sidebar', () => {
  it('appear when the profile is the first page opened', async () => {
    localStorage.setItem('pwb_pinned_projects', '[7]')
    localStorage.removeItem('pwb_pinned_project_summaries')
    const restore = setDesktopViewport()
    try {
      render(
        <MemoryRouter>
          <UiThemeProvider>
            <LanguageProvider>
              <ProfilePage />
            </LanguageProvider>
          </UiThemeProvider>
        </MemoryRouter>,
      )
      const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' })
      expect(await within(sidebar).findByRole('link', { name: 'Portfolio' })).toBeInTheDocument()
    } finally {
      restore()
    }
  })
})

// The sites moved to their own page. An address kept from when they lived
// here, under #projects, still reaches them.
describe('the old address of the site list', () => {
  it('opens My sites', async () => {
    render(
      <MemoryRouter initialEntries={['/profile#projects']}>
        <UiThemeProvider>
          <LanguageProvider>
            <Routes>
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/sites" element={<h1>Sites page</h1>} />
            </Routes>
          </LanguageProvider>
        </UiThemeProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'Sites page' })).toBeInTheDocument()
  })
})

// A website the server refused was reported at the top of the page, out of
// sight of the Save button, and nothing pointed at the field.
describe('a refused link', () => {
  it('is said under its field, which is marked and focused', async () => {
    updateProfile.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'validation_error', website: ['Enter a web address, like yoursite.com.'], error_codes: { website: ['invalid'] } } },
    })
    render(
      <MemoryRouter>
        <UiThemeProvider>
          <LanguageProvider>
            <ProfilePage />
          </LanguageProvider>
        </UiThemeProvider>
      </MemoryRouter>,
    )
    await openForm()
    const website = screen.getByRole('textbox', { name: 'Website' })
    fireEvent.change(website, { target: { value: 'not an address' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(await screen.findByText('Enter a web address, like yoursite.com.')).toBeInTheDocument()
    expect(website).toHaveAttribute('aria-invalid', 'true')
    expect(website).toHaveAccessibleDescription('Enter a web address, like yoursite.com.')
    expect(website).toHaveFocus()

    fireEvent.change(website, { target: { value: 'ada.dev' } })
    expect(website).not.toHaveAttribute('aria-invalid')
  })
})

describe('a photo the server refuses', () => {
  it('is said beside the photo button, not at the end of the form', async () => {
    uploadAvatar.mockRejectedValueOnce(new Error('That file is not a picture.'))
    render(
      <MemoryRouter>
        <UiThemeProvider>
          <LanguageProvider>
            <ProfilePage />
          </LanguageProvider>
        </UiThemeProvider>
      </MemoryRouter>,
    )
    await openForm()
    const dialog = screen.getByRole('dialog', { name: 'Edit profile' })
    fireEvent.change(dialog.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'x.png', { type: 'image/png' })] } })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('That file is not a picture.')
    // Directly after the button, in the same group.
    expect(within(dialog).getByRole('button', { name: 'Upload photo' }).nextElementSibling).toBe(alert)
  })
})

describe('saving the profile', () => {
  it.each([['a phone', false], ['a desktop', true]])('shows the new name on %s and closes the form', async (_, desktop) => {
    const restore = desktop ? setDesktopViewport() : () => {}
    updateProfile.mockResolvedValueOnce({ display_name: 'Ada Lovelace', headline: 'Engineer' })
    try {
      render(
        <MemoryRouter>
          <UiThemeProvider>
            <LanguageProvider>
              <ProfilePage />
            </LanguageProvider>
          </UiThemeProvider>
        </MemoryRouter>,
      )
      await openForm()
      fireEvent.change(screen.getByRole('textbox', { name: 'Display name' }), { target: { value: 'Ada Lovelace' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
      expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeInTheDocument()
      expect(updateProfile).toHaveBeenLastCalledWith(expect.objectContaining({ display_name: 'Ada Lovelace', website: '' }))
      expect(screen.queryByRole('dialog', { name: 'Edit profile' })).not.toBeInTheDocument()
    } finally {
      restore()
    }
  })
})
