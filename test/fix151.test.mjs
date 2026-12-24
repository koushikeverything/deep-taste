// 1.5.1: faults seen on live sites, each on a page of its own.
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { FIX, SKILL, m, needsChrome, tmp } from './helpers.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { go, viewport, withPage } = await lib('chrome.mjs'), { motionOf } = await lib('motion.mjs'), { motionLines } = await lib('motion-text.mjs'), { siteMotion, motionMarkdown, sectionMoves, motionPatterns } = await lib('motion-digest.mjs')
const { evaluate } = await lib('chrome.mjs')
const url = (css, body, js = '') => 'data:text/html;base64,' + Buffer.from(`<!doctype html><meta name="viewport" content="width=device-width"><title>r</title><style>body{margin:0;font:16px sans-serif}section{height:900px;padding:40px;box-sizing:border-box}${css}</style><body>${body}<script>${js}</script>`).toString('base64')
async function record(css, body, js, { n = 6, phone = false, after } = {}) {
  let m, end
  await withPage(async (send, events) => {
    await viewport(send, 1440, 900); await go(send, events, url(css, body, js))
    m = await motionOf(send, { reload: async () => { const l = events('Page.loadEventFired'); await send('Page.reload'); await l }, sections: Array.from({ length: n }, (_, i) => [i * 900, 900]), ...(phone ? { phone: (on) => viewport(send, on ? 375 : 1440, on ? 812 : 900, on) } : {}) })
    if (after) end = await evaluate(send, after)
  })
  if (process.env.SHOW) console.log(motionLines(m).join('\n'), JSON.stringify({ h: m.hover, r: m.reveals, bars: m.bars, header: m.header, phone: m.phone, pins: m.pins, push: m.push, films: m.films, clocks: m.clocks }))
  return { m, end, text: motionLines(m).join('\n') }
}

describe('1.5.1: what the recorder missed on live sites', { skip: needsChrome, concurrency: 2 }, () => {
  test('U1: a header that stays, a foot bar that leaves, and a header that fades on a phone only', async () => {
    const css = `.chrome{position:fixed;inset:0;pointer-events:none}.chrome header{position:absolute;top:0;left:0;right:0;height:40px}.foot{position:absolute;bottom:0;left:0;right:0;height:40px;transition:transform .2s}.off .foot{transform:translateY(100%)}@media(max-width:600px){header{transition:opacity .15s}.off header{opacity:0}}`
    const js = `let w=0;addEventListener('scroll',()=>{document.querySelector('.chrome').classList.toggle('off',scrollY>w&&scrollY>50);w=scrollY})`
    const { m, text } = await record(css, `<div class="chrome"><header><nav><a href="#a">Work</a> <a href="#b">About</a></nav></header><div class="foot"><a href="#s">Sponsor us</a> <button>One</button> <button>Two</button></div></div>${'<section><h2>t</h2></section>'.repeat(6)}`, js, { phone: true })
    assert.equal(m.header.held, true); assert.equal(m.header.hides, false)
    assert.equal(m.bars.find((b) => b.edge === 'foot').says, 'leaves, comes back'); assert.equal(m.bars.find((b) => b.edge === 'top').says, 'stays')
    assert.equal(m.reveals.length, 0, 'a held bar is no reveal'); assert.equal(m.phone.header.hides, true); assert.equal(m.phone.header.returns, true)
    assert.match(text, /bar at the foot of the screen \(40 px\): leaves, all of it, on the way down, and comes back/); assert.match(text, /header on a phone: comes along, hides on the way down, back on the way up/)
    const s = siteMotion([{ dir: '01-home', motion: m }]); assert.match(motionMarkdown(s).join('\n'), /Bar at the foot of the screen/)
  })
  test('U1: a bar of which one part goes; a button that comes in; a foot bar that is only part of the first screen', async () => {
    const css = `.f{position:fixed;left:0;right:0;bottom:0;height:40px}.off .x{opacity:0}.up{position:fixed;left:10px;top:400px;opacity:0}.off .up{opacity:1}`
    const { m } = await record(css, `<div class="f"><a href="#a">One</a> <a href="#b">Two</a> <a class="x" href="#c">Three</a></div><button class="up">Up</button>${'<section><h2>t</h2></section>'.repeat(4)}`, `addEventListener('scroll',()=>document.body.classList.toggle('off',scrollY>50))`)
    assert.equal(m.bars.find((b) => b.edge === 'foot').says, 'partly leaves'); assert.equal(m.bars.find((b) => b.edge === 'float').says, 'comes in')
  })
  test('U2: a link drawn in an SVG is pointed at; the sign it spins elsewhere is told, with how it runs out; an underline comes at once', async () => {
    const js = `const s=document.querySelector('#s');let v=0,a=0,on=0,was=0;const l=document.querySelector('#l');l.onmouseenter=()=>on=1;l.onmouseleave=()=>on=0;(function f(t){const d=Math.min(50,t-was)/1000;was=t;v+=on?1600*d:-400*d;v=Math.max(0,Math.min(800,v));if(v){a+=v*d;s.style.transform='rotate('+a+'deg)'}requestAnimationFrame(f)})(0)`
    const { m, text } = await record('.b{display:inline-block;padding:10px 20px;margin:300px 0 0 200px;color:#111;text-decoration:none}.b:hover{text-decoration:underline;color:#c00}', `<header><svg width="1440" height="118" viewBox="0 0 1440 118"><g id="s" style="transform-origin:60px 60px"><rect x="40" y="40" width="40" height="40"/></g><a id="l" href="#x"><rect x="300" y="20" width="120" height="60" fill="#eee"/><text x="320" y="50">store</text></a></svg></header><section><a class="b" href="#y">Read it</a></section><section></section>`, js)
    const spin = m.hover.find((h) => h.on === 'nav item').does.find((d) => d.spin)
    assert.ok(spin, JSON.stringify(m.hover)); assert.equal(spin.beside, true); assert.ok(Math.abs(spin.spin.peak - 800) <= 60, JSON.stringify(spin)); assert.ok(spin.spin.coast >= 1500 && spin.spin.coast <= 2600, JSON.stringify(spin))
    const link = m.hover.find((h) => h.on === 'link').does[0]
    assert.equal(link.now, true); assert.deepEqual(link.does, ['gets an underline']); assert.deepEqual(link.paint.color, ['rgb(17, 17, 17)', 'rgb(204, 0, 0)'])
    assert.match(text, /nav item: a line elsewhere on the page: spins, up to \d+° a second, and runs out over \d+ ms once the pointer has left/); assert.match(text, /link: itself: ink .* gets an underline · at once/)
    assert.match(text, /not tried, for none was found: button, card/)
    assert.ok(!motionPatterns([{ dir: 'a', motion: m }]).patterns.some((p) => p.family.startsWith('hover')), 'neither has a time to put in a token')
  })
  test('U2: a button that does nothing is said to do nothing; rows the wheel brings under the pointer are hovers; a real reveal beside them stays', async () => {
    const css = `.r{height:40px;border-bottom:1px solid;transition:background-color .15s}.r span{display:inline-block;transition:transform .15s}.r:hover{background:#c00}.r:hover span{transform:translateX(18px)}.v{opacity:0;transform:translateY(30px);transition:opacity .5s,transform .5s;height:200px;background:#eee}.v.in{opacity:1;transform:none}`
    const { m, text } = await record(css, `<section><button>Plain</button></section><section>${'<div class="v">a</div><p>x</p>'.repeat(3)}</section><section style="padding:0">${'<div class="r"><span>row</span></div>'.repeat(20)}</section><section></section>`, `const o=new IntersectionObserver(l=>l.forEach(e=>e.isIntersecting&&e.target.classList.add('in')));document.querySelectorAll('.v').forEach(e=>o.observe(e))`)
    assert.ok(!m.reveals.some((g) => g.section === 3), JSON.stringify(m.reveals)); assert.equal(m.reveals.filter((g) => g.section === 2).reduce((a, g) => a + g.n, 0), 3)
    const row = m.hover.find((h) => h.on === 'row'); assert.ok(row, JSON.stringify(m.hover)); assert.ok(row.does.some((d) => d.change.x?.[1] === 18)); assert.equal(row.does.length, 2, JSON.stringify(row.does))
    assert.match(text, /button: nothing changed \(one was tried\)/)
  })
  test('U3: statements that stack, a label that sticks, and the wheel that never turns past the foot', async () => {
    const css = `.w{height:auto;padding:0;position:relative}.w>div{position:sticky;top:0;height:900px;background:#fff;border-top:1px solid}.lab{height:1600px}.lab b{position:sticky;top:22px;display:block;height:30px;width:200px}`
    const js = `window.past=0;let foot=0;(function f(){const at=scrollY+innerHeight>=document.documentElement.scrollHeight-1;foot=at?foot||performance.now():0;requestAnimationFrame(f)})();addEventListener('wheel',e=>{if(e.deltaY>0&&foot&&performance.now()-foot>60)past++},{passive:true})`
    const { m, text, end: past } = await record(css, `<section></section><section class="w"><div>One</div><div>Two</div><div>Three</div></section><section class="lab"><b>Label</b></section><section></section>`, js + `;addEventListener('pagehide',()=>{window.name=String((+window.name||0)+past)})`, { after: `(+window.name||0)+(window.past||0)` })
    assert.equal(past, 0, 'a page may open another when the wheel turns on')
    // the last one stops where the group ends, so it is held for nothing
    assert.deepEqual(m.pins.filter((p) => p.stack).map((p) => [p.stack.at, p.stack.n]), [[1, 2], [2, 2]], JSON.stringify(m.pins)); assert.match(text, /stacks: 1 of \d blocks that stop at one line/)
    const l = m.pins.find((p) => p.small); assert.ok(l && Math.abs(l.top - 22) <= 2 && l.hold > 1200, JSON.stringify(m.pins)); assert.match(text, /text sticks 22 px from the top/)
  })
  test('U3: a clock ticks, a bar comes in and pushes the page, films run', async () => {
    const js = `setInterval(()=>{const s=document.querySelector('#s');s.textContent=String((+s.textContent+59)%60).padStart(2,'0')},1000);setTimeout(()=>{const b=document.createElement('div');b.style.cssText='height:46px;background:red';b.textContent='Sale';document.body.prepend(b)},1300)`
    const { m, text } = await record('', `<header style="height:60px"><a href="#x">Home of it</a></header><section><h1>a</h1><p><span>06</span>:<span>42</span>:<span id="s">18</span></p></section><section><video autoplay loop muted width="300" height="200"></video><video autoplay loop muted width="300" height="200"></video></section><section></section>`, js)
    assert.equal(m.clocks, 1); assert.equal(m.counts.length, 0)
    assert.ok(m.push && Math.abs(m.push.px - 46) <= 2 && Math.abs(m.push.at - 1300) < 300, JSON.stringify(m.push))
    assert.equal(m.films[0].n, 2); assert.equal(m.films[0].section, 2)
    assert.match(text, /a clock ticks once a second/); assert.match(text, /pushes the page down 46 px, in one step/); assert.match(text, /2 films run by themselves, round and round/)
    assert.ok(sectionMoves(m, 2, 2, new Map()).some((l) => /films/.test(l)))
  })
})

const { blueprintMarkdown, blueprintPages, openingChecks } = await lib('blueprint.mjs'), { unrecordedChecks } = await lib('motion-check.mjs'), { familyOf, usedStacks } = await lib('fonts.mjs')
const { signsOf, sweep } = await lib('sweep.mjs'), { siteWidthChecks } = await lib('check.mjs')

describe('1.5.1: pages, openings and small faults', () => {
  const text = (size, y = 0) => ({ kind: 'text', tag: 'h1', box: [32, y, 300, 40], n: 1, size, lineHeight: 44, weight: 600, tracking: 0, colour: '#111111', align: 'start', transform: 'none', line: 'none' })
  const sec = (type, y, outline, h = 600) => ({ type, box: [0, y, 1440, h], surface: '#ffffff', theme: 'light', contentWidth: 1376, outline })
  const made = (pages, site = {}) => {
    const run = join(tmp('dt-151-'), 'run')
    for (const [dir, , sections] of pages) { mkdirSync(join(run, 'snaps', dir), { recursive: true }); writeFileSync(join(run, 'snaps', dir, 'sweep.json'), JSON.stringify({ at: [{ width: 1440, sections }] })) }
    writeFileSync(join(run, 'app-digest.json'), JSON.stringify({ site: { origin: 'https://studio.test', pageTypes: pages.map(([snap, type]) => ({ type, snap })), ...site } }))
    return run
  }
  test('U6: two pages of a kind in one order: a twin is named, one that only shares the order is written out', () => {
    const a = [sec('hero', 0, [text(80), text(20, 60)]), sec('other', 600, [text(30)])]
    const run = made([['01-a', 'product', a], ['02-b', 'product', a], ['03-c', 'product', [sec('hero', 0, [text(24)]), sec('other', 600, [text(14), text(12, 30)])]]])
    const pages = blueprintPages(run)
    assert.deepEqual(pages.map((p) => [p.type, p.snap, p.alike]), [['product', '01-a', ['02-b']], ['product-2', '03-c', undefined]])
    assert.match(blueprintMarkdown(pages, ''), /Laid out the same, and not written out: snap 2\./)
  })
  test('U5: the blueprint says how each page type opens, and a page type whose opening no piece draws is pointed at', () => {
    const run = made([['01-home', 'home', [sec('hero', 0, [text(80)]), sec('cta', 800, [text(40)])]], ['02-about', 'about', [sec('hero', 0, [text(50)], 300), sec('faq', 300, [text(20)])]]])
    const pages = blueprintPages(run), md = blueprintMarkdown(pages, '')
    assert.match(md, /\*\*Opening\*\* · the first screen is hero \(1\): draw it/); assert.match(md, /the first screen is hero \(1\), then faq \(2\)/)
    const w = openingChecks(pages, [{ els: [{ key: 'home.1.1' }, { key: 'about.9.9' }] }])
    assert.equal(w.length, 1); assert.match(w[0], /drawn in no piece: about\./)
    assert.deepEqual(openingChecks(pages, [{ els: [{ key: 'home.1.1' }] }], '- opening about · skipped: opens as home'), [])
  })
  test('U4: a kind of page with signs of motion, never recorded, is a problem until recorded or explained; the blueprint says so too', () => {
    const site = { motion: { patterns: [], recorded: [] }, motionTypes: ['home'], unrecorded: [{ snap: '02-about', type: 'about', signs: '2 that stick' }, { snap: '03-legal', type: 'legal', signs: '' }, { snap: '04-home', type: 'home', signs: '1 film' }] }
    const got = unrecordedChecks(site).problems
    assert.equal(got.length, 1); assert.match(got[0], /^Page 02-about \(about\) showed signs of motion \(2 that stick\) but was not recorded/)
    assert.deepEqual(unrecordedChecks(site, 'motion 02-about · skipped: it would not load again').problems, [])
    const none = unrecordedChecks({ ...site, motion: undefined }); assert.equal(none.problems.length, 0); assert.equal(none.warnings.length, 1)
    assert.deepEqual(unrecordedChecks({ motion: site.motion }), { problems: [], warnings: [] }, 'a run from before 1.5.1')
    const run = made([['02-about', 'about', [sec('hero', 0, [text(50)])]]], site)
    assert.match(blueprintMarkdown(blueprintPages(run), ''), /\*\*Not recorded\*\* · how this page moves is not known; it showed 2 that stick\. That is not the same as standing still/)
  })
  test('U6: a clamp() in a font shorthand is a size, not a family', () => {
    for (const [v, want] of [['400 clamp(35.68px, 26.24px + 1.573vw, 61.75px)/1.25 "Playfair Display", serif', '"Playfair Display", serif'], ['italic 700 16px/1.5 Inter, sans-serif', 'Inter, sans-serif'], ['600 calc(1rem + (2px * 3)) / 1.1 A B', 'A B'], ['12px/normal X', 'X'], ['500 2vw X', 'X'], ['caption', null]]) assert.equal(familyOf(v), want, v)
    assert.deepEqual(usedStacks(`<style>:root{--taste-text-h1: clamp(20px, 10px + 2vw, 40px)}h1{font: 500 var(--taste-text-h1)/1.2 "Lora", serif}</style>`), ['"Lora", serif'])
  })
  test('U6: a section type seen both ways on the site may be drawn either way; one never seen dark may not', () => {
    const site = { widths: [1440], fluid: {}, pageTypes: [], sections: [{ type: 'other', count: 6, pages: 2, theme: { light: 5, dark: 1 }, contentWidth: null, contentWidths: {} }, { type: 'faq', count: 2, pages: 2, theme: { light: 2 }, contentWidth: null, contentWidths: {} }] }
    const draw = (type) => siteWidthChecks([{ width: 1440, pieces: [{ id: 'p', sections: [{ type, contentWidth: 100, marked: true, theme: 'dark' }], roles: [], pages: [] }] }], site).problems
    assert.deepEqual(draw('other'), []); assert.match(draw('faq')[0], /drawn dark, but the site's faq sections are light/)
  })
  test('U4, U5: the snap counts signs of motion and keeps the phone as it is first seen', { skip: needsChrome }, async () => {
    const dir = tmp('dt-151-sweep-')
    let sw, quiet
    await withPage(async (send, events) => {
      const opts = { events, dir, userAgent: (on) => viewport(send, on ? 375 : 1440, on ? 812 : 900, on, on ? 2 : 1), widths: [375, 1440] }
      await viewport(send, 1440, 900)
      await go(send, events, url('section{overflow:hidden}header{position:fixed;top:0;height:60px;width:100%;background:#c00}.off header{opacity:0}.w{height:2000px}.w b{position:sticky;top:0;display:block;height:300px}@keyframes s{to{transform:translateX(-50%)}}.m{animation:s 9s linear infinite;width:900px;height:40px}', '<header>Name</header><section><h1>Title</h1></section><section><div class="m">run</div></section><div class="w"><b>held</b></div>', `addEventListener('scroll',()=>document.body.classList.add('off'))`))
      sw = await sweep(send, opts)
      await go(send, events, url('', '<header>Name</header><section><h1>Still</h1><a href="#x" style="transition:color .2s">Read</a></section>'))
      quiet = await sweep(send, { ...opts, dir: undefined })
    })
    assert.equal(signsOf(sw.signs), '1 that stick, 1 that run on'); assert.equal(signsOf(quiet.signs), '')
    assert.equal(sw.at[0].top, 'widths/375-top.png')
    const { inImage } = await lib('image.mjs')
    const px = await inImage(join(dir, 'widths', '375-top.png'), `const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); return [...x.getImageData(600, 60, 1, 1).data]`)
    assert.deepEqual(px, [204, 0, 0, 255], 'the header is still there')
  })
  test('U6: check photographs a piece once its late entrance has ended', { skip: needsChrome }, async () => {
    const d = tmp('dt-151-check-'), shots = tmp('dt-151-shots-')
    for (const f of ['index.html', 'canvas.js']) copyFileSync(join(FIX, 'canvas-ok', f), join(d, f))
    const f = join(d, 'index.html')
    writeFileSync(f, readFileSync(f, 'utf8').replace('<template', `<template id="late" data-name="Late" data-w="400"><style>@keyframes in{from{opacity:0}}.l{width:400px;height:200px;background:#c00;animation:in 400ms 1800ms both}@media(prefers-reduced-motion:reduce){.l{animation:none}}</style><div class="l"></div></template>\n<template`))
    m(['check', f, shots])
    const { inImage } = await lib('image.mjs')
    const px = await inImage(join(shots, 'late.png'), `const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); return [...x.getImageData(img.width >> 1, img.height >> 1, 1, 1).data]`)
    assert.deepEqual(px.slice(0, 3), [204, 0, 0])
  })
})

test('1.5.1, seen on live sites: a colour handed down is not a second change; a row the pointer leaves is not the next thing\'s answer; a header far down is not the page\'s', { skip: needsChrome }, async () => {
  const css = `.t a{display:inline-block;color:#000;transition:color .15s}.t a:hover{color:#777}.r{height:40px;transition:background-color .15s}.r:hover{background:#c00}.bar{position:fixed;top:0;left:0;right:0;height:60px}`
  const { m: got } = await record(css, `<div class="bar"><b>Name of it</b></div><section class="t" style="height:300px;padding-top:80px"><a href="#x"><i>Read</i> <b>on</b></a></section>${'<div class="r">row</div>'.repeat(60)}<section></section><header style="height:80px"><h2>Heads a section</h2></header><section></section>`)
  const link = got.hover.find((h) => h.on === 'link')
  assert.deepEqual(link.does.map((d) => [d.part, d.ms]), [['itself', 150]], JSON.stringify(got.hover))
  assert.equal(got.header, null); assert.equal(got.bars.find((b) => b.edge === 'top').says, 'stays')
})
