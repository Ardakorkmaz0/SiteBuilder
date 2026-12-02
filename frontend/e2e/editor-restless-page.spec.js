// Edit shows a page as its scripts left it, which takes a reading of the page
// with its scripts running. A page that never stopped changing was never read:
// Edit gave up after three seconds and opened it without its scripts' work.
import { test, expect, api, createHtmlSite } from './support.js'

const RESTLESS = `<!doctype html><html><head><title>Restless</title></head><body>
  <h1>Departures</h1><p id="clock">0</p><nav id="menu">Platforms</nav>
  <script>
    const style = document.createElement('style')
    style.textContent = '.opened { outline: 3px solid rgb(1, 2, 3); }'
    document.head.append(style)
    document.getElementById('menu').classList.add('opened')
    setInterval(() => { document.getElementById('clock').textContent = String(performance.now()) }, 100)
  </scr` + `ipt></body></html>`

test('a page that never stops changing opens in Edit as its scripts left it', async ({ page, request }) => {
  const id = await createHtmlSite(request, 'A restless page', [{ html: RESTLESS }])
  try {
    await page.addInitScript((siteId) => {
      try { localStorage.setItem(`pwb_htmlmode_${siteId}`, 'edit') } catch { /* A sandboxed preview has no storage. */ }
    }, id)
    await page.goto(`/editor/${id}`)
    const stage = page.locator('iframe[title="site"]')
    const menu = page.frameLocator('iframe[title="site"]').locator('#menu')
    await expect(menu).toHaveClass(/opened/)
    await expect(menu).toHaveCSS('outline-color', 'rgb(1, 2, 3)')
    await expect(stage).not.toHaveAttribute('aria-busy', 'true')
    // Edit runs none of the page's scripts: the clock stands where it was read.
    const clock = page.frameLocator('iframe[title="site"]').locator('#clock')
    const stood = await clock.textContent()
    await page.waitForTimeout(400)
    expect(await clock.textContent()).toBe(stood)
  } finally {
    await api(request, 'DELETE', `/sites/${id}/`)
  }
})
