// Looks that only a real browser can read off a page, carried onto the canvas:
// what a button did to <html> while the page was read, a key cap in a
// sentence, a kept form's own style, and boxes drawn with ::before.
import { test, expect } from '@playwright/test'
import { convertFidelityPage } from './convertFidelityPage.js'

test.use({ storageState: { cookies: [], origins: [] } })
// The reading is the same code in every browser; the bench beside it runs in Chromium too.
test.skip(({ browserName }) => browserName !== 'chromium', 'the conversion runs use Chromium')

const all = (list) => list.flatMap((c) => [c, ...all(c.children || [])])
async function convert(page, css, body) {
  const { schema } = await convertFidelityPage(page, `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
    *, *::before, *::after { box-sizing: border-box; } body { margin: 0; background: rgb(250, 250, 250); font: 16px/24px Arial, sans-serif; } ${css}
  </style></head><body>${body}</body></html>`)
  return { page: schema.pages[0], blocks: all(schema.pages[0].components) }
}

test('a page is read in the palette it opens in, whatever its palette buttons did', async ({ page }) => {
  const buttons = `<section style="height:200px"><button type="button" data-palette="day">Day</button><button type="button" data-palette="night">Night</button><p>Open till late</p></section>
    <script>document.querySelectorAll('[data-palette]').forEach((button) => { button.onclick = () => { document.documentElement.dataset.theme = button.dataset.palette } })</script>`
  const read = await convert(page, '[data-theme="night"] body { background: rgb(0, 0, 0); } [data-theme="night"] p { color: rgb(255, 255, 255); } p { color: rgb(10, 20, 30); }', buttons)

  expect(read.page.background).toBe('#fafafa')
  expect(read.blocks.find((c) => c.props.text === 'Open till late').styles.color).toBe('rgb(10, 20, 30)')
})

test('a key cap in a sentence keeps the border the page gives its tag with a variable', async ({ page }) => {
  const read = await convert(
    page,
    ':root { --edge: rgb(200, 0, 0); } kbd { display: inline-block; width: 40px; height: 24px; border: 4px solid var(--edge); border-bottom-width: 6px; background: rgb(255, 255, 255); text-align: center; }',
    '<section style="height:200px"><p>Press <kbd>V</kbd> to select</p></section>',
  )

  const sentence = read.blocks.find((c) => c.props.rich)
  expect(sentence.props.text).toBe('Press  to select')
  const cap = sentence.props.rich.find((run) => run.img)
  expect([cap.w, cap.h]).toEqual([42, 26])
  // Two pixels in from the left edge of the cap, half way down; the picture is drawn at twice its size, a pixel of bleed around it.
  const pixel = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const pen = canvas.getContext('2d')
    pen.drawImage(image, 0, 0)
    return [...pen.getImageData(6, 26, 1, 1).data]
  }, cap.img)
  expect(pixel).toEqual([200, 0, 0, 255])
})

test('a form that stays HTML keeps the style the page gives its fields by their tag', async ({ page }) => {
  const read = await convert(
    page,
    'input { border: 3px solid rgb(0, 120, 0); border-radius: 9px; } button { background: rgb(1, 2, 3); }',
    '<section style="height:200px"><form><input type="text" value="June"><button type="submit">Send</button></form></section>',
  )

  const form = read.blocks.find((c) => c.type === 'html')
  expect(form.props.code).toContain('border-top:3px solid rgb(0, 120, 0)')
  expect(form.props.code).toContain('border-radius:9px')
  expect(form.props.code).toContain('background-color:rgb(1, 2, 3)')
})

test('a box drawn with ::before stands where the page drew it, at its size', async ({ page }) => {
  const read = await convert(
    page,
    `ul { list-style: none; margin: 0; padding: 40px; } li { position: relative; padding-left: 20px; }
     li::before { content: ""; position: absolute; left: 2px; top: 9px; width: 7px; height: 7px; border: 1px solid rgb(46, 43, 108); background: rgb(255, 255, 255); }
     h2 { position: relative; margin: 40px; width: 300px; } h2::after { content: ""; position: absolute; left: 0; bottom: 0; width: 60px; height: 4px; background: rgb(46, 43, 108); }
     p { position: relative; } p::before { content: "”"; position: absolute; left: 0; top: 0; } p::after { content: ""; position: absolute; left: 0; top: 0; width: 20px; height: 20px; background: rgb(9, 9, 9); opacity: 0; }`,
    '<section style="height:400px"><ul><li>Atlases</li></ul><h2>Shelves</h2><p>Nothing beside it</p></section>',
  )

  const marks = read.blocks.filter((c) => c.type === 'spacer')
  expect(marks.map((c) => [c.layout, c.styles.backgroundImage, c.styles.backgroundColor])).toEqual([
    [{ x: 42, y: 49, w: 8, h: 7 }, 'linear-gradient(rgb(255, 255, 255), rgb(255, 255, 255)), linear-gradient(rgb(46, 43, 108), rgb(46, 43, 108))', undefined],
    // The list is 104 tall, then 40 of margin and 24 of title, and the bar is its last 4.
    [{ x: 40, y: 164, w: 60, h: 4 }, undefined, 'rgb(46, 43, 108)'],
  ])
  // The words are still a heading and a text of their own.
  expect(read.blocks.filter((c) => c.props.text).map((c) => [c.type, c.props.text])).toEqual([['text', 'Atlases'], ['heading', 'Shelves'], ['text', 'Nothing beside it']])
})
