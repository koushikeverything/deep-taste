// loop 4 U7 (R-10, R-11; A-05, W6, W7): lib/voice.mjs (patterns only) and lib/quality.mjs, on
// synthetic blocks and on the web fixtures through page/copy.js and page/quality.js.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, describe, test } from 'node:test'
import { FIX, SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { COPY, QUALITY } = await import(join(SKILL, 'lib', 'page.mjs'))
const { voice, caseOf } = await import(join(SKILL, 'lib', 'voice.mjs'))
const { quality, contrast } = await import(join(SKILL, 'lib', 'quality.mjs'))
const { makeFont } = await import(pathToFileURL(join(FIX, 'make-font.mjs')).href)

const words = (s) => String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
/** W7: the 8-word runs of a text */
const runs8 = (s) => {
  const w = words(s)
  const out = new Set()
  for (let i = 0; i + 8 <= w.length; i++) out.add(w.slice(i, i + 8).join(' '))
  return out
}
/** every string leaf of a value */
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [])
const LABELS = new Set(['sentence', 'title', 'upper', 'lower', 'mixed'])
/** W6/W7: the output shares no 8-word run with the input, and its only strings are the module's own labels */
function assertNoCopy(out, blocks) {
  const input = new Set(blocks.flatMap((b) => [...runs8(b.text)]))
  const shared = [...runs8(strings(out).join(' ') + ' ' + JSON.stringify(out))].filter((r) => input.has(r))
  assert.deepEqual(shared, [], 'W7: no run of 8 consecutive words from the page')
  for (const s of strings(out)) assert.ok(LABELS.has(s), `W6: output string ${JSON.stringify(s)} is a label`)
}

describe('voice (no Chrome)', () => {
  test('R-10 case per text', () => {
    assert.equal(caseOf('Plan the work and ship it'), 'sentence') // R-10
    assert.equal(caseOf('Plan the Work and Ship It'), 'title')
    assert.equal(caseOf('NEW RELEASE'), 'upper')
    assert.equal(caseOf('get started'), 'lower')
    assert.equal(caseOf('Built for teams at Acme and Globex'), 'sentence') // R-10: a few names stay sentence case
    assert.equal(caseOf('—'), null)
  })

  const blocks = [
    { role: 'eyebrow', text: 'NEW RELEASE' },
    { role: 'heading', text: 'Plan the Work, Ship the Product' },
    { role: 'heading', text: 'Why Teams Switch' },
    { role: 'heading', text: 'Ready to Start?' },
    { role: 'body', text: 'We built this for you. It saves your team 4x the time. Over 10k teams use it every day across 120 countries and every time zone.' },
    { role: 'body', text: '“The best tool we have ever adopted,” says a customer of ours who leads a team of engineers.' },
    { role: 'body', text: 'Plans from $8 per user. Uptime is 99.9% over the year.' },
    { role: 'cta', text: 'Get started' },
    { role: 'cta', text: 'Book a demo →' },
    { role: 'cta', text: 'Start my free trial' },
    { role: 'cta', text: 'Pricing' },
  ]
  const v = voice(blocks)

  test('R-10 headings: case style, length, ending', () => {
    assert.equal(v.headings.count, 3)
    assert.equal(v.headings.case.main, 'title') // R-10: title case
    assert.deepEqual(v.headings.words, { mean: 4, median: 3, p90: 6, max: 6 })
    assert.equal(v.headings.ending.question, 0.33)
  })

  test('R-10 body: sentence length, person', () => {
    assert.equal(v.body.sentences, 6) // R-10
    assert.equal(v.body.sentenceWords.max, 18) // R-10: the quoted sentence
    assert.equal(v.body.secondPerson, 0.33)
    assert.equal(v.body.firstPersonPlural, 0.67)
  })

  test('R-10 CTAs: verb-first, first person, arrows, free', () => {
    assert.equal(v.ctas.count, 4)
    assert.equal(v.ctas.verbFirst, 0.75) // R-10: Get, Book, Start; not Pricing
    assert.equal(v.ctas.firstPerson, 0.25) // R-10: "my"
    assert.equal(v.ctas.arrow, 0.25)
    assert.equal(v.ctas.free, 0.25)
    assert.equal(v.ctas.case.main, 'sentence')
  })

  test('R-10 eyebrows and numbers as proof', () => {
    assert.deepEqual([v.eyebrows.count, v.eyebrows.perHeading, v.eyebrows.case.main], [1, 0.33, 'upper']) // R-10: eyebrow use
    assert.deepEqual([v.numbers.percent, v.numbers.currency, v.numbers.multiplier, v.numbers.large], [1, 1, 1, 1]) // R-10: numbers and proof
    assert.equal(v.proof.quoted, 1)
  })

  test('W6 W7 patterns only: no run of 8 words from the input, no input string in the output', () => {
    assertNoCopy(v, blocks)
    assert.ok(!JSON.stringify(v).includes('Plan the'))
    assertNoCopy(voice([]), [])
  })
})

describe('quality (no Chrome)', () => {
  test('R-11 contrast ratios and WCAG levels', () => {
    assert.equal(contrast('#000000', '#ffffff'), 21) // R-11
    assert.equal(contrast('#777777', '#ffffff'), 4.48)
    assert.equal(contrast('#ffffff', '#777777'), 4.48) // order does not matter
    const q = quality({ pairs: [{ role: 'body', fg: '#777777', bg: '#ffffff', size: 16, weight: 400, count: 3 }, { role: 'h1', fg: '#777777', bg: '#ffffff', size: 48, weight: 700, count: 1 }], fonts: { files: ['woff2', 'woff2'], faces: 2 }, images: ['webp', 'jpg', 'avif', 'png'], drawn: { area: 0.1, firstScreen: 0.6 }, focus: { rules: 3 } })
    assert.deepEqual(q.contrast.map((c) => [c.role, c.level, c.large]), [['body', 'fail', false], ['h1', 'AA', true]]) // R-11: 4.48 fails body text, passes large
    assert.deepEqual(q.failing, ['body'])
    assert.deepEqual([q.fontFiles, q.fontFormats, q.imageFormats, q.modernImages, q.focusRules], [2, { woff2: 2 }, { webp: 1, jpg: 1, avif: 1, png: 1 }, 0.5, 3])
  })
})

describe('copy.js, voice, quality.js on fixtures', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'web', routes: { '/fixture.ttf': () => ({ type: 'font/ttf', body: makeFont('Taste Display') }), '/img/photo.jpg': () => ({ type: 'image/jpeg', body: readFileSync(join(FIX, 'web', 'img', 'photo.png')) }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      for (const f of ['home', 'article', 'divs', 'type', 'media', 'effects']) {
        await go(send, events, `${server.url}/${f}.html`)
        await sleep(300)
        got[f] = { copy: await evaluate(send, COPY), quality: await evaluate(send, QUALITY), text: await evaluate(send, 'document.body.innerText') }
      }
    })
  })
  after(() => server?.close())

  test('W7 voice on each fixture shares no run of 8 words with the fixture text', () => {
    for (const f of ['home', 'article', 'divs', 'type']) {
      const v = voice(got[f].copy.blocks)
      assertNoCopy(v, [...got[f].copy.blocks, { text: got[f].text }]) // W7: against the blocks and the whole page text
    }
  })

  test('R-10 the home fixture\'s voice', () => {
    const v = voice(got.home.copy.blocks)
    assert.equal(v.headings.case.main, 'sentence') // R-10
    assert.equal(v.ctas.verbFirst, 1) // R-10: every CTA opens with a verb
    assert.ok(v.ctas.count >= 6)
    assert.ok(v.numbers.percent >= 1 && v.numbers.currency >= 3) // R-10: stats and prices as proof
    assert.equal(voice(got.article.copy.blocks).eyebrows.count, 1) // R-10: the article's eyebrow
    assert.ok(voice(got.article.copy.blocks).body.sentenceWords.mean >= 9)
  })

  test('R-11 contrast of the main text pairs on the home fixture', () => {
    const q = quality(got.home.quality)
    const row = (r) => q.contrast.find((c) => c.role === r)
    assert.deepEqual([row('body').fg, row('body').bg, row('body').ratio, row('body').level], ['#111827', '#ffffff', 17.74, 'AAA']) // R-11
    assert.deepEqual([row('button').fg, row('button').bg, row('button').level], ['#ffffff', '#4f46e5', 'AA']) // R-11: filled CTA text on its fill
    assert.deepEqual([row('footer').bg, row('footer').level], ['#0b0d12', 'AAA']) // R-11: the dark footer, composited
    assert.equal(q.focusRules, 0) // R-11: no focus styles authored on the fixture
  })

  test('R-11 font files, image formats and drawn share', () => {
    assert.equal(quality(got.home.quality).fontFiles, 0) // R-11: system fonts only
    const t = quality(got.type.quality)
    assert.deepEqual([t.fontFiles, t.fontFormats, t.faces], [1, { ttf: 1 }, 1]) // R-11: the one @font-face file
    const m = quality(got.media.quality)
    assert.deepEqual(m.imageFormats, { jpg: 3, png: 2, svg: 8 }) // R-11: formats from currentSrc
    assert.ok(m.drawn.firstScreen >= 0.7, `R-11 drawn first screen ${m.drawn.firstScreen}`) // R-11: the WebGL hero fills the first screen
    assert.ok(m.drawn.area > 0 && m.drawn.area < 0.5)
    assert.equal(quality(got.effects.quality).focusRules, 0)
  })
})

test('W6 page/copy.js and page/quality.js are read-only', () => {
  for (const f of ['copy', 'quality']) {
    const src = readFileSync(join(SKILL, 'page', `${f}.js`), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    for (const bad of [/\.click\(/, /\.focus\(/, /scroll(To|By|IntoView)\(/, /setAttribute|removeAttribute|appendChild|insertBefore|innerHTML\s*=|\.remove\(/, /localStorage|sessionStorage|document\.cookie/, /fetch\(|XMLHttpRequest|sendBeacon/, /getContext\(|toDataURL|getImageData/, /dispatchEvent/]) assert.doesNotMatch(src, bad, `W6 ${f}.js ${bad}`)
  }
})
