// R-03, R-07a (loop 3 U4): page/regions.js on fixtures (test/fixtures/regions), read in a headless
// Chrome at 1440×900, and through the real entrypoints: `measure.mjs site` (per theme) and
// `explore.mjs snap`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, SKILL, closeRun, e as explore, fileUrl, json, m, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport, sleep } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { REGIONS } = await import(join(SKILL, 'lib', 'page.mjs'))

/** page/regions.js on one fixture page, in one colour scheme */
async function regionsAt(url, theme = 'light') {
  let got
  await withPage(async (send, events) => {
    await viewport(send, 1440, 900)
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })
    await go(send, events, url)
    await sleep(200)
    got = await evaluate(send, REGIONS)
  })
  return got
}
const named = (d, n) => d.regions.filter((r) => r.name === n)

describe('regions.js on the fixtures', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'regions' })
    got.light = await regionsAt(server.url + '/landmarks.html')
    got.dark = await regionsAt(server.url + '/landmarks.html', 'dark')
    got.soup = await regionsAt(server.url + '/soup.html')
    got.columns = await regionsAt(server.url + '/columns.html')
  })
  after(() => server?.close())

  test('A-03 transparent main over painted body gives body\'s colour', () => {
    const [canvas] = named(got.light, 'canvas')
    assert.equal(canvas.how, 'landmark')
    assert.equal(canvas.ownFill, null) // A-03: main paints nothing itself
    assert.equal(canvas.surface, '#f6f8fa') // A-03: the colour it shows is body's
    assert.deepEqual(canvas.box, [296, 64, 1144, 836])
    assert.equal(canvas.share, 0.794) // R-07a: width ÷ 1440
  })

  test('A-03 dark scheme: sidebar and canvas surfaces differ and are each measured in dark', () => {
    const side = named(got.dark, 'sidebar')[0], canvas = named(got.dark, 'canvas')[0], header = named(got.dark, 'header')[0]
    assert.equal(side.surface, '#010409') // A-03: the sidebar's own dark fill
    assert.equal(canvas.surface, '#0d1117') // A-03: body's dark colour through a transparent main
    assert.notEqual(side.surface, canvas.surface) // A-03: the two tones the 1.2.0 builders swapped
    assert.equal(header.surface, '#010409')
    assert.equal(named(got.light, 'sidebar')[0].surface, '#ffffff') // and light keeps its own
  })

  test('R-03 edges: own border, or the touching neighbour\'s', () => {
    const header = named(got.light, 'header')[0], side = named(got.light, 'sidebar')[0], canvas = named(got.light, 'canvas')[0]
    assert.deepEqual(header.edges.bottom, { border: '1px solid #d1d9e0', own: true })
    assert.deepEqual(side.edges.right, { border: '1px solid #d1d9e0', own: true })
    assert.deepEqual(canvas.edges.left, { border: '1px solid #d1d9e0', own: false }) // the sidebar's border
    assert.deepEqual(canvas.edges.top, { border: '1px solid #d1d9e0', own: false }) // the header's border
    assert.equal(canvas.edges.right, null)
    assert.equal(header.box[3], 64) // R-07a: header height, measured
  })

  test('R-07a bars: a tablist in the header and a nav row in the canvas, with heights', () => {
    assert.deepEqual(got.light.bars.map((b) => [b.kind, b.label, b.height, b.in]), [['tablist', 'Sections', 48, 'header'], ['nav', 'Breadcrumbs', 40, 'canvas']])
    assert.ok(!named(got.light, 'sidebar').some((r) => r.label === 'Breadcrumbs')) // a horizontal nav is a bar, not a region
  })

  test('F-04 div-soup sidebar inferred', () => {
    const side = named(got.soup, 'sidebar')
    assert.equal(side.length, 1) // F-04: the outer block only, not its full-height child
    assert.equal(side[0].how, 'inferred')
    assert.deepEqual(side[0].box, [0, 0, 240, 900])
    assert.equal(side[0].surface, '#f7f7f8')
  })

  test('F-04 div-soup header and canvas inferred', () => {
    const header = named(got.soup, 'header')[0], canvas = named(got.soup, 'canvas')[0]
    assert.equal(header.how, 'inferred')
    assert.deepEqual(header.box, [240, 0, 1200, 48])
    assert.equal(header.surface, '#ffffff')
    assert.equal(canvas.how, 'inferred')
    assert.deepEqual(canvas.box, [240, 48, 1200, 852])
    assert.equal(canvas.surface, '#fbfbfc')
  })

  test('R-03 columns: a lane tinted only to content height spans content; a full-height tint spans full', () => {
    const cols = named(got.columns, 'column')
    assert.equal(cols.length, 6) // two boards of three
    const [content, full] = [cols.slice(0, 3), cols.slice(3)]
    for (const c of content) {
      assert.equal(c.how, 'columns')
      assert.equal(c.spans, 'content') // R-03: the tint ends with the cards
      assert.equal(c.tint, '#f1f2f4')
      assert.equal(c.box[2], 272)
      assert.equal(c.gap, 12)
      assert.equal(c.of, 3)
    }
    for (const c of full) {
      assert.equal(c.spans, 'full')
      assert.equal(c.ownFill, '#f1f2f4')
    }
  })
})

describe('1.3.1 container and panels', { skip: needsChrome }, () => {
  let server
  const got = {}
  before(async () => {
    server = await serve({ root: 'regions' })
    got.centred = await regionsAt(server.url + '/container-centred.html')
    got.edge = await regionsAt(server.url + '/container-edge.html')
    got.sidebar = await regionsAt(server.url + '/container-sidebar.html')
    got.landmarks = await regionsAt(server.url + '/landmarks.html')
  })
  after(() => server?.close())

  test('1.3.1 L-2 a centred 1216 column is the container, with its max-width', () => {
    const box = got.centred.container?.box
    assert.equal(box?.[0], 112) // 1.3.1 L-2: at x 112
    assert.equal(box?.[2], 1216) // 1.3.1 L-2: 1216 wide
    assert.equal(got.centred.container.maxWidth, 1216) // 1.3.1 L-2: computed max-width
    assert.equal(named(got.centred, 'header')[0].box[3], 100)
  })

  test('1.3.1 L-2 content edge to edge has no container', () => {
    assert.equal(got.edge.container, null) // 1.3.1 L-2
  })

  test('1.3.1 L-2 a column centred in a canvas beside a sidebar is not centred in the viewport: no container', () => {
    assert.equal(got.sidebar.container, null) // 1.3.1 L-2
    assert.equal(got.landmarks.container, null) // 1.3.1 L-2: the older sidebar fixture too
  })

  test('1.3.1 L-3 a filled sidebar is a panel; a bare rail and a transparent canvas show the page', () => {
    assert.equal(named(got.sidebar, 'sidebar')[0].panel, 'yes') // 1.3.1 L-3: own fill
    const rail = named(got.sidebar, 'rail')[0]
    assert.equal(rail.ownFill, null)
    assert.equal(rail.surface, '#010409')
    assert.equal(rail.panel, 'no') // 1.3.1 L-3: the page beneath, not a black block
    assert.equal(named(got.sidebar, 'canvas')[0].panel, 'no') // 1.3.1 L-3
    assert.equal(named(got.landmarks, 'header')[0].panel, 'yes') // 1.3.1 L-3: own fill
  })
})

describe('regions through the real entrypoints', { skip: needsChrome }, () => {
  let server
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  const run = join(tmp('dt-regions-'), 'run')
  const out = join(tmp('dt-regions-site-'), 'site')
  let site
  before(async () => {
    server = await serve({ root: 'regions' })
    // measure.mjs site is synchronous (spawnSync): its fixture is a file URL
    site = m(['site', fileUrl(join(FIX, 'regions', 'landmarks.html')), out, '--states', '0'])
    const o = await explore(['open', server.url + '/soup.html', run], env)
    assert.equal(o.code, 0, o.err)
    const s = await explore(['snap', run, 'soup', '--still'], env)
    assert.equal(s.code, 0, s.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })

  test('A-03 measure.mjs site writes regions per theme to digest.json and digest.dark.json', () => {
    assert.equal(site.code, 0, site.err)
    const light = json(join(out, 'digest.json')), dark = json(join(out, 'digest.dark.json'))
    const surf = (d, n) => d.regions.find((r) => r.name === n)?.surface
    assert.equal(surf(light, 'canvas'), '#f6f8fa')
    assert.equal(surf(light, 'sidebar'), '#ffffff')
    assert.equal(surf(dark, 'canvas'), '#0d1117')
    assert.equal(surf(dark, 'sidebar'), '#010409')
    assert.equal(dark.bars[0].height, 48)
    assert.match(readFileSync(join(out, 'digest.md'), 'utf8'), /\n## Regions \(light\) · surface is the colour shown/) // check DX-P1-2 (supersedes R-09's digest.md unchanged): site's digest.md has the Regions table; the old text before it is pinned by split.test.mjs
  })

  test('F-04 explore.mjs snap writes regions and bars into the snap\'s digest.json', () => {
    const d = json(join(run, 'snaps', '01-soup', 'digest.json'))
    assert.deepEqual(d.regions.map((r) => [r.name, r.how]), [['sidebar', 'inferred'], ['header', 'inferred'], ['canvas', 'inferred']])
    assert.deepEqual(d.bars, [])
    const keys = Object.keys(d)
    assert.deepEqual(keys.slice(-3), ['regions', 'bars', 'container']) // R-09: new keys after the old ones; 1.3.1 L-2: container last
    assert.equal(d.container, null) // 1.3.1 L-2: the soup canvas runs edge to edge
  })
})
