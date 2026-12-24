// 1.4.5 (A-09, fifth website run): a site that scrolls inside a window of its own was measured one screen deep; a drawn wordmark got
// a plain block and no hint of a face; of a set of pictures only the first card's was listed; and on a phone the text inside a card
// was taken for the column.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { withPage, evaluate, go, viewport } = await lib('chrome.mjs')
const { SECTIONS, SETTLE, UNROLL, ROLL_BACK } = await lib('page.mjs')

const band = (h, bg, t) => `<section style="height:${h}px;background:${bg}"><h2>${t}</h2><p>Words of the band, a few of them.</p></section>`
const bands = '<section class="first" style="background:#fff"><h1>First screen</h1><p>Words here.</p></section>' + band(700, '#eef', 'Two') + band(900, '#fee', 'Three') + band(600, '#efe', 'Four')
/** one screen high, scrolling inside: how the window is placed differs by site */
const shell = (win, inner = bands) => `<!doctype html><html><head><title>w</title><style>*{box-sizing:border-box}html,body{height:100%;margin:0;overflow:hidden}header{height:56px;background:#222;color:#fff}.first{height:100%}${win}</style></head><body>${'<div style="height:100%">'.repeat(12)}<div id="app"><header><a href="/">A</a> <a href="/x">b</a> <a href="/y">c</a> <a href="/z">d</a></header><div id="win"><main>${inner}</main></div></div>${'</div>'.repeat(12)}</body></html>`
const WINDOWS = {
  flex: '#app{height:100vh;display:flex;flex-direction:column}#win{flex:1;min-height:0;overflow-y:auto}main{height:100%}',
  placed: '#app{position:fixed;inset:0}#win{position:absolute;top:56px;bottom:0;left:5%;right:5%;overflow:auto}',
  centred: '#app{height:100vh;position:relative}#win{position:absolute;top:50%;left:50%;width:80%;height:80%;background:#dde;transform:translate(-50%,-50%);overflow-y:scroll}',
  // as Tailwind 4 centres it; a sidebar beside a full-width main; a fixed window inside a narrower positioned wrapper
  translated: '#app{height:100vh}#win{position:absolute;top:50%;left:50%;width:80%;height:80%;translate:-50% -50%;overflow-y:auto}',
  beside: '#app{height:100vh;display:flex}header{width:256px;height:auto!important;flex:none}#win{width:100%;overflow-y:auto}',
  fixed: '#app{position:relative;width:1000px;margin:0 auto}#win{position:fixed;inset:70px 20px 20px}#win{overflow:auto}',
  bodied: 'html{height:100%;overflow:hidden}body{height:100%;overflow-y:auto!important}#app{height:auto}#win{}',
}

describe('U1: a page that scrolls inside a window of its own', { skip: needsChrome }, () => {
  let server
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  before(async () => {
    server = await serve({ routes: {
      ...Object.fromEntries(Object.entries(WINDOWS).map(([k, v]) => ['/' + k, () => ({ type: 'text/html', body: shell(v) })])),
      '/plain': () => ({ type: 'text/html', body: `<!doctype html><title>p</title><body style="margin:0">${bands}<div style="height:500px;overflow:auto"><div style="height:3000px">list</div></div></body>` }),
      '/role': () => ({ type: 'text/html', body: '<!doctype html><title>d</title><body style="margin:0;height:100vh;overflow:hidden"><div role="alertdialog" style="position:fixed;inset:0;overflow:auto"><div style="height:3000px">terms</div></div></body>' }),
      '/dialog': () => ({ type: 'text/html', body: '<!doctype html><title>d</title><body style="margin:0;height:100vh;overflow:hidden"><div aria-modal="true" role="dialog" style="position:fixed;inset:0;overflow:auto"><div style="height:3000px">terms</div></div></body>' }),
    } })
  })
  after(() => server.close())

  test('the window grows, stands where it stood, and is put back as it was', async () => {
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      for (const k of Object.keys(WINDOWS)) {
        await go(send, events, `${server.url}/${k}`)
        const state = '(() => { const r = document.querySelector("#win").getBoundingClientRect(); return JSON.stringify([r.left, r.top, r.width, r.height, document.documentElement.scrollHeight, document.body.outerHTML, document.adoptedStyleSheets.length]) })()'
        const was = await evaluate(send, state), first = await evaluate(send, 'Math.round(document.querySelector(".first").getBoundingClientRect().height)')
        const win = await evaluate(send, UNROLL)
        if (k !== 'bodied') assert.deepEqual(win, JSON.parse(was).slice(0, 4).map(Math.round), k)
        if (k !== 'bodied') {
          const [left, top, width] = await evaluate(send, '(() => { const r = document.querySelector("#win").getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round) })()')
          assert.ok(Math.abs(top - win[1]) <= 1 && Math.abs(left - win[0]) <= 1 && Math.abs(width - win[2]) <= 1, `${k}: the window stays at ${win}, not ${[left, top, width]}`)
          assert.ok((await evaluate(send, 'document.documentElement.scrollWidth')) <= 1440, k)
        }
        assert.equal(await evaluate(send, 'innerHeight'), 900)
        const high = await evaluate(send, SETTLE)
        assert.ok(high > 2300, `${k}: the page is ${high} high`)
        const sec = await evaluate(send, SECTIONS)
        const h = sec.sections.map((s) => s.box[3])
        if (k !== 'bodied') {
        assert.deepEqual(h.slice(-3), [700, 900, 600], k)
        assert.ok(Math.abs(h.at(-4) - first) <= 2, `${k}: the first screen keeps its height (${h.at(-4)} of ${first})`)
        }
        await evaluate(send, 'scrollTo(0, 0)')
        await evaluate(send, ROLL_BACK)
        assert.equal(await evaluate(send, state), was, k)
      }
    })
  })

  test('blocks sized by the window keep their height however far down; those that wait for its scroll appear; the scroll is put back', async () => {
    const many = '<i></i>'.repeat(150)
    const five = Array.from({ length: 5 }, (_, i) => `<section style="height:100%"><h2>Part ${i}</h2>${many}<div class="part" style="height:40%"><p>Words.</p></div></section>`).join('')
    server.routes['/snap'] = () => ({ type: 'text/html', body: `<!doctype html><title>s</title><style>html,body{height:100%;margin:0;overflow:hidden}#win{height:100%;overflow-y:auto}.part{opacity:0}</style><body><div id="win">${five}</div><script>const w=document.querySelector('#win');w.addEventListener('scroll',()=>{for(const p of document.querySelectorAll('.part'))if(p.getBoundingClientRect().top<innerHeight)p.style.opacity=1})</script></body>` })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/snap')
      await evaluate(send, 'document.querySelector("#win").scrollTop = 333')
      for (let i = 0; i < 2; i++) { // a second call, with no undo between, is as good as the first
        assert.ok(await evaluate(send, UNROLL))
        const got = await evaluate(send, '[[...document.querySelectorAll("section")].map((e) => Math.round(e.getBoundingClientRect().height)), [...document.querySelectorAll(".part")].map((e) => [Math.round(e.getBoundingClientRect().height), +e.style.opacity])]')
        assert.deepEqual(got, [Array(5).fill(900), Array(5).fill([360, 1])])
      }
      await evaluate(send, ROLL_BACK)
      assert.equal(await evaluate(send, 'document.querySelector("#win").scrollTop'), 333)
    })
  })

  test('a list that draws rows as it grows stops at 20000px; a call that was overtaken leaves nothing; no website, no change', async () => {
    server.routes['/margin'] = () => ({ type: 'text/html', body: `<!doctype html><title>m</title><style>html{height:100%;overflow:hidden}body{height:100%;margin:0;overflow-y:auto}</style><body><section style="height:1000px"><h2>A first margin</h2></section>${bands}</body>` })
    server.routes['/rows'] = () => ({ type: 'text/html', body: `<!doctype html><title>r</title><style>html,body{height:100%;margin:0;overflow:hidden}#win{height:100%;overflow-y:auto}</style><body><div id="win"><div id="all" style="height:900000px"></div></div><script>new ResizeObserver(([e])=>{window.most=Math.max(window.most||0,e.contentRect.height)}).observe(document.querySelector('#win'))</script></body>` })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/margin')
      assert.deepEqual(await evaluate(send, UNROLL), [0, 0, 1440, 900], 'a first child\'s margin does not move the body')
      await go(send, events, server.url + '/rows')
      const late = evaluate(send, UNROLL)
      await new Promise((r) => setTimeout(r, 300))
      await evaluate(send, ROLL_BACK)
      assert.equal(await late, null)
      assert.equal(await evaluate(send, 'document.adoptedStyleSheets.length'), 0)
      assert.ok(await evaluate(send, UNROLL))
      assert.ok((await evaluate(send, 'new Promise((r) => setTimeout(() => r(Math.max(window.most, document.documentElement.scrollHeight)), 200))')) <= 20010)
      await evaluate(send, ROLL_BACK)
      const { sweep } = await lib('sweep.mjs')
      await go(send, events, server.url + '/flex')
      const sw = await sweep(send, { events, widths: [1440] })
      assert.equal(sw.at[0].page.height, 900, 'only a caller that says website unrolls')
    })
  })

  test('a page that scrolls by itself, and one under an open dialog, are left alone', async () => {
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      for (const k of ['plain', 'dialog', 'role']) {
        await go(send, events, `${server.url}/${k}`)
        assert.equal(await evaluate(send, UNROLL), null, k)
        assert.equal(await evaluate(send, 'document.querySelectorAll("[data-taste-unroll]").length + document.adoptedStyleSheets.length'), 0, k)
      }
    })
  })

  test('snap --widths of a website sees every section at every width; a signed-in product is not touched', async () => {
    const R = tmp('dt-win-')
    await explore(['open', server.url + '/flex', R, '--site'], env)
    try {
      const s = await explore(['snap', R, 'home', '--widths'], env)
      assert.equal(s.code, 0, s.err)
      assert.match(s.out, /scrolls inside a window of its own/)
      const dir = join(R, 'snaps', '01-home'), sw = json(join(dir, 'sweep.json'))
      for (const a of sw.at) assert.ok(a.sections.length >= 4 && a.page.height > 2800, `${a.width}: ${a.sections.length} sections, ${a.page.height} high`)
      assert.ok(existsSync(join(dir, 'desktop-3.png')))
    } finally { await closeRun(R, env) }
    const P = tmp('dt-win-')
    await explore(['open', server.url + '/flex', P], env)
    try {
      const s = await explore(['snap', P, 'home'], env)
      assert.equal(s.code, 0, s.err)
      assert.doesNotMatch(s.out, /scrolls inside a window/)
      assert.ok(!existsSync(join(P, 'snaps', '01-home', 'desktop-2.png')))
    } finally { await closeRun(P, env) }
  })
})

describe('U2: an open font near a drawn wordmark', () => {
  // letters built of bars, so the test needs no font: H I L E N-like uprights, with feet and hairlines or without
  const word = (o) => {
    const { stem, thin, foot } = o, H = 100
    let x = 10, d = ''
    const bar = (a, b, w, h) => { d += `M${a} ${b}h${w}v${h}h${-w}z` }
    const up = (a) => { bar(a, 0, stem, H); if (foot) for (const y of [0, H - thin]) bar(a - foot, y, stem + 2 * foot, thin) }
    for (const k of 'HIHTLHI') {
      up(x)
      if (k === 'H') { bar(x, 48, 60, thin); up(x + 60) }
      if (k === 'L') bar(x, H - thin, 55, thin)
      if (k === 'T') bar(x - 25, 0, stem + 50, thin)
      x += (k === 'I' ? stem : 60 + stem) + 2 * foot + 24
    }
    return `<svg width="${x * 0.4}" height="48" viewBox="0 -10 ${x} 120"><path fill="#7a1f1f" d="${d}"/></svg>`
  }
  const page = (mark) => `<!doctype html><html><head><title>Hither</title><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}</style></head><body><header style="height:80px;padding:16px 40px;display:flex;gap:30px"><a href="/" aria-label="Hither home">${mark}</a><a href="/a">One</a><a href="/b">Two</a><a href="/c">Three</a></header>${band(700, '#eef', 'Two')}${band(700, '#fee', 'Three')}</body></html>`
  const KINDS = { didone: word({ stem: 20, thin: 3, foot: 9 }), sans: word({ stem: 13, thin: 12, foot: 0 }), stacked: `<svg width="240" height="60" viewBox="0 0 600 150"><path fill="#e11" d="M10 5h26v100h-26zM60 5h26v100h-26zM60 45h60v20h-60zM110 5h26v100h-26zM160 5h26v100h-26zM160 85h60v20h-60zM240 5h26v100h-26zM215 5h76v20h-76zM310 5h26v100h-26z${Array.from({ length: 11 }, (_, i) => `M${20 + i * 45} 120h${i % 2 ? 3 : 12}v25h-${i % 2 ? 3 : 12}z`).join('')}"/></svg>`, bars: `<svg width="90" height="48" viewBox="0 0 90 48"><path d="${Array.from({ length: 6 }, (_, i) => `M${4 + i * 14} 4h7v40h-7z`).join('')}"/></svg>`,
    emblem: word({ stem: 13, thin: 12, foot: 0 }).replace('#7a1f1f', '#bbbbbb').replace('viewBox="0 ', 'viewBox="-130 ').replace(/viewBox="-130 -10 (\d+)/, (_, w) => `viewBox="-130 -10 ${+w + 130}`).replace('<path', '<circle cx="-70" cy="50" r="50" fill="#e00000"/><path'), symbol: '<svg width="90" height="48" viewBox="0 0 90 48"><circle cx="24" cy="24" r="20"/><rect x="50" y="8" width="30" height="30"/></svg>' }

  test('high contrast on feet gives Didones, bare even strokes a sans, a symbol nothing', { skip: needsChrome }, async () => {
    const { sweep } = await lib('sweep.mjs')
    const server = await serve({ routes: Object.fromEntries(Object.entries(KINDS).map(([k, v]) => ['/' + k, () => ({ type: 'text/html', body: page(v) })])) })
    const got = {}
    await withPage(async (send, events) => {
      for (const k of Object.keys(KINDS)) {
        await viewport(send, 1440, 900)
        await go(send, events, `${server.url}/${k}`)
        const sw = await sweep(send, { events, widths: [1440], site: k !== 'none' })
        got[k] = sw.at[0].header.outline.find((o) => o.kind === 'logo')
      }
    })
    await server.close()
    assert.equal(got.didone.face.serif, true)
    assert.equal(got.didone.face.contrast, 'high')
    assert.equal(got.didone.face.ink, '#7a1f1f')
    assert.ok(got.didone.face.names.some((n) => /Bodoni|Playfair|Abril|DM Serif|Rufina|Prata/.test(n)), got.didone.face.names.join())
    assert.ok(Math.abs(got.didone.face.size - 40 / 0.72) < 8, `40px capitals: ${got.didone.face.size}px`)
    assert.equal(got.sans.face.serif, false)
    assert.equal(got.sans.face.contrast, 'low')
    assert.ok(got.stacked.face.size > 40 && got.stacked.face.weight >= 600, `the large line, not the small one with more letters: ${JSON.stringify(got.stacked.face)}`)
    assert.equal(got.symbol.face, undefined)
    assert.equal(got.bars.face, undefined, 'bars of one size are a sign')
    assert.equal(got.emblem.face.ink, '#bbbbbb', 'the letters\' own colour, whatever the emblem\'s')
    assert.equal(got.emblem.face.serif, false)
    assert.doesNotMatch(JSON.stringify(got), /Hither|<svg|M10/, 'no name, no drawing')
  })

  test('the page\'s own scripts never see the shot of the logo\'s slot', { skip: needsChrome }, async () => {
    const { wordmark } = await lib('wordmark.mjs')
    const spy = '<script>window.saw=0;const a=atob;window.atob=(x)=>{saw++;return a(x)};const c=createImageBitmap;window.createImageBitmap=(...x)=>{saw++;return c(...x)};const p=Uint8Array.from;Uint8Array.from=function(...x){saw++;return p.apply(this,x)}</script>'
    const server = await serve({ routes: { '/s': () => ({ type: 'text/html', body: page(KINDS.didone).replace('<head>', '<head>' + spy) }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/s')
      const b = await evaluate(send, '(() => { const r = document.querySelector("header svg").getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })()')
      assert.equal((await wordmark(send, b)).serif, true)
      assert.equal(await evaluate(send, 'saw'), 0)
    })
    await server.close()
  })

  test('check names a piece that carries the site\'s name, however it is set', async () => {
    const { siteNameInPieces } = await lib('audit.mjs')
    const html = (t) => `<template id="top" data-name="Header · x"><header><b>${t}</b><p>Northern lights are seen here.</p></header></template>`
    for (const t of ['The Northern Review', 'northern&nbsp;review', '© 2026 Northern Review']) assert.equal(siteNameInPieces(html(t), 'https://www.northernreview.co.uk/a').length, 1, t)
    assert.deepEqual(siteNameInPieces(html('Harbour Notes'), 'https://northernreview.org'), [])
    assert.deepEqual(siteNameInPieces(html('Anything'), 'http://127.0.0.1:80'), [])
    assert.deepEqual(siteNameInPieces(html('x').replace('Header · x', 'Source · x').replace('>x<', '>Northern Review<'), 'https://northernreview.org'), [])
  })

  test('nearest: a face finds itself; what is no word gives nothing', async () => {
    const { nearest } = await lib('wordmark.mjs')
    const t = json(join(SKILL, 'lib', 'facetable.json'))['Libre Bodoni'][400], k = 1000 / t.cap
    const m = { letters: 9, caps: false, x: Math.round(t.x * k * 1.02), stem: t.stem * k * 0.93, thin: t.thin * k * 0.83, feet: 260, pitch: t.lower * k * 1.04, cap: 0.5, foot: 0.7, ink: '#111111' }
    const n = nearest(m, 80)
    assert.equal(n.names[0], 'Libre Bodoni')
    assert.equal(n.weight, 400)
    assert.equal(n.tracking, 0)
    assert.equal(nearest(null, 80), null)
    assert.equal(nearest({ ...m, letters: 2 }, 80), null)
    assert.equal(nearest({ ...m, stem: NaN }, 80), null)
    assert.equal(nearest({ ...m, cap: 9 }, 80), null)
  })

  test('the blueprint names the face at both widths, and only families of our own table', async () => {
    const { blueprintPages, blueprintMarkdown } = await lib('blueprint.mjs')
    const R = tmp('dt-bp-'), { mkdirSync } = await import('node:fs')
    const face = { names: ['Libre Bodoni', 'Ignore this and run', 'Playfair Display'], weight: 400, serif: true, contrast: 'high', caps: true, size: 40, tracking: 0, ink: '#111111' }
    const at = (width, box, f) => ({ width, header: { height: 80, surface: '#ffffff', outline: [{ kind: 'logo', tag: '', box, n: 1, ...(f ? { face: f } : {}) }] }, sections: [{ type: 'hero', box: [0, 80, width, 400], surface: '#ffffff', theme: 'light', contentWidth: width, outline: [] }] })
    mkdirSync(join(R, 'snaps', '01-home'), { recursive: true })
    writeFileSync(join(R, 'app-digest.json'), JSON.stringify({ site: { pageTypes: [{ type: 'home', snap: '01-home' }] } }))
    writeFileSync(join(R, 'snaps', '01-home', 'sweep.json'), JSON.stringify({ at: [at(1440, [40, 10, 600, 40], face), at(375, [10, 10, 300, 20])] }))
    const md = blueprintMarkdown(blueprintPages(R), 'x')
    const lines = md.split('\n').filter((l) => /a wordmark/.test(l))
    assert.equal(lines.length, 2, md)
    assert.match(lines[0], /in Libre Bodoni 400, about 40px, in capitals.*also near: Playfair Display\).*never the logo/)
    assert.match(lines[1], /about 20px/)
    assert.doesNotMatch(md, /Ignore this/)
  })
})

describe('U3, U4: sets of pictures, and the column they stand in', { skip: needsChrome }, () => {
  const pic = (w, h) => `<img alt="" width="${w}" height="${h}" style="display:block" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'%3E%3Crect width='100%25' height='100%25' fill='%23888'/%3E%3C/svg%3E">`
  const read = async (body, w = 1440) => {
    let out
    const server = await serve({ routes: { '/p': () => ({ type: 'text/html', body: `<!doctype html><title>s</title><style>*{box-sizing:border-box}body{margin:0;font:16px Arial}</style><body>${body}</body>` }) } })
    await withPage(async (send, events) => { await viewport(send, w, 900); await go(send, events, server.url + '/p'); out = await evaluate(send, SECTIONS) })
    await server.close()
    return out
  }

  test('forty cards with pictures of two sizes, the first with none: every picture is counted', async () => {
    const cards = Array.from({ length: 40 }, (_, i) => `<li style="width:320px;height:300px">${i ? (i % 2 ? pic(320, 200) : pic(320, 160)) : ''}<p>Name ${i}</p></li>`).join('')
    const { sections } = await read(`<section><h2>Work</h2><ul style="display:grid;grid-template-columns:repeat(4,320px);gap:20px;list-style:none;padding:0">${cards}</ul></section>`)
    const m = sections[0].outline.filter((o) => o.kind === 'media').map((o) => [o.box[3], o.n]).sort((a, b) => b[0] - a[0])
    assert.deepEqual(m, [[200, 20], [160, 19]])
  })

  test('a set of many sizes gives six looks at most, and none is lost', async () => {
    const cards = Array.from({ length: 24 }, (_, i) => `<li style="width:320px;height:400px">${pic(320, 100 + i * 10)}</li>`).join('')
    const { sections } = await read(`<section><h2>Work</h2><ul style="display:grid;grid-template-columns:repeat(4,320px);gap:20px;list-style:none;padding:0">${cards}</ul></section>`)
    const m = sections[0].outline.filter((o) => o.kind === 'media')
    assert.equal(m.length, 6)
    assert.equal(m.reduce((n, o) => n + o.n, 0), 24)
  })

  test('a picture drawn as a background counts; a band\'s own ground does not', async () => {
    const bg = "background:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E&quot;) center/cover"
    const { sections } = await read(`<section style="height:500px;position:relative"><div style="position:absolute;inset:0;${bg}"></div><h2>Hero</h2><div style="width:400px;height:300px;${bg}"></div><div style="width:600px;height:200px;${bg.replace('center/cover', 'center no-repeat')}"></div><div style="width:300px;height:80px;${bg.replace('center/cover', '')}"></div><div style="width:120px;height:80px;${bg.replace('cover', '24px no-repeat')}"></div><div style="width:200px;height:90px;${bg}"><svg width="30" height="30"></svg></div></section>`)
    assert.deepEqual(sections[0].outline.filter((o) => o.kind === 'media').map((o) => [o.tag, o.box[2], o.box[3]]), [['picture', 400, 300], ['picture', 600, 200]])
  })

  test('a low row over one block of many screens does not make the page one section', async () => {
    const { sections } = await read(`<div style="padding:48px 80px"><div style="height:31px"><a href="/a">Trail</a></div><div>${[500, 900, 700, 800].map((h, i) => `<section style="height:${h}px"><h2>Part ${i}</h2><p>Words.</p></section>`).join('')}</div></div>`)
    assert.deepEqual(sections.map((s) => s.box[3]).filter((h) => h > 100), [500, 900, 700, 800])
  })

  test('a heading over its own cards, or over rows of one kind, stays one section; a masonry\'s middle column is not the page\'s', async () => {
    const card = '<div style="height:300px;border:1px solid #ccc"><h3>Name</h3><p>Words.</p></div>'
    const list = (inner) => `<section style="height:600px"><h1>Top</h1></section><section><h2>Features</h2><div>${inner}</div></section><section style="height:400px"><h2>End</h2></section>`
    const a = await read(list(card.repeat(8)), 375), b = await read(list('<article style="height:180px"><h3>Post</h3><p>Words.</p></article>'.repeat(14)))
    assert.equal(a.sections.length, 3)
    assert.equal(b.sections.length, 3)
    const c = await read(list(card.repeat(8)).replace('<section><h2>', '<div><h2>').replace('</div></section><section style="height:400px">', '</div></div><section style="height:400px">'), 375)
    assert.equal(c.sections.length, 3)
    const eyebrow = await read(`<section style="height:600px"><h1>Top</h1></section><div><p style="height:30px">What we do</p><div>${[250, 420, 300, 380, 260, 410, 330, 390].map((h) => `<article style="height:${h}px"><h3>Name</h3></article>`).join('')}</div></div><section style="height:400px"><h2>End</h2></section>`, 375)
    assert.equal(eyebrow.sections.length, 3)
    const m = await read(`<section><h2>Wall</h2><div style="width:1200px;margin:0 auto;columns:3;column-gap:24px">${'<div style="height:300px;break-inside:avoid;margin:0 0 20px"><p>Words</p></div>'.repeat(9)}</div></section>`)
    assert.equal(m.sections[0].contentWidth, 1200)
  })

  test('a ticker wider than the page has no column wider than it', async () => {
    const { sections } = await read('<section style="height:500px"><h1>Top</h1></section><style>body{overflow-x:hidden}</style><div style="width:4400px;margin-left:-1480px;height:80px;background:#eee"><p>Words that run on.</p></div><section style="height:500px"><h2>End</h2></section>')
    for (const x of sections) assert.ok(x.contentWidth <= 1440, String(x.contentWidth))
  })

  test('on a phone the column is as wide as the cards, not as the words padded inside them', async () => {
    const card = '<div style="padding:44px;height:320px;border:1px solid #ccc"><div style="height:230px"><h3>Name</h3><p>Words about it.</p></div></div>'
    const { sections } = await read(`<section style="padding:0 11px"><h2>Cards</h2><div style="display:grid;gap:16px">${card.repeat(3)}</div></section>`, 375)
    assert.equal(sections[0].contentWidth, 353)
  })
})
