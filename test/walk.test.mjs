// D9 (U2): splitting explore.mjs into lib/ and page/ changes nothing the agent sees. A snap of
// basic.html, served by test/server.mjs and taken through `node explore.mjs`, gives the digest.json
// and the snap output that the unsplit explore.mjs gave (recorded at commit 5524524 into
// test/baseline/walk-*; the server's origin and the run folder are normalised).
// Since U3 the snap runs headless and the baseline came from the visible window the unsplit
// explore.mjs opened: equality here is also A-02's "headless measures like a visible window" on
// this fixture.
// Record again (only when a change to the outputs is intended): DEEP_TASTE_RECORD_WALK=1.
// U4 (D6) recorded walk-digest.json and walk-snap.out again on purpose: type rows gain `stack`, the
// snap gains `themeApplied` and `still`, and the snap writes desktop-1.png with screen.png as its
// alias. digest-v2.test.mjs proves those are the only differences from loop 1 (test/baseline/v1).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { BASE, E, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const record = !!process.env.DEEP_TASTE_RECORD_WALK
const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }

let server
let snap
const run = join(tmp('dt-walk-'), 'run')
before(async () => {
  if (needsChrome) return
  server = await serve()
  const o = await explore(['open', server.url + '/basic.html', run], env)
  assert.equal(o.code, 0, o.err)
  snap = await explore(['snap', run, 'home'], env)
  assert.equal(snap.code, 0, snap.err)
})
after(async () => {
  if (needsChrome) return
  await closeRun(run, env)
  await server?.close()
})

const norm = (s) => s.split(server.url).join('<ORIGIN>').split(run).join('<RUN>')
const pin = (file, actual) => {
  if (record) writeFileSync(join(BASE, file), actual)
  else assert.equal(actual, readFileSync(join(BASE, file), 'utf8'), file)
}

test('D9 / U2: the session keeps its profile under DEEP_TASTE_PROFILES, never the real profile root', { skip: needsChrome }, () => {
  assert.equal(json(join(run, 'session.json')).profile, join(env.DEEP_TASTE_PROFILES, '127.0.0.1'))
})

test('D9 / U2: snap through explore.mjs writes the digest.json the unsplit explore.mjs wrote', { skip: needsChrome }, () => {
  pin('walk-digest.json', norm(readFileSync(join(run, 'snaps', '01-home', 'digest.json'), 'utf8')))
})

test('D9 / U2: snap prints what the unsplit explore.mjs printed', { skip: needsChrome }, () => {
  pin('walk-snap.out', norm(snap.out + snap.err))
})

test('D9 / U2, R-13: usage is the unsplit usage, plus only U3\'s `[--show]` on open and `status <run>`', () => {
  const r = spawnSync(process.execPath, [E], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  const before = readFileSync(join(BASE, 'walk-usage.out'), 'utf8')
  const expected = before.replace('open <url> <run> [--fresh] | login <run> [--timeout 600] | ', 'open <url> <run> [--fresh] [--show] | login <run> [--timeout 600] | status <run> | ')
  assert.notEqual(expected, before)
  assert.equal(r.stdout, expected)
})

/** PNG width × height, from the IHDR chunk. @param {string} f */
const pngSize = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)] }
const jsonl = (run) => readFileSync(join(run, 'snaps.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

describe('U4 / R-10: every snap is 1440×900 at 1×, named desktop-N, and recorded in full', { skip: needsChrome }, () => {
  const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') } // its own profile root: the run above still holds 127.0.0.1's
  let server
  const run = join(tmp('dt-snaps-'), 'run')
  const out = {}
  before(async () => {
    server = await serve()
    const o = await explore(['open', server.url + '/dialog.html?closed', run], env)
    assert.equal(o.code, 0, o.err)
    out.tall = await explore(['snap', run, 'tall page'], env)
    assert.equal((await explore(['go', run, server.url + '/dialog.html'], env)).code, 0)
    out.dialog = await explore(['snap', run, 'dialog open'], env)
    out.still = await explore(['snap', run, 'kept', '--still'], env)
    assert.equal((await explore(['go', run, server.url + '/dark.html'], env)).code, 0)
    out.dark = await explore(['snap', run, 'overview · dark', '--theme', 'dark'], env)
    for (const [k, r] of Object.entries(out)) assert.equal(r.code, 0, k + ': ' + r.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server?.close()
  })
  const dir = (n) => join(run, 'snaps', n)

  test('A-10: a tall page is sliced into desktop-1..N.png of 1440 px at 1×, with no screen.png', () => {
    const files = readdirSync(dir('01-tall-page')).filter((f) => f.endsWith('.png') && !f.startsWith('hover'))
    assert.deepEqual(files.sort(), ['desktop-1.png', 'desktop-2.png', 'desktop-3.png']) // R-10: one naming scheme
    for (const f of files) assert.equal(pngSize(join(dir('01-tall-page'), f))[0], 1440) // A-10: 1×, 1440 wide
    assert.deepEqual(pngSize(join(dir('01-tall-page'), 'desktop-1.png')), [1440, 900]) // A-10
  })

  test('A-10: a snap with a dialog open is still and 1440×900 at 1×; screen.png aliases desktop-1.png', () => {
    assert.match(out.dialog.out, /Snap 2 · dialog open \(still: as it is, no scroll or hover\)/) // R-10: an open layer means still
    assert.deepEqual(pngSize(join(dir('02-dialog-open'), 'desktop-1.png')), [1440, 900]) // A-10: the viewport, 1×
    assert.ok(readFileSync(join(dir('02-dialog-open'), 'screen.png')).equals(readFileSync(join(dir('02-dialog-open'), 'desktop-1.png')))) // R-10: the alias is a copy
    assert.ok(!existsSync(join(dir('02-dialog-open'), 'hover-1-rest.png'))) // R-10: still means no hover pass
  })

  test('A-10: --still is 1440×900 at 1×, desktop-1.png plus the screen.png alias', () => {
    assert.deepEqual(pngSize(join(dir('03-kept'), 'desktop-1.png')), [1440, 900]) // A-10
    assert.deepEqual(pngSize(join(dir('03-kept'), 'screen.png')), [1440, 900]) // A-10
  })

  test('A-10: snaps.jsonl records viewport, dpr, still, themeRequested and themeApplied', () => {
    const rows = jsonl(run)
    assert.equal(rows.length, 4)
    for (const r of rows) {
      assert.deepEqual(r.viewport, [1440, 900]) // A-10: viewport on every snap
      assert.equal(r.dpr, 1) // A-10: device pixel ratio
    }
    assert.deepEqual(rows.map((r) => r.still), [false, true, true, false]) // A-10: still flag
    assert.deepEqual(rows.map((r) => r.themeRequested), [null, null, null, 'dark']) // A-10: theme requested
    assert.equal(rows[3].themeApplied, 'dark') // A-10: dark.html follows prefers-color-scheme, so dark applied
    assert.equal(json(join(dir('04-overview-dark'), 'digest.json')).snap.themeApplied, 'dark') // A-10: the digest says so too
  })

  test('R-12: --theme does not double the snap name when the name already says it (Vercel #2)', () => {
    assert.match(out.dark.out, /^Snap 4 · overview · dark\n/) // R-12
    assert.doesNotMatch(out.dark.out, /dark · dark/) // R-12
  })
})
