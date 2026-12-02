import { randomBytes } from 'node:crypto'

function canvas(name, blocks, pages) {
  return Array.from({ length: pages }, (_, page) => ({
    id: 'p' + page, name: page ? 'Page ' + page : 'Home', mode: 'empty',
    components: Array.from({ length: blocks }, (_, i) => ({
      id: `c${page}-${i}`, type: 'heading',
      props: { text: i ? `Section ${i} of ${page + 1} — local fixture text` : `Bench ${name} marker`, level: 'h2' },
      styles: { fontSize: '18px', padding: '4px', color: '#334155' },
      layout: { x: 20 + (i % 3) * 315, y: 20 + Math.floor(i / 3) * 70, w: 300, h: 60 },
    })),
  }))
}

function html(name, sections, pages, filler) {
  return Array.from({ length: pages }, (_, page) => {
    // A deterministic, poorly compressible payload models transfer and storage
    // costs without real media, remote requests or secrets.
    const bytes = Buffer.alloc(Math.floor(filler * 0.75))
    let state = page + 1
    for (let i = 0; i < bytes.length; i++) {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      bytes[i] = state & 255
    }
    const content = Array.from({ length: sections }, (_, i) =>
      `<section><h2>Section ${i}</h2><p>Independent local test content for a web editor.</p><p><span>Label</span> example text</p></section>`).join('')
    return {
      id: 'p' + page, name: page ? 'Page ' + page : 'Home', mode: 'html', components: [],
      html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Local benchmark</title><style>body{font-family:system-ui;margin:0;padding:24px}section{padding:12px;border:1px solid #ddd}h2{font-size:18px}</style></head><body><h1 id="audit-target">Bench ${name} marker</h1>${content}${filler ? '<!--' + bytes.toString('base64') + '-->' : ''}</body></html>`,
    }
  })
}

export async function seedFixtures(port, filter) {
  const base = `http://127.0.0.1:${port}/api`
  let token
  async function request(path, method = 'GET', data) {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Token ' + token } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    })
    if (!response.ok) throw new Error(`${method} ${path} returned ${response.status}`)
    return response.json()
  }
  const username = 'e2e_perf_' + randomBytes(5).toString('hex')
  const account = await request('/auth/register/', 'POST', {
    username, email: username + '@example.test', password: 'Local-' + randomBytes(16).toString('base64url'),
  })
  token = account.token
  const specs = [
    ['canvas-small', canvas, 18, 1],
    ['canvas-large', canvas, 220, 4],
    ['html-small', html, 15, 1, 0],
    ['html-large', html, 180, 5, 250000],
  ]
  const fixtures = []
  for (const [name, build, ...dimensions] of specs) {
    if (filter.length && !filter.includes(name)) continue
    const pages = build(name, ...dimensions)
    const title = 'Perf ' + name
    // Keep the seed valid against both the previous and current API.
    const site = await request('/sites/', 'POST', { title, schema: { theme: {}, pages }, html: pages[0].html || '' })
    fixtures.push({ id: site.id, title, name, html: build === html, marker: `Bench ${name} marker` })
  }
  if (!fixtures.length) throw new Error('PERF_CASES did not select any fixture')
  return { account, fixtures, request }
}
