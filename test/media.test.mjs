// loop 4 U5 (R-07, F-05; A-05, W7): page/media.js on test/fixtures/web/media.html, read in a headless
// Chrome at 1440×900. The probe reads boxes, attributes and styles: the test counts every canvas
// draw or read call during the probe, and there must be none.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, SKILL, needsChrome } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { MEDIA } = await import(join(SKILL, 'lib', 'page.mjs'))

// test-side instrumentation, installed before the probe: counts canvas and image reads
const SPY = `(() => {
  window.__reads = 0
  for (const [proto, names] of [[HTMLCanvasElement.prototype, ['getContext', 'toDataURL', 'toBlob', 'transferControlToOffscreen']], [HTMLImageElement.prototype, ['decode']]])
    for (const n of names) { const f = proto[n]; proto[n] = function (...a) { window.__reads++; return f.apply(this, a) } }
  return true
})()`

describe('media.js on the media fixture', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'web', routes: { '/img/photo.jpg': () => ({ type: 'image/jpeg', body: readFileSync(join(FIX, 'web', 'img', 'photo.png')) }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/media.html')
      await sleep(300)
      await evaluate(send, SPY)
      got.m = await evaluate(send, MEDIA)
      got.reads = await evaluate(send, 'window.__reads')
      await go(send, events, server.url + '/home.html')
      await sleep(200)
      got.home = await evaluate(send, MEDIA)
    })
  })
  after(() => server?.close())
  const item = (pred) => got.m.items.find(pred)

  test('W7 the probe draws nothing and reads no pixels', () => {
    assert.equal(got.reads, 0) // W7: no getContext, toDataURL, toBlob or decode during the probe
    assert.doesNotMatch(JSON.stringify(got.m), /photo\.(jpg|png)|spot\.svg|logo-\d|A photo|Screenshot/) // W7: no URLs or alt text returned
  })

  test('A-05 kind features: photo, screenshot in a browser or device frame, illustration, logo, 3D (R-07)', () => {
    assert.deepEqual([item((i) => i.tag === 'canvas').guess, item((i) => i.tag === 'canvas').basis], ['3d', 'a WebGL canvas (three.js r160)']) // A-05: WebGL hero
    const photo = got.m.items.filter((i) => i.tag === 'img')[0]
    assert.deepEqual([photo.format, photo.guess], ['jpg', 'photo']) // A-05: format from currentSrc
    assert.deepEqual(got.m.items.filter((i) => i.frame === 'browser').map((i) => i.guess), ['screenshot']) // A-05: screenshot in a browser frame
    assert.deepEqual(got.m.items.filter((i) => i.frame === 'device').map((i) => i.guess), ['screenshot']) // A-05: in a phone frame
    assert.ok(got.m.items.some((i) => i.format === 'svg' && i.guess === 'illustration'))
    assert.deepEqual(item((i) => i.tag === 'svg'), { ...item((i) => i.tag === 'svg'), guess: 'illustration', fills: 3 }) // A-05: inline SVG colour count
    assert.equal(got.m.items.filter((i) => i.guess === 'logo').length, 6)
  })

  test('A-05 treatment: ratio, fit, radius, shadow, clip-path, filter (R-07)', () => {
    const photo = got.m.items.filter((i) => i.tag === 'img')[0]
    assert.deepEqual([photo.aspect, photo.fit, photo.radius, photo.shadow], ['16:9', 'cover', 24, 'yes']) // A-05
    const masked = got.m.items.find((i) => i.clip)
    assert.deepEqual([masked.aspect, masked.clip, masked.filter], ['1:1', 'circle', 'saturate(1.2)']) // A-05: clip-path and filter
  })

  test('A-05 video style: poster, autoplay, loop, muted, inline; a play overlay over a still (R-07)', () => {
    assert.deepEqual(got.m.videos, [{ box: [144, 2954, 960, 540], poster: true, controls: false, autoplay: true, loop: true, muted: true, playsinline: true, play: 'inline' }]) // A-05
    assert.equal(got.m.overlays, 1) // A-05: a play button centred over a picture
  })

  test('F-05 drawn heroes are detected, sized and named, never captured', () => {
    assert.deepEqual(got.m.drawn.map((d) => [d.kind, d.engine, d.share]), [['canvas', 'three.js r160', 0.71], ['lottie', null, 0.07]]) // F-05
    assert.deepEqual(got.m.libraries, ['three', 'lottie']) // F-05: WebGL globals read, not called
  })

  test('A-05 logo wall at rest: count, size, monochrome treatment (R-07)', () => {
    assert.deepEqual(got.m.logos, { count: 6, height: 28, width: 105, monochrome: true, how: 'grayscale', opacity: 0.5 }) // A-05
    assert.equal(got.home.logos.count, 6) // the home fixture's logo wall too
    assert.equal(got.home.logos.how, 'grayscale')
  })

  test('A-05 spot illustrations inside cards (R-07)', () => {
    assert.equal(got.m.spots, 2) // A-05: an SVG file and an inline SVG, each in a card with text
  })
})

test('W7 page/media.js is read-only and reads no pixels', () => {
  const src = readFileSync(join(SKILL, 'page', 'media.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '')
  for (const bad of [/\.click\(/, /\.focus\(/, /\.play\(|\.pause\(|\.load\(/, /scroll(To|By|IntoView)\(/, /setAttribute|removeAttribute|appendChild|insertBefore|innerHTML\s*=|\.remove\(/, /localStorage|sessionStorage|document\.cookie/, /fetch\(|XMLHttpRequest|sendBeacon|new Image/, /getContext\(|toDataURL|toBlob|getImageData|drawImage|\.decode\(/, /dispatchEvent/]) assert.doesNotMatch(src, bad, `W7 ${bad}`)
})
