// D9 (U2): splitting explore.mjs into lib/ and page/ changes nothing the agent sees. A snap of
// basic.html, served by test/server.mjs and taken through `node explore.mjs`, gives the digest.json
// and the snap output that the unsplit explore.mjs gave (recorded at commit 5524524 into
// test/baseline/walk-*; the server's origin and the run folder are normalised).
// Since U3 the snap runs headless and the baseline came from the visible window the unsplit
// explore.mjs opened: equality here is also A-02's "headless measures like a visible window" on
// this fixture.
// Record again (only when a change to the outputs is intended): DEEP_TASTE_RECORD_WALK=1.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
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

test('D9 / U2, R-13: usage is the unsplit usage, plus only U3\'s `[--show]` on open and `status <run>`, U7\'s docs, coverage and sitemap --locale, and U8\'s classify', () => {
  const r = spawnSync(process.execPath, [E], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  const before = readFileSync(join(BASE, 'walk-usage.out'), 'utf8')
  const expected = before
    .replace('open <url> <run> [--fresh] | login <run> [--timeout 600] | ', 'open <url> <run> [--fresh] [--show] | login <run> [--timeout 600] | status <run> | ')
    .replace('sitemap <url> [out.json] [--max 3000] | ', 'sitemap <url> [out.json] [--max 3000] [--locale en] | ') // U7: --locale
    .replace('close <run> [--forget]\n', 'close <run> [--forget] | classify <url> | docs <product-url|help-url> <run> [--locale en] [--max 40] | docs <run> --search "<term>" | coverage <run>\n') // U7: docs, coverage; U8: classify
  assert.notEqual(expected, before)
  assert.equal(r.stdout, expected)
})
