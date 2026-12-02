import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const PUBLIC_DIR = path.resolve('public')
const INDEX_HTML = path.resolve('index.html')
const INDEX_CSS = path.resolve('src', 'index.css')

// 30 KB decimal (stricter than 30 KiB, so both readings of "30 KB" hold).
const MAX_PUBLIC_IMAGE_BYTES = 30_000
const IMAGE_EXT = /\.(?:png|webp|jpe?g|gif|ico|svg|avif)$/i

function referencedPublicImages() {
  const html = fs.readFileSync(INDEX_HTML, 'utf8')
  const css = fs.readFileSync(INDEX_CSS, 'utf8')
  const paths = new Set()

  for (const match of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
    const raw = match[1].split(/[?#]/)[0]
    if (raw.startsWith('/') && !raw.startsWith('/src/') && IMAGE_EXT.test(raw)) {
      paths.add(raw.slice(1))
    }
  }

  for (const match of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
    const raw = match[1].trim().split(/[?#]/)[0]
    if (raw.startsWith('/') && IMAGE_EXT.test(raw)) {
      paths.add(raw.slice(1))
    }
  }

  return [...paths].sort()
}

describe('public image budget in index.html and index.css', () => {
  it('keeps every referenced public image under 30 KB', () => {
    const referenced = referencedPublicImages()
    expect(referenced.length).toBeGreaterThan(0)

    for (const relPath of referenced) {
      const fullPath = path.join(PUBLIC_DIR, relPath)
      expect(fs.existsSync(fullPath), `${relPath} must exist in frontend/public/`).toBe(true)
      const { size } = fs.statSync(fullPath)
      expect(size, `${relPath} is ${size} bytes (limit ${MAX_PUBLIC_IMAGE_BYTES})`).toBeLessThan(
        MAX_PUBLIC_IMAGE_BYTES,
      )
    }
  })

  it('keeps legacy sitebuilder-logo.png on disk for README links without requesting it from the app', () => {
    expect(fs.existsSync(path.join(PUBLIC_DIR, 'sitebuilder-logo.png'))).toBe(true)
    expect(referencedPublicImages()).not.toContain('sitebuilder-logo.png')
  })
})
