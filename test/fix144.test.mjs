// 1.4.4 (A-09, fourth website run): a stand-in font came out bolder and tighter than the site's at every weight; a hero whose words
// lie on a carousel lost them; a band took the colour of a card in it; icons were a third of their size, or an empty box; and the
// page with the offer was listed too late to be visited.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, M, SKILL, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
/** measure.mjs without blocking this process, so the fixture server answers */
const run = (args, env) => new Promise((ok) => {
  const p = spawn(process.execPath, [M, ...args], { env: { ...process.env, ...env } })
  let out = ''
  p.stdout.on('data', (d) => (out += d))
  p.stderr.on('data', (d) => (out += d))
  p.on('close', (code) => ok({ code, out }))
})

describe('U1: a stand-in font drawn as heavy, and set as long, as the site\'s face', () => {
  test('fitWeights finds the stand-in\'s own weight for each of the site\'s, and what to add to the tracking', async () => {
    const { fitWeights } = await lib('fonts.mjs')
    const own = [{ weight: 100, stem: 20, run: 450, caps: 450 }, { weight: 900, stem: 200, run: 650, caps: 650 }]
    const site = [{ weight: 700, stem: 200, run: 650, caps: 640 }, { weight: 400, stem: 110, run: 570, caps: 550 }]
    assert.deepEqual(fitWeights(site, own, true), [{ weight: 400, set: 500, stroke: 0, track: 0.02, caps: 0 }, { weight: 700, set: 900, stroke: 0, track: 0, caps: -0.01 }])
    assert.deepEqual(fitWeights(site, own, false).map((f) => f.set), [100, 900], 'one file per weight: the nearest')
    assert.equal(fitWeights([{ weight: 900, stem: 300, run: 700, caps: 700 }], own, true)[0].stroke, -33, 'what it cannot reach is said')
    assert.deepEqual(fitWeights(site, [], true), [])
  })

  test('closestFace tells faces apart by the proportions of their letters', async () => {
    const { closestFace } = await lib('fonts.mjs')
    const base = { lower: 500, upper: 600, digits: 550, x: 500, cap: 700, stem: 90, thin: 80, serif: 100, mono: false }
    const form = (a) => Array.from({ length: 32 }, (_, i) => 100 + (i % 2 ? a : -a))
    const table = { Round: { 400: { ...base, form: form(30) } }, Even: { 400: { ...base, lower: 505, form: form(2) } } }
    assert.equal(closestFace({ ...base, form: form(2) }, 400, table).name, 'Even')
    assert.equal(closestFace({ ...base, form: form(30) }, 400, table).name, 'Round')
    const shipped = json(join(SKILL, 'lib', 'facetable.json'))
    assert.ok(Object.keys(shipped).length >= 140)
    for (const [n, f] of Object.entries(shipped)) assert.equal(f[400]?.form?.length, 32, n)
  })

  test('fonts writes one @font-face per weight the site uses, from a run that measured them', { skip: needsChrome }, async () => {
    const server = await serve({ routes: {
      '/api/v1/fonts/box-test': () => ({ type: 'application/json', body: JSON.stringify({ id: 'box-test', family: 'Box Test', subsets: ['latin'], weights: [100, 400, 900], styles: ['normal'], defSubset: 'latin', variable: true, version: 'v1', npmVersion: '5.0.0', category: 'sans-serif', license: 'OFL-1.1', type: 'google', source: 'https://example.test/box', variants: {} }) }),
      '/fontsource/fonts/box-test:vf@5.0.0/latin-wght-normal.woff2': () => ({ type: 'font/woff2', body: readFileSync(join(FIX, 'box-wght.woff2')) }),
    } })
    try {
      const root = tmp('dt-fit-'), dir = join(root, 'demo'), R = join(root, 'run')
      mkdirSync(dir), mkdirSync(R)
      const html = '<!doctype html><html><head><title>d</title></head><body><!--\nRules: a\nSwaps: Site Sans → Box Test: not open\nAvoid: b\n--><p style="font-family: \'Box Test\', sans-serif; font-weight: 400">Words</p></body></html>'
      writeFileSync(join(dir, 'index.html'), html)
      const m = { lower: 500, upper: 600, digits: 550, x: 500, cap: 700, stem: 110, thin: 90, serif: 100, mono: false }
      writeFileSync(join(R, 'app-digest.json'), JSON.stringify({ site: { faces: [{ family: 'SiteSans', weight: 400, italic: false, opsz: false, m, weights: [{ weight: 400, chars: 900, stem: 110, run: 570, caps: 550 }, { weight: 700, chars: 90, stem: 155, run: 600, caps: 600 }] }] } }))
      const r = await run(['fonts', dir, '--run', R], { DEEP_TASTE_FONTSOURCE_BASE: server.url })
      assert.equal(r.code, 0, r.out)
      const css = readFileSync(join(dir, 'index.html'), 'utf8').match(/<style data-taste-fonts>[\s\S]*?<\/style>/)?.[0] ?? ''
      const set = [...css.matchAll(/font-weight: (\d+); font-variation-settings: "wght" (\d+)/g)].map((x) => [+x[1], +x[2]])
      assert.deepEqual(set.map((x) => x[0]), [400, 700], css)
      assert.ok(Math.abs(set[0][1] - 500) <= 15 && Math.abs(set[1][1] - 700) <= 15, css)
      assert.match(css, /letter-spacing at 400: \+0\.02[0-4]?em/) // strokes are read to half a pixel in 200, the same way on both faces
      assert.match(r.out, /the site's 400 is drawn at \d+, the site's 700 is drawn at \d+/)
    } finally { await server.close() }
  })
})

describe('U2: sections read as they look', { skip: needsChrome }, () => {
  const pic = '<img alt="" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'900\' height=\'600\'%3E%3Crect width=\'900\' height=\'600\' fill=\'%23789\'/%3E%3C/svg%3E" style="display:block;width:100%;height:100%;object-fit:cover">'
  const read = async (body, css = '', width = 1440) => {
    const { withPage, evaluate, go, viewport, sleep } = await lib('chrome.mjs'), { SECTIONS } = await lib('page.mjs')
    const file = join(tmp('dt-sec-'), 'p.html')
    writeFileSync(file, `<!doctype html><meta name=viewport content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 sans-serif}h1,h2,p{margin:0}${css}</style>${body}`)
    let got
    await withPage(async (send, ev) => { await viewport(send, width, 900); await go(send, ev, 'file://' + file); await sleep(100); got = await evaluate(send, SECTIONS) })
    return got.sections
  }
  const rest = '<section style="height:500px;padding:60px"><h2>More of it</h2><p>Some plain words here.</p></section><section style="height:400px;padding:60px;background:#eee"><h2>And more</h2><p>Some plain words here.</p></section>'

  test('a hero whose words lie over a carousel keeps its headline, its button and one picture', async () => {
    const slide = (n) => `<div class="slide">${pic}<div class="over"><h2>Slide ${n} headline</h2><a href="#" class="btn">Shop now</a></div></div>`
    const s = await read(`<header style="height:60px"><a href="/">Home</a></header><main><div class="strip">Free returns on everything</div><section class="car"><div class="track">${slide('one')}${slide('two')}${slide('three')}</div></section>${rest}</main>`,
      '.strip{height:36px;background:linear-gradient(90deg,#b2181a 0%,#ff8133 100%);color:#fff;text-align:center}.car{overflow:hidden}.track{display:flex}.slide{position:relative;flex:0 0 100%;height:560px}.over{position:absolute;inset:0;padding:200px 80px;color:#fff}.over h2{font-size:56px;line-height:60px}.btn{display:inline-block;padding:12px 24px;background:#fff;color:#111;border-radius:999px}')
    const hero = s.find((x) => x.hero)
    assert.ok(hero, 'a hero')
    assert.equal(hero.box[3], 560, 'one section, not one per slide')
    assert.equal(hero.hero.headline.size, 56)
    const kinds = hero.outline.map((o) => o.kind)
    for (const k of ['text', 'button', 'media']) assert.ok(kinds.includes(k), `${k} in ${kinds}`)
    const strip = s.find((x) => x.box[3] === 36)
    assert.deepEqual(strip?.background.line, { angle: 90, stops: [['#b2181a', 0], ['#ff8133', 100]] })
  })

  test('a band is its own ground, not that of the card in the middle of its row', async () => {
    const card = '<div class="card"><h3>Card</h3><p>Words</p></div>'
    const s = await read(`<main><section style="height:500px;padding:60px"><h1>Top</h1></section><section class="band"><div class="row">${card.repeat(3)}</div></section>${rest}</main>`,
      '.band{padding:20px 0;background:#fff;overflow:hidden}.row{display:flex}.card{flex:0 0 55%;height:480px;background:#e4e0d8;padding:20px}')
    assert.equal(s[1].surface, '#ffffff')
  })

  test('a long painted wrapper is opened into its bands, and sections come top to bottom', async () => {
    const s = await read(`<main><div style="background:#f7f5f0;display:flex;flex-direction:column"><section style="order:2;height:1500px;padding:60px"><h2>Second</h2><p>Words</p></section><section style="order:1;height:900px;padding:60px"><h1>First</h1><p>Words</p></section><section style="order:3;height:500px;padding:60px"><h2>Third</h2><p>Words</p></section></div></main>`)
    assert.deepEqual(s.map((x) => x.box[3]), [900, 1500, 500])
  })

  test('the coloured tile a picture stands on is in the blueprint', async () => {
    const s = await read(`<main><section style="height:500px;padding:60px"><h1>Top</h1></section><section style="height:600px;padding:60px;background:#fff"><div style="width:400px;height:400px;background:#d9e4dd;border-radius:24px;padding:40px">${pic}</div><h2>Beside</h2></section></main>`)
    const tile = s[1].outline.find((o) => o.tile)?.tile
    assert.deepEqual([tile?.fill, tile?.radius, tile?.box.slice(2)], ['#d9e4dd', 24, [400, 400]])
  })
})

describe('U3: icons by shape and at their size', () => {
  const table = json(join(SKILL, 'lib', 'glyphtable.json'))
  const has = () => true
  const look = (name, o = {}) => ({ solid: false, line: 8, fill: 90, even: true, top: null, grid: table[name].line.grid, ...o })
  test('of figures that mean the same, the one drawn like the site\'s; a label that names another sign is overruled only when it is', async () => {
    const { heldToShape } = await lib('glyphs.mjs')
    assert.equal(heldToShape('shopping-bag', look('handbag'), null, has), 'handbag')
    assert.equal(heldToShape('user', look('circle-user'), null, has), 'circle-user')
    assert.equal(heldToShape('plus', look('shopping-bag'), null, has), 'shopping-bag')
    assert.equal(heldToShape('plus', look('plus'), null, has), 'plus')
    assert.equal(heldToShape('bell', look('handbag'), null, has), 'bell', 'a meaning with no look-alikes stands')
    assert.equal(heldToShape(null, look('package'), null, has), 'package', 'no words, one clear figure')
    assert.equal(heldToShape(null, look('package', { grid: '9'.repeat(32) + '0'.repeat(32) }), null, has), null)
    assert.equal(heldToShape('user', look('circle-user'), null, (n) => n !== 'circle-user') === 'circle-user', false, 'only a figure the set has')
    assert.equal(heldToShape('user', null, null, has), 'user')
  })

  test('a figure is framed to fill its box as the site\'s does, its lines as heavy', async () => {
    const { sizedLike } = await lib('glyphs.mjs')
    const svg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>'
    const big = sizedLike(svg, 'chevron-right', look('chevron-right', { fill: 90, line: 10 }), [16, 16])
    const [x, y, w, h] = big.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
    assert.ok(w < 16 && w === h && x === y && Math.abs(x + w / 2 - 12) < 0.02, big)
    assert.ok(Math.abs(+big.match(/stroke-width="([\d.]+)"/)[1] / w - 0.1) < 0.01, big)
    assert.equal(sizedLike(svg, 'chevron-right', null, [16, 16]), svg)
    assert.equal(sizedLike(svg, 'no-such-figure', look('plus'), [16, 16]), svg)
    assert.equal(sizedLike(svg, 'constructor', look('plus'), [16, 16]), svg)
  })

  test('an icon with no stand-in gets a plain mark, solid or in lines, with its licence; nothing of the site\'s drawing', async () => {
    const LUC = '/npm/lucide-static@1.94.0/', OCT = '/npm/@primer/octicons@19.44.0/'
    const server = await serve({ routes: { [LUC + 'tags.json']: () => ({ type: 'application/json', body: '{"bell":["alarm"]}' }), [OCT + 'build/data.json']: () => ({ type: 'application/json', body: '{}' }) } })
    try {
      const root = tmp('dt-neutral-'), R = join(root, 'run'), taste = join(root, 'demo')
      mkdirSync(R), mkdirSync(taste)
      writeFileSync(join(taste, 'index.html'), '<!doctype html><title>d</title>')
      const row = (o) => ({ set: null, name: null, meaning: null, screens: 3, count: 3, style: '20px fill #111111', size: [20, 20], paint: 'fill', color: '#111111', stroke: null, container: null, vendorable: false, snap: null, svg: null, ...o })
      writeFileSync(join(R, 'app-digest.json'), JSON.stringify({ recurring: [
        row({ key: 'facebook', meaning: 'facebook', look: { solid: true, line: null, fill: 100, even: true, top: null } }),
        row({ key: 'size:20x20', paint: 'stroke', look: { solid: false, line: 8, fill: 60, even: true, top: null } }),
        row({ key: 'size:12x12', size: [12, 12] }),
      ], logo: null }))
      const r = await run(['icons', taste, '--run', R], { DEEP_TASTE_ICONS_BASE: server.url })
      assert.equal(r.code, 0, r.out)
      const rows = json(join(taste, 'icons', 'icons.json')).icons
      assert.deepEqual(rows.map((x) => x.source), ['neutral', 'neutral', 'none'], r.out)
      const solid = readFileSync(join(taste, rows[0].file), 'utf8'), lines = readFileSync(join(taste, rows[1].file), 'utf8')
      assert.match(solid, /fill="currentColor"><rect /)
      assert.match(lines, /fill="none" stroke="currentColor" stroke-width="1\.6"><rect /)
      assert.match(rows[0].licence, /^deep-taste /)
      assert.ok(!existsSync(join(taste, 'icons', 'size-12x12.svg')))
      const { iconLicences } = await lib('audit.mjs')
      assert.equal(iconLicences({ icons: rows }, '').length, 2)
      assert.deepEqual(iconLicences({ icons: rows }, rows.filter((x) => x.file).map((x) => `${x.file} · ${x.licence}`).join('\n')), [])
    } finally { await server.close() }
  })
})

test('U4: pages come in the order that adds most: the FAQ and the offer before a second page of a type', async () => {
  const { visitOrder } = await lib('pages.mjs')
  const row = (type, path) => ({ type, url: 'https://a.test' + path, pattern: path })
  const full = { words: 300, pictures: 3, faq: false, signup: false }
  const samples = [row('about', '/about'), row('home', '/'), row('product-detail', '/p/1'), row('product-detail', '/p/2'), row('legal', '/terms'), row('careers', '/jobs'), row('other', '/offers'), row('pricing', '/pricing')]
  const facts = new Map(samples.map((x) => [x.url, { ...full, signup: /offers|\/p\//.test(x.url), faq: /pricing/.test(x.url) }]))
  const at = visitOrder(samples, facts).map((x) => new URL(x.url).pathname)
  assert.deepEqual(at.slice(0, 3), ['/', '/pricing', '/offers'])
  assert.deepEqual([...at].sort(), samples.map((x) => new URL(x.url).pathname).sort(), 'none lost, none twice')
  assert.ok(at.indexOf('/p/2') > at.indexOf('/about'), String(at))
  assert.equal(samples[0].type, 'about', 'the list given is not changed')
  assert.deepEqual(visitOrder([], new Map()), [])
  assert.equal(visitOrder(samples, new Map()).length, samples.length)
})
