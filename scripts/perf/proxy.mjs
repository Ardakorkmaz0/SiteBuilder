import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { gzipSync } from 'node:zlib'

const root = resolve(process.env.PERF_DIST)
const apiPort = Number(process.env.PERF_API_PORT)
const profiles = {
  local: { rtt: 0, up: Infinity, down: Infinity },
  wifi: { rtt: 80, up: 2e6, down: 10e6 },
  slow: { rtt: 160, up: 1e6, down: 5e6 },
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
let profile = profiles.local
const available = { up: 0, down: 0 }
const compressed = new Map()

async function deliver(bytes, direction, rate) {
  if (!bytes || !Number.isFinite(rate)) return
  const start = Math.max(performance.now(), available[direction])
  available[direction] = start + (bytes * 8 * 1000) / rate
  await sleep(Math.max(0, available[direction] - performance.now()))
}
async function readBody(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}
function upstream(request, body) {
  return new Promise((resolveReply, reject) => {
    const headers = { ...request.headers, host: `127.0.0.1:${apiPort}`, 'accept-encoding': 'identity' }
    delete headers.connection
    delete headers['content-length']
    if (body.length) headers['content-length'] = body.length
    const proxy = http.request({
      hostname: '127.0.0.1', port: apiPort, path: request.url, method: request.method, headers,
    }, async (response) => {
      try {
        resolveReply({ status: response.statusCode, headers: response.headers, body: await readBody(response) })
      } catch (error) {
        reject(error)
      }
    })
    proxy.on('error', reject)
    proxy.end(body)
  })
}
async function asset(path) {
  let file = resolve(root, '.' + decodeURIComponent(path))
  if (!file.startsWith(root + '/')) file = root + '/index.html'
  try {
    if (!(await stat(file)).isFile()) file = root + '/index.html'
  } catch {
    if (path.startsWith('/assets/')) return { status: 404, headers: {}, body: Buffer.alloc(0) }
    file = root + '/index.html'
  }
  return {
    status: 200,
    headers: {
      'content-type': types[extname(file)] || 'application/octet-stream',
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    },
    body: await readFile(file),
  }
}

http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/__perf/profile' && request.method === 'POST') {
      const name = url.searchParams.get('name')
      if (!Object.hasOwn(profiles, name)) return response.writeHead(400).end()
      profile = profiles[name]
      available.up = available.down = 0
      return response.writeHead(204).end()
    }
    const current = profile
    const input = await readBody(request)
    await sleep(current.rtt / 2)
    await deliver(input.length, 'up', current.up)
    const isAPI = url.pathname.startsWith('/api/')
    const reply = isAPI ? await upstream(request, input) : await asset(url.pathname)
    const headers = { ...reply.headers }
    let body = reply.body
    for (const key of ['connection', 'transfer-encoding', 'content-length', 'content-encoding']) delete headers[key]
    if (body.length > 512 && /text\/|javascript|json/.test(headers['content-type'] || '')
        && String(request.headers['accept-encoding']).includes('gzip')) {
      body = (!isAPI && compressed.get(url.pathname)) || gzipSync(body, { level: 5 })
      if (!isAPI) compressed.set(url.pathname, body)
      headers['content-encoding'] = 'gzip'
      headers.vary = 'Accept-Encoding'
    }
    headers['content-length'] = body.length
    await sleep(current.rtt / 2)
    await deliver(body.length, 'down', current.down)
    response.writeHead(reply.status, headers).end(body)
  } catch {
    if (!response.headersSent) response.writeHead(502)
    response.end()
  }
}).listen(Number(process.env.PERF_WEB_PORT), '127.0.0.1')
