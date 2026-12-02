// Opening the editor by its address. Its site used to be asked for by the editor,
// once the editor's own code had arrived, and the part that draws HTML pages once
// the site had: each wait began when the one before it ended.
import { test, expect, api, createHtmlSite } from './support.js'

const isSite = (id) => (request) => request.method() === 'GET' && new URL(request.url()).pathname === `/api/sites/${id}/`

test('the site is asked for while the editor\'s code is still on its way', async ({ page, request }) => {
  const created = await api(request, 'POST', '/sites/', { title: 'Opened by its address' })
  expect(created.status).toBe(201)
  const { id } = created.data
  try {
    let letGo
    const held = new Promise((resolve) => { letGo = resolve })
    let codeRequests = 0
    await page.route((url) => url.pathname === '/src/pages/EditorPage.jsx', async (route) => {
      codeRequests += 1
      await held
      await route.continue()
    })
    const asked = page.waitForRequest(isSite(id))
    await page.goto(`/editor/${id}`, { waitUntil: 'commit' })
    // Nothing lets the code go but this request: waiting for the code, it would never come.
    await asked
    expect(codeRequests).toBe(1)
    await expect(page.getByRole('textbox', { name: 'Site title' })).toHaveCount(0)
    letGo()
    await expect(page.getByRole('textbox', { name: 'Site title' })).toHaveValue('Opened by its address')
  } finally {
    await api(request, 'DELETE', `/sites/${id}/`)
  }
})

test('an HTML page is there with the editor, without a waiting panel in its place', async ({ page, request }) => {
  const id = await createHtmlSite(request, 'An HTML page', [{ html: '<!doctype html><html><body><h1>Drawn at once</h1></body></html>' }])
  try {
    await page.addInitScript(() => {
      window.__said = []
      new MutationObserver(() => {
        const words = document.body?.textContent || ''
        for (const line of ['Loading…', 'Loading panel…']) if (words.includes(line) && !window.__said.includes(line)) window.__said.push(line)
      }).observe(document, { childList: true, subtree: true, characterData: true })
    })
    await page.goto(`/editor/${id}`)
    await expect(page.frameLocator('iframe[title="site"]').getByRole('heading', { name: 'Drawn at once' })).toBeVisible()
    // It saw the app's own wait, so it would have seen the panel's.
    expect(await page.evaluate(() => window.__said)).toEqual(['Loading…'])
  } finally {
    await api(request, 'DELETE', `/sites/${id}/`)
  }
})
