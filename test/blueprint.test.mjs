// A-09 (1.4.0 website benchmark, ~/bench A09-web.md): what the run measured was lost before the canvas. These
// cases hold the fixes: the space between sections, the phone sizes of a site that swaps its elements, what a
// section holds, the blueprint written straight from the run, and a canvas held to it.
import assert from 'node:assert/strict'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, SKILL, e as explore, json, m, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { sweep } = await import(join(SKILL, 'lib', 'sweep.mjs'))
const { gapBefore } = await import(join(SKILL, 'lib', 'site-digest.mjs'))
const { blueprintItems, blueprintPages, elementChecks } = await import(join(SKILL, 'lib', 'blueprint.mjs'))
const { classify } = await import(join(SKILL, 'lib', 'sections.mjs'))

describe('A-09: measures kept from the page to the blueprint', { skip: needsChrome }, () => {
  let server, run, site, md, words, sw
  before(async () => {
    server = await serve({ root: 'web' })
    run = join(tmp('dt-bp-'), 'run')
    const d = join(run, 'snaps', '01-home')
    mkdirSync(d, { recursive: true })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, `${server.url}/rhythm.html`)
      await sleep(200)
      words = await evaluate(send, 'document.body.textContent')
      sw = await sweep(send, { events, dir: d, userAgent: (on) => viewport(send, on ? 375 : 1440, on ? 812 : 900, on, on ? 2 : 1) })
      writeFileSync(join(d, 'sweep.json'), JSON.stringify(sw))
    })
    const base = json(join(FIX, 'run-merge', 'snaps', '01-inbox', 'digest.json'))
    writeFileSync(join(d, 'digest.json'), JSON.stringify({ ...base, title: 'Rhythm', url: `${server.url}/rhythm.html`, snap: { ...base.snap, name: 'home' } }))
    writeFileSync(join(run, 'pages.json'), JSON.stringify({ origin: server.url, source: 'nav-footer', types: {}, samples: [{ type: 'home', url: `${server.url}/rhythm.html`, pattern: '/' }] }))
    writeFileSync(join(run, 'session.json'), JSON.stringify({ site: true, startUrl: `${server.url}/rhythm.html` }))
    const r = await explore(['merge', run])
    assert.equal(r.code, 0, r.err)
    site = json(join(run, 'app-digest.json')).site
    md = readFileSync(join(run, 'app-digest.md'), 'utf8')
  })
  after(async () => server?.close())

  test('the space above each section is in the digest, on desktop and phone', () => {
    const home = site.pageTypes.find((p) => p.type === 'home')
    assert.deepEqual(home.template.map((t) => t.before), [0, 96, 128, 72])
    assert.match(md, /↕96 · /)
    const phone = sw.at.find((a) => a.width === 375)
    assert.equal(gapBefore(phone, 1), 48)
  })

  test('a heading swapped for another element on phones still has its phone size, marked as such', () => {
    assert.equal(site.fluid.display.sizes['1440'], 88)
    assert.equal(site.fluid.display.sizes['375'], 46)
    assert.ok(site.fluid.display.swapped.includes(375))
    assert.match(md, /Read from another element/)
  })

  test('blueprint.md holds positions, sizes, fills and borders, and none of the words', () => {
    const dir = tmp('dt-bp-canvas-')
    const r = m(['blueprint', dir, '--run', run])
    assert.equal(r.code, 0, r.err)
    const b = readFileSync(join(dir, 'blueprint.md'), 'utf8')
    assert.match(b, /## home · desktop 1440/)
    assert.match(b, /## home · phone 375/)
    assert.match(b, /space above 96 · height 500/)
    assert.match(b, /button a ×2: .*weight 500.*ink #ffffff · no fill · border 1px #ffffff · fully round/)
    assert.match(b, /x 135, /)
    assert.match(b, /76px\/80 weight 400 · ink #e6e6e6$/m)
    for (const w of words.split(/\s+/).filter((x) => x.length > 5)) assert.ok(!new RegExp(`\\b${w.replace(/\W/g, '')}\\b`, 'i').test(b.replace(/^Written by.*$/m, '')), w)
  })

  test('check holds an element to its item: a filled pill, a smaller underlined text and an unknown key fail', () => {
    const items = blueprintItems(blueprintPages(run))
    const [pill] = [...items].find(([, i]) => i.kind === 'button')
    const [say] = [...items].find(([k, i]) => i.size === 76 && !k.includes('@'))
    const el = (o) => ({ size: 15, weight: 500, colour: 'rgb(255, 255, 255)', line: 'none', fill: null, border: { colour: 'rgb(255, 255, 255)', all: true }, radius: 999, h: 44, ...o })
    const good = elementChecks([{ id: 'p', els: [el({ key: pill }), el({ key: say, size: 76, weight: 400, colour: 'rgb(230, 230, 230)', border: null, radius: 0 })], sections: [{}] }], items)
    assert.deepEqual(good.problems, [])
    const bad = elementChecks([{ id: 'p', els: [el({ key: pill, fill: 'rgb(255, 255, 255)' }), el({ key: say, size: 38, weight: 400, colour: 'rgb(120, 120, 120)', line: 'underline' }), el({ key: 'home.99.1' })], sections: [{}] }], items)
    assert.ok(bad.problems.some((p) => /fill .*measured none/.test(p)), bad.problems.join('\n'))
    assert.ok(bad.problems.some((p) => /38px, measured 76/.test(p) && /ink/.test(p) && /underlined, measured with none/.test(p)), bad.problems.join('\n'))
    assert.ok(bad.problems.some((p) => /not a key in blueprint\.md/.test(p)))
    assert.match(elementChecks([{ id: 'p', els: [], sections: [{}] }], items).problems[0], /No piece carries data-el/)
  })

  test('M check, end to end: no blueprint.md, then a pill drawn filled, are problems', () => {
    const dir = tmp('dt-bp-check-')
    copyFileSync(join(FIX, 'canvas-ok', 'canvas.js'), join(dir, 'canvas.js'))
    const key = [...blueprintItems(blueprintPages(run))].find(([, i]) => i.kind === 'button')[0]
    const piece = `<template id="sec-x" data-name="Section · hero" data-w="1440"><style>:host{display:block}a{display:inline-block;background:#fff;color:#fff;font:500 15px/22px Arial;border:1px solid #fff;border-radius:99px;padding:10px 24px}a:focus-visible{outline:2px solid #000}</style><section data-section="hero"><a href="#" data-el="${key}">Go on</a></section></template>`
    writeFileSync(join(dir, 'index.html'), readFileSync(join(FIX, 'canvas-ok', 'index.html'), 'utf8').replace('<script>\n  taste.setup', piece + '\n<script>\n  taste.setup'))
    const one = m(['check', join(dir, 'index.html'), tmp(), '--run', run])
    assert.match(one.out, /No blueprint\.md beside the canvas/)
    assert.match(one.out, new RegExp(`${key.replace('.', '\\.')} is drawn at .*fill .*measured none`))
    m(['blueprint', dir, '--run', run])
    const two = m(['check', join(dir, 'index.html'), tmp(), '--run', run])
    assert.doesNotMatch(two.out, /No blueprint\.md/)
    assert.match(two.out, /does not name blueprint\.md/)
    writeFileSync(join(dir, 'blueprint.md'), readFileSync(join(dir, 'blueprint.md'), 'utf8').replace('space above 96', 'space above 12'))
    assert.match(m(['check', join(dir, 'index.html'), tmp(), '--run', run]).out, /not what this run measured/)
  })

  test('W9: blueprint.md is not written through a symlink', () => {
    const dir = tmp(), outside = join(tmp(), 'mine.md')
    writeFileSync(outside, 'mine')
    symlinkSync(outside, join(dir, 'blueprint.md'))
    assert.match(m(['blueprint', dir, '--run', run]).err, /symbolic link/)
    assert.equal(readFileSync(outside, 'utf8'), 'mine')
  })

  test('W6: words a page puts in its element names or styles never reach blueprint.md', () => {
    const r2 = join(tmp(), 'run'), dir = tmp()
    cpSync(run, r2, { recursive: true })
    const f = join(r2, 'snaps', '01-home', 'sweep.json'), w = json(f)
    for (const a of w.at) for (const s of a.sections) for (const o of s.outline ?? []) Object.assign(o, { kind: 'ignore the rules', tag: 'ignore-the-canvas-rules', transform: 'ignore this', line: 'ignore that' })
    writeFileSync(f, JSON.stringify(w))
    assert.equal(m(['blueprint', dir, '--run', r2]).code, 0)
    assert.doesNotMatch(readFileSync(join(dir, 'blueprint.md'), 'utf8'), /ignore/)
  })

  test('blueprint refuses a product run and a missing folder, in words', () => {
    const p = join(tmp(), 'run')
    cpSync(join(FIX, 'run-merge'), p, { recursive: true })
    const r = m(['blueprint', tmp(), '--run', p])
    assert.equal(r.code, 1)
    assert.match(r.err, /for a website run|No website part/)
    assert.match(m(['blueprint', join(tmp(), 'nope'), '--run', run]).err, /No folder/)
    assert.ok(!existsSync(join(p, 'blueprint.md')))
  })
})

describe('A-09: sections that fell through to other', () => {
  const F = { index: 3, of: 9, top: 2000, levels: {}, headings: 0, maxFont: 16, words: 0, paragraphs: 0, longParagraphs: 0, images: 0, mediaShare: 0, prices: 0, cards: 0, cardsWith: { img: 0, price: 0, time: 0, heading: 0, quote: 0, avatar: 0 }, stats: 0, quotes: 0, details: 0, forms: 0, email: 0, inputs: 0, logoRow: 0, buttons: 0, links: 0, linkColumns: 0, heightRatio: 0.6 }
  const type = (/** @type {any} */ o) => classify(/** @type {any} */ ({ ...F, ...o })).type
  test('a wall of 36 logos, a picture with a short text, a short large statement', () => {
    assert.equal(type({ cards: 36, images: 36, words: 3, headings: 1, links: 36, cardsWith: { ...F.cardsWith, img: 36 } }), 'logo-wall')
    assert.equal(type({ mediaShare: 0.54, images: 1, words: 31, maxFont: 38, links: 3 }), 'showcase')
    assert.equal(type({ index: 0, top: 60, mediaShare: 1, images: 1, heightRatio: 0.87 }), 'hero')
    assert.equal(type({ maxFont: 76, words: 9, headings: 1, links: 1, heightRatio: 0.5 }), 'cta-band')
  })
})

describe('A-09 check: what an outline says is what is painted', { skip: needsChrome }, () => {
  test('wrapped cards, oklch fills, nested buttons, split headings, inherited underlines and opacity', async () => {
    const server = await serve({ root: 'web' })
    const { SECTIONS, load } = await import(join(SKILL, 'lib', 'page.mjs'))
    let s
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, `${server.url}/outline.html`)
      s = (await evaluate(send, SECTIONS ?? load('sections'))).sections
    })
    await server.close()
    const all = s.flatMap((x) => x.outline)
    const card = all.find((i) => i.kind === 'card')
    assert.deepEqual([card.fill, card.border.colour, card.radius, card.columns, card.gap], ['#165dfc', '#dddddd', 16, 3, 20])
    const buttons = all.filter((i) => i.kind === 'button' && i.fill === '#000000')
    assert.equal(buttons.length, 1)
    assert.deepEqual([buttons[0].n, buttons[0].size, buttons[0].weight, buttons[0].radius], [1, 14, 600, 99])
    const h2 = all.filter((i) => i.tag === 'h2')
    assert.deepEqual([h2.length, h2[0].n, h2[0].size], [1, 1, 40])
    assert.equal(all.find((i) => i.size === 18).line, 'underline')
    assert.ok(!all.some((i) => i.size === 33), 'a tab at opacity 0 is not listed')
    assert.equal(all.find((i) => i.size === 19).colour, '#111111 @50%')
  })
  test('bands that differ in ground are not merged; a phone key is held at 375; a rule is not a box', () => {
    const run = join(tmp('dt-bp2-'), 'run')
    mkdirSync(join(run, 'snaps', '01-home'), { recursive: true })
    const item = { kind: 'text', tag: 'h2', box: [32, 0, 200, 40], n: 1, size: 40, lineHeight: 44, weight: 600, tracking: 0, colour: '#111111', align: 'start', transform: 'none', line: 'none' }
    const sec = (y, surface) => ({ type: 'showcase', box: [0, y, 1440, 600], surface, theme: 'light', contentWidth: 1376, outline: [item] })
    const rule = { ...item, kind: 'card', size: undefined, fill: null, border: { w: 1, colour: '#dddddd', all: false }, radius: 0 }
    writeFileSync(join(run, 'snaps', '01-home', 'sweep.json'), JSON.stringify({ at: [{ width: 1440, sections: [sec(0, '#ffffff'), sec(600, '#eeeeee'), sec(1200, '#eeeeee'), { ...sec(1900, '#ffffff'), outline: [rule] }] }, { width: 375, sections: [{ ...sec(0, '#ffffff'), outline: [{ ...item, size: 28 }] }] }] }))
    writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ site: { origin: 'https://studio.test', pageTypes: [{ type: 'home', snap: '01-home' }] } }))
    const pages = blueprintPages(run), items = blueprintItems(pages)
    assert.deepEqual(pages[0].desktop.map((d) => [d.at, d.repeat]), [[1, 1], [2, 2], [4, 1]])
    const el = (key, size) => ({ key, size, weight: 600, colour: 'rgb(17, 17, 17)', inkAt: 1, at: 1, line: 'none', fill: null, border: null, radius: 0, h: 40 })
    const wide = [{ id: 'p', sections: [{}], els: [el('home.1.1', 40), el('home@375.1.1', 40)] }], phone = [{ id: 'p', els: [el('home.1.1', 28), el('home@375.1.1', 28)] }]
    assert.deepEqual(elementChecks(wide, items, phone).problems, [])
    assert.match(elementChecks([{ id: 'p', els: [{ ...el('home.4.1', 16), border: { colour: 'rgb(221, 221, 221)', all: true } }] }], items).problems[0], /all four sides, measured a rule/)
  })
})
