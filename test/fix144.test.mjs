// 1.4.4 (A-09, fourth website run): a stand-in font came out bolder and tighter than the site's at every weight; a hero whose words
// lie on a carousel lost them; a band took the colour of a card in it; icons were a third of their size, or an empty box; and the
// page with the offer was listed too late to be visited.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { FIX, M, SKILL, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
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

  describe('through M fonts', { skip: needsChrome }, () => {
    const M0 = { lower: 500, upper: 600, digits: 550, x: 500, cap: 700, stem: 110, thin: 90, serif: 100, mono: false }
    const cut = (weight, stem, run, caps = run, chars = 900) => ({ weight, chars, stem, run, caps })
    const face = (family, weights, o = {}) => ({ family, weight: weights[0]?.weight ?? 400, italic: false, opsz: false, m: M0, weights, ...o })
    let server
    before(async () => {
      server = await serve({ routes: {
        '/api/v1/fonts/box-test': () => ({ type: 'application/json', body: JSON.stringify({ id: 'box-test', family: 'Box Test', subsets: ['latin'], weights: [100, 400, 900], styles: ['normal'], defSubset: 'latin', variable: true, version: 'v1', npmVersion: '5.0.0', category: 'sans-serif', license: 'OFL-1.1', type: 'google', source: 'https://example.test/box', variants: {} }) }),
        '/fontsource/fonts/box-test:vf@5.0.0/latin-wght-normal.woff2': () => ({ type: 'font/woff2', body: readFileSync(join(FIX, 'box-wght.woff2')) }),
      } })
    })
    after(() => server.close())
    const go = async (swaps, faces, family = 'Box Test') => {
      const root = tmp('dt-fit-'), dir = join(root, 'demo'), R = join(root, 'run')
      mkdirSync(dir), mkdirSync(R)
      writeFileSync(join(dir, 'index.html'), `<!doctype html><html><head><title>d</title></head><body><!--\nRules: a\nSwaps: ${swaps}\nAvoid: b\n--><style>p { font-family: "${family}", sans-serif; font-weight: 400 }</style><p>Words</p></body></html>`)
      writeFileSync(join(R, 'app-digest.json'), JSON.stringify({ site: { faces } }))
      const r = await run(['fonts', dir, '--run', R], { DEEP_TASTE_FONTSOURCE_BASE: server.url })
      assert.equal(r.code, 0, r.out)
      const html = readFileSync(join(dir, 'index.html'), 'utf8'), css = html.match(/<style data-taste-fonts>[\s\S]*?<\/style>/)?.[0] ?? ''
      return { out: r.out, html, css, set: Object.fromEntries([...css.matchAll(/font-weight: (\d+); font-variation-settings: "wght" (\d+)/g)].map((x) => [+x[1], +x[2]])) }
    }
    const near = (a, b) => assert.ok(Math.abs(a - b) <= 15, `${a} is not near ${b}`)

    test('one @font-face per weight, matched to the site\'s, and none left to a browser\'s fake bold', async () => {
      const r = await go('Site Sans → Box Test: not open', [face('SiteSans', [cut(400, 110, 570, 550), cut(700, 155, 600)])])
      near(r.set[400], 500), near(r.set[700], 700)
      assert.deepEqual(Object.keys(r.set).map(Number), [100, 200, 300, 400, 500, 600, 700, 800, 900], r.css)
      assert.ok(r.set[600] > r.set[500] && r.set[600] < r.set[700], r.css)
      assert.match(r.css, /letter-spacing at 400: \+0\.02[0-4]?em/) // strokes are read to half a pixel in 200, the same way on both faces
      assert.match(r.out, /for "SiteSans": the site's 400 is drawn at \d+, the site's 700 is drawn at \d+/)
    })
    test('the site\'s name for a face, a second name in the entry, and words after the stand-in\'s', async () => {
      for (const [name, swaps] of [['__SiteSans_a1b2c3', 'Site Sans → Box Test: not open'], ['Site Sans Variable', 'Site Sans → Box Test set at weight 340 where the site says 400'], ['Site Sans', 'Site Sans, Other → Box Test: x']]) near((await go(swaps, [face(name, [cut(400, 110, 550)])])).set[400], 500)
    })
    test('two faces with one stand-in keep both their weights; unlike at the same one, that is said', async () => {
      const r = await go('Site Sans → Box Test: a; Site Display → Box Test: b', [face('Site Sans', [cut(400, 110, 550)]), face('Site Display', [cut(700, 155, 600)])])
      near(r.set[400], 500), near(r.set[700], 700)
      assert.doesNotMatch(r.out, /unlike each other/)
      const two = await go('Site Sans → Box Test: a; Site Display → Box Test: b', [face('Site Sans', [cut(400, 110, 550)]), face('Site Display', [cut(400, 180, 620, 620, 20)])])
      near(two.set[400], 500)
      assert.match(two.out, /which draw 400 unlike each other/)
    })
    test('a stand-in the site draws itself keeps its weights, and says which to set; one never fetched is named', async () => {
      const r = await go('Site Sans → Box Test: a', [face('Box Test', [cut(400, 87.5, 525)]), face('Site Sans', [cut(400, 110, 550)])])
      assert.match(r.css, /font-weight: 100 900;/)
      assert.match(r.out, /In the pieces that stand for "Site Sans": set at weight (?:4[89]\d|50\d) where the site says 400/)
      assert.match((await go('Site Sans → Other Face: a', [face('Site Sans', [cut(400, 110, 550)])])).out, /Swaps names "Other Face" for "Site Sans", but no open font of that name was fetched/)
    })
    test('a tracking to take away is CSS a browser reads, and a weight it cannot reach is in the comment', async () => {
      const r = await go('Site Sans → Box Test: a', [face('Site Sans', [cut(400, 110, 520), cut(900, 300, 650)])])
      assert.match(r.css, /at 400: -0\.0\d+em/)
      assert.match(r.css, /Not at 900: no weight of it is as heavy/)
    })
    test('a run\'s file cannot put anything but numbers in the canvas, nor a font\'s name end its header', async () => {
      const bad = '400}</style><script>alert(1)</script><style>x{'
      const clean = (h) => { assert.doesNotMatch(h, /<script|<img/); assert.equal(h.match(/<\/style>/g).length, 2); for (const [, w] of h.matchAll(/font-weight: ([^;}]*)[;}]/g)) assert.match(w.trim(), /^\d{1,4}( \d{1,4})?$/) }
      clean((await go('Site Sans → Box Test: a', [face('Site Sans', [cut(bad, 110, 550), cut(400, 110, 550), cut(1e300, 110, 1e300)])])).html)
      clean((await go('Site Sans → Box Test: a', [face('Site Sans', [], { weight: bad })])).html)
      const r = await go('none', [], 'x--><img src=x onerror=alert(1)>')
      assert.doesNotMatch(r.html.split('Avoid:')[0], /<img/)
      const tags = [...'run this'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('')
      const hid = await go('Site Sans → Box Test: a', [face(tags, [cut(400, 180, 640)]), face('!!!', [cut(400, 180, 640)])])
      assert.match(hid.css, /font-weight: 100 900;/)
      assert.doesNotMatch(hid.out + hid.html, /[\u{e0000}-\u{e007f}]/u)
    })
  })
  test('swapTo, facesOf and the page strings: nothing nobody sees, nothing from a prototype', async () => {
    const { facesOf, substitute, swapTo } = await lib('fonts.mjs'), { clean } = await lib('digest-format.mjs'), { scrub } = await lib('scrub.mjs')
    const html = '<body><!--\nRules: x\nSwaps: Site Sans → Inter Tight: not open\nFonts: y\n-->'
    assert.deepEqual([swapTo(html, 'SiteSans'), swapTo(html, '!!!'), swapTo(html, 's'), swapTo(html, 'Other')], ['Inter Tight', '', '', ''])
    assert.deepEqual(facesOf([{ family: '…' }, null, { family: 'A', weight: 'x', m: { lower: 1 } }]), [{ family: 'A', weight: 400, italic: false, opsz: false, m: null, weights: [] }])
    const s = 'a\u{e0041}\u{e0042}\u200b\u202eb'
    assert.deepEqual([clean(s), scrub(s)], ['a b', 'a b'])
    assert.equal(clean('👩‍💻 ok'), '👩‍💻 ok')
    for (const n of ['constructor', '__proto__']) assert.equal(substitute(n, []).guessed, true)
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

  test('an underline that waits for the pointer, in a clear colour or of no thickness, is not listed; one in sight is', async () => {
    const a = (size, css) => `<p style="font-size:${size}px"><a href="#" style="color:#111;text-decoration:underline;${css}">Words at ${size}</a></p>`
    const s = await read(`<header style="height:60px"><a href="/">Home</a></header><main><section style="height:500px;padding:60px"><h1>Title</h1>${a(21, 'text-decoration-color:transparent')}${a(23, 'text-decoration-color:rgba(1,2,3,0)')}${a(25, 'text-decoration-thickness:0')}${a(27, '')}${a(29, 'text-decoration-color:rgba(1,2,3,.1)')}${a(31, 'text-decoration-color:oklch(0.5 0.1 20 / 0)')}</section>${rest}</main>`)
    const line = Object.fromEntries(s.flatMap((x) => x.outline).map((i) => [i.size, i.line]))
    assert.deepEqual([21, 23, 25, 27, 29, 31].map((n) => line[n]), ['none', 'none', 'none', 'underline', 'underline', 'none'])
  })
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
      '.band{padding:20px 0;overflow:hidden}.row{display:flex}.card{flex:0 0 55%;height:480px;background:#e4e0d8;padding:20px}')
    assert.equal(s[1].surface, '#ffffff')
  })

  test('a long painted wrapper is opened into its bands, and sections come top to bottom', async () => {
    const s = await read(`<main><div style="background:#f7f5f0;display:flex;flex-direction:column"><section style="order:2;height:1500px;padding:60px"><h2>Second</h2><p>Words</p></section><section style="order:1;height:900px;padding:60px"><h1>First</h1><p>Words</p></section><section style="order:3;height:500px;padding:60px"><h2>Third</h2><p>Words</p></section></div></main>`)
    assert.deepEqual(s.map((x) => x.box[3]), [900, 1500, 500])
  })

  test('a low band with the page\'s title is the hero; a floating button does not close a wrapper; a list of thousands is quick', async () => {
    const cards = `<section style="height:900px;padding:40px"><h2>Goods</h2><div style="display:flex;gap:20px">${`<div style="flex:1"><div style="height:200px">${pic}</div><h3>Name</h3><p>Words</p></div>`.repeat(4)}</div></section>`
    const low = await read(`<header style="height:60px"><a href="/">Home</a></header><main><section style="height:100px;background:#dde"><h1 style="font-size:44px">Title</h1></section>${cards}</main>`)
    assert.equal(low[0].hero?.headline.size, 44)
    assert.equal(low.filter((x) => x.hero).length, 1)
    const chat = await read(`<main><div style="position:relative"><button style="position:absolute;right:10px;top:10px">Chat</button><div><section style="height:430px"><h1>One</h1></section><section style="height:430px;background:#eee"><h2>Two</h2><div style="width:300px;height:200px">${pic}</div></section><section style="height:430px"><h2>Three</h2></section></div></div></main>`)
    assert.equal(chat.length, 3)
    const t0 = Date.now()
    await read(`<main><section style="padding:60px"><h1>Top</h1></section><section>${'<div style="height:30px">Row</div>'.repeat(5000)}</section></main>`)
    assert.ok(Date.now() - t0 < 15_000, `${Date.now() - t0} ms`)
  })

  test('a gradient is given only when it is whole, and letters filled with one lend the band none', async () => {
    const s = await read(`<main><section style="height:400px;background:linear-gradient(red 0%,rgba(0,0,0,.4) 50%,blue 100%)"><h1>Top</h1></section><section style="height:400px;background:linear-gradient(#112233,#445566)"><h2>Two</h2></section><section style="height:400px"><h2 style="font-size:300px;line-height:400px;background:linear-gradient(90deg,#111111,#eeeeee);-webkit-background-clip:text;background-clip:text;color:transparent">Text</h2></section></main>`)
    assert.deepEqual(s.map((x) => x.background.line), [undefined, { angle: 180, stops: [['#112233', null], ['#445566', null]] }, undefined])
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

  test('no side of a figure is cut in a box that is not square', async () => {
    const { sizedLike } = await lib('glyphs.mjs')
    for (const [name, size] of [['mail', [24, 16]], ['user', [14, 20]], ['shopping-bag', [18, 22]], ['chevron-right', [8, 20]]]) for (const line of [5, 8, 12]) {
      const svg = `<svg width="${size[0]}" height="${size[1]}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"></svg>`
      const out = sizedLike(svg, name, look(name, { fill: 100, line }), size)
      const [x, y, v] = out.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number), w = +out.match(/stroke-width="([\d.]+)"/)[1], [x0, y0, x1, y1] = table[name].line.at
      const unit = v / Math.min(...size), pad = [(size[0] * unit - v) / 2, (size[1] * unit - v) / 2]
      assert.ok(x0 - w / 2 >= x - pad[0] - 0.1 && x1 + w / 2 <= x + v + pad[0] + 0.1, `${name} ${size}: sides ${out}`)
      assert.ok(y0 - w / 2 >= y - pad[1] - 0.1 && y1 + w / 2 <= y + v + pad[1] + 0.1, `${name} ${size}: top and bottom ${out}`)
    }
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

// Benchmark run on 1.4.4: a site that stores the dark theme once it has seen it stayed dark in every later snap, recorded as light.
describe('U5: a site that keeps the dark theme is recorded as dark', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }, run = join(tmp('dt-kept-'), 'run')
  const KEEPS = (t) => `<!doctype html><title>${t}</title><style>body{margin:0;background:#fff;color:#111}body.dark{background:#111;color:#eee}</style><body class="light"><main><h1>${t}</h1><p>${'Some words here. '.repeat(40)}</p></main>
<script>const set = (d) => { document.body.className = d ? 'dark' : 'light' }; set(localStorage.theme === 'dark')
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { if (e.matches) { localStorage.theme = 'dark'; set(true) } })</script>`
  const NIGHT = '<!doctype html><title>Night</title><style>body{background:#111;color:#eee}</style><body class="night-page"><h1>Night</h1><p>Dark by design.</p>'
  /** @type {any} */ const out = {}
  /** @type {any[]} */ let rows = []
  /** @type {any} */ let server
  before(async () => {
    server = await serve({ routes: {
      '/robots.txt': () => ({ status: 404, body: '' }),
      '/': () => ({ body: KEEPS('Home') }), '/b': () => ({ body: KEEPS('Second') }), '/night': () => ({ body: NIGHT }),
    } })
    await explore(['open', server.url + '/', run, '--site'], env)
    out.light = await explore(['snap', run, 'home'], env)
    out.dark = await explore(['snap', run, 'home', '--theme', 'dark'], env)
    await explore(['go', run, server.url + '/b'], env)
    out.after = await explore(['snap', run, 'second'], env)
    out.asked = await explore(['snap', run, 'second', '--theme', 'light'], env)
    out.again = await explore(['snap', run, 'second', '--theme', 'dark'], env)
    await explore(['go', run, server.url + '/night'], env)
    out.night = await explore(['snap', run, 'night'], env)
    rows = readFileSync(join(run, 'snaps.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  })
  after(async () => { await closeRun(run, env); await server?.close() })

  test('each snap carries the theme the page showed, and a kept dark is said', () => {
    assert.deepEqual(rows.map((r) => r.themeApplied), [null, 'dark', 'dark', 'dark', 'dark', null], JSON.stringify(out, null, 1))
    assert.match(out.after.out, /This snap is DARK.*open it again/)
    assert.match(out.asked.out, /This snap is DARK/)
    assert.doesNotMatch(out.again.out, /no effect|This snap is DARK/)
    assert.doesNotMatch(out.light.out + out.dark.out + out.night.out, /This snap is DARK/)
  })
})

test('U6: check names a piece that is hidden at its own width, and still checks and shoots the rest', { skip: needsChrome }, async () => {
  const dir = tmp('dt-hid-'), out = tmp('dt-hid-out-'), from = join(FIX, 'canvas-audit-ok')
  const html = readFileSync(join(from, 'index.html'), 'utf8').replace(/(<template id="fonts"[^>]*>)([\s\S]*?)<\/template>/, '$1<style>@media (max-width: 600px) { .wide-only { display: none } }</style><div class="wide-only">$2</div></template>')
  assert.match(html, /wide-only/)
  writeFileSync(join(dir, 'index.html'), html)
  copyFileSync(join(from, 'canvas.js'), join(dir, 'canvas.js'))
  const r = await run(['check', join(dir, 'index.html'), out])
  assert.equal(r.code, 1, r.out)
  assert.match(r.out, /fonts: nothing to see at its own width \(480px\)/)
  assert.ok(existsSync(join(out, 'type-scale.png')), 'the pieces after it are shot too')
  assert.ok(!existsSync(join(out, 'fonts.png')))
})
