// loop 4 U3 (R-02, R-05; A-02, F-04, W5, W7, S10, U15b P2-2): lib/sweep.mjs measures a page at six widths and
// lib/breakpoints.mjs turns what changed into the breakpoint table. test/fixtures/web/sweep.html changes at
// 768 and 1024 only (the nav collapses below 1024, the feature grid is 1, 2 then 3 columns, the logo wall
// shows from 768, the picture swaps at 768, the h1 steps 32 → 48 → 64px). Through explore.mjs, snap --widths
// writes sweep.json and widths/<w>.png, and its 375 reload is guarded as snap --phone's is.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, SKILL, closeRun, e as explore, fileUrl, json, m, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { sweep, align, WIDTHS } = await import(join(SKILL, 'lib', 'sweep.mjs'))
const { breakpoints } = await import(join(SKILL, 'lib', 'breakpoints.mjs'))

const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
const sec = (type, columns = null, extra = {}) => ({ type, grid: columns ? { columns } : null, ...extra })
const width = (w, o = {}) => ({ width: w, sections: [sec('hero'), sec('feature-grid', 3), sec('footer', 4)], nav: { links: 5, menuButton: false }, pictures: [{ i: 0, src: 'a', shown: true }], ...o })

describe('breakpoints (A-02, no Chrome)', () => {
  test('A-02 a change is placed at the authored breakpoint between two widths, else where it was first seen', () => {
    const sw = {
      at: [
        width(375, { sections: [sec('hero'), sec('feature-grid'), sec('footer', 1)], nav: { links: 0, menuButton: true }, pictures: [{ i: 0, src: 'b', shown: true }] }),
        width(768, { sections: [sec('hero'), sec('feature-grid', 2), sec('footer', 1)], nav: { links: 0, menuButton: true } }),
        width(1024),
        width(1280),
        width(1440),
        width(1920, { sections: [sec('hero'), sec('logo-wall'), sec('feature-grid', 3), sec('footer', 4)] }),
      ],
      fluid: { breakpoints: [640, 768, 1000], roles: {} },
    }
    const t = breakpoints(sw)
    assert.deepEqual(t.authored, [640, 768, 1000]) // A-02: the authored queries, sorted
    assert.deepEqual(t.rows.map((r) => [r.width, r.from, r.to, r.authored]), [[768, 375, 768, [640, 768]], [1000, 768, 1024, [1000]], [1920, 1440, 1920, []]]) // A-02
    assert.deepEqual(t.rows[0].changes, ['feature-grid: 1 → 2 columns', 'picture source swapped: 1 image']) // A-02
    assert.deepEqual(t.rows[1].changes, ['nav: menu → links (5)', 'feature-grid: 2 → 3 columns', 'footer: 1 → 4 columns']) // A-02: the nav collapse
    assert.deepEqual(t.rows[2].changes, ['sections shown: logo-wall']) // A-02: a section shown, seen between 1440 and 1920
  })

  test('A-02 section order, hidden sections, and type that steps (a fixed authored size) against type that is fluid', () => {
    const roles = {
      h1: { authored: { 'font-size': { resolved: '48px' } }, sizes: WIDTHS.map((w) => ({ width: w, px: w < 1024 ? 32 : 48 })), fit: { value: 'clamp(…)' } },
      h2: { authored: { 'font-size': { resolved: 'clamp(24px, 3vw, 40px)' } }, sizes: WIDTHS.map((w) => ({ width: w, px: Math.min(40, Math.max(24, w * 0.03)) })), fit: { value: 'clamp(24px, 3vw, 40px)' } },
      h3: { sizes: [{ width: 375, px: 18 }, { width: 768, px: 18 }, { width: 1024, px: 24 }, { width: 1280, px: 24 }, { width: 1440, px: 30 }, { width: 1920, px: 30 }], fit: { value: null } },
    }
    const order = [sec('hero'), sec('stats'), sec('testimonials'), sec('footer')]
    const sw = {
      at: WIDTHS.map((w) => width(w, { sections: w < 1024 ? [sec('hero'), sec('testimonials'), sec('stats'), sec('footer')] : w >= 1440 ? order : order.filter((s) => s.type !== 'stats'), pictures: [] })),
      fluid: { breakpoints: [], roles },
    }
    const t = breakpoints(sw)
    assert.deepEqual(t.rows.map((r) => r.width), [1024, 1440]) // A-02: nothing changes elsewhere; h2 is fluid, not a step
    assert.deepEqual(t.rows[0].changes, ['sections hidden: stats', 'h1 size: 32px → 48px', 'h3 size: 18px → 24px']) // A-02
    assert.deepEqual(t.rows[1].changes, ['sections shown: stats', 'h3 size: 24px → 30px'])
    const swapped = breakpoints({ at: [width(375, { sections: [sec('hero'), sec('stats'), sec('faq')] }), width(768, { sections: [sec('hero'), sec('faq'), sec('stats')] })], fluid: null })
    assert.deepEqual(swapped.rows[0].changes, ['section order: hero, stats, faq → hero, faq, stats']) // A-02: reordering
  })

  test('R-02 align: a section retyped at a narrow width keeps its partner; a section shown only wide has none', () => {
    const f = (o) => ({ words: 0, headings: 0, images: 0, cards: 0, buttons: 0, links: 0, prices: 0, logoRow: 0, quotes: 0, stats: 0, details: 0, forms: 0, ...o })
    const base = [{ type: 'hero', features: f({ headings: 1, words: 20, buttons: 1 }) }, { type: 'logo-wall', features: f({ images: 5, logoRow: 5 }) }, { type: 'feature-grid', features: f({ headings: 7, cards: 6, words: 60 }) }, { type: 'footer', features: f({ links: 8 }) }]
    const narrow = [{ type: 'hero', features: f({ headings: 1, words: 20, buttons: 1 }) }, { type: 'other', features: f({ headings: 7, cards: 6, words: 60 }) }, { type: 'footer', features: f({ links: 8 }) }]
    assert.deepEqual(align(base, narrow), [0, 2, 3]) // R-02: other ↔ feature-grid; the logo wall is hidden
  })
})

describe('sweep on test/fixtures/web/sweep.html (A-02)', { skip: needsChrome }, () => {
  let server
  let sw, after1, before1, noPhone
  const dir = tmp('dt-sweep-')
  before(async () => {
    server = await serve({ root: 'web' })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, `${server.url}/sweep.html`)
      await sleep(200)
      const probe = '({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, ua: navigator.userAgent, coarse: matchMedia("(pointer: coarse)").matches, h1: getComputedStyle(document.querySelector("h1")).fontSize })'
      before1 = await evaluate(send, probe)
      sw = await sweep(send, { events, dir, userAgent: (on) => viewport(send, on ? 375 : 1440, on ? 812 : 900, on, on ? 2 : 1) })
      after1 = await evaluate(send, probe)
      noPhone = await sweep(send, { events, widths: [768, 1440] })
      after1.again = await evaluate(send, probe)
    })
  })
  after(async () => server?.close())

  test('A-02 six widths, a screenshot each; the table names 768 and 1024 and no other width', () => {
    assert.deepEqual(sw.at.map((a) => a.width), [375, 768, 1024, 1280, 1440, 1920]) // A-02: the six widths
    for (const w of WIDTHS) assert.ok(existsSync(join(dir, 'widths', `${w}.png`)), `A-02 widths/${w}.png`)
    assert.deepEqual(sw.breakpoints.authored, [768, 1024]) // R-02: the authored @media through DevTools (W5)
    assert.deepEqual(sw.breakpoints.rows.map((r) => r.width), [768, 1024]) // A-02: every width where something changes, and only those
    const [r768, r1024] = sw.breakpoints.rows
    assert.ok(r768.changes.includes('feature-grid: 1 → 2 columns'), r768.changes.join('; ')) // A-02: column count
    assert.ok(r768.changes.includes('sections shown: logo-wall'), r768.changes.join('; ')) // A-02: a section shown
    assert.ok(r768.changes.includes('picture source swapped: 1 image'), r768.changes.join('; ')) // A-02: <picture> swap
    assert.ok(r768.changes.includes('h1 size: 32px → 48px'), r768.changes.join('; ')) // A-02: a type step
    assert.ok(r1024.changes.includes('nav: menu → links (4)'), r1024.changes.join('; ')) // A-02: the nav collapse
    assert.ok(r1024.changes.includes('feature-grid: 2 → 3 columns'), r1024.changes.join('; ')) // A-02
    assert.ok(r1024.changes.includes('h1 size: 48px → 64px'), r1024.changes.join('; '))
  })

  test('R-02 per width: sections with their 1440 type, nav, pictures (a hash, never the URL), type sizes', () => {
    const at375 = sw.at[0]
    assert.equal(at375.phone, true) // R-02: 375 is a phone
    assert.deepEqual(at375.sections.map((s) => s.type), ['hero', 'feature-grid', 'cta-band', 'footer']) // R-02: the one-column grid keeps its 1440 type
    assert.equal(at375.nav.menuButton, true)
    assert.equal(sw.at[4].nav.menuButton, false)
    assert.deepEqual(sw.fluid.roles.h1.sizes.map((s) => s.px), [32, 48, 64, 64, 64, 64]) // R-05: the 1440 h1 followed at each width
    assert.match(sw.fluid.roles.h1.authored['font-size'].value, /^64px$/) // R-05: authored, through DevTools
    assert.ok(sw.fluid.roles.h1.fit.maxError <= 1) // A-04
    const json = JSON.stringify(sw)
    assert.doesNotMatch(json, /photo\.png|flat\.png|logo-\d\.svg/) // R-07: picture sources are hashes and formats
    assert.equal(sw.at[1].pictures[0].format, 'png')
  })

  test('R-06 R-07 R-09 R-10 R-11 at 1440 only; the voice keeps patterns, never the words (W7)', () => {
    assert.ok(sw.rich.effects && sw.rich.media && sw.rich.quality && sw.rich.voice && sw.rich.components, JSON.stringify(sw.notes))
    assert.equal(sw.rich.components.pricing, null) // R-09: the components read runs at 1440 (this page has no pricing)
    assert.equal(sw.rich.width, 1440)
    assert.ok(sw.at.filter((a) => a.width !== 1440).every((a) => a.sections.every((s) => !('features' in s)))) // features at 1440 only
    const json = JSON.stringify(sw)
    for (const words of ['A fixture that changes at two widths', 'Plan the work, then ship it', 'Track the work in a list']) assert.ok(!json.includes(words), `W7 ${words}`) // W7
  })

  test('R-02 the original viewport, touch and user agent are back after the sweep; without 375 nothing reloads', () => {
    assert.deepEqual([after1.w, after1.h, after1.dpr, after1.coarse, after1.ua, after1.h1], [before1.w, before1.h, before1.dpr, before1.coarse, before1.ua, before1.h1]) // R-02: restored
    assert.equal(sw.phone.reloaded, true)
    assert.equal(noPhone.phone, null) // no phone width, no reload
    assert.deepEqual(noPhone.at.map((a) => a.width), [768, 1440])
    assert.deepEqual([after1.again.w, after1.again.h, after1.again.ua], [before1.w, before1.h, before1.ua]) // R-02: restored
  })
})

describe('snap --widths and M site --widths (A-02, U15b P2-2)', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-sweep-run-'), 'run')
  before(async () => {
    server = await serve({ root: 'web' })
    const o = await explore(['open', server.url + '/sweep.html', run, '--site'], env)
    assert.equal(o.code, 0, o.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-02 snap --widths writes sweep.json and widths/<w>.png in the snap folder, and prints the table', async () => {
    const r = await explore(['snap', run, 'home', '--widths'], env, { timeout: 180_000 })
    assert.equal(r.code, 0, r.err)
    const dir = join(run, 'snaps', '01-home')
    const sw = json(join(dir, 'sweep.json'))
    assert.deepEqual(sw.breakpoints.rows.map((x) => x.width), [768, 1024]) // A-02
    for (const w of WIDTHS) assert.ok(existsSync(join(dir, 'widths', `${w}.png`)), `A-02 ${w}`)
    assert.match(r.out, /^Widths: 375, 768, 1024, 1280, 1440, 1920 \(375 as a phone, reloaded; the desktop is back\)/m)
    assert.match(r.out, /^- 1024: nav: menu → links \(4\); feature-grid: 2 → 3 columns/m) // A-02
    const line = readFileSync(join(run, 'snaps.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).pop()
    assert.deepEqual(line.widths, [...WIDTHS])
    assert.equal(server.hits.filter((h) => h.startsWith('/sweep.html')).length, 3) // open, the 375 reload, the desktop reload
  })

  test('U15b P2-2: snap --widths refuses a page whose address writes, before it reloads, and snaps nothing', async () => {
    assert.equal((await explore(['go', run, server.url + '/sweep.html?hist=1'], env)).code, 0)
    const n = readdirSync(join(run, 'snaps')).length
    const r = await explore(['snap', run, 'hist widths', '--widths'], env)
    assert.equal(r.code, 1) // U15b P2-2: as snap --phone
    assert.match(r.err, /snap --widths reloads the page, and .*says "delete".* Nothing was snapped\. .*or snap without --widths\./s) // U15b P2-2
    assert.ok(!server.hits.some((h) => /action=delete/.test(h)), server.hits.join(' ')) // never requested
    assert.equal(readdirSync(join(run, 'snaps')).length, n) // nothing snapped
  })

  test('A-02 M site --widths writes sweep.json and widths/<w>.png beside the digest', () => {
    const out = tmp('dt-site-widths-')
    const r = m(['site', fileUrl(join(FIX, 'web', 'sweep.html')), out, '--themes', 'light', '--states', '0', '--widths'])
    assert.equal(r.code, 0, r.err)
    const sw = json(join(out, 'sweep.json'))
    assert.deepEqual(sw.breakpoints.rows.map((x) => x.width), [768, 1024]) // A-02
    for (const w of WIDTHS) assert.ok(existsSync(join(out, 'widths', `${w}.png`)), `A-02 ${w}`)
    assert.match(r.out, /^Sweep: .*sweep\.json$/m)
    assert.ok(existsSync(join(out, 'phone-1.png'))) // the phone screens still follow
  })
})
