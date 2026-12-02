// Undo for the pages that are HTML documents. Each step has to come back as it
// was, letter for letter, while only the newest of a page is kept whole.
import { describe, expect, it } from 'vitest'
import { addHtmlStep, takeHtmlStep } from './htmlHistory.js'

const letters = (list) => list.reduce((sum, step) => sum + Object.values(step.texts)
  .reduce((inner, text) => inner + (typeof text === 'string' ? text : text.middle).length, 0), 0)
function takeAll(list) {
  const steps = []
  for (let left = list; left.length;) {
    const { step, rest } = takeHtmlStep(left)
    steps.push(step)
    left = rest
  }
  return steps
}

describe('the steps of an HTML page', () => {
  it('come back newest first, as they were added', () => {
    const added = [
      { pageId: 'home', html: '<h1>Olive</h1><p>One</p>', at: 1 },
      { pageId: 'about', html: '', at: 2 },
      { pageId: 'home', html: '<h1>Olive</h1><p>Öne ğüşi</p>', at: 3 },
      { documents: { home: '<h1>Ol</h1>', about: '<h2>About</h2>' }, at: 4 },
      { pageId: 'home', html: '<h1>Olive oil</h1><p>One 🌿</p>', at: 5 },
      { pageId: 'about', html: '<h2>About us</h2>', at: 6 },
    ]
    expect(takeAll(added.reduce(addHtmlStep, []))).toEqual([...added].reverse())
  })

  it('come back after edits anywhere in a long page, with steps taken and added in between', () => {
    let seed = 7
    const random = (most) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % most }
    const page = { a: 'ab'.repeat(6000), b: 'şğ'.repeat(5000) }
    let list = []
    const whole = []
    for (let at = 1; at <= 400; at += 1) {
      if (whole.length && random(4) === 0) {
        const { step, rest } = takeHtmlStep(list)
        expect(step).toEqual(whole.pop())
        list = rest
        continue
      }
      const id = random(2) ? 'a' : 'b'
      const from = random(page[id].length)
      page[id] = page[id].slice(0, from) + 'x'.repeat(random(30)) + page[id].slice(from + random(5000 / 10))
      const step = { pageId: id, html: page[id], at }
      list = addHtmlStep(list, step)
      whole.push(step)
      if (whole.length > 50) whole.shift()
      expect(list).toHaveLength(whole.length)
    }
    expect(takeAll(list)).toEqual([...whole].reverse())
  })

  it('of a 2 MB page take little more room than the page itself, all fifty of them', () => {
    const body = 'lorem '.repeat(350_000)
    let list = []
    for (let at = 1; at <= 60; at += 1) list = addHtmlStep(list, { pageId: 'home', html: `${body}<h1>Title ${at}</h1>${body.slice(0, 100)}`, at })
    expect(list).toHaveLength(50)
    expect(letters(list)).toBeLessThan(body.length + 1000)
    expect(takeAll(list).at(-1).html).toBe(`${body}<h1>Title 11</h1>${body.slice(0, 100)}`)
  })

  it('are dropped from the oldest when they share nothing and grow too large, but never the last ten', () => {
    const all = (letter) => letter.repeat(3 * 1024 * 1024)
    let list = []
    for (let at = 1; at <= 15; at += 1) list = addHtmlStep(list, { pageId: 'home', html: all(String.fromCharCode(96 + at)), at })
    expect(takeAll(list).map((step) => step.at)).toEqual([15, 14, 13, 12, 11, 10, 9, 8, 7, 6])
  })
})
