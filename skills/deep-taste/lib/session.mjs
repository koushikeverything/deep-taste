// @ts-check
// The browser session of a run: a real Chrome with its own saved profile, reached over the DevTools
// protocol on 127.0.0.1. open, login and close, plus the plumbing every walk command uses
// (session.json, the browser websocket, attaching to the run's tab, settling after an action).
// The sign-in lives in a Chrome profile under ~/.cache/deep-taste/profiles/<host> (or
// $DEEP_TASTE_PROFILES/<host>), never in the run folder or the canvas. `close --forget` deletes the saved sign-in.
//
// R-02, the walk never takes the user's screen (S9). session.json records the mode:
//   headless        the default: `--headless=new` with the saved profile. Nothing on screen.
//   visible-signin  open saw a login wall: a small window (520×760, at 60,60), only for signing in.
//                   login, once the wall is gone, closes it and relaunches headless (F-13).
//   visible         open --show: a full-size window, kept visible (the old behaviour).
//   fallback        headless was refused, or lost the sign-in the visible window had: a headed
//                   window at the side, with the same profile. It takes focus once, at launch.
// "Refused" is kept simple: page/controls.js:loginState reports a challenge (an interstitial title
// such as "Just a moment", a known challenge element, or a short page asking to prove you are
// human). "Lost the sign-in": right after login relaunched headless on the page the visible window
// had signed in to, that page shows a login wall again.
// No evasion (S10): the user agent and the automation markers stay as Chrome sets them; nothing is
// hidden and no challenge is ever answered. No call ever raises a window: a visible window comes
// to the front once, when the OS shows it at launch, and the run says so.
// Every walk command pins the viewport (1440×900 at 1×) when it attaches, headless or not, so
// measurements do not depend on the window. The sign-in window is never resized or emulated.
//
// R-01, a signed-in visit that lands on marketing (Notion #11): when the profile already held a
// session for the host (its cookie store existed before this launch; the cookies are never read)
// and the first page is classified `website` with an app or sign-in link (lib/classify.mjs), open
// tries that URL once and says what it did.
//
// Loop 4 R-01, a website run (`open <url> <run> --site`): session.json records `site: true`.
// - W1: the profile is a throwaway folder made with mkdtemp directly under the system temp folder
//   (deep-taste-site-XXXXXX), never under the saved profiles; `close` deletes it. Nothing signs in: a login
//   wall is listed as skipped (F-06), never a sign-in window.
// - W2, F-01: challengeWall, after open, go and snap (in product runs too): a bot challenge or access-denied
//   page stops the command with the site and the page named, and nothing is snapped. Never a retry, and
//   never another user agent, flag or delay. A product run's `open` keeps its user-driven fallback window.
// - W4: the consent banner is measured (R/consent.json) before the usual decline; never accepted.
// Check round 1:
// - W1: openSite closes the run (Chrome and its throwaway profile) if arriving throws; a session.json about to be
//   replaced has its old throwaway profile deleted first; siteProfile() removes deep-taste-site-* folders older
//   than 24 hours whose Chrome is gone (a run cut off before its close).
// - W2: every challenge stop writes R/challenge.json ({ host, url, time }); open, go and snap refuse that host
//   for the rest of the run (challengedRefusal; --ok does not change it).
// - W3: the website copy of page/controls.js (periodToggle) only when session.json says site AND its profile
//   is a throwaway one (safeSiteProfile): a product session with site: true written into it gets no toggle pass.
// - W8: `open` on an existing run navigates under the same guard as the walk commands (lib/walk.mjs:walkTab):
//   goCheck, and in a website run the start host (or its www. twin) at https only (lib/urlguard.mjs:siteNavOk).
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { evaluate, findChrome, sleep, timeout } from './chrome.mjs'
import { CLASSIFY, decide } from './classify.mjs'
import { sameSite } from './hosts.mjs'
import { DATA_NOTE, clean, kind, quote } from './digest-format.mjs'
import { consent as consentProbe, probe, setSiteMode } from './page.mjs'
import { goCheck, readRefs, siteNavOk, writeVerb } from './urlguard.mjs'
import { readRobots, robotsBar, runBar, saveRobots } from './robots.mjs'
import { consume, pageKey, refusal } from './approve.mjs'
import { scrub } from './scrub.mjs'

/** @typedef {import('./chrome.mjs').Send} Send */
/**
 * @typedef {'headless' | 'visible-signin' | 'visible' | 'fallback'} Mode
 * @typedef {{ port: string, wsPath: string, profile: string, host: string, startUrl: string, pid?: number, started?: string, targetId?: string, mode?: Mode, show?: boolean, signedIn?: boolean, site?: boolean }} Session
 * @typedef {(method: string, params?: object, sessionId?: string) => Promise<any>} Raw
 * @typedef {{ send: Send, raw: Raw, events: (method: string) => Promise<any>, errors: string[], s: Session, run: string, nav?: NavGuard }} Tab
 */

// DEEP_TASTE_PROFILES moves the profile root (tests point it at a temp dir, so real sign-ins are never touched).
// P3 (h): it is accepted only under the system temp folder or ~/.cache/deep-taste; anywhere else every
// profile use is refused (never a silent fall back to the real profiles).
const CACHE = join(homedir(), '.cache', 'deep-taste')
/** @param {string} p */
const real = (p) => {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}
/** Is p inside one of the allowed roots (resolved, and with symlinks followed where it exists)? @param {string} p */
const underAllowed = (p) => {
  const roots = [tmpdir(), real(tmpdir()), CACHE, real(CACHE)].map((r) => resolve(r))
  return [resolve(p), real(resolve(p))].every((x) => roots.some((r) => x.startsWith(r + sep)))
}
const envProfiles = process.env.DEEP_TASTE_PROFILES
export const PROFILES_REFUSED = envProfiles && !underAllowed(envProfiles) ? `Refused: DEEP_TASTE_PROFILES=${JSON.stringify(envProfiles.slice(0, 200))} is not under the system temp folder or ${CACHE}. It is for tests; unset it to use the saved profiles. Nothing was created or deleted.` : ''
export const PROFILES = envProfiles ? resolve(envProfiles) : join(CACHE, 'profiles')

// S7: a profile folder is exactly one level under PROFILES, named by a plain host. Node's URL parser
// accepts https://.. (hostname ".."), so the host is checked here, never trusted.
const HOST_DIR = /^[a-z0-9][a-z0-9.-]*$/
/** Is this a deep-taste profile folder that may be created or deleted? @param {string} p */
export const safeProfile = (p) => {
  if (PROFILES_REFUSED || typeof p !== 'string' || !p) return false // P3 (h)
  const r = resolve(p)
  const name = basename(r)
  return dirname(r) === resolve(PROFILES) && HOST_DIR.test(name) && !name.includes('..')
}
/** The profile folder for a host, or a thrown refusal. @param {string} host */
export function profileFor(host) {
  if (PROFILES_REFUSED) throw new Error(PROFILES_REFUSED) // P3 (h)
  const h = String(host).toLowerCase()
  const p = join(PROFILES, h)
  if (!HOST_DIR.test(h) || h.includes('..') || !safeProfile(p)) throw new Error(`Refused: ${JSON.stringify(String(host).slice(0, 60))} is not a host deep-taste can keep a sign-in for (letters, digits, dots and dashes only). Nothing was created or deleted.`)
  return p
}

// Window flags per mode. --force-color-profile=srgb in every mode, so colours read the same on any display.
/** @type {Record<Mode, string[]>} */
const WINDOW = {
  headless: ['--headless=new', '--window-size=1440,900'],
  'visible-signin': ['--window-size=520,760', '--window-position=60,60'],
  visible: ['--window-size=1440,960'],
  fallback: ['--window-size=520,760', '--window-position=60,60'],
}
const FOCUS_ONCE = 'A visible Chrome window takes focus once, at launch; nothing in the walk brings it to the front again.'

// Loop 4 W1: a website run's throwaway profile: one mkdtemp folder directly under the system temp folder,
// named deep-taste-site-<6 characters>. Only such a folder is created for, or deleted by, a website run.
const SITE_PREFIX = 'deep-taste-site-'
const SITE_DIR = /^deep-taste-site-[A-Za-z0-9]{6}$/
/** Is this a website run's throwaway profile folder? @param {unknown} p */
export const safeSiteProfile = (p) => {
  if (PROFILES_REFUSED || typeof p !== 'string' || !p) return false
  const r = resolve(p)
  if (!SITE_DIR.test(basename(r))) return false
  const parent = dirname(r)
  const saved = [resolve(PROFILES), real(resolve(PROFILES)), CACHE, real(CACHE)]
  if (saved.some((x) => r === x || r.startsWith(x + sep))) return false // never under the saved profiles
  return [resolve(tmpdir()), real(tmpdir())].some((t) => parent === t || real(parent) === t)
}
/** W1: how old a left-behind throwaway profile must be before siteProfile() removes it. */
export const STALE_MS = 24 * 60 * 60 * 1000
/**
 * W1: the pid of the Chrome holding a profile, from its SingletonLock (a symlink to "<host>-<pid>"), or 0.
 * @param {string} profile
 */
const lockPid = (profile) => {
  try {
    return +(readlinkSync(join(profile, 'SingletonLock')).match(/-(\d+)$/)?.[1] ?? 0)
  } catch {
    return 0
  }
}
/**
 * W1: removes website runs' throwaway profiles left behind (a run cut off before its close): only folders
 * safeSiteProfile accepts, last changed more than STALE_MS ago, whose Chrome is gone. Returns what it removed.
 */
export function sweepStaleSiteProfiles(now = Date.now()) {
  /** @type {string[]} */
  const gone = []
  let names = []
  try {
    names = readdirSync(tmpdir()).filter((d) => SITE_DIR.test(d))
  } catch {
    return gone
  }
  for (const d of names) {
    const p = join(tmpdir(), d)
    try {
      if (!safeSiteProfile(p) || now - statSync(p).mtimeMs < STALE_MS) continue
      const pid = lockPid(p)
      if (pid && alive(pid)) continue
      rmSync(p, { recursive: true, force: true })
      gone.push(p)
    } catch {}
  }
  return gone
}
/** A new throwaway profile for a website run (W1), or a thrown refusal. */
export function siteProfile() {
  if (PROFILES_REFUSED) throw new Error(PROFILES_REFUSED)
  sweepStaleSiteProfiles()
  const p = mkdtempSync(join(tmpdir(), SITE_PREFIX))
  if (!safeSiteProfile(p)) {
    rmSync(p, { recursive: true, force: true })
    throw new Error(`Refused: ${p} is not a throwaway profile folder directly under ${tmpdir()}. Nothing was kept.`)
  }
  return p
}

/** The measuring viewport every walk command sets (R-02, R-10). */
export const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }
export const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }

/**
 * How Chrome is started. Tests swap `spawn` (for example to keep every launch headless while they
 * check which window each mode asks for); nothing else does.
 * @type {{ spawn: (chrome: string, args: string[]) => import('node:child_process').ChildProcess }}
 */
export const launcher = { spawn: (chrome, args) => spawn(chrome, args, { detached: true, stdio: 'ignore' }) }

/** @param {string} run */
export const sessionFile = (run) => join(run, 'session.json')
/** @param {string} run @returns {Session} */
export function readSession(run) {
  if (!existsSync(sessionFile(run))) throw new Error(`No browser session in ${run}. Start one: node explore.mjs open <url> ${run}`)
  return JSON.parse(readFileSync(sessionFile(run), 'utf8'))
}
/** @param {string} run @param {Session} s */
export const saveSession = (run, s) => writeFileSync(sessionFile(run), JSON.stringify(s, null, 2))

/** One DevTools call's longest wait (DEEP_TASTE_CALL_MS overrides it, for tests). */
const CALL_MS = Number(process.env.DEEP_TASTE_CALL_MS) || 90_000
/** DEEP_TASTE_TRACE=1 prints every DevTools call, answer and event to stderr (for debugging a stuck command). */
const TRACE = !!process.env.DEEP_TASTE_TRACE

/** @param {Session} s */
export async function browserWs(s) {
  if (typeof WebSocket === 'undefined') throw new Error('explore.mjs needs Node 22+ (it uses the built-in WebSocket).')
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}${s.wsPath}`)
  await new Promise((ok, fail) => {
    ws.onopen = ok
    ws.onerror = () => fail(new Error(s.site ? 'The Chrome of this website run is closed. Run `close <run>`, then `open <url> <run> --site` again: a website run keeps nothing between Chromes (its profile is a throwaway one).' : 'The Chrome window for this run is closed. Run `open` again: the sign-in is kept in its profile.'))
  })
  const pending = new Map()
  const waiters = new Map()
  /** @type {Map<string, Set<(params: any, sessionId?: string) => void>>} */
  const listeners = new Map()
  /** @type {string[]} */
  const errors = []
  let id = 0
  ws.onmessage = (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'))
    if (msg.method === 'Runtime.exceptionThrown') errors.push(String(msg.params?.exceptionDetails?.exception?.description ?? msg.params?.exceptionDetails?.text).split('\n')[0])
    if (msg.method) {
      for (const f of listeners.get(msg.method) ?? []) f(msg.params, msg.sessionId)
      const w = waiters.get(msg.method)
      if (w) {
        waiters.delete(msg.method)
        w.forEach((f) => f(msg.params))
      }
    }
    if (TRACE) process.stderr.write(`[cdp ${Date.now() % 100000}] ← ${msg.id ?? msg.method}${msg.error ? ' ERR ' + msg.error.message : ''}\n`)
    const p = msg.id === undefined ? undefined : pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    if (msg.error) p.fail(new Error(msg.error.message))
    else p.ok(msg.result ?? {})
  }
  ws.onclose = () => {
    for (const p of pending.values()) p.fail(new Error('Chrome closed the connection.'))
    pending.clear()
  }
  /** @type {Raw} */
  // No DevTools call waits forever: a call Chrome never answers fails, naming its method, after CALL_MS
  // (a hidden tab's screenshot or a page's promise used to hang a command for 15 minutes)
  const raw = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      const n = ++id
      const t = setTimeout(() => {
        if (!pending.delete(n)) return
        fail(new Error(`Chrome did not answer ${method} within ${Math.round(CALL_MS / 1000)} s. Run the command again; if it keeps stopping here, close the run and open it again.`))
      }, CALL_MS)
      pending.set(n, { ok: (v) => (clearTimeout(t), ok(v)), fail: (e) => (clearTimeout(t), fail(e)) })
      if (TRACE) process.stderr.write(`[cdp ${Date.now() % 100000}] → ${n} ${method}\n`)
      ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  /** @param {string} method */
  const events = (method) => new Promise((ok) => waiters.set(method, [...(waiters.get(method) ?? []), ok]))
  /** Every event of this method, with its session id, until the socket closes. @param {string} method @param {(params: any, sessionId?: string) => void} fn */
  const on = (method, fn) => listeners.set(method, (listeners.get(method) ?? new Set()).add(fn))
  return { ws, raw, events, errors, on }
}

/** @param {Raw} raw */
export const pageTargets = async (raw) =>
  (await raw('Target.getTargets')).targetInfos.filter((t) => t.type === 'page' && !/^(devtools|chrome-extension|chrome):/.test(t.url))

/**
 * Attach to the tab this run follows (the newest one if it is gone), run fn, detach.
 * Everything set through DevTools (viewport, theme, forced :hover) ends when we detach.
 * pin: set the desktop viewport first (every walk command), except in the sign-in window.
 * @template T
 * @param {string} run
 * @param {(c: Tab) => Promise<T>} fn
 * @param {{ pin?: boolean, nav?: NavGuard }} [o]
 * @returns {Promise<T>}
 */
export async function withTab(run, fn, { pin = true, nav = undefined } = {}) {
  const s = readSession(run)
  const b = await browserWs(s)
  setSiteMode(!!s.site && safeSiteProfile(s.profile)) // loop 4 W3: periodToggle for a website run's command only, and only with its throwaway profile
  try {
    let list = await pageTargets(b.raw)
    if (!list.length) {
      await b.raw('Target.createTarget', { url: 'about:blank' })
      list = await pageTargets(b.raw)
    }
    const t = list.find((p) => p.targetId === s.targetId) ?? list[list.length - 1]
    if (t.targetId !== s.targetId) {
      s.targetId = t.targetId
      saveSession(run, s)
    }
    const sessionId = (await b.raw('Target.attachToTarget', { targetId: t.targetId, flatten: true })).sessionId
    /** @type {Send} */
    const send = (m, p = {}) => b.raw(m, p, sessionId)
    if (nav) await guardNav(b, sessionId, t.targetId, nav)
    await send('Page.enable')
    await send('Runtime.enable')
    if (pin && s.mode !== 'visible-signin') await send('Emulation.setDeviceMetricsOverride', DESKTOP)
    // 1.4.3 (A-09): Escape makes a headless Chrome hide its window, for good: the page then gets no animation frame, so whatever it
    // shows by script (a section on scroll, a menu) stays invisible in every later command. A hidden window has no one to look
    // away from it: its page is always told it is seen. On a website run only: a signed-in product would hear "seen" and "left" at every command
    // and may mark things read. A window the user can see is left as it is.
    if (s.mode === 'headless' && s.site) await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {})
    return await fn({ send, raw: b.raw, events: b.events, errors: b.errors, s, run, nav })
  } finally {
    setSiteMode(false)
    b.ws.close()
  }
}

/**
 * @typedef {{ allow: (url: string) => boolean, blocked: string[] }} NavGuard
 */
// U15b P2-2: navigation is gated structurally, for walk commands only (never login, the sign-in window,
// or open's first navigation). Every main-frame document request, redirect hops included, pauses at the
// Request stage (Fetch.enable, Fetch.requestPaused; shapes verified 2026-12-16 against the protocol's
// browser_protocol.json, ChromeDevTools/devtools-protocol master, and Chrome 159): it continues only if
// nav.allow(url) says so, else it fails before the server sees it and the URL is recorded in
// nav.blocked. Tabs the page opens while the command runs are attached paused (Target.setAutoAttach,
// waitForDebuggerOnStart; its filter is experimental) and guarded the same way before they load.
// A page target's main frame id is its target id.
/** @param {Awaited<ReturnType<typeof browserWs>>} b @param {string} sessionId @param {string} targetId @param {NavGuard} nav */
async function guardNav(b, sessionId, targetId, nav) {
  /** @type {Map<string, string>} session id → its main frame (target) id */
  const guarded = new Map([[sessionId, targetId]])
  b.on('Fetch.requestPaused', (p, sid) => {
    if (!sid || !guarded.has(sid)) return
    const main = p.resourceType === 'Document' && p.frameId === guarded.get(sid)
    const url = String(p.request?.url ?? '')
    if (!main || nav.allow(url)) b.raw('Fetch.continueRequest', { requestId: p.requestId }, sid).catch(() => {})
    else {
      nav.blocked.push(url)
      b.raw('Fetch.failRequest', { requestId: p.requestId, errorReason: NAV_BLOCK }, sid).catch(() => {})
    }
  })
  const patterns = [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }]
  b.on('Target.attachedToTarget', (p, sid) => {
    if (sid || !p.waitingForDebugger || p.targetInfo?.type !== 'page') return
    guarded.set(p.sessionId, p.targetInfo.targetId)
    b.raw('Fetch.enable', { patterns }, p.sessionId)
      .catch(() => {})
      .then(() => b.raw('Runtime.runIfWaitingForDebugger', {}, p.sessionId).catch(() => {}))
  })
  await b.raw('Fetch.enable', { patterns }, sessionId)
  await b.raw('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'page', exclude: false }] }).catch(() => {})
}
/** A real website run: marked so, and on its throwaway profile (never a signed-in one). @param {{ site?: boolean, profile?: string }} s */
export const siteRun = (s) => !!s.site && safeSiteProfile(s.profile)
/** How a blocked navigation fails: Aborted leaves the page where it was (BlockedByClient would commit an error page). */
const NAV_BLOCK = 'Aborted'

/**
 * W8: why a website run's navigation was blocked: it left the start host (or its www. twin), or https. No
 * approval passes it.
 * @param {string} startUrl @param {string[]} urls
 */
export function siteNavRefusal(startUrl, urls) {
  let host = ''
  let scheme = 'https'
  try {
    const u = new URL(startUrl)
    host = u.host
    if (u.protocol === 'http:') scheme = 'http(s)'
  } catch {}
  return `Blocked navigation to ${urls.map((u) => quote(u, 200)).join(', ')}: a website run stays on ${clean(host, 100)} (and its www. twin), at ${scheme} (W8). Nothing was requested, and no approval code passes this. To study another site, close this run and open that site in a run of its own.`
}

/** After an action: wait until the DOM stops growing (SPAs fire no load event). @param {Tab} c */
export async function settle(c, max = 8000) {
  const t0 = Date.now()
  let last = -1
  let same = 0
  await sleep(400)
  while (Date.now() - t0 < max) {
    let n = -1
    try {
      n = await evaluate(c.send, 'location.href !== "about:blank" && document.readyState === "complete" ? document.getElementsByTagName("*").length : -1')
    } catch {}
    if (n > 0 && n === last) {
      if (++same >= 2) return
    } else same = 0
    last = n
    await sleep(350)
  }
}

/** @param {Tab} c @param {string} url */
export async function navigate(c, url) {
  const loaded = c.events('Page.loadEventFired')
  const r = await c.send('Page.navigate', { url })
  if (r.errorText) throw new Error(`Could not open ${url}: ${r.errorText}`)
  await timeout(loaded, 30_000)
  await settle(c)
}

/** A headless run cannot be signed in: no one can see its window (F-14). @param {any} login */
export const hiddenWall = (login) =>
  `LOGIN WALL (${login.signals.join(', ')}) in the hidden window: the sign-in expired or this page needs one. Stop here, and run: open <url> <run> again; it shows a small window for the user to sign in.`

/** Loop 4 F-06: a sign-in wall in a website run is skipped and listed, never signed in to. @param {any} login */
export const siteWall = (login) =>
  `SIGN-IN WALL (${(login.signals || []).map((/** @type {string} */ x) => clean(x, 60)).join(', ')}) on ${clean(login.url, 300)}: a website run never signs in. List this page as skipped (F-06) and go on with the next sample; apps are the product path.`

/**
 * The screen in a few lines, and what to do about a login wall or a bot check.
 * @param {any} st @param {any} [login] @param {Mode} [mode] @param {boolean} [site] a website run (loop 4)
 */
export function describe(st, login, mode, site = false) {
  // S3 / T4: the data line comes before the first page string; every page string is one line, capped and quoted
  const lines = [DATA_NOTE, `${st.title ? quote(st.title, 100) : '(no title)'}\n${clean(st.url, 300)}`]
  if (login?.wall) lines.push(site ? siteWall({ ...login, url: st.url }) : mode === 'headless' ? hiddenWall(login) : `LOGIN WALL (${login.signals.join(', ')}). Ask the user to sign in in the Chrome window themselves, then run: login <run>`)
  if (login?.challenge?.length) lines.push(site ? `BOT CHECK (${login.challenge.join(', ')}). deep-taste never tries to pass one: the website run stops here (F-01). Tell the user, and close the run.` : `BOT CHECK (${login.challenge.join(', ')}). deep-taste never tries to pass one. Ask the user whether they want to complete it in a visible window themselves, or pick another page.`)
  if (st.open?.length) lines.push(`Open on top: ${st.open.map((o) => kind(o)).join(', ')}`) // P3 (a): a role is bare only when plain
  if (st.heads?.length) lines.push(`Headings: ${st.heads.map((h) => quote(h, 80)).join(' · ')}`)
  return lines.join('\n')
}

/** The controls on screen and the login state, retried once after settling. @param {Tab} c */
export async function pageState(c) {
  let st
  let login
  try {
    st = await evaluate(c.send, probe('controls', false))
    login = await evaluate(c.send, probe('loginState'))
  } catch {
    await settle(c)
    st = await evaluate(c.send, probe('controls', false))
    login = await evaluate(c.send, probe('loginState'))
  }
  return { st, login }
}

/**
 * Loop 4 F-01, W2: the message a challenge page stops a command with ('' when there is none). Pure.
 * @param {{ challenge?: boolean, signals?: string[], url?: string, title?: string } | null | undefined} c challengeState()
 * @param {string} what what was stopped ("open", "go", "snap")
 */
export function challengeMessage(c, what, site = false) {
  if (!c?.challenge) return ''
  let host = ''
  try {
    host = new URL(String(c.url)).host
  } catch {}
  return `${DATA_NOTE}\nBOT CHALLENGE on ${clean(host || '(unknown site)', 100)}, page ${clean(c.url, 300)} (${(c.signals || []).map((x) => clean(x, 60)).join(', ')}; title ${quote(c.title || '', 100)}). ${what} stopped here and nothing was snapped. deep-taste never retries a challenge and never changes its user agent, flags or delays to get past one (F-01). Tell the user which site and page; pick another site, or ask them how to go on.${site ? ' Run `close <run>` now; pages already snapped can still be merged — list this page as skipped (F-01).' : ''}`
}

/**
 * Loop 4 W2: reads the page for a challenge. text: challengeMessage's text ('' when none); url: the page's.
 * record: write R/challenge.json when there is one (every stop does; arrive leaves it to its caller, since a
 * product run's open answers a challenge with the user's own window instead of stopping).
 * @param {Tab} c @param {string} what @param {boolean} [record]
 */
export async function challengeWall(c, what, record = true) {
  const st = await evaluate(c.send, probe('challengeState')).catch(() => null)
  const text = challengeMessage(st, what, !!c.s.site)
  if (text && record) recordChallenge(c.run, String(st?.url ?? ''))
  return { text, url: text ? String(st?.url ?? '') : '' }
}

/** W2: the run's challenge record. @param {string} run */
export const challengeFile = (run) => join(run, 'challenge.json')
/** W2: a URL's host as challenges are kept: lower case, port kept, no www. @param {string} url */
const challengeHost = (url) => {
  try {
    return new URL(url).host.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}
/**
 * W2: a challenge stopped the run on url: R/challenge.json is { host, url, time } of the latest one, plus
 * hosts, every host stopped on in this run.
 * @param {string} run @param {string} url
 */
export function recordChallenge(run, url) {
  const host = challengeHost(url)
  if (!host || !existsSync(run)) return
  let hosts = []
  try {
    hosts = JSON.parse(readFileSync(challengeFile(run), 'utf8')).hosts ?? []
  } catch {}
  writeFileSync(challengeFile(run), JSON.stringify({ host, url: clean(url, 300), time: new Date().toISOString(), hosts: [...new Set([...hosts, host])] }, null, 2))
}
/**
 * W2: open, go and snap refuse a host a challenge stopped this run on, for the rest of the run. No approval
 * code passes it. Returns the refusal, or ''.
 * @param {string} run @param {string} url where the command would go (or is) @param {string} what the command
 */
export function challengedRefusal(run, url, what) {
  /** @type {any} */
  let c = null
  try {
    c = JSON.parse(readFileSync(challengeFile(run), 'utf8'))
  } catch {
    return ''
  }
  const h = challengeHost(url)
  if (!h || !new Set([c?.host, ...(Array.isArray(c?.hosts) ? c.hosts : [])]).has(h)) return ''
  return `Refused: ${clean(h, 100)} showed a bot challenge earlier in this run (${clean(c.url, 300)}, ${clean(c.time, 40)}; challenge.json in the run folder). deep-taste never retries a challenge (F-01, W2): ${what} stays refused on this host for the rest of the run, and --ok does not change that. Nothing was requested. Run \`close <run>\` now; pages already snapped can still be merged — list this page as skipped (F-01).`
}

/** @param {number} pid */
const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
/** @param {number} pid @param {number} ms */
async function gone(pid, ms) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) if (!alive(pid)) return true
  return !alive(pid)
}

/**
 * Ends the run's Chrome and waits until its process is gone, so the profile is free for the next
 * launch. A Chrome that answered but does not exit within 10 s is killed.
 * @param {Session} s
 */
async function shutdown(s) {
  let reached = false
  try {
    const b = await browserWs(s)
    reached = true
    await b.raw('Browser.close').catch(() => {})
    b.ws.close()
  } catch {}
  if (!reached || !s.pid) return
  if (await gone(s.pid, 10_000)) return
  try {
    process.kill(s.pid, 'SIGKILL')
  } catch {}
  await gone(s.pid, 3000)
}

/** A-09: set by go until a look, or an open, shows which page is on screen (lib/walk.mjs:go) */
export const GO_PENDING = 'go-pending.json'
/**
 * Starts Chrome on url with the profile, in the window the mode asks for, and records the session.
 * @param {string} run
 * @param {{ url: string, profile: string, host: string, startUrl: string, mode: Mode, show?: boolean, signedIn?: boolean, site?: boolean }} o
 * @returns {Promise<Session>}
 */
async function launch(run, { url, profile, host, startUrl, mode, show, signedIn, site }) {
  const chrome = findChrome()
  if (!chrome) throw new Error('No Chrome, Chromium, Edge or Brave found. Install one, or set CHROME_PATH to its binary.')
  if (site ? !safeSiteProfile(profile) : !safeProfile(profile)) throw new Error(`Refused: ${profile} is not ${site ? `a throwaway profile folder directly under ${tmpdir()}` : `a profile folder directly under ${PROFILES}`}. Nothing was created.`) // S7, W1
  rmSync(join(run, GO_PENDING), { force: true })
  mkdirSync(profile, { recursive: true, mode: 0o700 })
  const portFile = join(profile, 'DevToolsActivePort')
  rmSync(portFile, { force: true })
  const child = launcher.spawn(chrome, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--force-color-profile=srgb', ...WINDOW[mode], url])
  child.unref()
  // Chrome creates the file before it writes it: wait for both lines (port, then the ws path), or a
  // busy machine reads an empty file and later asks for 127.0.0.1:undefined.
  /** @returns {string[]} */
  const portLines = () => {
    try {
      return readFileSync(portFile, 'utf8').trim().split('\n')
    } catch {
      return []
    }
  }
  let [port, wsPath] = portLines()
  for (let i = 0; i < 100 && !(/^\d+$/.test(port ?? '') && wsPath); i++) {
    await sleep(200)
    ;[port, wsPath] = portLines()
  }
  if (!(/^\d+$/.test(port ?? '') && wsPath)) throw new Error(`Chrome started but never opened its DevTools port. Another Chrome may be using ${profile}: run \`close <run>\` for the other run, or quit that Chrome. (\`--fresh\` would also delete the saved sign-in.)`)
  /** @type {Session} */
  const s = { port, wsPath, profile, host, startUrl, pid: child.pid, started: new Date().toISOString(), mode, show: !!show, ...(signedIn ? { signedIn } : {}), ...(site ? { site: true } : {}) }
  saveSession(run, s)
  await sleep(1500)
  if (mode === 'headless') await fitWindow(s)
  return s
}

/**
 * Headless Chrome still draws a (hidden) toolbar, so its page is shorter than --window-size. Size the
 * window so the page itself is 1440×900: pinning the viewport then changes nothing, and no page sees
 * a resize between commands (a menu opened by one command is still open for the next snap).
 * @param {Session} s
 */
async function fitWindow(s) {
  try {
    const b = await browserWs(s)
    try {
      const t = (await pageTargets(b.raw))[0]
      const sessionId = (await b.raw('Target.attachToTarget', { targetId: t.targetId, flatten: true })).sessionId
      const d = await evaluate((m, p = {}) => b.raw(m, p, sessionId), '({ w: outerWidth - innerWidth, h: outerHeight - innerHeight })')
      const { windowId } = await b.raw('Browser.getWindowForTarget', { targetId: t.targetId })
      await b.raw('Browser.setWindowBounds', { windowId, bounds: { width: DESKTOP.width + d.w, height: DESKTOP.height + d.h } })
    } finally {
      b.ws.close()
    }
  } catch {}
}

/**
 * Settles the page the run just launched on, clears a consent banner, and reads it.
 * @param {string} run @param {boolean} hideOnly a signed-in session: hide banners, never click (P2-5)
 */
const arrive = (run, hideOnly) =>
  withTab(
    run,
    async (c) => {
      await settle(c, 15_000)
      // F-01: a challenge page is read as it is: no banner is touched on it (W2: the caller records a stop)
      const ch = await challengeWall(c, 'open', false)
      if (ch.text) return { ...(await pageState(c)), consent: '', wall: ch.text, wallUrl: ch.url }
      // a consent banner covers every screen: decline a real cookie banner, else hide it with CSS;
      // never accept (T8), and never click anything on a signed-in session (P2-5). W4: a website run
      // measures the banner first and keeps its style in R/consent.json
      if (c.s.site) {
        const m = await evaluate(c.send, consentProbe(false, true)).catch(() => null)
        if (m?.banner) writeFileSync(join(run, 'consent.json'), JSON.stringify({ result: clean(m.result, 80), banner: scrub(m.banner) }, null, 2)) // W6: scrubbed in Node
        return { ...(await pageState(c)), consent: typeof m?.result === 'string' ? m.result : '', wall: '', wallUrl: '' }
      }
      const consent = await evaluate(c.send, consentProbe(hideOnly)).catch(() => '')
      return { ...(await pageState(c)), consent, wall: '', wallUrl: '' }
    },
    { pin: readSession(run).mode !== 'visible-signin' },
  )

/**
 * Relaunches the run's Chrome with the same profile in another mode, on url.
 * @param {string} run @param {Session} s @param {Mode} mode @param {string} url
 */
async function relaunch(run, s, mode, url) {
  await shutdown(s)
  await launch(run, { url, profile: s.profile, host: s.host, startUrl: s.startUrl, mode, show: s.show, signedIn: s.signedIn, site: s.site })
  return arrive(run, !s.site && (!!s.signedIn || hasSavedSession(s.profile)))
}

const SIGNIN_NOTE = `Opened a small sign-in window (520×760, top left) with the same profile. ${FOCUS_ONCE} Ask the user to sign in there themselves, then run: login <run>. Once signed in, the walk goes back to a hidden window.`
/** @param {string[]} why */
const fallbackNote = (why) => `Headless Chrome was refused here (${why.join(', ')}). Relaunched a visible Chrome window at the side (520×760), with the same profile. ${FOCUS_ONCE}`

/**
 * Has this profile kept a session before? Its cookie store exists and is not empty. Only the file's
 * presence and size are looked at, never its contents. @param {string} profile
 */
export const hasSavedSession = (profile) =>
  [join(profile, 'Default', 'Cookies'), join(profile, 'Default', 'Network', 'Cookies')].some((f) => {
    try {
      return statSync(f).size > 0
    } catch {
      return false
    }
  })

/**
 * R-01 (Notion #11): the saved profile landed on the marketing site. If the page is a website with
 * the product's app or sign-in link, go there once. Returns the new page state and a note, or null.
 * @param {string} run @param {string} url
 */
const toProduct = (run, url) =>
  withTab(run, async (c) => {
    const page = await evaluate(c.send, CLASSIFY).catch(() => null)
    const v = decide(url, page)
    // T1: links decide() would not follow (another site, or not http(s)) are named, never opened
    const offs = v.evidence.filter((e) => e.startsWith('page: off-domain link, not followed: ')).map((e) => e.slice(6))
    const said = offs.length ? `The saved profile landed on ${clean(page?.url ?? url, 300)}; ${offs.join('; ')}.` : ''
    if (v.kind !== 'website' || !page) return said ? { ...(await pageState(c)), note: said } : null
    const here = [page.url, url].map((u) => u.replace(/\/$/, ''))
    const target = [v.appUrl, v.loginUrl].find((u) => u && !here.includes(u.replace(/\/$/, '')))
    if (!target) return said ? { ...(await pageState(c)), note: said } : null
    if (!sameSite(url, target)) return { ...(await pageState(c)), note: `Found an app or sign-in link on another site, not followed: ${quote(target, 300)}.` } // T1: defence in depth
    // P3 (d): nor a link whose path says it writes (a /logout, /delete or /new found on the page)
    const verb = writeVerb(new URL(target))
    if (verb) return { ...(await pageState(c)), note: `Found an app or sign-in link whose address says "${verb}", not followed: ${quote(target, 300)}.` }
    await navigate(c, target)
    const ps = await pageState(c)
    return { ...ps, note: `The saved profile landed on the marketing site (${clean(page.url, 300)}). Tried the product's ${target === v.appUrl ? 'app' : 'sign-in'} URL once: ${clean(target, 300)}, now at ${clean(ps.st.url, 300)}.` }
  })

/** @param {string} url @param {string} run @param {boolean} [fresh] @param {{ show?: boolean, ok?: unknown, site?: boolean }} [o] */
export async function open(url, run, fresh, { show = false, ok = undefined, site = false } = {}) {
  mkdirSync(run, { recursive: true })
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  /** @type {Session | null} */
  let held = null
  if (existsSync(sessionFile(run))) {
    try {
      held = readSession(run)
    } catch {}
    // W1: a website run and a product run never share a run folder (nor a profile)
    if (held && !!held.site !== !!site) throw new Error(`Refused: ${run} holds a ${held.site ? 'website run (--site)' : 'product run'}. Run \`close ${run}\` first, or use another run folder. Nothing was opened.`)
  }
  // W2: never a host a challenge stopped this run on (no code passes it)
  const stopped = challengedRefusal(run, url, 'open')
  if (stopped) throw new Error(stopped)
  // W8: a website run stays on its start host (or its www. twin), at https
  if (held?.site && !siteNavOk(held.startUrl, url)) throw new Error(siteNavRefusal(held.startUrl, [url]))
  // P2-2, S17: open is a go too: never a ⚠ control's link (the run's latest look) or a write path
  // without the user's code for this URL (S18), live session or fresh launch, checked before anything is requested
  /** @type {{ refuse: string | null, why: string }} */
  let g = goCheck(url, Object.values(readRefs(run)), { site })
  // A-09: a website run asks robots.txt first; the user's code passes it for a site that is theirs
  let robots = null
  if (site && g.refuse !== 'scheme') {
    robots = await readRobots(url)
    const why = robotsBar(robots, url)
    if (why) g = { refuse: 'robots', why: `${why} A code passes the whole site for this run.${g.refuse ? ` Also: ${g.why}` : ''}` }
  }
  const action = { cmd: 'open', label: '', sel: '', url }
  const approved = g.refuse ? consume(run, ok, action) : null
  if (g.refuse && !approved) throw refusal(run, action, g.refuse === 'robots' ? g.why : `${g.why} Never open the link of a control look flagged ⚠ to get around the guard.`, ok)
  const host = new URL(url).hostname.replace(/^www\./, '')
  if (held) {
    // W8: the walk's navigation guard on every hop, redirects included (lib/walk.mjs:walkTab): goCheck, or this
    // command's code for this URL only; in a website run, siteNavOk too; never in the sign-in window
    const start = held.startUrl
    const isSite = !!held.site
    /** @type {NavGuard} */
    const nav = { blocked: [], allow: (u) => (!isSite || (siteNavOk(start, u) && !(robots && !approved && robotsBar(robots, u)))) && !challengedRefusal(run, u, 'open') && ((!!approved && pageKey(u) === pageKey(url)) || !goCheck(u, Object.values(readRefs(run)), { site: isSite }).refuse) }
    /** @type {any} */
    let seen = null
    /** @type {Session | null} */
    let s = null
    try {
      s = readSession(run)
      if (show && s.mode !== 'visible') {
        const { st, login } = await relaunch(run, { ...s, show: true }, 'visible', url)
        return console.log(`Reopened as a visible window (--show), same profile. ${FOCUS_ONCE}\n` + describe(st, login, 'visible', !!s.site))
      }
      seen = await withTab(
        run,
        async (c) => {
          const went = await navigate(c, url).then(
            () => true,
            (e) => {
              if (!nav.blocked.length) throw e
              return false
            },
          )
          if (!went) return null
          const ch = await challengeWall(c, 'open', false)
          return { ...(await pageState(c)), wall: ch.text, wallUrl: ch.url }
        },
        s.mode !== 'visible-signin' ? { nav } : {},
      )
    } catch {}
    if (nav.blocked.length) {
      process.exitCode = 1
      const urls = [...new Set(nav.blocked)]
      return console.log(isSite && urls.some((u) => !siteNavOk(start, u)) ? siteNavRefusal(start, urls) : `Blocked navigation to ${urls.map((u) => quote(u, 200)).join(', ')}: ${challengedRefusal(run, urls[0], 'open') || goCheck(urls[0], Object.values(readRefs(run)), { site: isSite }).why || 'its address is not one the walk may open.'} Nothing was requested. Tell the user what tried to open.`)
    }
    if (seen && s) {
      if (seen.wall && (s.site || !seen.login.challenge.length)) {
        recordChallenge(run, seen.wallUrl) // W2: a stop
        process.exitCode = 1
        return console.log(seen.wall)
      }
      // F-14: the hidden run met a login wall: show the sign-in window, as a fresh open would (never in a website run, F-06)
      if (s.mode === 'headless' && seen.login.wall && !s.site) {
        const { st, login } = await relaunch(run, s, 'visible-signin', url)
        return console.log(`${SIGNIN_NOTE}\n` + describe(st, login, 'visible-signin'))
      }
      rmSync(join(run, GO_PENDING), { force: true })
      return console.log(`Reusing the open Chrome window${s.mode === 'headless' ? ' (hidden)' : ''}.\n` + describe(seen.st, seen.login, s.mode, !!s.site))
    }
  }
  if (robots) saveRobots(run, robots, g.refuse === 'robots' && !!approved)
  if (site) return openSite(url, run, host, show)
  const profile = profileFor(host) // S7: before anything is made or deleted
  if (fresh) rmSync(profile, { recursive: true, force: true })
  const saved = hasSavedSession(profile)
  const mode = show ? 'visible' : 'headless'
  await launch(run, { url, profile, host, startUrl: url, mode, show })
  let { st, login, consent, wall, wallUrl } = await arrive(run, saved) // P2-5: a profile with a saved session hides banners only
  // F-01: a challenge loginState does not call one (an access-denied page) stops a product run's open too;
  // one it does call keeps the product path's user-driven window (F-03), never an automatic retry
  if (wall && !login.challenge.length) {
    recordChallenge(run, wallUrl) // W2: a stop
    process.exitCode = 1
    return console.log(`Chrome is open at ${clean(url, 300)} (profile: ${profile}, mode: ${mode}).\n${wall}`)
  }
  let tried = ''
  let at = url
  if (saved && !login.wall && !login.challenge.length) {
    const r = await toProduct(run, url).catch(() => null)
    if (r) ({ st, login, note: tried } = r)
    if (r) at = st.url
  }
  let now = /** @type {Mode} */ (mode)
  let note = mode === 'visible' ? `A visible window (--show). ${FOCUS_ONCE}` : 'Hidden (headless): nothing on screen.'
  if (mode === 'headless' && login.wall) {
    ;({ st, login } = await relaunch(run, readSession(run), (now = 'visible-signin'), at))
    note = SIGNIN_NOTE
  } else if (mode === 'headless' && login.challenge.length) {
    const why = login.challenge
    ;({ st, login } = await relaunch(run, readSession(run), (now = 'fallback'), at))
    note = fallbackNote(why)
  }
  // T4: the tool's line first, then describe() (which starts with DATA_NOTE), then page-derived notes
  console.log(`Chrome is open at ${clean(url, 300)} (profile: ${profile}, mode: ${now}). ${note}\n` + describe(st, login, now) + (tried ? '\n' + tried : '') + consentLine(consent, saved))
  if (!login.wall)
    console.log(now === 'headless' ? 'No login wall seen. If the app still needs a sign-in, open its sign-in page instead (open <sign-in-url> <run>): a small window appears for the user.' : 'No login wall seen. If the app needs one anyway, ask the user to sign in in the window, then run: login <run>')
}

/** The consent line open prints. @param {string} consent @param {boolean} saved @param {boolean} [measured] */
const consentLine = (consent, saved, measured = false) =>
  consent ? `\nConsent banner: ${measured ? 'measured (consent.json in the run folder), then ' : ''}${consent.startsWith('declined: ') ? 'declined, clicked ' + quote(consent.slice(10), 40) : saved ? 'hidden with CSS (a signed-in session: nothing clicked, nothing accepted)' : 'hidden with CSS (no decline button on a recognised cookie banner; nothing clicked, nothing accepted)'}.` : ''

/**
 * Loop 4 R-01, W1: a website run. A throwaway profile under the system temp folder, hidden (or --show),
 * no sign-in window on a login wall (F-06), and a stop on a bot challenge (F-01): Chrome is closed and the
 * throwaway profile deleted, nothing is retried.
 * @param {string} url @param {string} run @param {string} host @param {boolean} show
 */
async function openSite(url, run, host, show) {
  // W1: the session.json about to be replaced (its Chrome gone, or open would have reused it): its Chrome is
  // ended and its throwaway profile deleted first, so no profile outlives the record of it
  if (existsSync(sessionFile(run))) {
    /** @type {Session | null} */
    let old = null
    try {
      old = readSession(run)
    } catch {}
    if (old?.site && old.profile && safeSiteProfile(old.profile)) {
      await shutdown(old).catch(() => {})
      rmSync(resolve(old.profile), { recursive: true, force: true })
    }
  }
  const profile = siteProfile()
  const mode = show ? 'visible' : 'headless'
  try {
    await launch(run, { url, profile, host, startUrl: url, mode, show, site: true })
  } catch (e) {
    rmSync(profile, { recursive: true, force: true })
    throw e
  }
  // W1: whatever arriving throws, the run is closed: Chrome ended, the throwaway profile deleted
  /** @type {Awaited<ReturnType<typeof arrive>> | null} */
  let got = null
  try {
    got = await arrive(run, false)
  } finally {
    if (!got) await close(run, false, true)
  }
  const { st, login, consent, wall, wallUrl } = got
  // still Chrome's own blank page after the wait: nothing was seen, so nothing (challenge, robots, banner) was checked
  if (!/^https?:/i.test(st.url)) {
    await close(run, false, true)
    process.exitCode = 1
    return console.log(`${clean(url, 300)} did not answer within 15 seconds. Nothing was read, and the run is closed. Try once more later, or tell the user.`)
  }
  // A-09: a redirect can land on a page robots.txt bars: the run stops there, nothing kept
  const bar = (await runBar(run, url))(st.url)
  if (bar) {
    await close(run, false, true)
    process.exitCode = 1
    return console.log(`${clean(url, 300)} led to another page. ${bar}`)
  }
  if (wall) {
    recordChallenge(run, wallUrl) // W2: a stop
    await close(run, false, true)
    process.exitCode = 1
    return console.log(wall)
  }
  const note = mode === 'visible' ? `A visible window (--show). ${FOCUS_ONCE}` : 'Hidden (headless): nothing on screen.'
  console.log(`Chrome is open at ${clean(url, 300)} for a website run (throwaway profile: ${profile}, deleted at close; mode: ${mode}). ${note}\n` + describe(st, login, mode, true) + consentLine(consent, false, existsSync(join(run, 'consent.json'))))
  console.log('Next: pages <run> picks the pages to visit, one or two per page type.')
}

/** @param {string} run @param {number} limitSec */
export async function login(run, limitSec) {
  const t0 = Date.now()
  let clear = 0
  let last = null
  let s = readSession(run)
  if (s.site) throw new Error('A website run never signs in (F-06): list the page behind the wall as skipped and go on. Apps are the product path: open <url> <run> without --site.')
  // F-14: nobody can sign in to a hidden window. If it shows a wall, show the sign-in window first.
  if (s.mode === 'headless') {
    const first = await withTab(run, (c) => evaluate(c.send, probe('loginState')), { pin: false }).catch(() => null)
    if (first?.wall) {
      await relaunch(run, s, 'visible-signin', first.url)
      console.log(SIGNIN_NOTE)
      s = readSession(run)
    }
  }
  console.log(`Waiting up to ${limitSec}s for the user to finish signing in in the Chrome window…`)
  while ((Date.now() - t0) / 1000 < limitSec) {
    try {
      last = await withTab(run, (c) => evaluate(c.send, probe('loginState')), { pin: false })
      // a blank or browser page is not "signed in": only a real page of the product, past its wall
      const real = /^https?:/i.test(last.url)
      clear = last.wall || !real ? 0 : clear + 1
      if (clear >= 3) {
        console.log(`Signed in: ${quote(last.title, 100)}\n${clean(last.url, 300)}`)
        return await afterSignIn(run, last.url)
      }
    } catch {}
    await sleep(2000)
  }
  console.log(`Still behind the login wall after ${limitSec}s${last ? ` (${last.signals.join(', ')} at ${clean(last.url, 300)})` : ''}. Ask the user where they are; run login again when they say they are in.`)
  process.exitCode = 2
}

/**
 * F-13: the sign-in window goes away and the walk continues hidden, same profile and page. A
 * --show session stays visible. If headless then shows the wall again, the sign-in did not carry
 * over: fall back to a headed window at the side.
 * @param {string} run @param {string} url
 */
async function afterSignIn(run, url) {
  const s = readSession(run)
  saveSession(run, { ...s, signedIn: true })
  if (s.mode !== 'visible-signin' || s.show) return
  const back = await relaunch(run, { ...s, signedIn: true }, 'headless', url)
  if (!back.login.wall && !back.login.challenge.length) return console.log('Closed the sign-in window. The walk continues hidden (headless), with the same profile.')
  const why = back.login.wall ? ['the hidden window lost the sign-in'] : back.login.challenge
  await relaunch(run, readSession(run), 'fallback', url)
  console.log(fallbackNote(why))
}

/** E status: the run's mode and whether it is signed in. @param {string} run */
export async function status(run) {
  if (!existsSync(sessionFile(run))) {
    console.log(`mode: none (no browser for ${run}; start one: open <url> <run>)\nsigned in: no`)
    process.exitCode = 1
    return
  }
  const s = readSession(run)
  const mode = s.mode ?? 'visible'
  try {
    const l = await withTab(run, (c) => evaluate(c.send, probe('loginState')), { pin: false })
    if (s.site) return console.log(`mode: ${mode}${mode === 'headless' ? ' (hidden: nothing on screen)' : ''}\nwebsite run: no sign-in (a throwaway profile, deleted at close)${l.wall ? ` · a sign-in wall here (${l.signals.join(', ')}): list this page as skipped (F-06)` : ''}\n${quote(l.title, 100)}\n${clean(l.url, 300)}\nprofile: ${s.profile}`)
    const signedIn = !l.wall && /^https?:/i.test(l.url)
    console.log(`mode: ${mode}${mode === 'headless' ? ' (hidden: nothing on screen)' : ''}\nsigned in: ${signedIn ? 'yes' : 'no'}${l.wall ? ` (login wall: ${l.signals.join(', ')})` : ''}\n${quote(l.title, 100)}\n${clean(l.url, 300)}\nprofile: ${s.profile}`)
  } catch {
    console.log(s.site ? `mode: ${mode} (Chrome is closed: run close, then open <url> <run> --site again; a website run keeps nothing)` : `mode: ${mode} (Chrome is closed: run open again; the sign-in is kept in ${s.profile})\nsigned in: no`)
    process.exitCode = 1
  }
}

/** @param {string} run @param {boolean} [forget] @param {boolean} [quietly] say nothing (openSite's stop) */
export async function close(run, forget, quietly = false) {
  let s = null
  try {
    s = readSession(run)
    await shutdown(s)
  } catch {}
  await sleep(800)
  if (existsSync(sessionFile(run))) rmSync(sessionFile(run))
  // W1: a website run's throwaway profile goes at every close (it never holds a saved sign-in)
  if (s?.site) {
    if (s.profile && safeSiteProfile(s.profile)) {
      rmSync(resolve(s.profile), { recursive: true, force: true })
      if (!quietly) console.log(`Closed Chrome and deleted the website run's throwaway profile (${s.profile}).`)
    } else {
      if (!quietly) console.log(`Closed Chrome. Refused to delete ${s.profile}: it is not a throwaway profile folder directly under ${tmpdir()}. Nothing was deleted.`)
      process.exitCode = 1
    }
    return
  }
  // S7: only a folder directly under PROFILES with a plain host name, never a .. path or a sibling like <PROFILES>-x
  if (forget && s?.profile && safeProfile(s.profile)) {
    rmSync(resolve(s.profile), { recursive: true, force: true })
    console.log(`Closed Chrome and deleted the saved sign-in (${s.profile}).`)
  } else if (forget && s?.profile) {
    console.log(`Closed Chrome. Refused to delete ${s.profile}: it is not a deep-taste profile folder directly under ${PROFILES}. Nothing was deleted.`)
    process.exitCode = 1
  } else console.log(`Closed Chrome.${s ? ` The sign-in stays in ${s.profile}; \`close --forget\` deletes the saved sign-in.` : ''}`)
}
