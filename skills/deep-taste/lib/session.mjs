// @ts-check
// The browser session of a run: a real Chrome with its own saved profile, reached over the DevTools
// protocol on 127.0.0.1. open, login and close, plus the plumbing every walk command uses
// (session.json, the browser websocket, attaching to the run's tab, settling after an action).
// The sign-in lives in a Chrome profile under ~/.cache/deep-taste/profiles/<host> (or
// $DEEP_TASTE_PROFILES/<host>), never in the run folder or the canvas. `close --forget` deletes it.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { evaluate, findChrome, sleep, timeout } from './chrome.mjs'
import { CONSENT, probe } from './page.mjs'

/** @typedef {import('./chrome.mjs').Send} Send */
/**
 * @typedef {{ port: string, wsPath: string, profile: string, host: string, startUrl: string, pid?: number, started?: string, targetId?: string }} Session
 * @typedef {(method: string, params?: object, sessionId?: string) => Promise<any>} Raw
 * @typedef {{ send: Send, raw: Raw, events: (method: string) => Promise<any>, errors: string[], s: Session, run: string }} Tab
 */

// DEEP_TASTE_PROFILES moves the profile root (tests point it at a temp dir, so real sign-ins are never touched)
export const PROFILES = process.env.DEEP_TASTE_PROFILES ? resolve(process.env.DEEP_TASTE_PROFILES) : join(homedir(), '.cache', 'deep-taste', 'profiles')

/** @param {string} run */
export const sessionFile = (run) => join(run, 'session.json')
/** @param {string} run @returns {Session} */
export function readSession(run) {
  if (!existsSync(sessionFile(run))) throw new Error(`No browser session in ${run}. Start one: node explore.mjs open <url> ${run}`)
  return JSON.parse(readFileSync(sessionFile(run), 'utf8'))
}
/** @param {string} run @param {Session} s */
export const saveSession = (run, s) => writeFileSync(sessionFile(run), JSON.stringify(s, null, 2))

/** @param {Session} s */
export async function browserWs(s) {
  if (typeof WebSocket === 'undefined') throw new Error('explore.mjs needs Node 22+ (it uses the built-in WebSocket).')
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}${s.wsPath}`)
  await new Promise((ok, fail) => {
    ws.onopen = ok
    ws.onerror = () => fail(new Error('The Chrome window for this run is closed. Run `open` again: the sign-in is kept in its profile.'))
  })
  const pending = new Map()
  const waiters = new Map()
  /** @type {string[]} */
  const errors = []
  let id = 0
  ws.onmessage = (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'))
    if (msg.method === 'Runtime.exceptionThrown') errors.push(String(msg.params?.exceptionDetails?.exception?.description ?? msg.params?.exceptionDetails?.text).split('\n')[0])
    if (msg.method) {
      const w = waiters.get(msg.method)
      if (w) {
        waiters.delete(msg.method)
        w.forEach((f) => f(msg.params))
      }
    }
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
  const raw = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      pending.set(++id, { ok, fail })
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  /** @param {string} method */
  const events = (method) => new Promise((ok) => waiters.set(method, [...(waiters.get(method) ?? []), ok]))
  return { ws, raw, events, errors }
}

/** @param {Raw} raw */
export const pageTargets = async (raw) =>
  (await raw('Target.getTargets')).targetInfos.filter((t) => t.type === 'page' && !/^(devtools|chrome-extension|chrome):/.test(t.url))

/**
 * Attach to the tab this run follows (the newest one if it is gone), run fn, detach.
 * Everything set through DevTools (viewport, theme, forced :hover) ends when we detach.
 * @template T
 * @param {string} run
 * @param {(c: Tab) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTab(run, fn) {
  const s = readSession(run)
  const b = await browserWs(s)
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
    await send('Page.enable')
    await send('Runtime.enable')
    await send('Page.bringToFront')
    return await fn({ send, raw: b.raw, events: b.events, errors: b.errors, s, run })
  } finally {
    b.ws.close()
  }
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
      n = await evaluate(c.send, 'document.readyState === "complete" ? document.getElementsByTagName("*").length : -1')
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

/** The screen in a few lines, and what to do about a login wall. @param {any} st @param {any} [login] */
export function describe(st, login) {
  const lines = [`${st.title || '(no title)'}\n${st.url}`]
  if (login?.wall) lines.push(`LOGIN WALL (${login.signals.join(', ')}). Ask the user to sign in in the Chrome window themselves, then run: login <run>`)
  if (st.open?.length) lines.push(`Open on top: ${st.open.join(', ')}`)
  if (st.heads?.length) lines.push(`Headings: ${st.heads.join(' · ')}`)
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

/** @param {string} url @param {string} run @param {boolean} [fresh] */
export async function open(url, run, fresh) {
  mkdirSync(run, { recursive: true })
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url
  const host = new URL(url).hostname.replace(/^www\./, '')
  if (existsSync(sessionFile(run))) {
    try {
      return await withTab(run, async (c) => {
        await navigate(c, url)
        const { st, login } = await pageState(c)
        console.log('Reusing the open Chrome window.\n' + describe(st, login))
      })
    } catch {}
  }
  const chrome = findChrome()
  if (!chrome) throw new Error('No Chrome, Chromium, Edge or Brave found. Install one, or set CHROME_PATH to its binary.')
  const profile = join(PROFILES, host)
  if (fresh) rmSync(profile, { recursive: true, force: true })
  mkdirSync(profile, { recursive: true, mode: 0o700 })
  const portFile = join(profile, 'DevToolsActivePort')
  rmSync(portFile, { force: true })
  const child = spawn(
    chrome,
    [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', '--window-size=1440,960', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', url],
    { detached: true, stdio: 'ignore' },
  )
  child.unref()
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(200)
  if (!existsSync(portFile)) throw new Error('Chrome started but never opened its DevTools port. Is another Chrome using this profile? Try --fresh.')
  const [port, wsPath] = readFileSync(portFile, 'utf8').trim().split('\n')
  saveSession(run, { port, wsPath, profile, host, startUrl: url, pid: child.pid, started: new Date().toISOString() })
  await sleep(1500)
  await withTab(run, async (c) => {
    await settle(c, 15_000)
    // a consent banner covers every screen: decline it (the more private choice), else accept, else hide it
    const consent = await evaluate(c.send, CONSENT).catch(() => '')
    const { st, login } = await pageState(c)
    console.log(`Chrome is open at ${url} (profile: ${profile}).\n` + describe(st, login) + (consent ? `\nConsent banner: "${consent}".` : ''))
    if (!login.wall) console.log('No login wall seen. If the app needs one anyway, ask the user to sign in in the window, then run: login <run>')
  })
}

/** @param {string} run @param {number} limitSec */
export async function login(run, limitSec) {
  const t0 = Date.now()
  let clear = 0
  let last = null
  console.log(`Waiting up to ${limitSec}s for the user to finish signing in in the Chrome window…`)
  while ((Date.now() - t0) / 1000 < limitSec) {
    try {
      last = await withTab(run, (c) => evaluate(c.send, probe('loginState')))
      // a blank or browser page is not "signed in": only a real page of the product, past its wall
      const real = /^https?:/i.test(last.url)
      clear = last.wall || !real ? 0 : clear + 1
      if (clear >= 3) {
        console.log(`Signed in: ${last.title}\n${last.url}`)
        return
      }
    } catch {}
    await sleep(2000)
  }
  console.log(`Still behind the login wall after ${limitSec}s${last ? ` (${last.signals.join(', ')} at ${last.url})` : ''}. Ask the user where they are; run login again when they say they are in.`)
  process.exitCode = 2
}

/** @param {string} run @param {boolean} [forget] */
export async function close(run, forget) {
  let s = null
  try {
    s = readSession(run)
    const b = await browserWs(s)
    await b.raw('Browser.close').catch(() => {})
    b.ws.close()
  } catch {}
  await sleep(800)
  if (existsSync(sessionFile(run))) rmSync(sessionFile(run))
  if (forget && s?.profile?.startsWith(PROFILES)) {
    rmSync(s.profile, { recursive: true, force: true })
    console.log(`Closed Chrome and deleted the saved sign-in (${s.profile}).`)
  } else console.log(`Closed Chrome.${s ? ` The sign-in stays in ${s.profile}; \`close --forget\` deletes it.` : ''}`)
}
