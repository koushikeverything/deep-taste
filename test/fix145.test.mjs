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
}

describe('U1: a page that scrolls inside a window of its own', { skip: needsChrome }, () => {
  let server
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  before(async () => {
    server = await serve({ routes: {
      ...Object.fromEntries(Object.entries(WINDOWS).map(([k, v]) => ['/' + k, () => ({ type: 'text/html', body: shell(v) })])),
      '/plain': () => ({ type: 'text/html', body: `<!doctype html><title>p</title><body style="margin:0">${bands}<div style="height:500px;overflow:auto"><div style="height:3000px">list</div></div></body>` }),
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
        assert.deepEqual(win, JSON.parse(was).slice(0, 4).map(Math.round), k)
        const top = await evaluate(send, 'Math.round(document.querySelector("#win").getBoundingClientRect().top)')
        assert.ok(Math.abs(top - win[1]) <= 1, `${k}: the window stays at ${win[1]}, not ${top}`)
        assert.equal(await evaluate(send, 'innerHeight'), 900)
        const high = await evaluate(send, SETTLE)
        assert.ok(high > 2300, `${k}: the page is ${high} high`)
        const sec = await evaluate(send, SECTIONS)
        const h = sec.sections.map((s) => s.box[3])
        assert.deepEqual(h.slice(-3), [700, 900, 600], k)
        assert.ok(Math.abs(h[0] - first) <= 2, `${k}: the first screen keeps its height (${h[0]} of ${first})`)
        await evaluate(send, 'scrollTo(0, 0)')
        await evaluate(send, ROLL_BACK)
        assert.equal(await evaluate(send, state), was, k)
      }
    })
  })

  test('a page that scrolls by itself, and one under an open dialog, are left alone', async () => {
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      for (const k of ['plain', 'dialog']) {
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
    const bg = "background:url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E&quot;)"
    const { sections } = await read(`<section style="height:500px;position:relative"><div style="position:absolute;inset:0;${bg}"></div><h2>Hero</h2><div style="width:400px;height:300px;${bg}"></div></section>`)
    assert.deepEqual(sections[0].outline.filter((o) => o.kind === 'media').map((o) => [o.tag, o.box[2], o.box[3]]), [['picture', 400, 300]])
  })

  test('a low row over one block of many screens does not make the page one section', async () => {
    const { sections } = await read(`<div style="padding:48px 80px"><div style="height:31px"><a href="/a">Trail</a></div><div>${[600, 900, 700, 800].map((h, i) => `<section style="height:${h}px"><h2>Part ${i}</h2><p>Words.</p></section>`).join('')}</div></div>`)
    assert.deepEqual(sections.map((s) => s.box[3]).filter((h) => h > 100), [600, 900, 700, 800])
  })

  test('on a phone the column is as wide as the cards, not as the words padded inside them', async () => {
    const card = '<div style="padding:44px;height:320px;border:1px solid #ccc"><div style="height:230px"><h3>Name</h3><p>Words about it.</p></div></div>'
    const { sections } = await read(`<section style="padding:0 11px"><h2>Cards</h2><div style="display:grid;gap:16px">${card.repeat(3)}</div></section>`, 375)
    assert.equal(sections[0].contentWidth, 353)
  })
})
