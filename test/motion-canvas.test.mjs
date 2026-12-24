// loop 5 U10, U11 (A-02, A-06): the helper plays what the tokens say, read back by the recorder itself; and check's four faults.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { SKILL, needsChrome } from './helpers.mjs'

const lib = (f) => import(join(SKILL, 'lib', f))
const { apart } = await lib('ease.mjs'), { loadPatterns, motionChecks } = await lib('motion-check.mjs'), { patternTokens, siteMotion } = await lib('motion-digest.mjs')
const { evaluate, go, sleep, viewport, withPage } = await lib('chrome.mjs'), { motionOf } = await lib('motion.mjs'), { toDtcg, toTailwind } = await lib('tokens.mjs')

const recorded = { v: 1, load: [{ kind: 'heading', parts: 'words', n: 6, section: 1, start: 200, ms: 800, step: 60, ease: [0.2, 0.8, 0.2, 1], change: { opacity: [0, 1], y: [24, 0] }, props: [] }],
  reveals: [{ kind: 'card', n: 3, section: 2, ms: 600, step: 100, ease: [0, 0, 0.58, 1], change: { opacity: [0, 1], y: [40, 0], scale: [0.95, 1] }, props: [] }],
  loops: [{ what: 'marquee', kind: 'logo', section: 3, axis: 'x', speed: -60 }], tied: [{ kind: 'media', section: 2, rate: -0.2, channel: 'y', change: {}, props: [] }], hover: [], opens: [], pins: [], counts: [], header: null, smooth: 0, reduced: { says: 'moves as before' } }
const site = siteMotion([{ dir: '01-home', motion: recorded }])
const root = site.patterns.flatMap(patternTokens).map(([k, v]) => `${k}:${v}`).join(';')
const body = `<section><h1 data-motion="load" data-motion-parts="words">One two three four five six</h1></section>
<section><div data-motion="reveal" data-motion-parts="children" class="g"><article><h3>a</h3></article><article><h3>b</h3></article><article><h3>c</h3></article></div></section>
<section><div data-motion="marquee" style="display:flex;column-gap:20px"><span>one of them</span><span>another one</span></div><div style="height:300px"><p data-motion="parallax">drifts slowly</p></div></section>`
const page = `<!doctype html><title>m</title><style>:root{${root}}body{margin:0;font:16px sans-serif}section{height:900px;padding:40px;box-sizing:border-box}article{width:300px;height:200px;border:1px solid;border-radius:8px}.g{display:flex;gap:20px;margin-top:500px}span{flex:none;width:300px;display:inline-block}h1 span{width:auto}</style>${body}<section></section><script>${readFileSync(join(SKILL, 'canvas', 'motion.js'), 'utf8').replaceAll('</script>', '<\\/script>')}</script>`

describe('motion.js', { skip: needsChrome }, () => {
  test('A-02: what it plays is what was measured; under reduced motion it stands still', async () => {
    let m, still
    await withPage(async (send, events) => {
      const url = 'data:text/html;base64,' + Buffer.from(page).toString('base64')
      await viewport(send, 1440, 900)
      await go(send, events, url)
      m = await motionOf(send, { reload: async () => { const l = events('Page.loadEventFired'); await send('Page.reload'); await l }, sections: [[0, 900], [900, 900], [1800, 900], [2700, 900]] })
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
      const again = events('Page.loadEventFired')
      await send('Page.reload'); await again
      await sleep(200)
      still = await evaluate(send, `[document.getAnimations().length, document.querySelector('h1').textContent, document.querySelectorAll('[data-motion-part]').length]`)
    })
    if (process.env.SHOW) console.log(JSON.stringify([m.load, m.reveals, m.loops, m.tied, m.reduced]))
    const h = m.load.find((g) => g.parts === 'words')
    assert.ok(h && Math.abs(h.ms - 800) <= 34 && Math.abs(h.step - 60) <= 20 && Math.abs(h.change.y[0] - 24) <= 2 && apart(h.ease, [0.2, 0.8, 0.2, 1]) <= 0.05, JSON.stringify(m.load))
    const c = m.reveals.find((g) => g.kind === 'card')
    assert.ok(c && c.n === 3 && Math.abs(c.ms - 600) <= 34 && Math.abs(c.step - 100) <= 20 && Math.abs(c.change.y[0] - 40) <= 2 && Math.abs(c.change.scale[0] - 0.95) < 0.02, JSON.stringify(m.reveals))
    const q = m.loops.find((l) => l.what === 'marquee')
    assert.ok(q && Math.abs(q.speed + 60) <= 3, JSON.stringify(m.loops))
    assert.ok(m.tied.some((t) => Math.abs(Math.abs(t.rate) - 0.2) <= 0.03), JSON.stringify(m.tied))
    assert.deepEqual(still, [0, 'One two three four five six', 0])
  })
})

describe('A-06: check holds a canvas to the measured motion', () => {
  const patterns = loadPatterns(JSON.parse(JSON.stringify(site)))
  const vars = new Map(site.patterns.flatMap(patternTokens))
  const html = `<head><script src="motion.js"></script></head><template id="a"><style>@media (prefers-reduced-motion: reduce){*{animation:none}}</style>${body}</template>`
  const run = (o = {}) => motionChecks({ html, patterns, vars, helper: true, ...o }).problems
  const but = (k, v) => new Map([...vars, [k, v]])
  test('a canvas with every pattern passes', () => assert.deepEqual(run(), []))
  test('a wrong duration, curve, distance, step and marquee speed each fail', () => {
    for (const [k, v] of [['--taste-time-load', '1200ms'], ['--taste-time-load', '.3s'], ['--taste-ease-reveal', 'ease-in'], ['--taste-y-reveal', '12px'], ['--taste-step-reveal', '10ms'], ['--taste-speed-marquee', '-90px'], ['--taste-rate-parallax', '0.2']])
      assert.match(run({ vars: but(k, v) }).join('\n'), new RegExp(k), `${k} ${v}`)
    assert.deepEqual(run({ vars: but('--taste-time-load', '.82s') }), [])
  })
  test('a missing piece fails, unless coverage.md says why', () => {
    const less = html.replace('data-motion="marquee"', '')
    assert.match(run({ html: less }).join('\n'), /Motion marquee was measured, but no piece plays it/)
    assert.deepEqual(run({ html: less, coverage: '- motion marquee · skipped: the page is short' }), [])
    assert.match(run({ html: html.replace('data-motion="marquee"', '<!-- data-motion="marquee" -->') }).join('\n'), /Motion marquee/)
  })
  test('no reduced-motion rule, no helper, and motion the site does not have fail', () => {
    assert.match(run({ html: html.replace('prefers-reduced-motion', 'x').replace('<style>', '<style>i{transition:opacity 1s}') }).join('\n'), /prefers-reduced-motion/)
    assert.match(run({ helper: false }).join('\n'), /motion\.js/)
    assert.match(run({ html: html.replace('</template>', '<p data-motion="count">9</p></template>') }).join('\n'), /did not find \(count\)/)
    assert.match(run({ vars: but('--taste-time-spin', '900ms') }).join('\n'), /did not find \(spin\)/)
  })
  test('A-08: a run without the pass has nothing to hold to', () => {
    assert.deepEqual(motionChecks({ html: '<template><style>a{transition:1s}</style></template>', patterns: loadPatterns(undefined), vars: new Map(), helper: false }), { problems: [], warnings: [] })
    assert.equal(siteMotion([]), null)
  })
  test('R-12: the tokens export', () => {
    const t = toDtcg(vars)
    assert.deepEqual(t.skipped, [])
    assert.deepEqual(t.tokens.taste['ease-load'], { $type: 'cubicBezier', $value: [0.2, 0.8, 0.2, 1] }); assert.equal(t.tokens.taste['time-reveal'].$type, 'duration')
    assert.match(toTailwind(vars, new Map(), t.types, 'x'), /--ease-reveal: var\(--taste-ease-reveal\)/)
  })
})
