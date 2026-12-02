import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { seedFixtures } from './fixtures.mjs'

const origin = `http://127.0.0.1:${process.env.PERF_WEB_PORT}`
const { account, fixtures, request } = await seedFixtures(process.env.PERF_API_PORT, (process.env.PERF_CASES || '').split(',').filter(Boolean))
const profiles = (process.env.PERF_PROFILES || 'local,wifi,slow').split(',')
const repeats = Number(process.env.PERF_REPEATS || 3)
assert.ok(Number.isInteger(repeats) && repeats > 0)

const socket = new WebSocket(`ws://127.0.0.1:${process.env.PERF_BROWSER_PORT}/session`)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})
const pending = new Map()
let sequence = 0
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data)
  if (message.method === 'network.beforeRequestSent' && message.params.isBlocked) {
    void send('network.failRequest', { request: message.params.request.request }).catch(() => {})
  }
  const waiting = pending.get(message.id)
  if (!waiting) return
  pending.delete(message.id)
  clearTimeout(waiting.timer)
  if (message.type === 'success') waiting.resolve(message.result)
  else waiting.reject(new Error(`${message.error}: ${message.message}`))
})
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('Timed out: ' + method))
    }, 45000)
    pending.set(id, { resolve, reject, timer })
    socket.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(context, expression) {
  const result = await send('script.evaluate', { target: { context }, expression, awaitPromise: true })
  if (result.type === 'exception') throw new Error(result.exceptionDetails.text)
  return result.result.value
}
async function json(context, expression) {
  return JSON.parse(await evaluate(context, `JSON.stringify(${expression})`))
}
async function until(context, expression) {
  const deadline = performance.now() + 20000
  while (performance.now() < deadline) {
    if (await evaluate(context, expression)) return
    await sleep(80)
  }
  throw new Error('Wait timed out: ' + expression)
}

function observe(origin, fixture, account) {
  if (location.origin !== origin || window !== window.top) return
  const storage = {
    pwb_token: account.token,
    pwb_user: JSON.stringify(account.user),
    pwb_language: 'en',
    pwb_editor_tour_v1: '1',
    pwb_ui_theme: 'light',
    pwb_default_editor_viewport: 'pc',
    ['pwb_htmlmode_' + fixture.id]: 'view',
    ['pwb_canvasmode_' + fixture.id]: 'edit',
  }
  for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value)
  const audit = window.__perf = { requests: [], ready: 0, saveAck: 0 }
  const open = XMLHttpRequest.prototype.open
  const send = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.open = function (method, url, ...args) {
    this.perfRequest = { method, path: new URL(url, location.href).pathname }
    return open.call(this, method, url, ...args)
  }
  XMLHttpRequest.prototype.send = function (data) {
    const request = this.perfRequest
    request.start = performance.now()
    request.bytes = typeof data === 'string' ? new TextEncoder().encode(data).length : 0
    audit.requests.push(request)
    this.addEventListener('loadend', () => {
      request.end = performance.now()
      request.status = this.status
    }, { once: true })
    return send.call(this, data)
  }
  let loadedFrame = false
  document.addEventListener('load', (event) => {
    const frame = event.target
    if (frame instanceof HTMLIFrameElement && frame.title === 'site' && frame.srcdoc.includes(fixture.marker)) loadedFrame = true
  }, true)
  function frame(timestamp) {
    const field = document.querySelector('input[aria-label="Site title"]')
    const stage = document.querySelector('main')
    if (!audit.ready && field?.value === fixture.title && stage
        && (fixture.html ? loadedFrame : stage.textContent.includes(fixture.marker))) audit.ready = timestamp
    if (audit.saveStart && !audit.saveAck && document.querySelector('header [role="status"]')?.innerText.trim() === 'Saved'
        && audit.requests.slice(audit.saveIndex).some((row) => ['PUT', 'PATCH'].includes(row.method) && row.end)) {
      audit.saveAck = timestamp
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

async function clickCanvas(context) {
  const [x, y] = await json(context, `(() => {
    const block = document.querySelector('[data-cid="c0-0"]')
    const box = block.getBoundingClientRect()
    return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]
  })()`)
  await send('input.performActions', {
    context,
    actions: [{
      type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x, y, duration: 0 }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }],
    }],
  })
  await until(context, `[...document.querySelectorAll('.studio-properties-panel [role="tab"]')].some((tab) => tab.textContent.trim() === 'Content')`)
  await evaluate(context, `[...document.querySelectorAll('.studio-properties-panel [role="tab"]')].find((tab) => tab.textContent.trim() === 'Content').click()`)
}

async function edit(context, fixture, text) {
  if (fixture.html) {
    await evaluate(context, `[...document.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === 'Edit' || button.title === 'Edit' || button.textContent.trim() === 'Edit').click()`)
    await until(context, `(() => {
      const frame = document.querySelector('main iframe[title="site"]')
      return Boolean(frame?.contentDocument?.querySelector('#audit-target') && !frame.inert)
    })()`)
    await evaluate(context, `(() => {
      const frame = document.querySelector('main iframe[title="site"]')
      const heading = frame.contentDocument.querySelector('#audit-target')
      heading.textContent = ${JSON.stringify(text)}
      heading.dispatchEvent(new frame.contentWindow.InputEvent('input', { bubbles: true, inputType: 'insertText' }))
    })()`)
  } else {
    await clickCanvas(context)
    await evaluate(context, `(() => {
      const field = [...document.querySelectorAll('.studio-properties-panel textarea')].find((area) => area.labels?.[0]?.innerText.trim() === 'Text')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, ${JSON.stringify(text)})
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
}
function median(numbers) {
  const ordered = [...numbers].sort((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
}

try {
  await send('session.new', { capabilities: {} })
  await send('session.subscribe', { events: ['network.beforeRequestSent'] })
  for (const profile of profiles) {
    for (const fixture of fixtures) {
      const rows = []
      for (let i = 0; i < repeats; i++) {
        const config = await fetch(origin + '/__perf/profile?name=' + encodeURIComponent(profile), { method: 'POST' })
        assert.equal(config.status, 204)
        const { context } = await send('browsingContext.create', { type: 'tab' })
        try {
          await send('browsingContext.setViewport', { context, viewport: { width: 1440, height: 900 }, devicePixelRatio: 1 })
          await send('network.setCacheBehavior', { contexts: [context], cacheBehavior: 'bypass' })
          await send('network.addIntercept', { contexts: [context], phases: ['beforeRequestSent'], urlPatterns: [
            { type: 'pattern', protocol: 'https', hostname: 'fonts.googleapis.com' },
            { type: 'pattern', protocol: 'https', hostname: 'fonts.gstatic.com' },
          ] })
          await send('script.addPreloadScript', { contexts: [context], functionDeclaration:
            `() => (${observe.toString()})(${JSON.stringify(origin)}, ${JSON.stringify(fixture)}, ${JSON.stringify(account)})` })
          await send('browsingContext.navigate', { context, url: `${origin}/editor/${fixture.id}`, wait: 'complete' })
          await until(context, 'Boolean(window.__perf?.ready)')
          await evaluate(context, `document.querySelector('header [role="switch"][aria-checked="true"]')?.click()`)
          const marker = `${fixture.marker} ${profile} ${i}`
          await edit(context, fixture, marker)
          await evaluate(context, `(() => {
            window.__perf.saveIndex = window.__perf.requests.length
            window.__perf.saveStart = performance.now()
            document.querySelector('header button[aria-label="Save"]').click()
          })()`)
          await until(context, 'Boolean(window.__perf.saveAck)')
          const row = await json(context, `(() => {
            const p = window.__perf
            const saved = p.requests.slice(p.saveIndex).find((row) => ['PUT', 'PATCH'].includes(row.method))
            const opened = p.requests.find((row) => row.method === 'GET' && row.path === '/api/sites/${fixture.id}/')
            return { openMs: p.ready, siteGetMs: opened?.end - opened?.start, saveMs: p.saveAck - p.saveStart, saveBytes: saved.bytes, method: saved.method, status: saved.status }
          })()`)
          assert.equal(row.status, 200)
          const { schema } = await request(`/sites/${fixture.id}/`)
          assert.ok(fixture.html ? schema.pages[0].html.includes(marker) : schema.pages[0].components[0].props.text === marker)
          rows.push(row)
          console.log(JSON.stringify({ profile, fixture: fixture.name, run: i + 1, ...row }))
        } finally {
          await send('browsingContext.close', { context }).catch(() => {})
        }
      }
      console.log(JSON.stringify({ profile, fixture: fixture.name, median: Object.fromEntries(
        ['openMs', 'siteGetMs', 'saveMs', 'saveBytes'].map((key) => [key, median(rows.map((row) => row[key]))]),
      ) }))
    }
  }
} finally {
  await send('session.end').catch(() => {})
  socket.close()
}
