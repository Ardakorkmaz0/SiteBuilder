// The steps of Undo and Redo for the pages that are HTML documents, newest last.
//
// A step is the document as it was. Kept whole, fifty steps of a 2 MB page are a
// hundred megabytes, and twice that for a page with a ş or a ğ in it, as the
// browser then keeps two bytes a letter. An edit changes one place, so only the
// newest step of each page is whole: an older one is what differs from the next
// newer step of the same page. Steps are only ever taken from the end, where the
// whole one is, so each can be put together from the step taken before it.
const MOST_STEPS = 50
// Letters, not bytes: about 40 MB. Reached by steps that change a large page all
// over (another template, a theme), as these share nothing with each other.
const MOST_LETTERS = 20 * 1024 * 1024
const ALWAYS_KEPT = 10

const PIECE = 4096

function sameFromStart(a, b) {
  const most = Math.min(a.length, b.length)
  let at = 0
  while (at + PIECE <= most && a.slice(at, at + PIECE) === b.slice(at, at + PIECE)) at += PIECE
  while (at < most && a.charCodeAt(at) === b.charCodeAt(at)) at += 1
  return at
}

function sameFromEnd(a, b, most) {
  let count = 0
  while (count + PIECE <= most
    && a.slice(a.length - count - PIECE, a.length - count) === b.slice(b.length - count - PIECE, b.length - count)) count += PIECE
  while (count < most && a.charCodeAt(a.length - count - 1) === b.charCodeAt(b.length - count - 1)) count += 1
  return count
}

// A slice of a string can hold on to all of it: written out and read back, it
// is a string of its own.
const ownCopy = (text) => JSON.parse(JSON.stringify(text))

function difference(older, newer) {
  const start = sameFromStart(older, newer)
  const end = sameFromEnd(older, newer, Math.min(older.length, newer.length) - start)
  return { start, end, middle: ownCopy(older.slice(start, older.length - end)) }
}

const putTogether = ({ start, end, middle }, newer) => newer.slice(0, start) + middle + newer.slice(newer.length - end)

const isWhole = (text) => typeof text === 'string'
const letters = (step) => Object.values(step.texts).reduce((sum, text) => sum + (isWhole(text) ? text : text.middle).length, 0)

// The list with each page's newest text in `pages` replaced by what `change`
// makes of it.
function withNewest(list, pages, change) {
  const left = new Set(pages)
  const next = [...list]
  for (let index = next.length - 1; index >= 0 && left.size; index -= 1) {
    const here = [...left].filter((id) => Object.hasOwn(next[index].texts, id))
    if (!here.length) continue
    const texts = { ...next[index].texts }
    for (const id of here) {
      texts[id] = change(id, texts[id])
      left.delete(id)
    }
    next[index] = { ...next[index], texts }
  }
  return next
}

/** Add a step: `{ pageId, html, at }` for one page, or `{ documents, at }` for
 *  a change made to several pages at once. Returns the new list. */
export function addHtmlStep(list, { pageId, html, documents, at }) {
  const texts = documents ? { ...documents } : { [pageId]: html }
  const steps = withNewest(list, Object.keys(texts), (id, older) => difference(older, texts[id]))
  steps.push({ at, several: !!documents, texts })
  let total = steps.reduce((sum, step) => sum + letters(step), 0)
  let from = 0
  while (steps.length - from > MOST_STEPS || (steps.length - from > ALWAYS_KEPT && total > MOST_LETTERS)) {
    total -= letters(steps[from])
    from += 1
  }
  return from ? steps.slice(from) : steps
}

/** Take the newest step: the step as it was added, and the list without it. */
export function takeHtmlStep(list) {
  const { at, several, texts } = list[list.length - 1]
  const rest = withNewest(list.slice(0, -1), Object.keys(texts), (id, older) => putTogether(older, texts[id]))
  const [[pageId, html]] = Object.entries(texts)
  return { step: several ? { documents: texts, at } : { pageId, html, at }, rest }
}
