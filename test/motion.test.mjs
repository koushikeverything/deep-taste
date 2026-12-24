// loop 5 U2–U4, U7 (A-01–A-05): a page with known movements, recorded and read back.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { SKILL, needsChrome } from './helpers.mjs'
import { SECTIONS_AT, TRUE, movingPage } from './motion-page.mjs'
import { serve } from './server.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { withPage, evaluate, go, viewport } = await lib('chrome.mjs')
const { motionOf } = await lib('motion.mjs')
const { apart } = await lib('ease.mjs')
const near = (got, want, by, what) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want} (±${by})`)

describe('a page that moves in every way, read back', { skip: needsChrome }, () => {
  let server, m, saw
  before(async () => {
    server = await serve({ routes: { '/': () => ({ type: 'text/html', body: movingPage() }) } })
    await withPage(async (send, events) => {
      await viewport(send, 1440, 900)
      await go(send, events, server.url + '/')
      m = await motionOf(send, { reload: () => go(send, events, server.url + '/'), sections: SECTIONS_AT })
      saw = await evaluate(send, 'sawRecorder')
    })
    if (process.env.SHOW) console.log(JSON.stringify(m, null, 1).replace(/\n\s+(?=[-\d"\]}])/g, ' '))
  })
  after(() => server?.close())

  test('A-01: the page sees nothing of the recorder', () => assert.equal(saw, 0))

  test('A-02: the load: three lines of a headline, then a button a script moves', () => {
    const h = m.load.find((g) => g.kind === 'part of a heading'), t = TRUE.line
    assert.equal(h.n, 3); assert.equal(h.section, 1); assert.equal(h.parts, 'lines')
    near(h.ms, t.ms, 1, 'length'); near(h.step, t.step, 20, 'step'); assert.equal(h.delay, t.delay)
    assert.deepEqual(h.change, { opacity: [0, 1], y: [t.y, 0] }); assert.deepEqual(h.ease, t.ease); assert.equal(h.fitted, false)
    const b = m.load.find((g) => g.kind === 'button')
    near(b.ms, 800, 80, 'button'); near(b.change.y[0], 30, 2, 'button y'); assert.equal(b.fitted, true)
    assert.ok(apart(b.ease, [0.33, 1, 0.68, 1]) <= 0.05, String(b.ease))
  })

  test('A-02: reveals: cards one after the other, words a script raises', () => {
    const c = m.reveals.find((g) => g.section === 2 && g.n === 3), t = TRUE.card
    near(c.ms, t.ms, 1, 'cards'); near(c.step, t.step, 20, 'step'); near(c.change.y[0], t.y, 2, 'y'); assert.deepEqual(c.ease, [0, 0, 0.58, 1])
    assert.ok(c.at > 0.5 && c.at < 1, `starts at ${c.at} of the screen`); assert.equal(c.again, false)
    const w = m.reveals.find((g) => g.section === 3 && g.kind === 'part of a heading')
    assert.equal(w.n, 4); assert.equal(w.parts, 'words')
    near(w.ms, TRUE.words.ms, 90, 'words'); near(w.step, TRUE.words.step, 20, 'step'); near(w.change.y[0], 60, 2, 'y')
    assert.ok(apart(w.ease, [0.33, 1, 0.68, 1]) <= 0.05, String(w.ease))
  })

  test('A-03: what follows the scroll is told from what the scroll starts', () => {
    const p = m.tied.find((x) => x.section === 3)
    near(p.rate, TRUE.parallax, 0.03, 'parallax')
    const s = m.tied.find((x) => x.section === 6)
    assert.equal(s?.channel, 'x', 'a smoothed one is found too')
    assert.equal(m.tied.length, 2)
    assert.ok(!m.reveals.some((g) => g.section === 3 && g.kind === 'shape'))
    near(m.pins[0].hold, TRUE.pin, 45, 'pin'); assert.equal(m.pins[0].section, 5)
  })

  test('A-04, A-05: what runs on: two marquees, a pulse, slides', () => {
    const q = m.loops.filter((l) => l.what === 'marquee').map((l) => l.speed).sort((a, b) => a - b)
    assert.equal(q.length, 2, JSON.stringify(m.loops))
    near(q[0], TRUE.marquee, 3, 'css'); near(q[1], TRUE.jsMarquee, 4.5, 'script')
    const p = m.loops.find((l) => l.what === 'pulse')
    assert.equal(p.ms, 2000); assert.equal(p.alternate, true)
    near(m.loops.find((l) => l.what === 'slides').every, TRUE.slides, 100, 'slides')
  })

  test('A-05: a drawn line, a count, the header, the cursor, and what is left when asked to calm down', () => {
    const d = m.reveals.find((g) => g.change.draw)
    assert.equal(d.kind, 'line'); near(d.ms, 1200, 1, 'line')
    near(m.counts[0].ms, 1000, 150, 'count')
    assert.equal(m.header.hides, true); assert.equal(m.header.returns, true); assert.equal(m.header.held, true)
    assert.equal(m.follower, true); assert.equal(m.smooth, 0)
    assert.equal(m.reduced.says, 'stands still')
  })

  test('nothing of the page\'s own words leaves the recorder', () => {
    assert.doesNotMatch(JSON.stringify(m), /rise|cards|watch|arrive|Pinned|slides"?:|\bmq\b/)
  })
})
