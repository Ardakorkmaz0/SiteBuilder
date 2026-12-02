// A site with a sharing image shows it on its card, as a shared link does;
// without one, or when the image fails, the card keeps the live thumbnail.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import LanguageProvider from '../../i18n/LanguageProvider.jsx'
import SitePreview from './SitePreview.jsx'
import { getSite } from '../../api/sites.js'

vi.mock('../../api/sites.js', () => ({
  getSite: vi.fn(() => new Promise(() => {})),
  getPublicSite: vi.fn(() => new Promise(() => {})),
}))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.setItem('pwb_language', 'en')
  // Every card is on screen at once in a test.
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback }
    observe() { this.callback([{ isIntersecting: true }]) }
    disconnect() {}
  }
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
})

function renderPreview(site) {
  return render(
    <LanguageProvider>
      <SitePreview site={{ id: 1, slug: 'ada', ...site }} />
    </LanguageProvider>,
  )
}

describe('SitePreview', () => {
  it('shows the sharing image instead of building a live thumbnail', () => {
    const { container } = renderPreview({ share_image: 'https://cdn.example/card.png' })

    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.example/card.png')
    expect(getSite).not.toHaveBeenCalled()
  })

  it('falls back to the live thumbnail when the image does not load', () => {
    const { container } = renderPreview({ share_image: 'https://cdn.example/gone.png' })

    fireEvent.error(container.querySelector('img'))

    expect(container.querySelector('img')).toBeNull()
    expect(getSite).toHaveBeenCalledWith(1)
    expect(screen.getByText('Loading preview…')).toBeInTheDocument()
  })

  it('draws a site whose home page is an HTML document from the page itself', async () => {
    // The server sends that document once, with the page (getSite).
    getSite.mockResolvedValueOnce({
      id: 71, title: 'Olive', schema: { pages: [{ id: 'home', mode: 'html', html: '<h1>Olive oil</h1><script>run()</script>', components: [] }] },
    })
    renderPreview({ id: 71 })
    const picture = (await screen.findByTitle('preview-71')).getAttribute('srcdoc')
    expect(picture).toContain('<h1>Olive oil</h1>')
    expect(picture).not.toContain('run()')
  })

  it('draws an old site from the document kept on the site', async () => {
    getSite.mockResolvedValueOnce({ id: 72, title: 'Old', html: '<h1>Kept on the site</h1>', schema: { pages: [{ id: 'home', components: [] }] } })
    renderPreview({ id: 72 })
    expect((await screen.findByTitle('preview-72')).getAttribute('srcdoc')).toContain('<h1>Kept on the site</h1>')
  })

  it('shows a logo whole instead of blowing up its middle', () => {
    const { container } = renderPreview({ share_image: 'https://cdn.example/logo.png' })
    const img = container.querySelector('img')
    Object.defineProperty(img, 'naturalWidth', { value: 800 })
    Object.defineProperty(img, 'naturalHeight', { value: 800 })

    fireEvent.load(img)

    expect(img).toHaveAttribute('data-fit', 'contain')
    expect(img.className).toContain('object-contain')
  })

  it('lets a sharing card fill the thumbnail', () => {
    const { container } = renderPreview({ share_image: 'https://cdn.example/card.png' })
    const img = container.querySelector('img')
    Object.defineProperty(img, 'naturalWidth', { value: 1200 })
    Object.defineProperty(img, 'naturalHeight', { value: 630 })

    fireEvent.load(img)

    expect(img).toHaveAttribute('data-fit', 'cover')
    expect(img.className).toContain('object-cover')
  })

  it('ignores anything that is not a web address or a site path', () => {
    const { container } = renderPreview({ share_image: 'javascript:alert(1)' })

    expect(container.querySelector('img')).toBeNull()
  })
})
