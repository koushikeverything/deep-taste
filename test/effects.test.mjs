// loop 4 U5 (R-06; A-05, W7): page/effects.js and sections.js's section backgrounds on
// test/fixtures/web/effects.html, read in a headless Chrome at 1440×900.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { EFFECTS, SECTIONS } = await import(join(SKILL, 'lib', 'page.mjs'))

describe('effects.js on the effects fixture', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'web' })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/effects.html')
      await sleep(200)
      got.fx = await evaluate(send, EFFECTS)
      got.sections = await evaluate(send, SECTIONS)
      await go(send, events, server.url + '/home.html')
      await sleep(200)
      got.plain = await evaluate(send, EFFECTS)
    })
  })
  after(() => server?.close())

  test('A-05 selection colour, scrollbar style and cursors (R-06)', () => {
    assert.deepEqual(got.fx.selection, { colour: '#ffffff', background: '#ec4899' }) // A-05: ::selection
    assert.equal(got.fx.scrollbar.width, 'thin') // A-05: scrollbar-width
    assert.equal(got.fx.scrollbar.colour, '#6366f1 #0b0d12') // A-05: scrollbar-color thumb and track
    assert.deepEqual(got.fx.scrollbar.webkit, { width: '10px', thumb: '#6366f1', radius: '999px' }) // A-05: ::-webkit-scrollbar rules
    assert.equal(got.fx.cursors.custom, 1) // A-05: one custom cursor image, counted where set, never returned
    assert.equal(got.fx.cursors.pointer, 3)
    assert.equal(got.fx.cursors.follower, true) // A-05: a cursor follower
    assert.doesNotMatch(JSON.stringify(got.fx), /cursor\.svg/) // W7: the image URL is not returned
  })

  test('A-05 glass, gradient borders, glow and blend modes (R-06)', () => {
    assert.deepEqual(got.fx.glass.items, [{ box: [0, 0, 1440, 64], blur: 12, fill: '#0b0d12 @60%', where: 'header' }]) // A-05: backdrop-filter
    assert.deepEqual(got.fx.gradientBorders.items.map((b) => [b.how, b.where]), [['mask', '::before'], ['border-image', 'self']]) // A-05: both gradient-border tricks
    assert.deepEqual(got.fx.glow.items.map((g) => [g.kind, g.colour, g.blur]), [['box-shadow', '#6366f1 @70%', 40], ['text-shadow', '#22d3ee', 16]]) // A-05: coloured large blurs; the grey drop shadow is not a glow
    assert.deepEqual(got.fx.blend, { 'mix:difference': 1 }) // A-05: blend modes
  })

  test('A-05 background art: mesh, grid, dots, grain and a blurred blob (R-06)', () => {
    const kinds = got.fx.art.map((a) => a.kinds.join('+'))
    assert.deepEqual(kinds, ['mesh', 'grid', 'dots', 'noise', 'blur-blob']) // A-05
    assert.deepEqual(got.fx.art[0].box, [0, 64, 1440, 581])
  })

  test('A-05 sections.js carries each section\'s background kind and theme (R-03, R-06)', () => {
    assert.deepEqual(got.sections.sections.map((s) => [s.theme, s.background.gradient, s.background.pattern]), [['dark', 'mesh', null], ['dark', null, 'grid'], ['light', null, 'dots'], ['dark', null, 'noise']]) // A-05
  })

  test('R-06 a page without effects reports none', () => {
    assert.equal(got.plain.selection, null)
    assert.equal(got.plain.glass.count, 0)
    assert.equal(got.plain.glow.count, 0)
    assert.deepEqual(got.plain.blend, {})
    assert.equal(got.plain.scrollbar.webkit, null)
  })
})

test('W7 page/effects.js is read-only and reads no pixels', () => {
  const src = readFileSync(join(SKILL, 'page', 'effects.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  for (const bad of [/\.click\(/, /\.focus\(/, /scroll(To|By|IntoView)\(/, /setAttribute|removeAttribute|appendChild|insertBefore|innerHTML\s*=|\.remove\(/, /insertRule|deleteRule|setProperty/, /localStorage|sessionStorage|document\.cookie/, /fetch\(|XMLHttpRequest|sendBeacon/, /getContext\(|toDataURL|toBlob|getImageData|drawImage/, /dispatchEvent/]) assert.doesNotMatch(src, bad, `W7 ${bad}`)
})
