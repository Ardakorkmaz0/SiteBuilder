// The editor draws text with the fonts the app brings along, the published page
// with Google's. A letter the app has no file for is drawn in another font here.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

const facesOf = (css, family) => css.split('@font-face').slice(1).map((face) => face.slice(0, face.indexOf('}')))
  .filter((face) => face.includes(`font-family: "${family}"`) || face.includes(`font-family: '${family} Variable'`))
  .map((face) => ({
    file: /url\(["']?[^"')]*?([a-z-]+\.woff2)/.exec(face)[1],
    letters: /unicode-range: ([^;]+);/.exec(face)[1].replace(/\s/g, ''),
  }))
  .sort((a, b) => a.file.localeCompare(b.file))

describe('the fonts the app brings along', () => {
  it.each([
    ['Inter', 'inter', 7],
    ['Instrument Sans', 'instrument-sans', 2],
  ])('%s covers every alphabet its package has', (family, name, alphabets) => {
    const ours = facesOf(fs.readFileSync('src/index.css', 'utf8'), family)
    expect(ours).toHaveLength(alphabets)
    expect(ours).toEqual(facesOf(fs.readFileSync(`node_modules/@fontsource-variable/${name}/wght.css`, 'utf8'), family))
  })
})
