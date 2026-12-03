import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Baseline before A6 (commit a90ab01) was 499,660 bytes gzip (487.95 KiB) across
// 40 chunks on small-canvas open. Requiring < 375,000 bytes gzip (~366.2 KiB)
// enforces at least a 121.7 KiB (124.6 KB) gzip reduction and catches any static
// import that pulls the HTML-to-canvas pipeline, component variant library,
// HTML-mode DOM editor, or AI assistant back into the initial editor graph.
const MAX_SMALL_CANVAS_GZIP_BYTES = 375_000

const DEFERRED_CHUNK_PREFIXES = [
  'htmlPageMeasure-',
  'htmlToCanvas-',
  'aiAssistant-',
  'SidebarPalette-',
  'AnimationPanel-',
  'htmlFiles-',
  'htmlTemplates-',
  'htmlPlacement-',
  'htmlLiveState-',
  'CanvasPreview-',
  'HtmlElementPanel-',
  'CodeActivityOverlay-',
]

function staticImportsOf(assetsDir, filename) {
  const code = fs.readFileSync(path.join(assetsDir, filename), 'utf8')
  const deps = new Set()
  for (const match of code.matchAll(/(?:\bfrom\s*|\bimport\s*)["']\.\/([^"']+\.js)["']/g)) {
    deps.add(match[1])
  }
  return [...deps]
}

function collectInitialCanvasChunks(distDir) {
  const assetsDir = path.join(distDir, 'assets')
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8')
  const seeds = []

  for (const match of html.matchAll(/\b(?:src|href)=["']\/assets\/([^"']+\.js)["']/g)) {
    seeds.push(match[1])
  }

  const allJs = fs.readdirSync(assetsDir).filter((file) => file.endsWith('.js'))
  const editorChunk = allJs.find((file) => /^EditorPage-.*\.js$/.test(file))
  expect(editorChunk, 'EditorPage chunk must exist in build output').toBeTruthy()
  seeds.push(editorChunk)

  const visited = new Set()
  const queue = [...seeds]
  while (queue.length > 0) {
    const current = queue.shift()
    if (!current || visited.has(current)) continue
    visited.add(current)
    for (const dep of staticImportsOf(assetsDir, current)) {
      if (!visited.has(dep)) queue.push(dep)
    }
  }

  let gzipBytes = 0
  for (const file of visited) {
    const raw = fs.readFileSync(path.join(assetsDir, file))
    gzipBytes += zlib.gzipSync(raw, { level: 9 }).length
  }

  return { allJs, initialChunks: [...visited].sort(), gzipBytes }
}

describe('small-canvas initial JavaScript bundle budget (A6)', () => {
  let outDir = ''
  let report = null

  beforeAll(async () => {
    outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-bundle-budget-'))
    const env = globalThis.process.env
    const prevNodeEnv = env.NODE_ENV
    env.NODE_ENV = 'production'
    const frontendRoot = fs.existsSync(path.resolve('index.html'))
      ? path.resolve('.')
      : path.resolve('frontend')
    try {
      await build({
        root: frontendRoot,
        mode: 'production',
        logLevel: 'silent',
        build: {
          outDir,
          emptyOutDir: true,
        },
      })
    } finally {
      env.NODE_ENV = prevNodeEnv
    }
    report = collectInitialCanvasChunks(outDir)
  }, 30_000)

  afterAll(() => {
    if (outDir) fs.rmSync(outDir, { recursive: true, force: true })
  })

  it('keeps initial small-canvas JavaScript under 375 KB gzip (at least 120 KiB below pre-A6)', () => {
    expect(report.initialChunks.length).toBeGreaterThan(5)
    expect(
      report.gzipBytes,
      `initial small-canvas JS is ${report.gzipBytes} B gzip across ${report.initialChunks.length} chunks (limit ${budgetLabel(MAX_SMALL_CANVAS_GZIP_BYTES)})`,
    ).toBeLessThan(MAX_SMALL_CANVAS_GZIP_BYTES)
  })

  it('emits deferred editor capabilities as separate on-demand chunks outside the initial graph', () => {
    for (const prefix of DEFERRED_CHUNK_PREFIXES) {
      expect(
        report.allJs.some((file) => file.startsWith(prefix)),
        `expected a separate ${prefix}*.js chunk in build output`,
      ).toBe(true)
      expect(
        report.initialChunks.filter((file) => file.startsWith(prefix)),
        `${prefix}*.js must not be statically imported on initial canvas open`,
      ).toEqual([])
    }
  })
})

function budgetLabel(bytes) {
  return `${bytes} B / ${(bytes / 1024).toFixed(1)} KiB`
}
