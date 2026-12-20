// loop 4 U4 (R-05, R-02, F-03; A-04, W5): lib/fluid.mjs (the DevTools allow-list, authored type through
// CSS.getMatchedStylesForNode, @media breakpoints, the clamp fit) and page/type.js (text roles, display
// details, prose roles, text effects). The cross-origin fixture serves its stylesheet from a second
// local port, so in-page cssRules throws and only the DevTools route can read it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, describe, test } from 'node:test'
import { FIX, SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { TYPE } = await import(join(SKILL, 'lib', 'page.mjs'))
const { cssSend, CSS_ALLOW, authored, mediaQueries, fit, resolveVars } = await import(join(SKILL, 'lib', 'fluid.mjs'))
const { makeFont } = await import(pathToFileURL(join(FIX, 'make-font.mjs')).href)

const WIDTHS = [375, 768, 1024, 1280, 1440, 1920]
const clampAt = (min, a, b, max) => (w) => Math.min(max, Math.max(min, a + (b * w) / 100))
/** what a fit result gives at width w */
const fitAt = (f, w) => (f.slope === null ? NaN : Math.min(f.max, Math.max(f.min, f.intercept + (f.slope * w) / 100)))
const within1 = (f, samples) => samples.every((s) => Math.abs(fitAt(f, s.width) - s.px) <= 1)

describe('cssSend (W5)', () => {
  test('W5 only the read-only CSS and DOM methods pass; anything else throws before it reaches Chrome', async () => {
    const calls = []
    const s = cssSend(async (m) => (calls.push(m), {}))
    for (const m of CSS_ALLOW) await s(m)
    assert.deepEqual(calls, [...CSS_ALLOW]) // W5: the allow-list passes through
    for (const bad of ['Runtime.evaluate', 'DOM.setAttributeValue', 'DOM.setOuterHTML', 'DOM.removeNode', 'CSS.setStyleTexts', 'CSS.addRule', 'CSS.setMediaText', 'Page.navigate', 'Input.dispatchMouseEvent', 'DOM.focus', 'CSS.getPlatformFontsForNode', 'Network.getResponseBody'])
      assert.throws(() => s(bad), /not on the read-only DevTools allow-list \(W5\)/, `W5 ${bad}`)
    assert.equal(calls.length, CSS_ALLOW.length) // W5: nothing refused reached send
    assert.deepEqual([...CSS_ALLOW].sort(), ['CSS.enable', 'CSS.getMatchedStylesForNode', 'CSS.getMediaQueries', 'DOM.describeNode', 'DOM.enable', 'DOM.getDocument', 'DOM.querySelector', 'DOM.querySelectorAll']) // W5: the list itself
    assert.ok(Object.isFrozen(CSS_ALLOW))
  })

  test('R-05 var() resolves through custom properties, with fallbacks and nesting', () => {
    const vars = new Map([['--a', 'clamp(1rem, 2vw, 3rem)'], ['--b', 'var(--a)']])
    assert.equal(resolveVars('var(--b)', vars), 'clamp(1rem, 2vw, 3rem)') // R-05: nested
    assert.equal(resolveVars('var(--missing, 1.25)', vars), '1.25') // R-05: fallback
    assert.equal(resolveVars('calc(var(--a) + 2px)', vars), 'calc(clamp(1rem, 2vw, 3rem) + 2px)')
    assert.equal(resolveVars('var(--missing)', vars), 'var(--missing)') // R-05: unknown stays as written
  })
})

describe('fit (A-04)', () => {
  test('A-04 a clamp reproduces synthetic sizes within ±1px at the six widths', () => {
    for (const [min, a, b, max] of [[32, 16, 4, 80], [16, 14, 0.25, 20], [40, 8, 6, 96], [24, 10.5, 2.75, 72]]) {
      const f0 = clampAt(min, a, b, max)
      const samples = WIDTHS.map((width) => ({ width, px: Math.round(f0(width) * 100) / 100 }))
      const f = fit(samples)
      assert.ok(f.value?.startsWith('clamp('), `A-04 ${f.description}`)
      assert.ok(within1(f, samples), `A-04 ${JSON.stringify(samples)} → ${f.value}`)
      assert.ok(f.maxError <= 1)
      assert.equal(f.fitted, true) // F-03: always marked as fitted
      assert.match(f.value, /^clamp\(\d+(\.\d+)?px, -?[\d.]+vw [+-] [\d.]+px, \d+(\.\d+)?px\)$/) // one unit: px and vw
    }
  })

  test('A-04 measured sizes are whole pixels: the fit still holds within ±1px', () => {
    const samples = WIDTHS.map((width) => ({ width, px: Math.round(clampAt(36, 20.3, 3.3, 88)(width)) }))
    const f = fit(samples)
    assert.ok(f.value && within1(f, samples), `A-04 ${f.description}`)
  })

  test('R-05 a size that never changes is one value; samples in any order', () => {
    assert.equal(fit(WIDTHS.map((width) => ({ width, px: 16 }))).value, '16px') // R-05
    const f = fit([1920, 375, 1024, 768, 1440, 1280].map((width) => ({ width, px: clampAt(32, 16, 4, 80)(width) })))
    assert.ok(f.value?.startsWith('clamp(32px'))
  })

  test('A-04 a size that steps at breakpoints gets a piecewise description, not a wrong clamp', () => {
    const samples = [[375, 32], [768, 32], [1024, 48], [1280, 48], [1440, 64], [1920, 64]].map(([width, px]) => ({ width, px }))
    const f = fit(samples)
    assert.equal(f.value, null) // A-04: no single clamp within ±1px
    assert.deepEqual(f.piecewise, [{ from: 375, to: 768, value: '32px' }, { from: 1024, to: 1280, value: '48px' }, { from: 1440, to: 1920, value: '64px' }])
    assert.equal(f.description, '375–768: 32px; 1024–1280: 48px; 1440–1920: 64px')
  })
})

describe('authored type, media queries and the fit on a cross-origin fixture (A-04, F-03)', { skip: needsChrome }, () => {
  let sheet, page
  const got = { samples: [], lead: [] }
  before(async () => {
    sheet = await serve({ root: 'web' })
    page = await serve({ root: 'web', routes: { '/fluid.html': () => ({ body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fluid</title><link rel="stylesheet" href="${sheet.url}/fluid-cross.css"><style>body{margin:0}.lead{font-size:clamp(18px, 1.2vw + 12px, 26px)}</style></head><body><main><h1>Plan the work, ship it</h1><h2>Sub heading</h2><p>Body text</p><div class="lead"><span>Inherited size</span></div><div class="wide-only">Wide</div></main></body></html>` }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, page.url + '/fluid.html')
      await sleep(200)
      got.inPage = await evaluate(send, `(() => { try { return document.styleSheets[0].cssRules.length } catch (e) { return e.name } })()`)
      got.h1 = await authored(send, 'h1')
      got.h2 = await authored(send, 'h2')
      got.span = await authored(send, '.lead > span')
      got.none = await authored(send, '.does-not-exist')
      got.media = await mediaQueries(send)
      got.type = await evaluate(send, TYPE)
      got.viaRole = await authored(send, got.type.roles.h1.selector)
      for (const width of WIDTHS) {
        await viewport(send, width, 900)
        await sleep(50)
        got.samples.push({ width, px: await evaluate(send, `parseFloat(getComputedStyle(document.querySelector('h1')).fontSize)`) })
        got.lead.push({ width, px: await evaluate(send, `parseFloat(getComputedStyle(document.querySelector('.lead span')).fontSize)`) })
      }
    })
  })
  after(async () => {
    await page?.close()
    await sheet?.close()
  })

  test('F-03 the page cannot read the cross-origin stylesheet in-page', () => {
    assert.equal(got.inPage, 'SecurityError') // F-03: in-page cssRules throws
  })

  test('A-04 authored() returns the clamp() through DevTools, var() resolved, with origin and selector', () => {
    const fs = got.h1['font-size']
    assert.equal(fs.value, 'var(--step-5)') // A-04: as written
    assert.equal(fs.resolved, 'clamp(2rem, 1rem + 4vw, 5rem)') // A-04: the authored clamp, through :root's custom property
    assert.equal(fs.origin, 'regular') // R-05: an author sheet, not the browser's
    assert.equal(fs.selector, 'h1')
    assert.deepEqual(fs.media, [])
    assert.equal(fs.from, 'self')
    assert.equal(got.h1['letter-spacing'].resolved, '-0.02em') // R-05: tracking
    assert.equal(got.h1['line-height'].resolved, '1.1') // R-05: var() fallback inside a custom property
    assert.equal(got.viaRole['font-size'].resolved, 'clamp(2rem, 1rem + 4vw, 5rem)') // R-05: type.js's selector feeds authored()
    assert.equal(got.none, null)
  })

  test('R-05 the winning rule carries its @media; the others that matched are candidates', () => {
    const fs = got.h2['font-size']
    assert.equal(fs.value, '3rem') // R-05: at 1440 the 1024px rule wins
    assert.deepEqual(fs.media, ['(min-width: 1024px)'])
    assert.deepEqual(fs.candidates.map((c) => c.value), ['1.5em', '2rem', '2.5rem', '3rem']) // R-05: UA, base, 768, 1024
  })

  test('R-05 an inherited size is read from the ancestor that sets it', () => {
    const fs = got.span['font-size']
    assert.equal(fs.from, 'inherited')
    assert.match(fs.resolved, /^clamp\(18px, (1\.2vw \+ 12px|12px \+ 1\.2vw), 26px\)$/) // R-05 (Chrome may reorder the sum of a same-origin sheet)
    assert.equal(fs.selector, '.lead')
  })

  test('R-02 mediaQueries lists the authored breakpoints, cross-origin included', () => {
    assert.deepEqual(got.media.breakpoints, [768, 1024]) // R-02: min-width 768 and 1024; max-width 767.98 → 768
    assert.deepEqual(got.media.queries.map((q) => q.text), ['(min-width: 768px)', '(min-width: 1024px)', '(max-width: 767.98px)'])
    assert.equal(got.media.queries[2].active, false)
  })

  test('A-04 the fit reproduces the measured headline at all six widths within ±1px', () => {
    assert.deepEqual(got.samples.map((s) => s.px), [32, 46.72, 56.96, 67.2, 73.6, 80]) // the clamp at work
    const f = fit(got.samples)
    assert.ok(f.value, f.description)
    assert.ok(within1(f, got.samples), `A-04 ${f.value}`)
    assert.equal(f.min, 32)
    assert.equal(f.max, 80)
    const g = fit(got.lead)
    assert.ok(g.value && within1(g, got.lead), `A-04 ${g.description}`)
  })
})

describe('type.js: text roles, display details, prose roles and effects (R-05)', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'web', routes: { '/fixture.ttf': () => ({ type: 'font/ttf', body: makeFont('Taste Display') }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      for (const f of ['type', 'article', 'home']) {
        await go(send, events, `${server.url}/${f}.html`)
        await sleep(300)
        got[f] = await evaluate(send, TYPE)
      }
    })
  })
  after(() => server?.close())

  test('R-05 display and h1: size, tracking, wrap, measure, axes, features and the face that rendered', () => {
    const { display, h1 } = got.type.roles
    assert.equal(display.selector, 'body > div > h1')
    assert.equal(h1.size, 80)
    assert.deepEqual(h1.tracking, { px: -2.4, em: -0.03 }) // R-05: letter spacing at this size
    assert.equal(h1.wrap, 'balance') // R-05: text-wrap
    assert.ok(h1.measure > 0 && h1.measure <= 12, `R-05 measure ${h1.measure}`) // R-05: max-width 12ch
    assert.equal(h1.variation, '"wght" 650') // R-05: variable axes
    assert.match(h1.features, /"ss01"/) // R-05: font-feature-settings
    assert.deepEqual(h1.face, { name: 'Taste Display', web: true }) // R-05: the web face that loaded
    assert.deepEqual(got.type.roles.h2.face, { name: 'Helvetica', web: false })
  })

  test('R-05 body and eyebrow', () => {
    const { body, eyebrow } = got.type.roles
    assert.equal(body.size, 17)
    assert.equal(body.wrap, 'pretty')
    assert.ok(body.measure >= 50 && body.measure <= 66, `R-05 body measure ${body.measure} (max-width 60ch)`)
    assert.equal(eyebrow.count, 2) // R-05: eyebrow labels above headings
    assert.equal(eyebrow.transform, 'uppercase')
    assert.deepEqual(eyebrow.tracking, { px: 1.56, em: 0.12 })
  })

  test('R-05 text effects: gradient text, outlined text, highlighted words, mixed families', () => {
    const e = got.type.effects
    assert.equal(e.gradientText, 1) // R-05: background-clip text
    assert.equal(e.stroke, 1) // R-05: -webkit-text-stroke
    assert.deepEqual(e.highlights.filter((h) => h.in === 'h1').map((h) => h.kind), ['colour', 'family+italic']) // R-05: highlighted words
    assert.ok(e.highlights.some((h) => h.in === 'h2' && /background/.test(h.kind))) // R-05: a marked word
    assert.equal(e.mixedFamilies, 1) // R-05: two families in one headline
  })

  test('R-05 prose roles on an article page only', () => {
    const p = got.article.prose
    assert.deepEqual(Object.keys(p), ['heading', 'subheading', 'body', 'list', 'code', 'quote', 'caption', 'figure']) // R-05
    assert.equal(p.heading.size, 28)
    assert.equal(p.subheading.size, 22)
    assert.equal(p.body.size, 19)
    assert.equal(p.code.family, 'Menlo, monospace')
    assert.equal(p.quote.style, 'italic')
    assert.equal(p.caption.size, 14)
    assert.deepEqual([p.figure.radius, p.figure.full], [6, true])
    assert.ok(p.body.measure >= 60 && p.body.measure <= 85, `R-05 prose measure ${p.body.measure}`)
    assert.equal(got.home.prose, null) // R-05: no prose roles on a marketing page
    assert.equal(got.article.roles.eyebrow.transform, 'uppercase')
  })

  test('W6 type.js returns no page text: only families, CSS values, counts and selectors', () => {
    const json = JSON.stringify(got.type)
    for (const w of ['Ship', 'calm software', 'New release', 'Everything in', 'Outlined heading']) assert.ok(!json.includes(w), `W6 ${w}`)
  })
})

test('W6 page/type.js is read-only', () => {
  const src = readFileSync(join(SKILL, 'page', 'type.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  for (const bad of [/\.click\(/, /\.focus\(/, /scroll(To|By|IntoView)\(/, /setAttribute|removeAttribute|appendChild|insertBefore|innerHTML\s*=|\.remove\(/, /localStorage|sessionStorage|document\.cookie/, /fetch\(|XMLHttpRequest|sendBeacon/, /getContext\(/, /dispatchEvent/, /\.load\(\)/]) assert.doesNotMatch(src, bad, `W6 ${bad}`)
})
