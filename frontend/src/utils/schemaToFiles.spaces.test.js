// The canvas draws a text block with every space it was given. The published
// page kept one of several in a row and none at the start of a line, so a line
// of code lost its indentation.
import { describe, expect, it } from 'vitest'
import { schemaToSingleHtml } from './schemaToFiles.js'

describe('a published canvas page', () => {
  const block = (id, type, text, y, extra = {}) => ({ id, type, props: { text, ...extra }, styles: {}, layout: { x: 0, y, w: 400, h: 40 } })
  const published = (components) => schemaToSingleHtml({
    theme: {}, customCss: '', customJs: '', pages: [{ id: 'p', name: 'Home', mode: 'empty', canvasWidth: 1000, mobileWidth: 390, background: '#ffffff', components }],
  }, 'Olive')

  it('keeps the spaces and tabs a text or a heading was written with, and adds nothing to any other', () => {
    const out = published([
      block('a', 'text', '  indented', 0),
      block('b', 'text', 'two  spaces', 50),
      block('c', 'heading', 'first\n second', 100, { level: 'h2' }),
      block('d', 'text', 'one space', 150),
      block('e', 'text', '\treturn total', 200),
      block('f', 'text', 'name\tprice', 250),
    ])

    expect(out).toContain('<p class="m0" style="white-space:pre-wrap">  indented</p>')
    expect(out).toContain('<p class="m0" style="white-space:pre-wrap">two  spaces</p>')
    expect(out).toContain('<h2 class="m0" style="white-space:pre-wrap">first<br> second</h2>')
    expect(out).toContain('<p class="m0">one space</p>')
    expect(out).toContain('<p class="m0" style="white-space:pre-wrap">\treturn total</p>')
    expect(out).toContain('<p class="m0" style="white-space:pre-wrap">name\tprice</p>')
  })

  it('keeps them in a coloured line too', () => {
    const rich = [{ t: '    ' }, { t: 'return', b: '700' }, { t: ' total' }]
    const out = published([block('a', 'text', '    return total', 0, { rich })])

    expect(out).toContain('<p class="m0" style="white-space:pre-wrap">    <span style="font-weight:700">return</span> total</p>')
  })
})
