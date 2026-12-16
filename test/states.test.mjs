// R-04: rest, hover, focus and press of the first screen's actions; one safe field; disabled controls.
// S1 / S2: the sample never reaches a sensitive field and nothing is typed, submitted or activated.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { FIX, SKILL, fileUrl, json, m, needsChrome, tmp } from './helpers.mjs'

const lib = (f) => import(pathToFileURL(join(SKILL, 'lib', f)).href)
const png = (dir, f) => readFileSync(join(dir, f))
let run
before(() => {
  if (needsChrome) return
  const dir = join(tmp(), 'states')
  // light and dark: the dark pass reloads the page after every state shot, so the fixture's event
  // counts (kept across reloads, written into the title) reach digest.dark.json through M site itself
  run = { dir, ...m(['site', fileUrl(join(FIX, 'states.html')), dir]) }
  assert.equal(run.code, 0, run.err)
})

test('S1 / S2 (entrypoint): after M site, no pointer, mouse, click, submit, drag, input, change or Enter event ever fired', { skip: needsChrome }, () => {
  const title = json(join(run.dir, 'digest.dark.json')).title
  assert.equal(title, 'States fixture {}', `events fired during M site: ${title}`)
})

test('A-04: rest, hover, focus and press of each action differ from one another', { skip: needsChrome }, () => {
  for (const i of [1, 2, 3]) {
    const shots = ['rest', 'hover', 'focus', 'press'].map((s) => [s, png(run.dir, `state-${i}-${s}.png`)])
    for (let a = 0; a < shots.length; a++) for (let b = a + 1; b < shots.length; b++) assert.ok(!shots[a][1].equals(shots[b][1]), `state-${i}: ${shots[a][0]} = ${shots[b][0]}`)
  }
})

test('A-04: hover-<i>-*.png stay, as copies of the state shots', { skip: needsChrome }, () => {
  for (const i of [1, 2]) for (const s of ['rest', 'hover']) assert.ok(png(run.dir, `hover-${i}-${s}.png`).equals(png(run.dir, `state-${i}-${s}.png`)))
})

test('A-04: the summary lists each action with its transition, how focus was reached, and how the press was shown', { skip: needsChrome }, () => {
  assert.match(run.out, /"Save changes" · background-color, transform 0\.12s ease-out/)
  assert.match(run.out, /"Learn more" · color 0\.2s ease-in/)
  assert.equal(run.out.match(/focus reached by Tab/g)?.length, 3)
  assert.equal(run.out.match(/pressed: :active forced, no click or pointer event sent/g)?.length, 4)
})

test('F-03: an action Tab never reaches is focused with .focus() and marked so', { skip: needsChrome }, () => {
  assert.equal(run.out.match(/focus forced with \.focus\(\) \(Tab never reached it; :focus-visible may not show\)/g)?.length, 1)
})

test('A-04 / S1: the safe field is the "Name" field, shot at rest, focused and with the sample — not pwd, a labelled card field, or any field in the payment form', { skip: needsChrome }, () => {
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

test('R-04 / S2: a --states value that is not a whole number 0–20 is refused before any browser starts', () => {
  for (const v of ['all', 'abc', '-1', '21', '2.5']) {
    const r = m(['site', 'https://example.invalid', join(tmp(), 'x'), '--states', v], { env: { ...process.env, CHROME_PATH: '/nonexistent/chrome' } })
    assert.equal(r.code, 1, v)
    assert.match(r.err + r.out, /--states takes a whole number from 0 to 20/, v)
  }
})

test('S1 / S2 (library): nothing clicked, nothing navigated, every sensitive field untouched, the sample only in "Name"', { skip: needsChrome }, async () => {
  // Reachability: site() is what M site runs, and it calls these two exactly like this.
  const src = readFileSync(join(SKILL, 'lib', 'site.mjs'), 'utf8')
  assert.match(src, /await hoverShots\(send, out, \{ count: states, states: true \}\)/)
  assert.match(src, /await stateShots\(send, out\)/)
  const { withPage, go, sleep, evaluate } = await lib('chrome.mjs')
  const { hoverShots, stateShots } = await lib('states.mjs')
  const dir = tmp()
  const after = await withPage(async (send, events) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await go(send, events, fileUrl(join(FIX, 'states.html')))
    await sleep(500)
    await hoverShots(send, dir, { count: 4, states: true })
    await stateShots(send, dir)
    return evaluate(send, `(() => { const v = (id) => document.getElementById(id).value; return { clicks: window.__clicks, hash: location.hash, counts: sessionStorage.getItem('counts'), pwd: v('pwd'), lb: v('lb'), card: v('card'), pw: v('pw'), nick: v('nick'), name: v('name') } })()`)
  })
  assert.deepEqual(after, { clicks: 0, hash: '', counts: null, pwd: '', lb: '', card: '', pw: '', nick: '', name: 'Sample text' })
})

test('S1 (library): when focus moves off the chosen field, the sample is not set anywhere', { skip: needsChrome }, async () => {
  const { withPage, go, sleep, evaluate } = await lib('chrome.mjs')
  const { typeSample } = await lib('states.mjs')
  const { FIELDS } = await lib('page.mjs')
  const r = await withPage(async (send, events) => {
    await go(send, events, fileUrl(join(FIX, 'fields-redirect.html')))
    await sleep(300)
    await evaluate(send, FIELDS)
    await evaluate(send, 'window.__tasteField.focus()')
    const set = await typeSample(send)
    return { set, s: await evaluate(send, `document.getElementById('s').value`), pw2: await evaluate(send, `document.getElementById('pw2').value`) }
  })
  assert.deepEqual(r, { set: false, s: '', pw2: '' })
})

test('R-06: explore.mjs (its snap, in lib/walk.mjs since D9) calls hoverShots with no options and still gets only hover-<i>-*.png', { skip: needsChrome }, async () => {
  assert.match(readFileSync(join(SKILL, 'lib', 'walk.mjs'), 'utf8'), /hoverShots\(c\.send, dir\)/)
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
