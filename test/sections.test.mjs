// loop 4 U2 (R-03, R-04, R-08, F-07; A-03): page/sections.js on the web fixtures (test/fixtures/web),
// read in a headless Chrome at 1440×900, and lib/sections.mjs:classify. Each fixture section carries a
// hand label in data-expect (parts of one section: data-expect-part); the probe never reads it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { SECTIONS } = await import(join(SKILL, 'lib', 'page.mjs'))
const { classify, classifyAll, SECTION_TYPES } = await import(join(SKILL, 'lib', 'sections.mjs'))

// the hand labels: one entry per data-expect value run (parts of one section are joined), document y-range
const LABELS = `(() => {
  const out = []
  for (const el of document.querySelectorAll('[data-expect]')) {
    const r = el.getBoundingClientRect()
    const top = Math.round(r.top + scrollY), bottom = Math.round(r.bottom + scrollY)
    const prev = out[out.length - 1]
    if (el.dataset.expectPart && el.dataset.expectPart !== '1' && prev && prev.type === el.dataset.expect) prev.bottom = bottom
    else out.push({ type: el.dataset.expect, top, bottom })
  }
  const h = document.querySelector('[data-expect-header]')?.getBoundingClientRect()
  return { labels: out, header: h ? [Math.round(h.top + scrollY), Math.round(h.bottom + scrollY)] : null }
})()`

async function read(url, width = 1440) {
  let got
  await withPage(async (send, events) => {
    await viewport(send, width, 900)
    await go(send, events, url)
    await sleep(200)
    got = { ...(await evaluate(send, SECTIONS)), expect: await evaluate(send, LABELS) }
  })
  return got
}
/** A-03 scores: the share of labels with a section of the same y-range (±8px), and of those, the share typed the same */
function score(got) {
  const typed = classifyAll(got)
  let split = 0, type = 0
  const misses = []
  for (const l of got.expect.labels) {
    const s = typed.find((x) => Math.abs(x.box[1] - l.top) <= 8 && Math.abs(x.box[1] + x.box[3] - l.bottom) <= 8)
    if (s) split++
    if (s && s.type === l.type) type++
    else misses.push(`${l.type} [${l.top}–${l.bottom}] → ${s ? s.type : 'no section'}`)
  }
  const n = got.expect.labels.length
  return { split: split / n, type: type / n, n, sections: typed.length, misses, typed }
}

describe('sections.js on the web fixtures', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'web' })
    for (const f of ['home', 'divs', 'shop', 'product', 'article']) got[f] = await read(`${server.url}/${f}.html`)
  })
  after(() => server?.close())

  for (const f of ['home', 'divs', 'shop', 'product', 'article'])
    test(`A-03 ${f}: the split and the types match the hand labels`, () => {
      const s = score(got[f])
      assert.ok(s.split >= 0.8, `A-03 split ${s.split} on ${f}: ${s.misses.join('; ')}`)
      assert.ok(s.type >= 0.7, `A-03 type ${s.type} on ${f}: ${s.misses.join('; ')}`)
      // A-03: the fixtures are built to be read exactly
      assert.equal(s.split, 1, `A-03 ${f}: ${s.misses.join('; ')}`)
      assert.equal(s.type, 1, `A-03 ${f}: ${s.misses.join('; ')}`)
      assert.equal(s.sections, s.n, `A-03 ${f}: no extra sections`)
    })

  test('R-03 the home page holds every marketing type of the vocabulary', () => {
    const types = new Set(classifyAll(got.home).map((s) => s.type))
    for (const t of ['hero', 'logo-wall', 'feature-grid', 'bento', 'showcase', 'testimonials', 'stats', 'pricing', 'faq', 'blog-list', 'newsletter', 'cta-band', 'footer']) assert.ok(types.has(t), `R-03 ${t}`)
    const all = new Set(['home', 'divs', 'shop', 'product', 'article'].flatMap((f) => classifyAll(got[f]).map((s) => s.type)))
    for (const t of SECTION_TYPES.filter((t) => t !== 'other')) assert.ok(all.has(t), `R-03 some fixture has ${t}`)
  })

  test('R-03 per section: box, padding, theme, background, bleed, content width', () => {
    const [hero, , feat, bento, show, , stats, , , , news, band, foot] = got.home.sections
    assert.deepEqual(hero.box, [0, 104, 1440, 636]) // R-03: box in document pixels
    assert.deepEqual(hero.pad, [120, 96]) // R-03: top and bottom padding to the first and last content
    assert.deepEqual(feat.pad, [96, 96])
    assert.equal(hero.contentWidth, 1152) // R-03: 1200px max-width less 24px padding each side
    assert.equal(hero.bleed, 'unpainted') // R-03: shows the page behind it
    assert.equal(show.theme, 'dark') // R-03: a dark band inside a light page
    assert.equal(show.background.color, '#0b0d12')
    assert.equal(show.bleed, 'full')
    assert.equal(stats.theme, 'light')
    assert.equal(stats.background.color, '#f9fafb')
    assert.equal(news.surface, '#eef2ff')
    assert.equal(band.bleed, 'contained') // R-03: the band is a rounded card inside the container
    assert.equal(band.theme, 'dark') // R-03: the card's indigo, not the white page behind it
    assert.equal(band.surface, '#4f46e5')
    assert.equal(foot.theme, 'dark')
    assert.equal(hero.theme, 'light')
    // div page: a photo background reads as a dark band from its white text
    assert.equal(got.divs.sections[0].background.image, true) // R-03: background image yes
    assert.equal(got.divs.sections[0].theme, 'dark')
    assert.equal(bento.theme, 'light')
  })

  test('R-03 grids: columns, gap, spans and bento', () => {
    const [, , feat, bento] = got.home.sections
    assert.deepEqual([feat.grid.columns, feat.grid.rows, feat.grid.gap], [3, 2, [32, 32]]) // R-03
    assert.equal(feat.grid.bento, false)
    assert.equal(bento.grid.columns, 4) // R-03: bento columns
    assert.equal(bento.grid.bento, true) // R-03: mixed spans
    assert.deepEqual(bento.grid.spans.slice(0, 4), [[2, 2], [1, 1], [1, 1], [2, 1]]) // R-03: column × row spans
    assert.deepEqual(bento.grid.gap, [16, 16])
  })

  test('R-03 dividers: own borders on the side they are drawn', () => {
    const f = got.home.sections.at(-1)
    assert.equal(f.dividers.top, null)
    const shopFoot = got.shop.sections.at(-1)
    assert.equal(shopFoot.dividers.top, '1px solid #eeeeee') // R-03: the shop footer's top rule
  })

  test('R-04 hero: headline size and measure, sub, CTA pair, media place, first-screen share', () => {
    const h = got.home.sections[0].hero
    assert.equal(h.headline.size, 64) // R-04
    assert.equal(h.headline.lines, 3)
    assert.ok(h.headline.measure >= 12 && h.headline.measure <= 16, `R-04 measure ${h.headline.measure} ch (max-width 14ch)`)
    assert.equal(h.headline.tracking, -1.28) // R-04: -0.02em at 64px
    assert.equal(h.sub.size, 20) // R-04: the subheading
    assert.equal(h.ctas.count, 2)
    assert.equal(h.ctas.primary.kind, 'filled') // R-04: primary by fill
    assert.equal(h.ctas.primary.fill, '#4f46e5')
    assert.equal(h.ctas.secondary.kind, 'outline') // R-04: secondary by border
    assert.equal(h.media, 'right') // R-04: media placement
    assert.equal(h.firstScreen, 0.71) // R-04: 636px of a 900px first screen, below a 104px header
    const d = got.divs.sections[0].hero
    assert.equal(d.media, 'none') // R-04: the photo is the background (a CSS image, not an element)
    assert.equal(d.headline.size, 72)
    assert.equal(d.ctas.secondary.kind, 'outline') // R-04: an inset-shadow outline counts as a border
  })

  test('R-08 header anatomy: announcement bar, height, nav items, CTA; div-only header found', () => {
    const h = got.home.header
    assert.equal(h.announcement.height, 40) // R-08: the announcement bar
    assert.equal(h.announcement.theme, 'dark')
    assert.equal(h.height, 64) // R-08: the nav row, without the bar
    assert.equal(h.navItems, 5)
    assert.equal(h.cta.kind, 'filled')
    assert.equal(h.logo, true)
    assert.equal(h.sticky, false)
    assert.equal(got.shop.header.sticky, true) // R-08: position sticky
    assert.equal(got.shop.header.announcement.height, 36)
    assert.equal(got.product.header.announcement, null)
    const dh = got.divs.header
    assert.deepEqual([dh.box[1], dh.box[1] + dh.box[3]], got.divs.expect.header) // R-08: div-only header inferred
    assert.equal(dh.navItems, 4)
  })

  test('R-08 footer anatomy: column count and legal row', () => {
    assert.equal(got.home.footer.columns, 4) // R-08
    assert.equal(got.home.footer.legal.bottom, 32) // R-08: the legal row sits 32px above the footer's end
    assert.equal(got.divs.footer.columns, 3) // R-08: div-only footer
    assert.ok(got.divs.footer.legal)
    assert.equal(got.shop.footer.columns, 3)
  })

  test('R-03 classification features carry counts, never page text', () => {
    const json = JSON.stringify(got.home.sections.map((s) => s.features))
    for (const words of ['Plan the work', 'Simple pricing', 'Fixture Inc', 'Questions']) assert.ok(!json.includes(words), `W6 ${words}`)
  })
})

describe('classify (no Chrome)', () => {
  const base = { index: 3, of: 8, landmark: null, top: 2000, heightRatio: 0.6, headings: 0, levels: {}, questions: 0, maxFont: 16, words: 12, paragraphs: 0, longParagraphs: 0, article: false, images: 0, mediaShare: 0, mediaPlace: null, logoRow: 0, prices: 0, cards: 0, cardsWith: { img: 0, price: 0, time: 0, heading: 0, quote: 0, avatar: 0 }, stats: 0, quotes: 0, details: 0, expanded: 0, forms: 0, email: 0, inputs: 0, buyForm: false, buttons: 0, links: 0, linkColumns: 0, legal: false }

  test('F-07 a section that fits no type is other, with a one-line reason from its measures', () => {
    const t = classify({ ...base, images: 2 })
    assert.equal(t.type, 'other') // F-07
    assert.match(t.reason, /^fits no type: 0 headings, 12 words, 2 pictures, no grid, 60% of a screen tall$/) // F-07: one line
    assert.ok(!t.reason.includes('\n'))
    assert.ok(t.confidence < 0.5) // F-07: a weak suggestion
  })

  test('R-03 every result is in the vocabulary with a confidence and a reason', () => {
    for (const f of [base, { ...base, details: 4 }, { ...base, logoRow: 6 }, { ...base, stats: 4 }, { ...base, landmark: 'footer' }]) {
      const t = classify(f)
      assert.ok(SECTION_TYPES.includes(t.type), `R-03 ${t.type}`)
      assert.ok(t.confidence > 0 && t.confidence <= 1)
      assert.ok(t.reason.length > 0 && t.reason.length < 120)
    }
    assert.equal(classify({ ...base, details: 4 }).type, 'faq')
    assert.equal(classify({ ...base, logoRow: 6 }).type, 'logo-wall')
    assert.equal(classify({ ...base, stats: 4 }).type, 'stats')
  })
})

test('W6 page/sections.js is read-only: no input, focus, scrolling, writes, storage, network or drawing', () => {
  const src = readFileSync(join(SKILL, 'page', 'sections.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  for (const bad of [/\.click\(/, /\.focus\(/, /scroll(To|By|IntoView)\(/, /setAttribute|removeAttribute|appendChild|insertBefore|innerHTML\s*=|\.remove\(/, /localStorage|sessionStorage|document\.cookie/, /fetch\(|XMLHttpRequest|sendBeacon/, /getContext\(/, /dispatchEvent/, /data-expect/]) assert.doesNotMatch(src, bad, `W6 ${bad}`)
})
