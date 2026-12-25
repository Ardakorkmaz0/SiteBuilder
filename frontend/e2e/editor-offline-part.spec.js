// A part of the editor that loads on demand, asked for with no connection. It used to
// take the editor off the screen, with a reload as the only way on: the work not saved
// yet went with it.
// Only the part's own requests fail here: with the whole connection gone and back, the
// development server's client reloads the page by itself.
import { test, expect, api } from './support.js'

test('a panel that cannot be loaded leaves the editor and its unsaved work, and opens once there is a connection', async ({ page, request }) => {
  const created = await api(request, 'POST', '/sites/', { title: 'Before' })
  expect(created.status).toBe(201)
  const { id } = created.data
  try {
    await page.addInitScript((site) => {
      localStorage.setItem(`pwb_autosave_on_${site}`, '0')
      localStorage.setItem('pwb_editor_tour_v1', '1')
      // The wizard an empty site opens by itself would lie over the menu.
      localStorage.setItem(`pwb_wizard_auto_${site}`, '1')
    }, id)
    await page.goto(`/editor/${id}`)
    const title = page.getByRole('textbox', { name: 'Site title' })
    await expect(title).toHaveValue('Before')
    await title.fill('Not saved yet')

    const isPart = (url) => url.pathname === '/src/components/editor/NotesPanel.jsx'
    let refused = 0
    let connected = false
    await page.route(isPart, async (route) => {
      // Some browsers remember that an address failed for as long as the page is open,
      // and never ask for it again. So the first address goes on failing here, in all.
      if (connected && new URL(route.request().url()).searchParams.has('again')) return route.continue()
      refused += 1
      return route.abort('internetdisconnected')
    })
    await page.getByTitle('More actions').click()
    await page.getByRole('button', { name: 'Notes', exact: true }).click()
    const missing = page.getByRole('alert').filter({ hasText: 'This part of the editor could not be loaded' })
    await expect(missing).toBeVisible()
    await expect(title).toHaveValue('Not saved yet')

    // Asked for by its own address and by another before it was given up: twice, or
    // three times where the browser asks for its own address again (importWithRetry).
    expect([2, 3]).toContain(refused)
    connected = true
    await missing.getByRole('button', { name: 'Try again' }).click({ timeout: 10_000 })
    await expect(page.getByRole('button', { name: 'Close notes' })).toBeVisible()
    await expect(missing).toHaveCount(0)
    await expect(title).toHaveValue('Not saved yet')
  } finally {
    await api(request, 'DELETE', `/sites/${id}/`)
  }
})

// Many parts of the editor import its own code by its first address, which such a
// browser goes on refusing: under another address it would open with most of its
// panels missing for good. There is no work to lose yet, so a reload is offered.
test('an editor that cannot be loaded is not opened by another address', async ({ page, request }) => {
  const created = await api(request, 'POST', '/sites/', { title: 'Before' })
  expect(created.status).toBe(201)
  const { id } = created.data
  try {
    const asked = []
    await page.route((url) => url.pathname === '/src/pages/EditorPage.jsx', async (route) => {
      const { searchParams } = new URL(route.request().url())
      asked.push(searchParams.has('again') ? 'another' : 'its own')
      return searchParams.has('again') ? route.continue() : route.abort('internetdisconnected')
    })
    await page.goto(`/editor/${id}`)
    await expect(page.getByRole('button', { name: 'Reload the page' })).toBeVisible()
    expect(new Set(asked)).toEqual(new Set(['its own']))
    await page.unrouteAll()
    await page.getByRole('button', { name: 'Reload the page' }).click()
    await expect(page.getByRole('textbox', { name: 'Site title' })).toHaveValue('Before')
  } finally {
    await api(request, 'DELETE', `/sites/${id}/`)
  }
})
