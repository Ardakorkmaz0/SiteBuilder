// Interface fonts live in the bundle (A3), so neither /login nor the editor's
// initial GET /api/sites/<id>/ waits on fonts.googleapis.com — or calls it for
// Inter / Instrument Sans.
import { test, expect, api } from './support.js'

const FONT_DELAY_MS = 5_000

async function delayGoogleFonts(target) {
  const urls = []
  await target.route('https://fonts.googleapis.com/**', async (route) => {
    urls.push(route.request().url())
    await new Promise((resolve) => setTimeout(resolve, FONT_DELAY_MS))
    await route.fulfill({ status: 200, contentType: 'text/css', body: '/* delayed */' })
  })
  return () => [...urls]
}

test('login heading renders in under 1s and makes zero Google Fonts requests when fonts.googleapis.com is delayed 5s', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  })
  try {
    await context.addInitScript(() => {
      try {
        localStorage.setItem('pwb_language', 'en')
      } catch {
        /* ignore */
      }
    })
    const loginPage = await context.newPage()
    const getDelayedUrls = await delayGoogleFonts(loginPage)

    const startedAt = Date.now()
    const nav = loginPage.goto('/login', { waitUntil: 'commit' })
    await expect(
      loginPage.getByRole('heading', { name: 'Welcome back', exact: true }),
    ).toBeVisible({ timeout: 1_000 })
    const elapsedMs = Date.now() - startedAt
    await nav

    expect(elapsedMs).toBeLessThan(1_000)
    expect(getDelayedUrls()).toHaveLength(0)
  } finally {
    await context.close()
  }
})

test('opening the editor starts GET /api/sites/<id>/ without waiting on a 5s Google Fonts delay', async ({
  page,
  request,
}) => {
  const created = await api(request, 'POST', '/sites/', { title: 'E2E font non-blocking' })
  expect(created.status, JSON.stringify(created.data)).toBe(201)
  const siteId = created.data.id

  const getDelayedUrls = await delayGoogleFonts(page)
  const siteGetStarted = page.waitForRequest(
    (req) => req.method() === 'GET' && new URL(req.url()).pathname === `/api/sites/${siteId}/`,
    { timeout: 2_500 },
  )

  const startedAt = Date.now()
  const nav = page.goto(`/editor/${siteId}`, { waitUntil: 'commit' })
  await siteGetStarted
  const getStartedMs = Date.now() - startedAt
  const urlsBeforeSiteGet = getDelayedUrls()
  await nav

  expect(getStartedMs).toBeLessThan(FONT_DELAY_MS)
  expect(urlsBeforeSiteGet).toHaveLength(0)

  await expect(page.getByRole('textbox', { name: 'Site title', exact: true })).toHaveValue(
    'E2E font non-blocking',
    { timeout: 2_500 },
  )
  expect(Date.now() - startedAt).toBeLessThan(FONT_DELAY_MS)

  // App UI fonts (Inter, Instrument Sans) never hit Google Fonts; any remaining
  // request after mount belongs only to the authored site's #pwb-google-font link.
  const appUiFontRequests = getDelayedUrls().filter((url) => /Inter|Instrument/i.test(url))
  expect(appUiFontRequests).toHaveLength(0)
})
