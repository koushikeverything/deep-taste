// U1 harness: the fixture server, and DEEP_TASTE_PROFILES keeping test profiles out of the real root.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { SKILL, tmp } from './helpers.mjs'
import { serve } from './server.mjs'

const E = join(SKILL, 'explore.mjs')

test('U1: the fixture server serves fixture files, JSON routes and switchable routes on 127.0.0.1', async () => {
  let wall = true
  const s = await serve({ root: 'app-login', routes: { '/state': { signedIn: false }, '/app': () => ({ body: wall ? 'wall' : 'app' }) } })
  try {
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+$/)
    const page = await fetch(s.url + '/login.html')
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type'), /text\/html/)
    assert.match(await page.text(), /type="password"/)
    assert.deepEqual(await (await fetch(s.url + '/state')).json(), { signedIn: false })
    assert.equal(await (await fetch(s.url + '/app')).text(), 'wall')
    wall = false
    s.routes['/state'] = { signedIn: true }
    assert.equal(await (await fetch(s.url + '/app')).text(), 'app')
    assert.deepEqual(await (await fetch(s.url + '/state')).json(), { signedIn: true })
    assert.equal((await fetch(s.url + '/nope.html')).status, 404)
    assert.equal((await fetch(s.url + '/..%2fbasic.html')).status, 403)
    assert.deepEqual(s.hits.slice(0, 3), ['/login.html', '/state', '/app'])
  } finally {
    await s.close()
  }
})

test('U1: with DEEP_TASTE_PROFILES set, close --forget deletes a profile under it and refuses one outside it', () => {
  const root = tmp('dt-profiles-')
  const outside = tmp('dt-outside-')
  for (const [profile, kept] of [[join(root, '127.0.0.1'), false], [outside, true]]) {
    const run = tmp('dt-run-')
    mkdirSync(profile, { recursive: true })
    writeFileSync(join(profile, 'marker'), 'x')
    // port 9 (discard) has no DevTools: close finds no browser and only tidies up
    writeFileSync(join(run, 'session.json'), JSON.stringify({ port: '9', wsPath: '/devtools/browser/x', profile, host: '127.0.0.1' }))
    const r = spawnSync(process.execPath, [E, 'close', run, '--forget'], { encoding: 'utf8', env: { ...process.env, DEEP_TASTE_PROFILES: root } })
    assert.equal(r.status, 0, r.stderr)
    assert.equal(existsSync(join(profile, 'marker')), kept, r.stdout)
    assert.equal(existsSync(join(run, 'session.json')), false)
  }
})
