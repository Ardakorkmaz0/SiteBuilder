import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LanguageProvider from '../../i18n/LanguageProvider.jsx'
import ExploreCard from './ExploreCard.jsx'

const previewSpy = vi.fn()

vi.mock('./SitePreview.jsx', () => ({
  default: (props) => {
    previewSpy(props)
    return <div data-testid="site-preview" />
  },
}))

const site = {
  id: 7,
  slug: 'modern-portfolio',
  title: 'Modern Portfolio',
  category: 'portfolio',
  tags: ['Design'],
  owner_id: 42,
  owner_display_name: 'Ada Studio',
  owner_avatar_url: '',
  view_count: 128,
  favorite_count: 9,
  is_favorited: false,
}

function renderCard(props = {}, overrides = {}) {
  return render(
    <LanguageProvider>
      <MemoryRouter>
        <ExploreCard site={{ ...site, ...overrides }} {...props} />
      </MemoryRouter>
    </LanguageProvider>,
  )
}

function openPreview() {
  fireEvent.click(screen.getByRole('button', { name: 'Preview site: Modern Portfolio' }))
  return screen.getByRole('dialog', { name: 'Modern Portfolio' })
}

describe('ExploreCard', () => {
  beforeEach(() => {
    previewSpy.mockClear()
    localStorage.setItem('pwb_language', 'en')
  })

  it('opens the site and its creator, and favorites it from the card', () => {
    const onToggleFav = vi.fn()
    renderCard({ onToggleFav })

    expect(previewSpy).toHaveBeenCalledWith(expect.objectContaining({ site, source: 'public', fill: true }))
    expect(screen.getByRole('link', { name: 'Modern Portfolio' })).toHaveAttribute('href', '/site/modern-portfolio')
    expect(screen.getByRole('link', { name: 'Ada Studio' })).toHaveAttribute('href', '/u/42')
    expect(screen.getByText('128')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Favorite' }))
    expect(onToggleFav).toHaveBeenCalledWith(site)
  })

  it('offers the copy in the large preview, with what the site is', () => {
    const onRemix = vi.fn()
    renderCard({ onToggleFav: vi.fn(), onRemix })
    const dialog = openPreview()
    expect(within(dialog).getByText('Portfolio · Design')).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'View site' })).toHaveAttribute('href', '/site/modern-portfolio')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Use as template' }))
    expect(onRemix).toHaveBeenCalledWith(site)
  })

  it('leaves the copy out where none is offered', () => {
    renderCard()
    expect(within(openPreview()).queryByRole('button', { name: 'Use as template' })).toBeNull()
  })

  it('disables the favorite action during a pending save and exposes its current state', () => {
    const onToggleFav = vi.fn()
    renderCard({ onToggleFav, favoriting: true })
    const button = screen.getByRole('button', { name: 'Favorite' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(button)
    expect(onToggleFav).not.toHaveBeenCalled()
  })

  it('disables remix while the copy is being created', () => {
    renderCard({ onRemix: vi.fn(), remixing: true })
    expect(within(openPreview()).getByRole('button', { name: /Creating copy/ })).toBeDisabled()
  })
})

// Every card on Explore has the same heart: moving from control to control, a
// screen reader never said which site.
describe('an explore card control', () => {
  it('says which site it acts on', () => {
    localStorage.setItem('pwb_language', 'en')
    renderCard({ onToggleFav: vi.fn() })
    expect(screen.getByRole('button', { name: 'Favorite' })).toHaveAccessibleDescription('Modern Portfolio')
  })

  it('says which site the admin pin acts on', () => {
    localStorage.setItem('pwb_language', 'en')
    renderCard({ onTogglePin: vi.fn() })
    expect(screen.getByRole('button', { name: 'Pin to the home page' })).toHaveAccessibleDescription('Modern Portfolio')
  })
})

