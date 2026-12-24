// loop 5 U4, U8 (A-01, A-03, A-05, F-01, F-04): pages that glide, never end, tie motion to scroll in CSS, or turn into a bot check when loaded again.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { SKILL, closeRun, e as explore, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { go, viewport, withPage } = await lib('chrome.mjs'), { motionOf } = await lib('motion.mjs')
const page = (css, body, js = '') => 'data:text/html;base64,' + Buffer.from(`<!doctype html><title>e</title><style>body{margin:0;font:16px sans-serif}section{height:900px;padding:40px;box-sizing:border-box}${css}</style>${body}<script>${js}</script>`).toString('base64')
async function record(url, sections = [[0, 900], [900, 900], [1800, 900]]) {
  let m
  await withPage(async (send, events) => {
    await viewport(send, 1440, 900)
    await go(send, events, url)
    m = await motionOf(send, { reload: async () => { const l = events('Page.loadEventFired'); await send('Page.reload'); await l }, sections })
  })
  if (process.env.SHOW) console.log(JSON.stringify({ ...m, load: m.load.length }))
  return m
}

describe('pages with a will of their own', { skip: needsChrome, concurrency: 2 }, () => {
  test('A-05: a page that glides after the wheel, and one that does not', async () => {
    const body = '<section><h1>a</h1></section><section></section><section></section><section></section>'
    const js = `let to=0,at=0;addEventListener('wheel',e=>{e.preventDefault();to=Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,to+e.deltaY))},{passive:false});(function f(){at+=(to-at)*0.09;if(Math.abs(to-at)>0.4)scrollTo(0,at);requestAnimationFrame(f)})()`
    const glides = await record(page('', body, js))
    assert.ok(glides.smooth > 300 && glides.smooth < 1400, String(glides.smooth))
    assert.deepEqual([glides.load, glides.reveals, glides.tied], [[], [], []])
  })
  test('F-04, A-01: a page that grows without end and never rests stops at the limit and says so', async () => {
    const js = `const add=()=>{const s=document.createElement('section');s.innerHTML='<article style="border:1px solid"><h3>x</h3></article>';document.body.append(s)};for(let i=0;i<4;i++)add();addEventListener('scroll',()=>{while(document.documentElement.scrollHeight-scrollY<4000)add()});setInterval(()=>{const a=document.querySelectorAll('article');a[Math.floor(Math.random()*a.length)].animate({opacity:[0,1]},300)},60)`
    const t0 = Date.now(), m = await record(page('', '<section><h1>a</h1></section>', js), [])
    assert.equal(m.stopped, true)
    assert.ok(Date.now() - t0 < 60_000, String(Date.now() - t0))
  })
  test('A-03: motion tied to scroll in CSS alone is told as such', async () => {
    const css = '@keyframes up{from{transform:translateY(120px)}to{transform:translateY(-120px)}}@keyframes fade{from{opacity:0}to{opacity:1}}.p{animation:up linear both;animation-timeline:scroll()}.v{animation:fade linear both;animation-timeline:view();animation-range:entry}'
    const m = await record(page(css, '<section><h1>a</h1></section><section><p class="p">drifts slowly along</p></section><section><p class="v">comes in here</p></section>'))
    assert.deepEqual(m.reveals, [])
    const by = m.tied.map((t) => t.by).sort()
    assert.deepEqual(by, ['its way through the screen', 'the page'], JSON.stringify(m.tied))
  })
})

test('F-01: a bot check on the reload stops the recording; nothing of it is kept', { skip: needsChrome }, async () => {
  let shut = false
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }, run = join(tmp('dt-motion-'), 'run')
  const server = await serve({ routes: { '/': () => (shut ? { type: 'text/html', status: 403, body: '<title>Just a moment...</title><h1>Checking your browser</h1><div id="challenge-form"></div>' } : { type: 'text/html', body: '<title>t</title><h1>Hello there</h1><p>Some text of the page</p>' }) } })
  assert.equal((await explore(['open', server.url + '/', run, '--site'], env)).code, 0)
  const s = await explore(['snap', run, 'home', '--widths'], env)
  assert.equal(s.code, 0, s.err)
  shut = true
  const r = await explore(['motion', run], env)
  assert.equal(r.code, 1, r.out)
  assert.match(r.err, /BOT CHALLENGE|bot challenge/)
  assert.ok(existsSync(join(run, 'challenge.json')))
  assert.ok(!existsSync(join(run, 'snaps', '01-home', 'motion.json')) && !existsSync(join(run, 'snaps', '01-home', 'motion')))
  await closeRun(run, env); await server.close()
})
