// The conversion presses every button of a page to learn what it shows. What a
// button does comes at once or a moment later, and a button that has done nothing
// yet may still be about to: the page's own work says whether to wait.
import { test, expect } from '@playwright/test'
import { convertFidelityPage } from './convertFidelityPage.js'

test.use({ storageState: { cookies: [], origins: [] } })
test.skip(({ browserName }) => browserName !== 'chromium', 'the conversion runs use Chromium')

const all = (list) => list.flatMap((c) => [c, ...all(c.children || [])])
const page = (script, body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8">${head}<style>body { margin: 0; font: 16px/24px Arial, sans-serif; } section { padding: 20px; min-height: 1500px; } [hidden] { display: none; }</style></head>
  <body><section>${body}</section><script>${script}</script></body></html>`

// What each button of a page was taken to do, and what it should be: its own part
// shown, and no other's. `ways` says how each shows its part, by the button's name.
const ANSWERS = 'https://answers.test/'
async function learnt(tab, ways, { before = '', after = '', head = '' } = {}) {
  await tab.route(ANSWERS, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 100))
    await route.fulfill({ body: 'yes', headers: { 'access-control-allow-origin': '*' } })
  })
  const { schema } = await convertFidelityPage(tab, page(
    `const does = { ${Object.entries(ways).map(([name, how]) => `${JSON.stringify(name)}: (show, button) => { ${how} }`).join(', ')} }
     document.querySelectorAll('button').forEach((button) => {
       const part = button.nextElementSibling
       button.onclick = () => does[button.textContent](() => { part.hidden = false }, button)
     })
     ${after}`,
    before + Object.keys(ways).map((name) => `<button type="button">${name}</button><p hidden>Shown ${name}</p>`).join(''),
    head,
  ))
  const blocks = all(schema.pages[0].components)
  return {
    does: Object.fromEntries(Object.keys(ways).map((name) => [name, blocks.find((c) => c.type === 'button' && c.props.text === name).props.onClick])),
    shows: (name) => {
      const { shownBy } = blocks.find((c) => c.props.text === `Shown ${name}`).props
      expect(shownBy, name).toHaveLength(1)
      return [{ do: 'show', keys: shownBy }]
    },
  }
}

// `mine` is a timer the page took for itself before anything else ran, as libraries do.
const WAYS = {
  'at once': 'show()',
  'after a timer': 'setTimeout(show, 150)',
  'after two frames': 'requestAnimationFrame(() => requestAnimationFrame(show))',
  'after two waits in a row': '(async () => { await pause(60); await pause(60); show() })()',
  'after an answer': `fetch('${ANSWERS}').then(show)`,
  'after an answer asked for the old way': `const ask = new XMLHttpRequest(); ask.onload = show; ask.open('GET', '${ANSWERS}'); ask.send()`,
  'after three messages': 'let left = 3; const line = new MessageChannel(); const say = () => line.port2.postMessage(0); line.port1.onmessage = () => { left -= 1; if (left) say(); else show() }; say()',
  'at the third tick': 'let ticks = 0; const clock = setInterval(() => { ticks += 1; if (ticks === 3) { clearInterval(clock); show() } }, 50)',
  'when a dialog is closed': "const asked = document.querySelector('dialog'); asked.addEventListener('close', show, { once: true }); asked.show(); asked.close()",
  'as the page is scrolled': "addEventListener('scroll', show, { once: true }); scrollTo(0, scrollY ? 0 : 400)",
  'when it has moved': 'button.animate({ opacity: [0, 1] }, 100).onfinish = show',
  'after a timer of its own': 'mine(show, 100)',
  'as one view turns into another': 'document.startViewTransition(show)',
  'once it is watched': 'new ResizeObserver((_, eye) => { eye.disconnect(); show() }).observe(button)',
}
// What is not waited for is not taken for what another button does either.
const IDLE = {
  'after two messages of the window': "const heard = ({ data }) => { if (data === 2) postMessage(1, '*'); else { removeEventListener('message', heard); show() } }; addEventListener('message', heard); postMessage(2, '*')",
  'too late to wait for': 'setTimeout(show, 5000)',
  never: "button.className = 'chosen'",
}

test('what a button shows a moment after it was pressed is learnt with it', async ({ page: tab }) => {
  const { does, shows } = await learnt(tab, { ...WAYS, ...IDLE }, {
    before: '<dialog>Sure?</dialog>',
    after: 'function pause(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }',
    head: '<script>const mine = window.setTimeout.bind(window)</script>',
  })
  for (const name of Object.keys(WAYS)) expect(does[name], name).toEqual(shows(name))
  for (const name of Object.keys(IDLE)) expect(does[name], name).toBeUndefined()
})

test('what a page shows as something on it grows is learnt with the button that makes it', async ({ page: tab }) => {
  const { does, shows } = await learnt(tab, { 'as it grows': "button.style.width = '300px'", never: "button.className = 'chosen'" }, {
    after: `const grown = new ResizeObserver((list) => list.forEach(({ target }) => { if (target.style.width) target.nextElementSibling.hidden = false }))
      document.querySelectorAll('button').forEach((button) => grown.observe(button))`,
  })
  expect(does).toEqual({ 'as it grows': shows('as it grows'), never: undefined })
})

test('a button that another one writes into the page is learnt too', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const box = document.getElementById('box')
     document.querySelector('button').onclick = () => {
       box.hidden = false
       if (box.children.length) return
       box.innerHTML = '<p>An exercise</p><button type="button">Answer</button><p hidden>Forty-two</p>'
       box.querySelector('button').onclick = (event) => { event.target.nextElementSibling.hidden = false }
     }`,
    '<button type="button">Give me one</button><div id="box" hidden></div>',
  ))
  const named = (text) => all(schema.pages[0].components).find((c) => c.props.text === text).props
  const [own, box] = named('Forty-two').shownBy
  expect(named('Give me one').onClick).toEqual([{ do: 'show', keys: [box] }])
  expect(named('Answer').onClick).toEqual([{ do: 'show', keys: [own] }])
  expect(own).not.toBe(box)
})

// What each button does, with the parts it does it to by their first words.
const doings = ({ pages: [{ components }] }) => {
  const blocks = all(components)
  const words = (c) => [c.props.text, ...(c.children || []).map(words)].filter(Boolean)[0]
  const keyed = new Map(blocks.toReversed().flatMap((c) => (c.props.shownBy || []).slice(0, 1).map((key) => [key, words(c)])))
  return Object.fromEntries(blocks.filter((c) => c.type === 'button').map((c) => [c.props.text,
    (c.props.onClick || []).map((action) => `${action.do} ${action.keys.map((key) => keyed.get(key)).join(', ')}`)]))
}

test('a delayed second part belongs to the first button, even after an immediate change', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const at = (id) => document.getElementById(id)
     at('first').addEventListener('click', () => {
       at('a').hidden = false
       setTimeout(() => { at('b').hidden = false }, 120)
     }, { once: true })
     at('second').onclick = () => setTimeout(() => {}, 250)`,
    '<button id="first">First</button><p hidden id="a">Part A</p><p hidden id="b">Part B</p><button id="second">Second</button>',
  ))
  expect(doings(schema)).toEqual({ First: ['show Part A, Part B'], Second: [] })
})

test('a CSS animation ending can reveal the part belonging to a button', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const probe = document.getElementById('probe')
     document.querySelector('button').onclick = () => {
       probe.addEventListener('animationend', () => { document.querySelector('p').hidden = false }, { once: true })
       probe.className = 'go'
     }`,
    '<button>First</button><p hidden>Explanation</p><div id="probe">Animation</div>',
    '<style>@keyframes fade { from { opacity:.9 } to { opacity:1 } } .go { animation:fade 120ms linear }</style>',
  ))
  expect(doings(schema)).toEqual({ First: ['show Explanation'] })
  const part = all(schema.pages[0].components).find((c) => c.props.text === 'Explanation')
  expect(schema.pages[0].hiddenKeys).toContain(part.props.shownBy[0])
})

test('a nested action does not change what another button does on first visit', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const at = (id) => document.getElementById(id)
     let opened = false
     at('outer').onclick = () => { at('panel').hidden = !at('panel').hidden }
     at('inner').onclick = () => { opened = true; at('tip').hidden = false }
     at('other').onclick = () => { at(opened ? 'used' : 'fresh').hidden = false }`,
    `<button id="outer">Outer</button><div id="panel" hidden><p>Details</p>
       <button id="inner">Inner</button><p id="tip" hidden>Hint</p></div>
     <button id="other">Other</button><p id="used" hidden>Used</p><p id="fresh" hidden>Fresh</p>`,
  ))
  expect(doings(schema)).toEqual({ Outer: ['toggle Details'], Inner: ['show Hint'], Other: ['show Fresh'] })
})

test('the buttons inside a part that a switch opens and closes are learnt', async ({ page: tab }) => {
  const steps = `<button type="button" id="open">Solution</button>
    <div id="work" hidden><p>It goes like this</p><p class="step" hidden>Read it</p><p class="step" hidden>Draw it</p><p class="step" hidden>Solve it</p><button type="button" id="next">Next</button></div>`
  const draw = `const at = (id) => document.getElementById(id)
    let step = 0
    const draw = () => document.querySelectorAll('.step').forEach((part, i) => { part.hidden = i > step })
    at('next').onclick = () => { step = Math.min(2, step + 1); draw() }`
  // The steps are drawn once, or each time the switch is pressed.
  for (const how of ['draw(); const turn = () => {}', 'const turn = () => { step = 0; draw() }']) {
    const { schema } = await convertFidelityPage(tab, page(`${draw}; ${how}
      at('open').onclick = () => { at('work').hidden = !at('work').hidden; turn() }`, steps))
    const does = doings(schema)
    expect(does.Solution.map((action) => action.split(' ')[0]), how).toEqual(['toggle'])
    expect(does.Next, how).toEqual(['next Draw it, Solve it'])
  }

  // A page that keeps count of what is open itself: looking inside leaves it right.
  const { schema } = await convertFidelityPage(tab, page(
    `const at = (id) => document.getElementById(id)
     let open = false
     at('first').onclick = () => { open = !open; at('a').hidden = !open }
     at('second').onclick = () => { at('b').hidden = false; at('a').hidden = true }
     at('more').onclick = () => { at('rest').hidden = false }`,
    `<button type="button" id="first">First</button><div id="a" hidden><p>One</p><button type="button" id="more">More</button><p id="rest" hidden>And a half</p></div>
     <button type="button" id="second">Second</button><div id="b" hidden><p>Two</p></div>`,
  ))
  expect(doings(schema)).toEqual({ First: ['toggle One'], More: ['show And a half'], Second: ['show Two', 'hide One'] })
})

test('a button that hides something else the second time is no switch', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const at = (id) => document.getElementById(id)
     let asked = 0
     at('ask').onclick = () => { asked += 1; if (asked === 1) at('answer').hidden = false; else at('tip').hidden = true }`,
    '<p id="tip">Think first</p><button type="button" id="ask">Ask</button><p id="answer" hidden>Forty-two</p>',
  ))
  expect(doings(schema)).toEqual({ Ask: ['show Forty-two'] })
})

test('a page with hundreds of answers that show nothing is read without waiting on each', async ({ page: tab }) => {
  const started = Date.now()
  const { schema } = await convertFidelityPage(tab, page(
    `document.querySelectorAll('.answer').forEach((button) => { button.onclick = () => { button.classList.add('chosen'); setTimeout(() => button.classList.remove('chosen'), 2000) } })
     document.getElementById('more').onclick = () => { document.getElementById('part').hidden = !document.getElementById('part').hidden }`,
    `<button type="button" id="more">More</button><p id="part" hidden>The rest of it</p>
     ${Array.from({ length: 300 }, (_, i) => `<button type="button" class="answer">Answer ${i + 1}</button>`).join(' ')}`,
  ))
  const blocks = all(schema.pages[0].components)
  const part = blocks.find((c) => c.props.text === 'The rest of it')
  expect(blocks.find((c) => c.props.text === 'More').props.onClick).toEqual([{ do: 'toggle', keys: part.props.shownBy }])
  expect(blocks.filter((c) => c.type === 'button')).toHaveLength(301)
  // A sixth of a second for each, and twice over, made this more than a minute.
  expect(Date.now() - started).toBeLessThan(30_000)
})

test('the app under the frame a page is read in can be used meanwhile', async ({ page: tab }) => {
  await tab.goto('/login')
  const name = tab.getByRole('textbox', { name: /username|kullanıcı adı/i })
  await expect(name).toBeVisible()
  // Read for as long as it takes to use the app: each button is waited for.
  const source = page(
    "document.querySelectorAll('button').forEach((button) => { button.onclick = () => { setInterval(() => {}, 50) } })",
    Array.from({ length: 12 }, (_, i) => `<button type="button">Wait ${i}</button>`).join(' '),
  )
  await tab.evaluate((html) => {
    window.reading = import('/src/utils/htmlPageMeasure.js').then(({ measureHtmlPage }) => measureHtmlPage(html, { width: 1280, timeout: 60000 }))
    window.reading.then(() => { window.read = true })
  }, source)
  const frame = tab.locator('iframe[sandbox="allow-scripts"]')
  await expect(frame).toBeAttached()
  const over = await frame.boundingBox()
  const field = await name.boundingBox()
  expect(over.x <= field.x && over.x + over.width >= field.x + field.width && over.y + over.height >= field.y + field.height).toBe(true)

  await tab.mouse.click(field.x + field.width / 2, field.y + field.height / 2)
  await tab.keyboard.type('someone')
  expect(await tab.evaluate(() => window.read)).toBeUndefined()
  await expect(name).toBeFocused()
  await expect(name).toHaveValue('someone')
  expect(await tab.evaluate(async () => (await window.reading).ranScripts)).toBe(true)
  await expect(name).toHaveValue('someone')
})

test('two choices sharing a panel keep their own answer and status text', async ({ page: tab }) => {
  const { html } = await convertFidelityPage(tab, page(
    `document.querySelectorAll('button').forEach((button) => {
       button.onclick = () => {
         document.getElementById('panel').hidden = false
         document.getElementById('answer').textContent = button.textContent + ' answer'
         document.getElementById('status').textContent = 'Selected ' + button.textContent
       }
     })`,
    `<button>Short</button> <button>Long</button>
     <div id="panel" hidden><p id="answer">Placeholder</p></div><p id="status">Idle</p>`,
  ))
  const views = await tab.evaluate(async (source) => {
    const frame = document.createElement('iframe')
    const loaded = new Promise((resolve) => { frame.onload = resolve })
    frame.srcdoc = source.replace(/<link\b[^>]*>/gi, '')
    document.body.appendChild(frame)
    try {
      await loaded
      const doc = frame.contentDocument
      const text = () => doc.body.innerText.replace(/\s+/g, ' ').trim()
      const views = [text()]
      for (const choice of ['Short', 'Long', 'Short']) {
        const button = [...doc.querySelectorAll('[data-pwb-do]')].find((el) => el.textContent.trim() === choice)
        button.click()
        await new Promise((resolve) => requestAnimationFrame(resolve))
        views.push(text())
      }
      return views
    } finally {
      frame.remove()
    }
  }, html)
  expect(views).toEqual(['Short Long Idle', 'Short Long Short answer Selected Short',
    'Short Long Long answer Selected Long', 'Short Long Short answer Selected Short'])
})

test('a count of steps reads as it does when the steps are opened', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const steps = [...document.querySelectorAll('.step')]
     const count = document.getElementById('count')
     let at = 0
     const draw = () => { steps.forEach((step, i) => { step.hidden = i > at }); count.textContent = 'Step ' + (at + 1) + ' / 3' }
     document.getElementById('open').onclick = () => { at = 0; document.getElementById('work').hidden = false; draw() }
     document.getElementById('all').onclick = () => { at = 2; document.getElementById('work').hidden = false; draw() }
     document.getElementById('next').onclick = () => { if (at < 2) at += 1; draw() }`,
    `<button type="button" id="open">Show the solution</button> <button type="button" id="all">Show all of it</button>
     <div id="work" hidden><p class="step" hidden>Read it</p><p class="step" hidden>Draw it</p><p class="step" hidden>Solve it</p>
       <button type="button" id="next">Next</button><span id="count"></span></div>`,
  ))
  const blocks = all(schema.pages[0].components)
  expect(blocks.map((c) => c.props.text).filter((text) => /^Step \d/.test(text))).toEqual(['Step 1 / 3'])
  expect(blocks.find((c) => c.props.text === 'Next').props.onClick[0].do).toBe('next')
})

test('a result written beside what an answer shows is the last one, not the first that came', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const at = (id) => document.getElementById(id)
     let hinted = false
     at('hint').onclick = () => { hinted = true; at('tip').hidden = false }
     document.querySelectorAll('.answer').forEach((answer) => { answer.onclick = () => {
       at('why').hidden = false
       at('result').textContent = (answer.textContent === 'Two' ? 'Right' : 'Wrong') + (hinted ? ', with a hint' : '')
     } })
     at('again').onclick = () => { hinted = false; at('why').hidden = true; at('result').textContent = '' }`,
    `<button type="button" id="hint">Hint</button><p id="tip" hidden>It is even</p>
     <button type="button" class="answer">One</button> <button type="button" class="answer">Two</button>
     <div id="why" hidden><p>Two is the smallest prime</p><button type="button" id="again">Try again</button></div><p id="result"></p>`,
  ))
  const texts = all(schema.pages[0].components).map((c) => c.props.text)
  expect(texts.filter((text) => /^(Right|Wrong)/.test(text))).toEqual(['Right'])
})

test('a page is laid out by the rules its opening asks for, however it opens', async ({ page: tab }) => {
  const rules = async (opening) => {
    const { schema } = await convertFidelityPage(tab, `${opening}<p id="rules"></p>
      <script>document.getElementById('rules').textContent = document.compatMode + ', scripts: ' + document.scripts.length</script>`)
    return all(schema.pages[0].components).map((c) => c.props.text).find((text) => /Compat/.test(text))
  }
  const strict = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">'
  expect(await rules(`<?xml version="1.0"?>\n<!-- saved -->\n${strict}\n<html lang="en"><head></head><body>`)).toBe('CSS1Compat, scripts: 1')
  expect(await rules(`${'<!-- a note -->'.repeat(40)}<!doctype html>${'<!-- a note -->'.repeat(40)}`)).toBe('CSS1Compat, scripts: 1')
  expect(await rules('<!-- a note -->'.repeat(40))).toBe('BackCompat, scripts: 1')
})

test('a chart that a press draws anew is a chart still when it is read', async ({ page: tab }) => {
  const { schema } = await convertFidelityPage(tab, page(
    `const chart = document.querySelector('canvas')
     const draw = () => { chart.width = 300; chart.height = 150; const pen = chart.getContext('2d'); pen.fillStyle = 'rgb(200, 30, 30)'; pen.fillRect(0, 0, 300, 75) }
     draw()
     document.querySelector('button').onclick = draw`,
    '<canvas role="img" aria-label="Sales"></canvas><p><button type="button">Draw again</button></p>',
  ))
  const { src } = all(schema.pages[0].components).find((c) => c.type === 'image').props
  const colors = await tab.evaluate(async (src) => {
    const picture = new Image()
    picture.src = src
    await picture.decode()
    const pen = Object.assign(document.createElement('canvas'), { width: 300, height: 150 }).getContext('2d')
    pen.drawImage(picture, 0, 0, 300, 150)
    return [40, 110].map((y) => [...pen.getImageData(150, y, 1, 1).data])
  }, src)
  expect(colors).toEqual([[200, 30, 30, 255], [0, 0, 0, 0]])
})
