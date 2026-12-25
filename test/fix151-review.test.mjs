// 1.5.1: what the independent review found, kept from coming back.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { cases } from './fix151-cases.mjs'
import { SKILL, needsChrome, tmp } from './helpers.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { go, viewport, withPage } = await lib('chrome.mjs'), { motionOf } = await lib('motion.mjs'), { motionLines } = await lib('motion-text.mjs'), { signsOf, sweep } = await lib('sweep.mjs')
const { siteOf } = await lib('site-digest.mjs')
const url = (c) => 'data:text/html;base64,' + Buffer.from(`<!doctype html><meta name="viewport" content="width=device-width"><title>r</title><style>body{margin:0;font:16px sans-serif}section{height:900px;padding:40px;box-sizing:border-box}${c.css ?? ''}</style><body>${c.body}<script>${c.js ?? ''}</script>`).toString('base64')
const watch = async (name) => {
  const c = cases[name]
  let m
  await withPage(async (send, events) => {
    await viewport(send, 1440, 900); await go(send, events, url(c))
    m = await motionOf(send, { reload: async () => { const l = events('Page.loadEventFired'); await send('Page.reload'); await l }, sections: Array.from({ length: 20 }, (_, i) => [i * 900, 900]), ...(c.phone ? { phone: (on) => viewport(send, on ? 375 : 1440, on ? 812 : 900, on) } : {}) })
  })
  const text = motionLines(m).join('\n')
  if (process.env.SHOW) console.log(`##### ${name}\n${text}`)
  return { m, text }
}
const n = (l) => l.reduce((a, g) => a + g.n, 0)

describe('1.5.1 review', { skip: needsChrome, concurrency: 3 }, () => {
  const at = {
    leftcard: ({ m }) => { assert.equal(m.reveals.length, 0, JSON.stringify(m.reveals)); assert.ok(!m.hover.some((h) => h.on === 'row'), JSON.stringify(m.hover)); const d = m.hover.find((h) => h.on === 'card').does[0]; assert.equal(d.ms, 300); assert.deepEqual(d.paint.backgroundColor, ['rgb(238, 238, 238)', 'rgb(204, 0, 0)']) },
    inherit: ({ text }) => { assert.match(text, /itself: .* 200 ms/); assert.doesNotMatch(text, /at once/) },
    pulse: ({ text }) => assert.doesNotMatch(text, /at once/),
    blink: ({ text }) => assert.doesNotMatch(text, /at once/),
    again: ({ text }) => assert.doesNotMatch(text, /at once/),
    shortstatic: ({ m, text }) => { assert.equal(m.header.hides, false); assert.equal(m.phone.header.hides, false); assert.match(text, /header: scrolls away/) },
    herohdr: ({ m, text }) => { assert.equal(m.header.hides, false); assert.match(text, /header: stays on screen/); assert.equal(m.bars.find((b) => b.edge === 'top').says, 'stays') },
    stickyh: ({ m }) => { assert.equal(n(m.reveals), 3); assert.deepEqual(m.bars, []) },
    smoother: ({ m }) => { assert.equal(n(m.reveals), 10); assert.deepEqual(m.bars, []) },
    mid: ({ m }) => { assert.ok(!m.hover.some((h) => h.on === 'row')); assert.ok(m.reveals.length) },
    lazy: ({ m }) => assert.equal(m.height, 8100),
    subnav: ({ m }) => assert.deepEqual(m.bars.map((b) => [b.edge, b.says]).filter((b) => b[1] !== 'stays'), [['top', 'sticks']]),
    curtain: ({ m }) => assert.deepEqual(m.bars, []),
    chat: ({ text }) => assert.match(text, /one small thing floats at the edge of the screen \(60 px high\): stays/),
    rail: ({ m }) => assert.deepEqual(m.bars.map((b) => [b.edge, b.says]), [['left', 'stays']]),
    fontswap: ({ m }) => assert.equal(m.push, null),
    clobber: ({ m }) => assert.ok(m.frames !== 0),
    covered: ({ text }) => assert.match(text, /could not reach it/),
    jsspin: ({ m }) => { assert.equal(m.load.length, 0); const l = m.loops.find((x) => x.what === 'spin'); assert.ok(l && Math.abs(l.ms - 4000) < 500, JSON.stringify(m.loops)); assert.ok(!m.hover.length) },
    remount: ({ m }) => assert.equal(m.bars.find((b) => b.edge === 'top').says, 'stays'),
    notice: ({ m }) => assert.equal(m.push?.px, 50),
    footstick: ({ m }) => { assert.equal(m.reveals.length, 0); assert.equal(m.bars.find((b) => b.edge === 'foot').says, 'leaves, comes back') },
    glided: ({ m, text }) => assert.ok(m.hover.some((h) => h.on === 'button'), text),
    announce: ({ m, text }) => { assert.deepEqual(m.bars, []); assert.match(text, /header: stays on screen/); assert.doesNotMatch(text, /not there at first/) },
    chattop: ({ m }) => assert.deepEqual(m.bars.map((b) => [b.edge, b.says]), [['float', 'stays'], ['float', 'comes in']]),
    rowsmix: ({ m, text }) => { assert.match(text, /row: .*x 0 → 18 px · 200 ms/); assert.equal(n(m.reveals.filter((r) => r.change.x)), 0, text); assert.ok(m.reveals.length) },
    once: ({ m }) => { assert.equal(m.loops.length, 0, JSON.stringify(m.loops)); assert.ok(m.load.length) },
    pins: ({ m }) => assert.ok(!m.pins.some((p) => p.stack)),
  }
  for (const [name, holds] of Object.entries(at)) test(name, async () => holds(await watch(name)))

  test('signs of motion are numbers of ours, whatever the page answers', async () => {
    let s
    await withPage(async (send, events) => { await viewport(send, 1440, 900); await go(send, events, url({ body: '<h1>x</h1>', js: "Object.defineProperty(Set.prototype,'size',{get(){return 'SECRET page text'}})" })); s = await sweep(send, { events, widths: [1440] }) })
    assert.deepEqual(Object.values(s.signs), [0, 0, 0, 0, 0, 0]); assert.equal(signsOf(s.signs), '')
  })
  test('a phone visit that fails half way still ends as a desktop, and the rest is kept', async () => {
    const log = []
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900); await go(send, events, url({ body: 'x' }))
      const m = await motionOf(send, { reload: async () => { const l = events('Page.loadEventFired'); await send('Page.reload'); await l }, phone: async (on) => { log.push(on); if (on) throw new Error('metrics failed') } })
      assert.equal(m.phone, null)
    })
    assert.deepEqual(log, [true, false])
  })
  test('a page snapped twice and recorded once is recorded', () => {
    const run = join(tmp('dt-151r-'), 'run')
    for (const d of ['01-a', '02-b']) mkdirSync(join(run, 'snaps', d), { recursive: true })
    writeFileSync(join(run, 'snaps', '02-b', 'motion.json'), JSON.stringify({ v: 1, load: [], reveals: [] })); writeFileSync(join(run, 'pages.json'), '{"samples":[]}')
    const snap = (dir) => ({ dir, url: 'https://x.test/zork', title: 't', sweep: { at: [{ width: 1440, sections: [] }], signs: { stick: 0, runs: 0, enters: 0, films: 1, scenes: 0, held: 0 } } })
    assert.equal(siteOf([snap('01-a'), snap('02-b')], run).unrecorded, undefined)
  })
})
