// When the page View runs is read for Edit. The clock and the page are the
// test's own; what counts is which changes were read, and when.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reportPageState, STATE_REPORTER_SCRIPT } from './htmlStateReporter.js'

let page
let frame
let readings

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] })
  const started = performance.now()
  const taken = []
  const heard = {}
  readings = taken
  page = document.implementation.createHTMLDocument('')
  page.head.innerHTML = '<style>h1{color:red}</style>'
  page.body.innerHTML = '<h1>Title</h1><p id="line">Opening…</p><ul id="list"></ul>'
  frame = {
    document: page,
    performance,
    MutationObserver,
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (...args) => clearTimeout(...args),
    addEventListener: (name, listener) => { (heard[name] ||= []).push(listener) },
    fire: (name) => heard[name].forEach((listener) => listener()),
    parent: { postMessage: (message, target) => taken.push({ at: performance.now() - started, target, ...message }) },
  }
})
afterEach(() => vi.useRealTimers())

const line = () => page.getElementById('line')
const pass = (ms) => vi.advanceTimersByTimeAsync(ms)
const times = () => readings.map((reading) => reading.at)

describe('the first reading of a page', () => {
  it('is taken once the page has been quiet for a moment, with its CSS and its document', async () => {
    reportPageState(frame, 10_000)
    for (let dots = 0; dots < 3; dots += 1) {
      await pass(100)
      line().textContent += '.'
    }
    await pass(1000)
    expect(times()).toEqual([650])
    expect(readings[0]).toMatchObject({ type: 'pwb-live-state', styles: ['h1{color:red}'], target: '*' })
    expect(readings[0].html).toContain('<p id="line">Opening…...</p>')
  })

  it('does not wait for an element that never stops changing', async () => {
    reportPageState(frame, 10_000)
    page.body.className = 'ready'
    setInterval(() => { line().textContent = String(performance.now()) }, 100)
    await pass(1200)
    // It starts at 100 and is waited for until 800 ms later; then 350 of quiet from the last wait, at 800.
    expect(times()).toEqual([1150])
    expect(readings[0].html).toContain('<body class="ready">')
  })

  it('waits for elements that come in one after another, each for a moment', async () => {
    page.getElementById('list').innerHTML = '<li></li><li></li><li></li><li></li>'
    reportPageState(frame, 10_000)
    for (const [index, item] of [...page.querySelectorAll('li')].entries()) {
      for (let step = 1; step <= 5; step += 1) setTimeout(() => { item.style.opacity = String(step / 5) }, index * 300 + step * 50)
    }
    await pass(1600)
    // The last one is fully there at 1150.
    expect(times()).toEqual([1500])
    expect(readings[0].html.match(/opacity: 1;/g)).toHaveLength(4)
  })

  it('is taken after two seconds of a page that keeps adding to itself', async () => {
    reportPageState(frame, 10_000)
    setInterval(() => {
      const flake = page.createElement('li')
      page.getElementById('list').append(flake)
      setTimeout(() => { flake.className = 'down' }, 150)
    }, 100)
    await pass(2050)
    expect(times()).toEqual([2000])
  })
})

describe('later readings of a page', () => {
  const tick = () => setInterval(() => { line().textContent = String(performance.now()) }, 500)

  it('are taken further and further apart where the page changes by itself', async () => {
    reportPageState(frame, 10_000)
    tick()
    // There used to be one for every change: ten in this time, each the whole document.
    await pass(5250)
    expect(times()).toEqual([350, 850, 1850, 3350])
    await pass(10_000)
    expect(times().slice(4)).toEqual([6150, 9150, 12150, 15150])
  })

  it('are not kept waiting when someone is using the page', async () => {
    reportPageState(frame, 10_000)
    tick()
    await pass(20_100)
    frame.fire('pointerdown')
    page.querySelector('h1').className = 'open'
    await pass(1000)
    expect(readings.find((reading) => reading.html.includes('<h1 class="open">')).at).toBe(20_450)
  })

  it('say nothing when nothing changed', async () => {
    reportPageState(frame, 10_000)
    await pass(1000)
    page.querySelector('h1').className = 'x'
    await pass(0)
    page.querySelector('h1').removeAttribute('class')
    await pass(5000)
    expect(times()).toEqual([350])
  })
})

describe('what is read', () => {
  it('leaves out the editor\'s own stylesheets, and a document too large to carry', async () => {
    page.head.insertAdjacentHTML('beforeend', '<style data-builder-runtime-style>i{}</style><style>b{}</style>')
    reportPageState(frame, 100)
    await pass(400)
    expect(readings[0]).toMatchObject({ styles: ['h1{color:red}', 'b{}'], html: '' })
  })

  it('is written into the page as a script that needs nothing but its window', async () => {
    const source = STATE_REPORTER_SCRIPT.replace(/^<script data-pwb-state-reporter>/, '').replace(/<\/script>$/, '')
    expect(source).not.toMatch(/<\/|<!--/)
    new Function('window', source)(frame)
    await pass(400)
    expect(readings[0].html).toContain('<h1>Title</h1>')
  })
})
