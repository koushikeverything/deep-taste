// R-04: rest, hover, focus and press of the first screen's actions; one safe field; disabled controls.
// S1 / S2: typing never reaches a sensitive field and never submits; a press never activates.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { FIX, SKILL, fileUrl, m, needsChrome, tmp } from './helpers.mjs'

const lib = (f) => import(pathToFileURL(join(SKILL, 'lib', f)).href)
const png = (dir, f) => readFileSync(join(dir, f))
let run
before(() => {
  if (needsChrome) return
  const dir = join(tmp(), 'states')
  run = { dir, ...m(['site', fileUrl(join(FIX, 'states.html')), dir, '--themes', 'light']) }
  assert.equal(run.code, 0, run.err)
})

test('A-04: rest, hover, focus and press of each action differ from one another', { skip: needsChrome }, () => {
  for (const i of [1, 2]) {
    const shots = ['rest', 'hover', 'focus', 'press'].map((s) => [s, png(run.dir, `state-${i}-${s}.png`)])
    for (let a = 0; a < shots.length; a++) for (let b = a + 1; b < shots.length; b++) assert.ok(!shots[a][1].equals(shots[b][1]), `state-${i}: ${shots[a][0]} = ${shots[b][0]}`)
  }
})

test('A-04: hover-<i>-*.png stay, as copies of the state shots', { skip: needsChrome }, () => {
  for (const i of [1, 2]) for (const s of ['rest', 'hover']) assert.ok(png(run.dir, `hover-${i}-${s}.png`).equals(png(run.dir, `state-${i}-${s}.png`)))
})

test('A-04: the summary lists each action with its transition, and how focus was reached', { skip: needsChrome }, () => {
  assert.match(run.out, /"Save changes" · background-color, transform 0\.12s ease-out/)
  assert.match(run.out, /"Learn more" · color 0\.2s ease-in/)
  assert.equal(run.out.match(/focus reached by Tab/g)?.length, 2)
  assert.equal(run.out.match(/held down, released off it, click blocked/g)?.length, 2)
})

test('A-04 / S1: the safe field is captured at rest, focused and typed — the "Name" field, not card or password', { skip: needsChrome }, () => {
  const [r, f, t] = ['rest', 'focus', 'typed'].map((s) => png(run.dir, `input-${s}.png`))
  assert.ok(!r.equals(f) && !f.equals(t) && !r.equals(t))
  assert.match(run.out, /input "Name": rest, focused, with a typed sample/)
})

test('A-04: the disabled control is shot on its own and is not used as an action', { skip: needsChrome }, () => {
  assert.match(run.out, /disabled-1\.png {2}disabled "Not yet"/)
  assert.doesNotMatch(run.out, /"Not yet" ·/)
})

test('R-04: --states 1 shoots one action', { skip: needsChrome }, () => {
  const dir = join(tmp(), 'one')
  const r = m(['site', fileUrl(join(FIX, 'states.html')), dir, '--themes', 'light', '--states', '1'])
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('state-')).sort(), ['state-1-focus.png', 'state-1-hover.png', 'state-1-press.png', 'state-1-rest.png'])
})

test('S1 / S2: after every shot, no click fired, nothing navigated, card and password are untouched', { skip: needsChrome }, async () => {
  // Reachability: site() is what M site runs, and it calls these two exactly like this.
  const src = readFileSync(join(SKILL, 'lib', 'site.mjs'), 'utf8')
  assert.match(src, /await hoverShots\(send, out, \{ count: states, states: true \}\)/)
  assert.match(src, /await stateShots\(send, out, async \(\) => \{/)
  const { withPage, go, sleep, evaluate } = await lib('chrome.mjs')
  const { hoverShots, stateShots } = await lib('states.mjs')
  const dir = tmp()
  const url = fileUrl(join(FIX, 'states.html'))
  const after = await withPage(async (send, events) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await go(send, events, url)
    await sleep(500)
    await hoverShots(send, dir, { count: 4, states: true })
    await stateShots(send, dir, async () => { await go(send, events, url) })
    return evaluate(send, `({ clicks: window.__clicks, hash: location.hash, card: card.value, pw: pw.value, name: document.getElementById('name').value })`)
  })
  assert.deepEqual(after, { clicks: 0, hash: '', card: '', pw: '', name: 'Sample text' })
})

test('R-06: explore.mjs calls hoverShots with no options and still gets only hover-<i>-*.png', { skip: needsChrome }, async () => {
  assert.match(readFileSync(join(SKILL, 'explore.mjs'), 'utf8'), /hoverShots\(c\.send, dir\)/)
  const { withPage, go, sleep } = await lib('chrome.mjs')
  const { hoverShots } = await lib('states.mjs')
  const dir = tmp()
  await withPage(async (send, events) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await go(send, events, fileUrl(join(FIX, 'states.html')))
    await sleep(500)
    await hoverShots(send, dir)
  })
  const files = readdirSync(dir)
  assert.ok(files.length > 0 && files.every((f) => /^hover-\d-(rest|hover)\.png$/.test(f)), files.join(' '))
})
