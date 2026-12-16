// R-02 (U3): the walk never takes the user's screen. Headless by default, a small visible window only
// for a login wall, back to headless after sign-in, a headed fallback when headless is refused, no
// bot evasion, the viewport pinned on every path.
// The one test that shows a real window on screen runs only with DEEP_TASTE_HEADED_TESTS=1 (D8).
// The mode switches are otherwise tested with an injected launcher that keeps every Chrome headless
// while recording which window each mode asked for.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { ROOT, SKILL, closeRun, e as explore, json, needsChrome, tmp } from './helpers.mjs'
import { fixture, serve } from './server.mjs'

const headed = process.env.DEEP_TASTE_HEADED_TESTS === '1'
// Every profile in this file lives under a temp root, set before lib/session.mjs is imported (it
// reads the variable once), and passed to every explore.mjs child.
const env = { DEEP_TASTE_PROFILES: tmp('dt-profiles-') }
process.env.DEEP_TASTE_PROFILES = env.DEEP_TASTE_PROFILES
const session = (run) => json(join(run, 'session.json'))
const flag = (args, name) => args.find((a) => a.startsWith(name + '='))

/** A fake app: /app is the sign-in page until the test signs in, then the app. */
async function app() {
  const state = { signedIn: false }
  const server = await serve({
    root: 'app-login',
    routes: {
      '/state': () => ({ type: 'application/json', body: JSON.stringify(state) }),
      '/app': async () => ({ body: await fixture('app-login', state.signedIn ? 'app.html' : 'login.html') }),
      '/challenge': () => ({ body: '<!doctype html><title>Just a moment...</title><p>Checking your browser before accessing the site.</p>' }),
    },
  })
  return { server, state }
}

test('S9 / S10: no file in skills/deep-taste raises a window, hides automation or sets navigator.webdriver', () => {
  const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
  for (const f of walk(SKILL).filter((f) => /\.(m?js|md|json|html)$/.test(f))) {
    const src = readFileSync(f, 'utf8')
    const at = relative(ROOT, f)
    assert.doesNotMatch(src, /bringToFront/, `S9: ${at}`) // S9: no Page.bringToFront anywhere
    assert.doesNotMatch(src, /AutomationControlled/, `S10: ${at}`) // S10: no automation-flag hiding
    assert.doesNotMatch(src, /navigator\s*\.\s*webdriver\s*=|defineProperty\(\s*navigator\s*,\s*['"]webdriver/, `S10: ${at}`) // S10: no webdriver tampering
  }
  // S10: setUserAgentOverride appears only in the phone pass of snap (twice: the phone UA, then the
  // original back) and in chrome.mjs's viewport helper, in every .mjs/.js file of the skill
  const allowed = { [join('lib', 'walk.mjs')]: 2, [join('lib', 'chrome.mjs')]: 1 }
  for (const f of walk(SKILL).filter((f) => /\.m?js$/.test(f))) {
    const at = relative(SKILL, f)
    const uses = [...readFileSync(f, 'utf8').matchAll(/setUserAgentOverride/g)].length
    assert.equal(uses, allowed[at] ?? 0, `S10: ${at}`) // S10: no other user-agent override anywhere
  }
  const chrome = readFileSync(join(SKILL, 'lib', 'chrome.mjs'), 'utf8')
  assert.doesNotMatch(chrome, /Macintosh|Windows NT|X11; Linux/, 'S10: chrome.mjs') // S10: M site's desktop pass never sends a made-up desktop user agent
  assert.match(chrome, /Browser\.getVersion/, 'S10: chrome.mjs') // S10: it restores the browser's own
  assert.match(readFileSync(join(SKILL, 'lib', 'walk.mjs'), 'utf8'), /if \(o\.phone\) \{[\s\S]*setUserAgentOverride', \{ userAgent: 'Mozilla\/5\.0 \(iPhone[\s\S]*setUserAgentOverride', \{ userAgent \}\)/) // S10: phone UA, then the original back
  // R-10: sRGB in the launch flags; headless is the default window
  const src = readFileSync(join(SKILL, 'lib', 'session.mjs'), 'utf8')
  assert.match(src, /'--force-color-profile=srgb'/)
  assert.match(src, /headless: \['--headless=new'/)
})

test('U1: any advice in skills/deep-taste to use --fresh or --forget also says it deletes the saved sign-in', () => {
  const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))
  let seen = 0
  for (const f of walk(SKILL).filter((f) => /\.(m?js|md)$/.test(f))) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        const advice = line.replace(/\[--(fresh|forget)\]/g, '') // option syntax in a usage line is not advice
        if (!/--(fresh|forget)\b/.test(advice)) return
        seen++
        assert.match(advice, /delet\w* the saved sign-in/, `U1: ${relative(ROOT, f)}:${i + 1} suggests --fresh/--forget without saying it deletes the saved sign-in`) // U1: the saved sign-in is never lost by surprise
      })
  }
  assert.ok(seen >= 4, String(seen)) // the scan found the advice it is about
})

test('U1: a busy profile names it and offers close, not --fresh alone', () => {
  const src = readFileSync(join(SKILL, 'lib', 'session.mjs'), 'utf8')
  assert.match(src, /Another Chrome may be using \$\{profile\}: run \\`close <run>\\` for the other run, or quit that Chrome\. \(\\`--fresh\\` would also delete the saved sign-in\.\)/) // U1
  assert.doesNotMatch(src, /Try --fresh/) // U1
})

test('S7 / P3 h: DEEP_TASTE_PROFILES outside the temp folder or ~/.cache/deep-taste is refused before anything is made', async () => {
  const bad = join(ROOT, 'not-a-profile-root')
  const run = join(tmp('dt-h-'), 'run')
  const r = await explore(['open', 'https://example.com/', run], { DEEP_TASTE_PROFILES: bad })
  assert.equal(r.code, 1, r.out + r.err) // P3 h
  assert.match(r.err, /Refused: DEEP_TASTE_PROFILES=.* is not under the system temp folder or .*\.cache\/deep-taste\. It is for tests/) // P3 h
  assert.ok(!existsSync(bad)) // P3 h: nothing created
  const f = await explore(['close', run, '--forget'], { DEEP_TASTE_PROFILES: bad })
  assert.ok(!existsSync(bad)) // P3 h: nor deleted or made by close --forget
  assert.notEqual(f.code, null)
})

describe('through explore.mjs, headless', { skip: needsChrome }, () => {
  let server
  const run = join(tmp('dt-session-'), 'run')
  let opened
  before(async () => {
    server = await serve()
    opened = await explore(['open', server.url + '/basic.html', run], env)
    assert.equal(opened.code, 0, opened.err)
  })
  after(async () => {
    await closeRun(run, env)
    await server.close()
  })

  test('S9 / A-02: open on a fixture starts headless, says so, and status reports it', async () => {
    assert.equal(session(run).mode, 'headless') // S9, A-02: the default launch is headless
    assert.match(opened.out, /mode: headless\)\. Hidden \(headless\): nothing on screen\./) // A-02
    const st = await explore(['status', run], env)
    assert.equal(st.code, 0, st.err)
    assert.match(st.out, /^mode: headless/m) // A-02: E status says headless
    assert.match(st.out, /^signed in: yes$/m) // A-02: and signed in (no wall on this page)
  })

  test('R-02: look pins the viewport at 1440×900, 1×, though the headless window is not that size by itself', async () => {
    const r = await explore(['look', run], env)
    assert.equal(r.code, 0, r.err)
    assert.match(r.out, /^Viewport 1440×900 \(screenshot at 1×\)/m) // A-02: identical measurements, whatever the window
  })

  test('R-02 / A-02: a headless snap taken twice in a row gives an identical digest.json', async () => {
    for (const name of ['one', 'two']) {
      const r = await explore(['snap', run, name], env)
      assert.equal(r.code, 0, r.err)
    }
    const read = (d) => {
      const j = json(join(run, 'snaps', d, 'digest.json'))
      delete j.snap // its name and index differ by design
      return j
    }
    const [a, b] = readdirSync(join(run, 'snaps')).sort().slice(-2)
    assert.deepEqual(read(b), read(a)) // A-02: byte-stable headless snaps run to run
    const size = (d) => readFileSync(join(run, 'snaps', d, 'screen.png')).subarray(16, 24).toString('hex')
    assert.equal(size(a), size(b))
  })

  test('S10: the page sees Chrome as Chrome set it: navigator.webdriver is still true', async () => {
    const { withTab } = await import(pathToFileURL(join(SKILL, 'lib', 'session.mjs')).href)
    const { evaluate } = await import(pathToFileURL(join(SKILL, 'lib', 'chrome.mjs')).href)
    assert.equal(await withTab(run, (c) => evaluate(c.send, 'navigator.webdriver')), true) // S10: nothing hidden
  })
})

describe('mode switches, every Chrome kept headless by an injected launcher', { skip: needsChrome }, () => {
  /** @type {any} */
  let lib
  let real
  const launches = []
  const pids = []
  let onLaunch = (args) => {}
  const logs = []
  const quiet = async (fn) => {
    const log = console.log
    console.log = (...a) => logs.push(a.join(' '))
    try {
      return await fn()
    } finally {
      console.log = log
    }
  }
  before(async () => {
    lib = await import(pathToFileURL(join(SKILL, 'lib', 'session.mjs')).href)
    real = lib.launcher.spawn
    lib.launcher.spawn = (bin, args) => {
      launches.push(args)
      onLaunch(args)
      // the window each mode asked for is recorded above; here it is headless whatever it asked
      const a = args.filter((x) => !x.startsWith('--window-position'))
      if (!a.includes('--headless=new')) a.splice(a.length - 1, 0, '--headless=new')
      const c = spawn(bin, a, { detached: true, stdio: 'ignore' })
      pids.push(c.pid)
      return c
    }
  })
  after(() => {
    lib.launcher.spawn = real
    for (const p of pids)
      try {
        process.kill(p)
      } catch {}
    process.exitCode = undefined // the library sets it on purpose for the CLI; not this test's result
  })

  test('S9 / A-02 / F-13: a login wall opens a small visible window; after sign-in, login relaunches headless with the same profile', async () => {
    const { server, state } = await app()
    const run = join(tmp('dt-wall-'), 'run')
    launches.length = 0
    try {
      await quiet(() => lib.open(server.url + '/app', run))
      assert.equal(launches.length, 2) // A-02: headless first, then the sign-in window
      assert.equal(flag(launches[0], '--headless'), '--headless=new') // A-02: started headless
      assert.ok(!launches[1].includes('--headless=new'), 'the sign-in window is visible') // A-02: visible only for the wall
      assert.ok(launches[1].includes('--window-size=520,760') && launches[1].includes('--window-position=60,60')) // A-02: small, away from the centre
      assert.equal(session(run).mode, 'visible-signin') // S9: recorded in session.json
      assert.ok(logs.some((l) => /takes focus once, at launch/.test(l))) // S9: the run says the window takes focus once
      state.signedIn = true // the user signs in: the fixture reloads past its wall
      await quiet(() => lib.login(run, 60))
      assert.equal(launches.length, 3)
      assert.equal(flag(launches[2], '--headless'), '--headless=new') // F-13: back to headless
      assert.equal(flag(launches[2], '--user-data-dir'), flag(launches[0], '--user-data-dir')) // F-13: the same profile dir
      assert.equal(launches[2].at(-1), server.url + '/app') // F-13: on the page the user signed in to
      assert.equal(session(run).mode, 'headless') // S9, A-02: hidden again after login
      assert.equal(session(run).signedIn, true)
      assert.ok(launches.every((a) => a.includes('--force-color-profile=srgb'))) // R-10: sRGB on every launch
    } finally {
      await quiet(() => lib.close(run))
      await server.close()
    }
  })

  test('F-13: login cut off before the user is in picks up where it left off when run again', async () => {
    const { server, state } = await app()
    const run = join(tmp('dt-resume-'), 'run')
    launches.length = 0
    logs.length = 0
    try {
      await quiet(() => lib.open(server.url + '/app', run))
      assert.equal(session(run).mode, 'visible-signin')
      await quiet(() => lib.login(run, 1)) // the first login gives up (as a tool timeout would cut it off)
      assert.equal(process.exitCode, 2) // F-13: not signed in yet
      process.exitCode = undefined
      assert.equal(launches.length, 2) // F-13: the sign-in window is left open, not relaunched
      assert.equal(session(run).mode, 'visible-signin')
      state.signedIn = true // the user finishes signing in in the same window
      await quiet(() => lib.login(run, 60)) // run again
      assert.equal(launches.length, 3) // F-13: one relaunch, back to headless
      assert.equal(flag(launches[2], '--headless'), '--headless=new')
      assert.equal(flag(launches[2], '--user-data-dir'), flag(launches[0], '--user-data-dir')) // F-13: the same profile
      assert.equal(session(run).mode, 'headless')
      assert.equal(session(run).signedIn, true) // F-13: picked up where it left off
    } finally {
      await quiet(() => lib.close(run))
      await server.close()
    }
  })

  test('F-13: a --show session on a login wall stays one visible window through login', async () => {
    const { server, state } = await app()
    const run = join(tmp('dt-show-'), 'run')
    launches.length = 0
    try {
      await quiet(() => lib.open(server.url + '/app', run, false, { show: true }))
      assert.equal(launches.length, 1)
      assert.ok(!launches[0].includes('--headless=new') && launches[0].includes('--window-size=1440,960')) // F-13: --show is the old full-size window
      assert.equal(session(run).mode, 'visible')
      state.signedIn = true
      await quiet(() => lib.login(run, 60))
      assert.equal(launches.length, 1) // F-13: no relaunch for a --show session
      assert.equal(session(run).mode, 'visible')
    } finally {
      await quiet(() => lib.close(run))
      await server.close()
    }
  })

  test('F-03: headless losing the sign-in the visible window had falls back to a headed window at the side, and says it takes focus once', async () => {
    const { server, state } = await app()
    const run = join(tmp('dt-lost-'), 'run')
    launches.length = 0
    logs.length = 0
    try {
      await quiet(() => lib.open(server.url + '/app', run))
      assert.equal(session(run).mode, 'visible-signin')
      state.signedIn = true
      // the headless relaunch after sign-in finds the wall again (as when a session cookie does not survive a restart)
      onLaunch = (args) => {
        if (args.includes('--headless=new') && launches.length > 2) state.signedIn = false
      }
      await quiet(() => lib.login(run, 60))
      assert.equal(launches.length, 4) // headless, sign-in window, headless, fallback
      assert.ok(!launches[3].includes('--headless=new') && launches[3].includes('--window-position=60,60')) // F-03: headed, at the side
      assert.equal(flag(launches[3], '--user-data-dir'), flag(launches[0], '--user-data-dir')) // F-03: same profile
      assert.equal(session(run).mode, 'fallback')
      assert.ok(logs.some((l) => /refused here \(the hidden window lost the sign-in\).*takes focus once, at launch/.test(l))) // F-03: and says so
    } finally {
      onLaunch = () => {}
      await quiet(() => lib.close(run))
      await server.close()
    }
  })

  test('F-03 / S10: a challenge page refuses headless: fallback, nothing attempted', async () => {
    const { server } = await app()
    const run = join(tmp('dt-challenge-'), 'run')
    launches.length = 0
    logs.length = 0
    try {
      await quiet(() => lib.open(server.url + '/challenge', run))
      assert.equal(launches.length, 2)
      assert.equal(session(run).mode, 'fallback') // F-03: headed fallback
      assert.ok(logs.some((l) => /refused here \(challenge page title\).*takes focus once/.test(l))) // F-03
      assert.ok(logs.some((l) => /BOT CHECK .*never tries to pass one/.test(l))) // S10: never attempted
      assert.deepEqual(server.hits.filter((h) => h !== '/challenge' && h !== '/favicon.ico'), []) // S10: nothing else requested or submitted
    } finally {
      await quiet(() => lib.close(run))
      await server.close()
    }
  })

  test('F-14: a headless run that meets a login wall stops: snap refuses and says to open again', async () => {
    const { server, state } = await app()
    const run = join(tmp('dt-expired-'), 'run')
    state.signedIn = true
    try {
      await quiet(() => lib.open(server.url + '/app', run))
      assert.equal(session(run).mode, 'headless')
      state.signedIn = false // the sign-in expires
      const go = await explore(['go', run, server.url + '/app'], env)
      assert.equal(go.code, 2, go.err) // F-14: look stops the walk
      assert.match(go.out, /LOGIN WALL \(password field\) in the hidden window.*run: open <url> <run> again/) // F-14
      const s = await explore(['snap', run, 'expired'], env)
      assert.equal(s.code, 1) // F-14: no snap of a sign-in page
      assert.match(s.err, /in the hidden window.*open <url> <run> again/)
    } finally {
      await quiet(() => lib.close(run))
      await server.close()
    }
  })
})

test('S9 / A-02 / F-13 (headed, DEEP_TASTE_HEADED_TESTS=1): through explore.mjs, the wall shows a real sign-in window; login hides it again with the same profile', { skip: needsChrome || (!headed && 'shows a Chrome window on screen: set DEEP_TASTE_HEADED_TESTS=1 (D8)') }, async () => {
  const { server, state } = await app()
  const run = join(tmp('dt-headed-'), 'run')
  try {
    const o = await explore(['open', server.url + '/app', run], env)
    assert.equal(o.code, 0, o.err)
    const first = session(run)
    assert.equal(first.mode, 'visible-signin') // A-02: a visible window only for the wall
    assert.match(o.out, /takes focus once, at launch/) // S9
    state.signedIn = true
    const l = await explore(['login', run, '--timeout', '60'], env)
    assert.equal(l.code, 0, l.out + l.err)
    assert.equal(session(run).mode, 'headless') // F-13: headless again
    assert.equal(session(run).profile, first.profile) // F-13: same profile dir
    assert.notEqual(session(run).pid, first.pid) // F-13: a new (hidden) Chrome
    const st = await explore(['status', run], env)
    assert.match(st.out, /^mode: headless/m)
    assert.match(st.out, /^signed in: yes$/m)
  } finally {
    await closeRun(run, env)
    await server.close()
  }
})

