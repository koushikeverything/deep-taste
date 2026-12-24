// 1.4.2 (A-09, second website run): what the blueprint left out or got wrong: hairlines, frames drawn with a
// pseudo-element, small icons, a band whose ground is a picture, and every page after the first of its type.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const { withPage, evaluate, go, viewport } = await import(join(SKILL, 'lib', 'chrome.mjs'))
const { FACES, SECTIONS, probe } = await import(join(SKILL, 'lib', 'page.mjs'))
const { blueprintMarkdown, blueprintPages } = await import(join(SKILL, 'lib', 'blueprint.mjs'))
const { widthRows } = await import(join(SKILL, 'lib', 'site-digest.mjs'))
const { pageType, pickSamples, skipped, whole } = await import(join(SKILL, 'lib', 'pages.mjs'))

const PIC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="10" height="10"%3E%3Crect width="10" height="10" fill="%23222"/%3E%3C/svg%3E'
const PAGE = `<!doctype html><title>Lines</title><style>
  @font-face{font-family:"Own Serif";src:local("Georgia"),local("Times New Roman")}
  body{margin:0;font:16px "Own Serif",serif}section{padding:40px 100px;position:relative}
  .row{border-top:1px solid #cccccc;height:60px}.cell{position:relative;width:300px;height:200px}
  .cell::after{content:"";position:absolute;inset:0;border:1px solid #2e2e2e}
  .tick::before{content:"";position:absolute;left:0;bottom:0;width:120px;height:2px;background:#ff0000}
</style><main>
<section style="height:400px"><img src='${PIC}' style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" alt=""><h1 style="position:relative;color:#fff">Opening</h1></section>
<section><h2>Rows</h2><div class="row">One</div><div class="row">Two</div><div class="row">Three</div><hr style="border:0;height:1px;background:#0000ff"></section>
<section style="background:#f4f4f4"><h2>Cells</h2><div class="cell">Cell <svg width="16" height="16" viewBox="0 0 16 16"><path fill="#00aa00" d="M2 2h12v12H2z"/></svg></div><p class="tick" style="position:relative;height:40px">Mark</p>
<svg width="500" height="10" viewBox="0 0 500 10"><line x1="0" y1="5" x2="500" y2="5" stroke="#123456"/></svg></section></main>`

describe('what the blueprint keeps', { skip: needsChrome }, () => {
  let server, sec, faces
  before(async () => {
    server = await serve({ routes: { '/': () => ({ body: PAGE }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/')
      await evaluate(send, 'document.fonts.ready.then(() => 1)')
      sec = await evaluate(send, SECTIONS)
      faces = await evaluate(send, FACES)
    })
  })
  after(() => server.close())
  const items = (kind) => sec.sections.flatMap((s) => s.outline).filter((o) => o.kind === kind)

  test('A-09: hairlines: borders of rows with their step, an <hr>, a pseudo-element and an SVG line', () => {
    const rules = items('rule')
    const row = rules.find((r) => r.fill === '#cccccc')
    assert.deepEqual([row?.n, row?.box[2], row?.box[3], row?.step], [3, 1240, 1, 61], JSON.stringify(rules))
    for (const [c, w] of [['#0000ff', 1240], ['#ff0000', 120], ['#123456', 500]]) assert.equal(rules.find((r) => r.fill === c)?.box[2], w, c)
  })
  test('A-09: a frame drawn with a pseudo-element, and a small icon with its size and colour', () => {
    const [f] = items('frame')
    assert.deepEqual([f?.box[2], f?.box[3], f?.fill], [300, 200, '#2e2e2e'])
    const [i] = items('icon')
    assert.deepEqual([i?.box[2], i?.box[3], i?.fill], [16, 16, '#00aa00'])
  })
  test('A-09: a loaded web font is measured: letters, contrast and serifs, with no words of the page', () => {
    assert.equal(faces.length, 1)
    assert.equal(faces[0].family, 'Own Serif')
    assert.ok(faces[0].m.serif > 130 && faces[0].m.thin < faces[0].m.stem && faces[0].opsz === false, JSON.stringify(faces))
  })
  test('A-09: every unlike page is written, a picture over a band is said, and two pages of one layout are written once', () => {
    const run = tmp('dt-lines-')
    const shot = (dir, sections) => { mkdirSync(join(run, 'snaps', dir), { recursive: true }); writeFileSync(join(run, 'snaps', dir, 'sweep.json'), JSON.stringify({ at: [{ width: 1440, sections }] })) }
    const typed = sec.sections.map((s, i) => ({ ...s, type: ['hero', 'other', 'feature-grid'][i] }))
    shot('01-a', typed); shot('02-b', typed.slice(1)); shot('03-c', typed)
    writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ site: { origin: 'https://x.test', pageTypes: ['01-a', '02-b', '03-c'].map((snap) => ({ type: 'other', snap })) } }))
    const pages = blueprintPages(run)
    assert.deepEqual(pages.map((p) => p.type), ['other', 'other-2'])
    const md = blueprintMarkdown(pages, 'https://x.test')
    assert.match(md, /## other-2 · desktop 1440 \(snap 2 of the walk\)/)
    assert.match(md, /hero\*\*.*a picture covers the ground: read its colour from the shot/)
    assert.match(md, /`other\.2\.\d+` rule ×3 every 61: x 100, y \d+, 1240×1 · #cccccc/)
    assert.doesNotMatch(md.replaceAll('**Opening** ·', ''), /Opening|Cells/) // the page's words; the blueprint's own label is not one
  })
})

test('A-09: addresses: a shop\'s /pages/, a portfolio, a podcast list; menu pages are sampled, feeds are not types', () => {
  const o = 'https://site.test'
  for (const [p, t] of Object.entries({ '/pages/our-story': 'about', '/pages/shoe-care': 'other', '/people': 'about', '/showcase': 'work', '/showcase/a-launch': 'case-study', '/services': 'feature', '/podcasts': 'blog-index', '/page/2': 'other', '/stories-categories/food': 'blog-index' })) assert.equal(pageType(o + p), t, p)
  assert.deepEqual(['/feed/', '/a/rss', '/users/sign_in', '/login', '/cart', '/blog', '/accounting', '/logins-explained', '/payments/checkout', '/features/login', '/docs/account/roles', '/en/login'].filter((p) => skipped(o + p)), ['/feed/', '/a/rss', '/users/sign_in', '/login', '/cart', '/en/login'])
  for (const p of ['/logout.php', '/wp-login.php?action=logout', '/signoff', '/log%6Fut', '/logout;x=1', '/deals/?add-to-cart=12', '/newsletter/unsubscribe?all=1', '/a/b/log-out']) assert.ok(skipped(o + p), p)
  // an address is kept whole or not at all: one cut short is no address, or another one
  const long = `https://${'x'.repeat(320)}@site.test/p`
  assert.deepEqual([whole(long), whole('https://'), whole(null), whole(o + '/a')], [null, null, null, o + '/a'])
  assert.equal(skipped('https://'), true)
  assert.equal(pickSamples(o, [{ url: 'https://' }, { url: o + '/blog' }]).samples.length, 2)
  const found = [...Array.from({ length: 30 }, (_, i) => ({ url: `${o}/x/entry-${i}` })), { url: o + '/materials', menu: true }, { url: o + '/lab', menu: true }, { url: o + '/quiet' }]
  const shop = pickSamples(o, ['/shop', '/product/issue-62', '/topic/a', '/topic/b', '/topic/c'].map((p) => ({ url: o + p, menu: true }))).samples
  assert.equal(shop.find((s) => s.url.endsWith('/issue-62')).type, 'product-detail') // a shop's product, not a feature page
  assert.equal(pickSamples(o, [{ url: o + '/product/tour' }]).samples[1].type, 'feature')
  assert.ok(shop.filter((s) => s.url.includes('/topic/')).length <= 2, 'pages of one parent share a layout')
  const urls = pickSamples(o, found).samples.map((s) => s.url)
  assert.ok(urls.includes(o + '/materials') && urls.includes(o + '/lab'), urls.join(' '))
})

describe('the menu, and the faces', { skip: needsChrome }, () => {
  let server
  before(async () => {
    server = await serve({ routes: {
      '/menu': () => ({ body: '<!doctype html><title>M</title><body class="has-mega-menu"><div id="menu-wrap"><div class="site-menu"><a href="/work">Work</a></div><main><h1>Hi</h1><a href="/random">Body link</a></main></div><footer><a href="/legal">Legal</a></footer>' + `<nav><a href="/${'y'.repeat(400)}">Long</a></nav>` }),
      '/face': () => ({ body: '<!doctype html><title>F</title><style>@font-face{font-family:Own;font-weight:400;src:local("Georgia"),local("Times New Roman")}@font-face{font-family:Own;font-weight:700;src:url(/late.woff2)}body{font:400 16px Own,serif}</style><p>Some words here</p><b style="display:none">A much longer run of bold words that never is drawn at all</b>' }),
      '/late.woff2': () => ({ status: 404, body: '' }),
    } })
  })
  after(() => server.close())
  test('A-09: links in a menu block are the menu; a page wrapper named after a menu makes none of its links one', async () => {
    await withPage(async (send, events) => {
      await go(send, events, server.url + '/menu')
      const links = await evaluate(send, probe('siteLinks'))
      assert.deepEqual(links.map((l) => [new URL(l.href).pathname, l.where]), [['/work', 'nav'], ['/legal', 'footer']])
    })
  })
  test('A-09: only a face already loaded is measured: nothing is fetched for it', async () => {
    await withPage(async (send, events) => {
      await go(send, events, server.url + '/face')
      await evaluate(send, 'document.fonts.ready.then(() => 1)')
      const faces = await evaluate(send, FACES)
      assert.deepEqual(faces.map((f) => [f.family, f.weight]), [['Own', 400]])
      await new Promise((ok) => setTimeout(ok, 300))
      assert.ok(!server.hits.some((h) => JSON.stringify(h).includes('late.woff2')))
    })
  })
})

test('A-09: width rows: a section seen at fewer widths counts with the one it agrees with, and is never dropped for being less whole', () => {
  const row = (a, b, c, d, count, page) => [JSON.stringify([a, b, c, d]), { widths: { 375: a, 768: b, 1024: c, 1440: d }, count, pages: new Set([page]) }]
  const rows = widthRows(new Map([row(343, 700, 900, 1200, 1, 'a'), row(343, null, 960, 1280, 3, 'b'), row(null, 700, 900, 1200, 1, 'c'), row(null, null, null, 640, 1, 'd')]))
  assert.deepEqual(rows.map((r) => [Object.values(r.widths), r.count, r.pages]), [[[343, null, 960, 1280], 3, ['b']], [[343, 700, 900, 1200], 2, ['a', 'c']]])
  assert.deepEqual(widthRows(new Map([row(null, null, null, 640, 1, 'd')])).length, 1)
  assert.deepEqual(widthRows(new Map()), [])
})
