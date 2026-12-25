import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clickActions, pageHasShow, pageShowAttrs, pageShowScript, reflowLevel, runActions, showAttrs, shownBy } from './pageShow.js'
import { builderInteractiveTags, withBuilderInteractiveHtml, withBuilderRuntimeHtml } from './htmlRuntime.js'
import { schemaToSingleHtml } from './schemaToFiles.js'

const box = (y, h, extra = {}) => ({ x: 0, y, w: 600, h, ...extra })

describe('where the blocks of a box stand once some are hidden', () => {
  it('moves what stood below a hidden block up by its height and the gap under it', () => {
    // Two steps 10px apart, then the bar of buttons.
    const { ys, cut } = reflowLevel([box(100, 50, { hidden: true }), box(160, 50, { hidden: true }), box(220, 40)])

    expect(ys).toEqual([100, 160, 100])
    expect(cut).toBe(120)
  })

  it('moves up only by the steps that are hidden', () => {
    const { ys, cut } = reflowLevel([box(100, 50), box(160, 50, { hidden: true }), box(220, 40)])

    expect(ys).toEqual([100, 160, 160])
    expect(cut).toBe(60)
  })

  it('keeps a row as tall as a shown block beside the hidden ones', () => {
    const steps = { x: 0, w: 300 }
    const picture = { x: 320, y: 100, w: 280, h: 200 }
    const { ys, cut } = reflowLevel([box(100, 50, { ...steps, hidden: true }), box(160, 50, { ...steps, hidden: true }), picture, box(320, 40)])

    // The bar spans both columns: the picture still fills the row above it.
    expect(ys).toEqual([100, 160, 100, 300])
    expect(cut).toBe(20)
  })

  it('moves a block in another column only by what its own column lost', () => {
    const left = { x: 0, w: 300 }
    const right = { x: 320, w: 280 }
    const { ys } = reflowLevel([box(0, 100, { ...left, hidden: true }), box(120, 40, left), box(0, 40, right), box(60, 40, right)])

    expect(ys).toEqual([0, 0, 0, 60])
  })

  it('moves what stands below a box that got shorter inside', () => {
    const { ys, cut } = reflowLevel([box(0, 300, { cut: 120 }), box(320, 40)])

    expect(ys).toEqual([0, 200])
    expect(cut).toBe(120)
  })

  it('does not count the edges a box is drawn with, which reach from its top to its bottom', () => {
    const edge = { x: 0, w: 4, stretch: true }
    const { ys, cut } = reflowLevel([box(0, 400, edge), box(20, 100, { x: 10, w: 500, hidden: true }), box(140, 40, { x: 10, w: 500 })])

    expect(ys).toEqual([0, 20, 20])
    expect(cut).toBe(120)
  })

  it('gives up the room the reading measured, not down to the next block, when it is known', () => {
    // What a closed box held: the box keeps its padding under the title, so
    // what follows moves up by 40, not by the 60 down to it.
    const { ys, cut } = reflowLevel([box(0, 30), box(40, 30, { hidden: true, bands: [[40, 80]] }), box(100, 40)])

    expect(ys).toEqual([0, 40, 60])
    expect(cut).toBe(40)
  })

  it('gives up only the share inside the box of a room measured from above its top', () => {
    // The rest of a long solution, split from its start: its room began 300px higher.
    const { ys, cut } = reflowLevel([box(0, 50, { hidden: true, bands: [[-300, 70]] }), box(80, 40)])

    expect(ys).toEqual([0, 10])
    expect(cut).toBe(70)
  })

  it('gives up nothing for a hidden block whose room another block of its element carries', () => {
    const { ys } = reflowLevel([box(0, 30, { hidden: true, bands: [[0, 70]] }), box(30, 30, { hidden: true, bands: [] }), box(70, 40)])

    expect(ys).toEqual([0, 30, 0])
  })

  it('gives up the padding under a hidden panel that ends the box, down to the bottom of the box', () => {
    // A box 200 tall: tabs, an open panel, and a hidden one that fills the rest, 20px of padding under its words.
    const panels = [box(0, 40), box(60, 40), box(120, 60, { hidden: true, bands: [[100, 200]] })]

    expect(reflowLevel(panels, 200)).toEqual({ ys: [0, 60, 120], cut: 100 })
    // Room measured past the bottom of the box is not the box's to give.
    expect(reflowLevel([box(0, 40), box(60, 40), box(120, 60, { hidden: true, bands: [[100, 900]] })], 200).cut).toBe(100)
    // Without a measured room nothing says the box ends with the block.
    expect(reflowLevel([box(0, 40), box(60, 40), box(120, 60, { hidden: true })], 200).cut).toBe(60)
  })

  it('moves what stands under a box that was rounded up a pixel into it', () => {
    const { ys } = reflowLevel([box(0, 301, { cut: 120 }), box(300, 40)])

    // By all of it but that pixel.
    expect(ys).toEqual([0, 181])
  })

  it('does not count the blocks of another part at all', () => {
    // Chapters drawn in the same place: the hidden one's blocks are gone, not room given up.
    const { ys, cut } = reflowLevel([box(0, 100), box(140, 900, { gone: true }), box(140, 300)])

    expect(ys).toEqual([0, 140, 140])
    expect(cut).toBe(0)
  })

  it('reflows a thousand-block page with interleaved hidden steps without stalling the preview', () => {
    const items = Array.from({ length: 1200 }, (_, i) => ({
      x: 20,
      y: i * 30,
      w: 600,
      h: 28,
      hidden: i % 3 === 1,
      gone: false,
      stretch: false,
      cut: 0,
    }))
    const start = performance.now()
    const { ys, cut } = reflowLevel(items)
    const elapsed = performance.now() - start

    expect(cut).toBe(12000)
    expect(ys[2]).toBe(30)
    expect(elapsed).toBeLessThan(500)
  })
})

describe('what a click does to the keys', () => {
  const off = { a: false, b: false, c: false }

  it('shows the next step and takes the last one back', () => {
    const steps = [{ do: 'next', keys: ['a', 'b', 'c'] }]
    let on = runActions(steps, off)
    on = runActions(steps, on)
    expect(on).toEqual({ a: true, b: true, c: false })

    expect(runActions([{ do: 'prev', keys: ['a', 'b', 'c'] }], on)).toEqual({ a: true, b: false, c: false })
  })

  it('shows, hides and turns over each key it names', () => {
    expect(runActions([{ do: 'show', keys: ['a', 'c'] }], off)).toEqual({ a: true, b: false, c: true })
    expect(runActions([{ do: 'hide', keys: ['b'] }], { b: true })).toEqual({ b: false })
    expect(runActions([{ do: 'toggle', keys: ['a', 'front'] }], off)).toEqual({ a: true, b: false, c: false, front: false })
  })
})

describe('what a block and a page carry', () => {
  it('keeps only well-formed keys and known actions', () => {
    expect(shownBy({ shownBy: ['k1', 'K2', 'k1', '"><b>', 'part_one'] })).toEqual(['k1', 'part_one'])
    expect(clickActions({ onClick: [{ do: 'next', keys: ['k1', 'bad key'] }, { do: 'eval', keys: ['k1'] }, { do: 'show', keys: [] }] }))
      .toEqual([{ do: 'next', keys: ['k1'] }])
  })

  it('writes the room the element of each key took, with the keys', () => {
    expect(showAttrs({ shownBy: ['k1', 'k2'], rooms: [['k1', 8, 120.5], ['bad key', 1, 2], ['k2', 0, 0]] }))
      .toBe(' data-pwb-show="k1 k2" data-pwb-room="k1:8:120.5 k2:0:0"')
  })

  it('writes the room it takes on a phone beside it, where the two are not the same', () => {
    expect(showAttrs({ shownBy: ['k1'], rooms: [['k1', 8, 120]], roomsMobile: [['k1', 8, 240.5]] }))
      .toBe(' data-pwb-show="k1" data-pwb-room="k1:8:120" data-pwb-room-mobile="k1:8:240.5"')
    expect(showAttrs({ shownBy: ['k1'], roomsMobile: [['k1', 8, 240.5]] })).toBe(' data-pwb-show="k1"')
  })

  it('limits silent reveals to keys changed by the same click', () => {
    expect(clickActions({ onClick: [
      { do: 'show', keys: ['a', 'b'], quietKeys: ['b', 'other', 'b', 'Bad'] },
      { do: 'next', keys: ['c'], quietKeys: ['b'] },
    ] })).toEqual([{ do: 'show', keys: ['a', 'b'], quietKeys: ['b'] }, { do: 'next', keys: ['c'] }])
  })

  it('writes them as attributes, escaped', () => {
    expect(showAttrs({ shownBy: ['k1', 'p_two'], onClick: [{ do: 'toggle', keys: ['k2'] }] }))
      .toBe(' data-pwb-show="k1 p_two" data-pwb-do="[{&quot;do&quot;:&quot;toggle&quot;,&quot;keys&quot;:[&quot;k2&quot;]}]"')
    expect(showAttrs({ text: 'Plain' })).toBe('')
  })

  it('exports bounded entrances on both the step and its individual lines', () => {
    const showEntrance = { fromOpacity: 0, fromY: 8, durationMs: 350, easing: 'ease' }
    const attrs = input => showAttrs({ shownBy: ['step'], showEntrance: input })
    const el = document.createElement('div')
    el.innerHTML = '<p' + attrs({ ...showEntrance, name: 'ignored' }) + '></p>'
    expect(JSON.parse(el.firstChild.dataset.pwbShowEntrance)).toEqual(showEntrance)
    el.innerHTML = '<p' + attrs({ ...showEntrance, delayMs: 120 }) + '></p>'
    expect(JSON.parse(el.firstChild.dataset.pwbShowEntrance)).toEqual({ ...showEntrance, delayMs: 120 })
    el.innerHTML = '<p' + showAttrs({ showEntrance }) + '></p>'
    expect(JSON.parse(el.firstChild.dataset.pwbShowEntrance)).toEqual(showEntrance)
    expect(el.firstChild.hasAttribute('data-pwb-show')).toBe(false)
    for (const extra of [{ fromOpacity: -0.1 }, { fromY: 121 }, { durationMs: true }, { durationMs: 10001 }, { delayMs: -1 }, { delayMs: 2001 }, { delayMs: null }, { easing: 'unknown' }]) {
      expect(attrs({ ...showEntrance, ...extra })).not.toContain('data-pwb-show-entrance')
    }
  })

  it('marks a page that shows or hides anything, and only such a page', () => {
    const page = { hiddenKeys: ['k1', 'p_two'], parts: [{ key: 'p_one', label: 'One' }, { key: 'p_two', label: 'Two' }], components: [] }

    expect(pageHasShow(page)).toBe(true)
    expect(pageShowAttrs(page)).toBe(' data-pwb-keys="k1 p_two" data-pwb-parts="p_one p_two"')
    expect(pageHasShow({ components: [{ props: { text: 'x' }, children: [{ props: { onClick: [{ do: 'show', keys: ['k'] }] } }] }] })).toBe(true)
    expect(pageShowAttrs({ components: [{ props: { text: 'x' } }] })).toBe('')
  })
})

// The script the published page runs, in a document whose boxes stand where
// their inline styles say (jsdom lays nothing out).
describe('the published page', () => {
  const read = (el, name) => parseFloat(el.style[name]) || 0
  const geometry = {
    offsetTop: (el) => read(el, 'top'),
    offsetLeft: (el) => read(el, 'left'),
    offsetHeight: (el) => (el.style.display === 'none' ? 0 : read(el, 'height')),
    offsetWidth: (el) => read(el, 'width'),
  }
  const saved = {}
  beforeEach(() => {
    for (const [name, get] of Object.entries(geometry)) {
      saved[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get() { return get(this) } })
    }
    delete window.__pwbShowReady
    delete window.__pwbPageCut
  })
  afterEach(() => {
    for (const [name, descriptor] of Object.entries(saved)) Object.defineProperty(HTMLElement.prototype, name, descriptor)
    document.body.innerHTML = ''
  })

  const at = (y, h, attrs = '', inner = '') => `<div style="position:absolute;left:0px;top:${y}px;width:600px;height:${h}px"${attrs}>${inner}</div>`
  function open(html) {
    document.body.innerHTML = html
    new Function(pageShowScript())()
  }
  const top = (id) => document.getElementById(id).style.top
  const shown = (id) => document.getElementById(id).style.display !== 'none'

  it('opens with the steps hidden, the bar up under the question, and shows them one click at a time', () => {
    open(`<div class="page" data-pwb-keys="s1 s2" style="position:relative;height:400px">
      ${at(0, 300, '', `<div data-pwb-container-root style="position:absolute;left:0px;top:0px;width:600px;height:300px">
        ${at(0, 80).replace('<div', '<div id="question"')}
        ${at(100, 50, ' data-pwb-show="s1"').replace('<div', '<div id="step1"')}
        ${at(160, 50, ' data-pwb-show="s2"').replace('<div', '<div id="step2"')}
        ${at(220, 40, ` data-pwb-do='[{"do":"next","keys":["s1","s2"]}]'`, '<button id="next">Next step</button>').replace('<div', '<div id="bar"')}
      </div>`).replace('<div', '<div id="card"')}
      ${at(320, 40).replace('<div', '<div id="after"')}
    </div>`)

    expect([shown('step1'), shown('step2')]).toEqual([false, false])
    expect(top('bar')).toBe('100px')
    // The card got 120px shorter, and what follows it moved up as much.
    expect(document.getElementById('card').style.height).toBe('180px')
    expect(top('after')).toBe('200px')
    expect(window.__pwbPageCut).toBe(120)

    document.getElementById('next').click()
    expect([shown('step1'), shown('step2')]).toEqual([true, false])
    expect(top('bar')).toBe('160px')
    expect(top('after')).toBe('260px')

    document.getElementById('next').click()
    expect(shown('step2')).toBe(true)
    // Everything shown: back where it was drawn.
    expect(top('bar')).toBe('220px')
    expect(top('after')).toBe('320px')
    expect(document.getElementById('card').style.height).toBe('300px')
  })

  it('shows one part at a time, and a link to a block of another part turns that part on', () => {
    open(`<div class="page" data-pwb-keys="p_two" data-pwb-parts="p_one p_two" style="position:relative;height:1000px">
      ${at(0, 300, ' data-pwb-show="p_one"').replace('<div', '<div id="one"')}
      ${at(0, 1000, ' data-pwb-show="p_two"', '<h1 id="two-title">Two</h1>').replace('<div', '<div id="two"')}
      <a id="to-two" href="#two-title">Part two</a>
    </div>`)

    expect([shown('one'), shown('two')]).toEqual([true, false])
    // The page ends where the part that is shown ends.
    expect(window.__pwbPageCut).toBe(700)

    document.getElementById('to-two').click()
    expect([shown('one'), shown('two')]).toEqual([false, true])
    expect(window.__pwbPageCut).toBe(0)
  })

  const toggle = (keys) => at(0, 50, ` data-pwb-do='[{"do":"toggle","keys":${JSON.stringify(keys)}}]'`, '<button id="toggle">toggle</button>')

  it('leaves the page where it was for a button whose link goes nowhere, and no other link', () => {
    const doer = (id, link) => at(0, 50, ` data-pwb-do='[{"do":"toggle","keys":["s"]}]'`, link).replace('<div', `<div id="${id}"`)
    open(`<div class="page" data-pwb-keys="s" style="position:relative;height:680px">
      ${doer('button', '<a href="#"><span id="nowhere">Next</span></a>')}
      ${doer('up', '<a href="#top" id="top">Up</a>')}
      ${doer('there', '<a href="#step" id="section">Down</a>')}
      ${doer('card', '<div><a href="#" id="home">Home</a></div>')}
      <a href="#" id="plain">Home</a>
      ${at(60, 500, ' data-pwb-show="s"').replace('<div', '<div id="step"')}
    </div>`)
    const stays = (id) => !document.getElementById(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

    expect(stays('nowhere')).toBe(true)
    // It still does what it is there for.
    expect(shown('step')).toBe(true)
    // A menu inside a card that can be pressed is not the card's own link.
    expect(['top', 'section', 'home', 'plain'].filter(stays)).toEqual([])
  })

  it('gives the page its whole height back once the last hidden block is shown', () => {
    let laidOut = 0
    window.__pwbApplyLayout = () => { laidOut += 1 }
    open(`<div class="page" data-pwb-keys="s" style="position:relative;height:680px">
      ${toggle(['s'])}
      ${at(60, 500, ' data-pwb-show="s"').replace('<div', '<div id="step"')}
      ${at(580, 100).replace('<div', '<div id="tail"')}
    </div>`)
    expect(window.__pwbPageCut).toBe(520)

    const before = laidOut
    document.getElementById('toggle').click()
    expect(shown('step')).toBe(true)
    expect(window.__pwbPageCut).toBe(0)
    expect(laidOut).toBeGreaterThan(before)
    delete window.__pwbApplyLayout
  })

  it('keeps a fitted box at its shorter height, so fitting it again does not stretch it back', () => {
    open(`<div class="page" data-pwb-keys="s" style="position:relative;height:400px">
      ${toggle(['s'])}
      <div id="wrap" style="position:absolute;left:0px;top:60px;width:600px;height:300px">
        <div id="box" data-pwb-container-height="300" style="position:relative;width:600px;height:300px">
          <div data-pwb-container-root style="position:absolute;left:0px;top:0px;width:600px;height:300px">
            ${at(0, 80)}
            ${at(100, 150, ' data-pwb-show="s"')}
          </div>
        </div>
      </div>
    </div>`)
    // The hidden block gives up 100..250; the room under it stays.
    expect(document.getElementById('box').getAttribute('data-pwb-container-height')).toBe('150')

    document.getElementById('toggle').click()
    expect(document.getElementById('box').getAttribute('data-pwb-container-height')).toBe('300')
  })

  it('counts a block docked to the middle of a section where it is drawn, not from its middle', () => {
    // The card hangs from its own middle (left: 50%, moved back by half): its
    // offset is 300, and it is drawn from 0 to 600, over the note under it.
    open(`<div class="page" data-pwb-keys="s" style="position:relative;height:400px">
      ${toggle(['s'])}
      <div id="card" style="position:absolute;left:300px;top:60px;width:600px;height:200px;transform:matrix(1, 0, 0, 1, -300, 0)">
        <div data-pwb-container-root style="position:absolute;left:0px;top:0px;width:600px;height:200px">
          ${at(0, 80)}
          ${at(80, 120, ' data-pwb-show="s" data-pwb-room="s:0:120"')}
        </div>
      </div>
      <div id="note" style="position:absolute;left:0px;top:280px;width:200px;height:40px"></div>
    </div>`)

    expect(document.getElementById('card').style.height).toBe('80px')
    expect(top('note')).toBe('160px')
  })

  it('gives up the room a hidden part takes on a phone, in the box as tall as it is there', () => {
    const wide = `<div class="page" data-pwb-keys="s" style="position:relative;height:900px">
      ${toggle(['s'])}
      <div id="wrap" style="position:absolute;left:0px;top:60px;width:600px;height:500px">
        <div id="box" data-pwb-container-height="200" data-pwb-container-height-mobile="500" style="position:relative;width:600px;height:500px">
          <div data-pwb-container-root style="position:absolute;left:0px;top:0px;width:600px;height:200px">
            ${at(0, 100)}
            ${at(120, 340, ' data-pwb-show="s" data-pwb-room="s:20:100" data-pwb-room-mobile="s:20:400"')}
          </div>
        </div>
      </div>
      ${at(580, 40).replace('<div', '<div id="after"')}
    </div>`
    const media = window.matchMedia
    window.matchMedia = (query) => ({ matches: query === '(max-width: 768px)' })
    try {
      open(wide)
    } finally {
      window.matchMedia = media
    }

    expect(document.getElementById('box').getAttribute('data-pwb-container-height-mobile')).toBe('100')
    expect(top('after')).toBe('180px')
  })

  it('hides a block pinned to the screen, and a block in a box that lays its blocks out by itself', () => {
    open(`<div class="page" data-pwb-keys="s" style="position:relative;height:200px">
      ${toggle(['s'])}
      <div style="display:flex;flex-direction:column"><div id="flowing" data-pwb-show="s">In a column</div></div>
    </div>
    <div class="export-fixed"><div id="pinned" data-pwb-show="s" style="position:fixed;top:60px">Menu</div></div>`)
    expect([shown('pinned'), shown('flowing')]).toEqual([false, false])

    document.getElementById('toggle').click()
    expect([shown('pinned'), shown('flowing')]).toEqual([true, true])
  })

  it('moves nothing by hand on a page laid out in flow, which closes the gap by itself', () => {
    open(`<div class="page" data-pwb-keys="s" data-pwb-flow style="position:relative;height:300px">
      ${toggle(['s'])}
      ${at(60, 100, ' data-pwb-show="s"').replace('<div', '<div id="step"')}
      ${at(180, 100).replace('<div', '<div id="tail"')}
    </div>`)
    expect(shown('step')).toBe(false)
    expect(top('tail')).toBe('180px')
    expect(window.__pwbPageCut).toBe(0)
  })

  it('shows and hides a block by any well-formed key, "__proto__" too', () => {
    open(`<div class="page" data-pwb-keys="__proto__" style="position:relative;height:200px">
      ${toggle(['__proto__'])}
      ${at(60, 100, ' data-pwb-show="__proto__"').replace('<div', '<div id="target"')}
    </div>`)
    expect(shown('target')).toBe(false)

    document.getElementById('toggle').click()
    expect(shown('target')).toBe(true)
    document.getElementById('toggle').click()
    expect(shown('target')).toBe(false)
  })
})

describe('a box that lays its blocks out by itself, on the published page', () => {
  it('writes the keys and actions of the blocks in it', () => {
    const html = schemaToSingleHtml({ theme: {}, pages: [{
      id: 'p', name: 'Home', hiddenKeys: ['s'], components: [{
        id: 'col', type: 'container', props: { flow: 'column', gap: 16 }, styles: {}, layout: { x: 0, y: 60, w: 800, h: 250 }, children: [
          { id: 'target', type: 'text', props: { text: 'target', shownBy: ['s'] }, styles: {}, layout: { x: 0, y: 0, w: 800, h: 80 } },
          { id: 'flip', type: 'button', props: { text: 'flip', onClick: [{ do: 'toggle', keys: ['s'] }] }, styles: {}, layout: { x: 0, y: 100, w: 800, h: 40 } },
        ],
      }],
    }] }, 'Flow')

    expect(html).toContain('data-pwb-show="s"')
    expect(html).toContain('data-pwb-do="[{&quot;do&quot;:&quot;toggle&quot;,&quot;keys&quot;:[&quot;s&quot;]}]"')
  })
})

describe('the script a published page gets', () => {
  const RUNTIME = 'data-pwb-keys'

  it('is added to a page with blocks shown by keys, and to no other, even one with a script of its own', () => {
    expect(builderInteractiveTags('<div data-pwb-show="s1">Step</div>')).toContain(RUNTIME)
    expect(builderInteractiveTags('<p>Plain</p>')).not.toContain(RUNTIME)
    expect(builderInteractiveTags('<p>Plain</p><script>console.log(1)</script>')).not.toContain(RUNTIME)
  })

  it('is found however the attribute is written', () => {
    expect(builderInteractiveTags('<div DATA-PWB-SHOW="s1">Step</div>')).toContain(RUNTIME)
    expect(builderInteractiveTags('<div data-pwb-show = "s1">Step</div>')).toContain(RUNTIME)
  })

  it('is added once an editor document comes to have such blocks', () => {
    const plain = withBuilderRuntimeHtml('<!doctype html><html><head></head><body><p>Plain</p></body></html>')
    const keyed = plain.replace('<p>Plain</p>', '<div class="page" data-pwb-keys="s"><div data-pwb-show="s">Hidden</div></div>')

    expect(withBuilderRuntimeHtml(keyed)).toContain('__pwbShowReady')
    expect(withBuilderInteractiveHtml(keyed)).toContain('__pwbShowReady')
  })

  it('is not added to an HTML page shown in the editor, which has no such blocks', () => {
    expect(withBuilderRuntimeHtml('<!doctype html><html><head></head><body><p>Plain</p></body></html>')).not.toContain(RUNTIME)
    expect(withBuilderRuntimeHtml('<!doctype html><html><head></head><body><div class="page" data-pwb-keys="s"><div data-pwb-show="s">x</div></div></body></html>')).toContain('__pwbShowReady')
  })

  it('deduplicates keys before slicing limits in shownBy and pageShowAttrs', () => {
    const padded = [...Array(20).fill('dup'), 'unique_17']
    expect(shownBy({ shownBy: padded })).toEqual(['dup', 'unique_17'])
    const attrs = pageShowAttrs({ hiddenKeys: ['k1', 'k1', 'k2'], components: [] })
    expect(attrs).toContain('data-pwb-keys="k1 k2"')
  })
})
