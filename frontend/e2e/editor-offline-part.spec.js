// A part of the editor that loads on demand, asked for with no connection. It used to
// take the editor off the screen, with a reload as the only way on: the work not saved
// yet went with it. Whether the browser asks for the part again is the browser's to say.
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
    await page.route(isPart, async (route) => {
      refused += 1
      await route.abort('internetdisconnected')
    })
    await page.getByTitle('More actions').click()
    await page.getByRole('button', { name: 'Notes', exact: true }).click()
    const missing = page.getByRole('alert').filter({ hasText: 'This part of the editor could not be loaded' })
    await expect(missing).toBeVisible()
    await expect(title).toHaveValue('Not saved yet')

    // Asked for twice before it was given up (importWithRetry).
    expect(refused).toBe(2)
    await page.unroute(isPart)
    await missing.getByRole('button', { name: 'Try again' }).click({ timeout: 10_000 })
    await expect(page.getByRole('button', { name: 'Close notes' })).toBeVisible()
    await expect(missing).toHaveCount(0)
    await expect(title).toHaveValue('Not saved yet')
  } finally {
    await api(request, 'DELETE', `/sites/${id}/`)
  }
})
