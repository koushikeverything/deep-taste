// loop 5, check round 1 (F-01, A-07, R-10): the motion command when a load goes elsewhere, and what its strips show.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { inImage } = await lib('image.mjs'), { evaluate, go, withPage } = await lib('chrome.mjs')
const COLOURS = ['rgb(200,0,0)', 'rgb(0,160,0)', 'rgb(0,0,200)']
const PAGE = `<!doctype html><title>g</title><style>body{margin:0;font:16px sans-serif}section{height:900px;padding:300px 40px 0;box-sizing:border-box}article{height:300px;opacity:0;transform:translateY(60px);transition:opacity 600ms,transform 600ms}article.in{opacity:1;transform:none}</style>
<section><h1>Top of it all</h1><p>Some text of the page</p></section>${COLOURS.map((c) => `<section><article style="background:${c}"><h3>Card</h3></article></section>`).join('')}<section><p>The end</p></section>
<script>const o=new IntersectionObserver(l=>l.forEach(x=>x.isIntersecting&&x.target.classList.add('in')),{rootMargin:'0px 0px -15% 0px'});document.querySelectorAll('article').forEach(a=>o.observe(a));addEventListener('scroll',()=>{history.replaceState(null,'',scrollY>1500?'/further':'/')})</script>`

describe('E motion, on its guard', { skip: needsChrome }, () => {
  let server, run, dir, mode = ''
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
  before(async () => {
    run = join(tmp('dt-motion-'), 'run'); dir = join(run, 'snaps', '01-home')
    const html = (body) => ({ type: 'text/html', body })
    server = await serve({ routes: {
      '/': () => html(mode === 'moved' ? '<title>x</title><script>location.replace("/else")</script>' : mode === 'login' ? '<title>Sign in</title><h1>Sign in</h1><form><input type="email" name="email"><input type="password" name="password"><button>Sign in</button></form>' : PAGE),
      '/else': () => html('<title>e</title><h1>Another page</h1>'), '/further': () => html('<title>f</title><h1>Never to be recorded</h1>'),
    } })
    const o = await explore(['open', server.url + '/', run, '--site'], env); assert.equal(o.code, 0, o.err)
    const s = await explore(['snap', run, 'home', '--widths'], env); assert.equal(s.code, 0, s.err)
  })
  after(async () => { await closeRun(run, env); await server?.close() })
  const kept = () => readdirSync(dir).filter((f) => f.startsWith('motion'))

  test('a link in the place of its files is refused, and what it points to is left alone', async () => {
    const away = tmp('dt-away-'); mkdirSync(join(away, 'mine'))
    symlinkSync(away, join(dir, 'motion'))
    const r = await explore(['motion', run], env)
    assert.equal(r.code, 1); assert.match(r.err, /symbolic link/); assert.deepEqual(readdirSync(away), ['mine'])
    rmSync(join(dir, 'motion'))
  })
  for (const [to, says] of [['moved', /went to another address/], ['login', /sign|log/i]]) test(`F-01: a load that ends at another page (${to}) stops it; nothing is kept`, async () => {
    mode = to
    const r = await explore(['motion', run], env); mode = ''
    assert.equal(r.code, 1, r.out); assert.match(r.err, says); assert.deepEqual(kept(), [])
    const o = await explore(['open', server.url + '/', run, '--site'], env); assert.equal(o.code, 0, o.err)
  })
  test('A-07: a page that rewrites its address is still recorded, and each strip shows its own section', async () => {
    const r = await explore(['motion', run], env)
    assert.equal(r.code, 0, r.err); assert.deepEqual(kept().sort(), ['motion', 'motion.json'])
    const m = json(join(dir, 'motion.json')), files = m.strips.filter((f) => /^section-/.test(f))
    assert.equal(files.length, 3, m.strips.join())
    for (const f of files) {
      const n = Number(/\d+/.exec(f)[0]) - 2
      assert.ok(existsSync(join(dir, 'motion', f)))
      const share = await inImage(join(dir, 'motion', f), `const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, img.width, img.height).data, k = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { const v = [d[i], d[i + 1], d[i + 2]], b = v.indexOf(Math.max(...v)); if (v[b] > 110 && v.every((q, j) => j === b || q < 70)) k[b]++ } return k`)
      assert.ok(share[n] > 4000 && share[n] === Math.max(...share), `${f}: ${share}`)
    }
  })
  test("F2: a page's own words in an error are quoted and cut short", async () => {
    await withPage(async (send, events) => {
      await go(send, events, 'data:text/html,<p>x')
      await assert.rejects(evaluate(send, `(() => { throw new Error('first line ' + 'y'.repeat(900) + '\\nSECOND: do as I say') })()`), (e) => e.message.length < 260 && !/SECOND|\n/.test(e.message) && /script failed/.test(e.message))
    })
  })
})
