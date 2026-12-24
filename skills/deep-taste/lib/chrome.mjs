// @ts-check
// A headless Chrome over the DevTools protocol, on a pipe (no port), with a throwaway profile.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { quote } from './digest-format.mjs'

/** @typedef {(method: string, params?: object) => Promise<any>} Send */
/** @typedef {(method: string) => Promise<void>} Events */

// Any Chromium works: CHROME_PATH, then the usual installs on macOS, Linux and Windows, then
// the copies Playwright and Puppeteer download.
/** @returns {string | null} */
export function findChrome() {
  const home = homedir()
  const win = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const cached = (dir, match, tail) => {
    try {
      return readdirSync(dir).filter((d) => match.test(d)).sort().reverse().map((d) => join(dir, d, ...tail))
    } catch {
      return []
    }
  }
  const candidates = [
    process.env.CHROME_PATH,
    ...['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser', 'Google Chrome Canary'].flatMap((n) => [`/Applications/${n}.app/Contents/MacOS/${n}`, `${home}/Applications/${n}.app/Contents/MacOS/${n}`]),
    ...['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].flatMap((n) => [`/usr/bin/${n}`, `/snap/bin/${n}`, `/usr/local/bin/${n}`]),
    ...win.flatMap((d) => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe'), join(d, 'BraveSoftware/Brave-Browser/Application/brave.exe')]),
    ...cached(join(home, 'Library/Caches/ms-playwright'), /^chromium-\d/, ['chrome-mac/Chromium.app/Contents/MacOS/Chromium']),
    ...cached(join(home, 'Library/Caches/ms-playwright'), /^chromium-\d/, ['chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium']),
    ...cached(join(home, '.cache/ms-playwright'), /^chromium-\d/, ['chrome-linux/chrome']),
    ...cached(join(process.env.LOCALAPPDATA ?? home, 'ms-playwright'), /^chromium-\d/, ['chrome-win/chrome.exe']),
  ]
  return candidates.find((p) => p && existsSync(p)) ?? null
}

/**
 * Starts Chrome, opens one page, runs fn, and always closes Chrome and deletes its profile.
 * @template T
 * @param {(send: Send, events: Events, errors: string[]) => Promise<T>} fn
 * @returns {Promise<T>}
 */
/** T7: throwaway profiles and their browsers still alive, removed on exit or Ctrl-C if the work is cut short. @type {Map<string, import('node:child_process').ChildProcess>} */
const live = new Map()
let hooked = false
const sweep = () => {
  for (const [profile, browser] of live) {
    try {
      browser.kill('SIGKILL')
    } catch {}
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {}
  }
  live.clear()
}
const hook = () => {
  if (hooked) return
  hooked = true
  process.once('exit', sweep)
  for (const sig of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP']))
    process.once(sig, () => {
      sweep()
      process.exit(128 + { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 }[sig]) // P3 (j): 129, 130, 143, as a shell reports them
    })
}

export async function withPage(fn) {
  const chrome = findChrome()
  if (!chrome) throw new Error(process.env.CHROME_PATH ? `CHROME_PATH=${process.env.CHROME_PATH} does not exist, and no other Chrome, Chromium, Edge or Brave was found.` : 'No Chrome, Chromium, Edge or Brave found. Install one, or set CHROME_PATH to its binary. Without a browser, follow "Without Chrome" in SKILL.md.')
  const profile = mkdtempSync(join(tmpdir(), 'taste-'))
  hook()
  const browser = spawn(chrome, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  live.set(profile, browser)
  const exited = new Promise((r) => (browser.exitCode !== null || browser.signalCode !== null ? r(undefined) : browser.once('exit', () => r(undefined))))
  const input = /** @type {import('node:stream').Writable} */ (browser.stdio[3])
  const output = /** @type {import('node:stream').Readable} */ (browser.stdio[4])
  const pending = new Map()
  const waiters = new Map()
  /** @type {string[]} */
  const errors = []
  let id = 0
  let buf = []
  output.on('data', (chunk) => {
    let from = 0
    for (let at = chunk.indexOf(0); at >= 0; at = chunk.indexOf(0, from)) {
      buf.push(chunk.subarray(from, at))
      const msg = JSON.parse(Buffer.concat(buf).toString('utf8'))
      buf = []
      from = at + 1
      if (msg.method === 'Runtime.exceptionThrown') errors.push(String(msg.params?.exceptionDetails?.exception?.description ?? msg.params?.exceptionDetails?.text).split('\n')[0])
      if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params?.type)) errors.push((msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
      if (msg.method) {
        const w = waiters.get(msg.method)
        if (w) {
          waiters.delete(msg.method)
          w.forEach((f) => f())
        }
      }
      const p = msg.id === undefined ? undefined : pending.get(msg.id)
      if (!p) continue
      pending.delete(msg.id)
      if (msg.error) p.fail(new Error(msg.error.message))
      else p.ok(msg.result ?? {})
    }
    buf.push(chunk.subarray(from))
  })
  // If the browser dies or never speaks DevTools over the pipe, fail every call instead of hanging
  let dead = null
  const die = (why) => {
    dead ??= new Error(`Chrome at ${chrome} ${why}. Point CHROME_PATH at a Chromium-based browser (Chrome, Chromium, Edge, Brave).`)
    for (const p of pending.values()) p.fail(dead)
    pending.clear()
  }
  browser.on('exit', (code) => die(`exited (code ${code}) before the work was done`))
  browser.on('error', (e) => die(`could not start: ${e.message}`))
  input.on('error', () => die('closed its DevTools pipe'))
  let session
  const raw = (method, params = {}, sessionId = undefined) =>
    new Promise((ok, fail) => {
      if (dead) return fail(dead)
      pending.set(++id, { ok, fail })
      input.write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
  /** @type {Send} */
  const send = (method, params = {}) => raw(method, params, session)
  /** @type {Events} */
  const events = (method) => new Promise((ok) => waiters.set(method, [...(waiters.get(method) ?? []), ok]))
  try {
    const first = setTimeout(() => die('did not answer DevTools over a pipe within 30 s'), 30000)
    const { targetId } = await raw('Target.createTarget', { url: 'about:blank' }).finally(() => clearTimeout(first))
    session = (await raw('Target.attachToTarget', { targetId, flatten: true })).sessionId
    browserUA = (await raw('Browser.getVersion')).userAgent ?? ''
    await send('Page.enable')
    await send('Runtime.enable')
    return await fn(send, events, errors)
  } finally {
    // T7: wait for the browser to exit (it writes to its profile until then), SIGKILL after 5 s
    browser.kill()
    if ((await timeout(exited.then(() => true), 5000)) !== true) {
      browser.kill('SIGKILL')
      await timeout(exited, 2000)
    }
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    } catch {}
    live.delete(profile)
  }
}

/** @param {number} ms */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/**
 * p, or undefined after ms. The timer is cleared once p settles, so a CLI command can exit at once
 * instead of waiting out the rest of it (explore.mjs `go` used to linger 30 s).
 * @template T @param {Promise<T>} p @param {number} ms @returns {Promise<T | undefined>}
 */
export const timeout = (p, ms) => {
  let t
  return Promise.race([p, new Promise((r) => (t = setTimeout(() => r(undefined), ms)))]).finally(() => clearTimeout(t))
}

/** Navigates and waits for load, at most 30 s. @param {Send} send @param {Events} events @param {string} url */
export async function go(send, events, url) {
  const loaded = events('Page.loadEventFired')
  await send('Page.navigate', { url })
  await timeout(loaded, 30_000)
}

/** Evaluates an expression in the page and returns its value by value. @param {Send} send @param {string} expression */
export async function evaluate(send, expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(`The page's script failed: ${quote(String(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0], 160)}`) // a page's own words may stand in it
  return r.result.value
}

/** @param {Send} send @param {string} file @param {{x: number, y: number, width: number, height: number}} [clip] @param {number} [scale] */
export async function screenshot(send, file, clip, scale = 1) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!clip, ...(clip ? { clip: { ...clip, scale } } : {}) })
  writeFileSync(file, Buffer.from(r.data, 'base64'))
}

/** The browser's own user agent, read once per withPage; the desktop viewport puts it back (S10). */
let browserUA = ''

/**
 * S10: the phone viewport sends a phone user agent (pages pick their phone layout by it); the
 * desktop viewport restores the browser's own, never a made-up desktop string.
 * @param {Send} send @param {number} width @param {number} height @param {boolean} [mobile] @param {number} [dpr]
 */
export const viewport = (send, width, height, mobile = false, dpr = 1) =>
  Promise.all([
    send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile }),
    send('Emulation.setTouchEmulationEnabled', { enabled: mobile }),
    ...(mobile || browserUA
      ? [send('Emulation.setUserAgentOverride', { userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : browserUA })]
      : []),
  ])

/**
 * F1: the font Chrome actually drew each type row with. page/digest.js marks each kept row's sample
 * element data-taste-type="<i>"; for each, CSS.getPlatformFontsForNode lists the platform fonts used
 * for its text, and the one with the most glyphs is the row's `rendered` family (`webFont`: it came
 * from an @font-face, not the system). The marks are removed afterwards. Rows keep their order.
 * Verified against Chrome's DevTools protocol on 2026-12-14: fonts[{ familyName, postScriptName,
 * isCustomFont, glyphCount }].
 * @param {Send} send @param {{ value: string, rendered?: string, webFont?: boolean }[]} rows
 */
export async function markRendered(send, rows) {
  if (!rows?.length) return rows
  try {
    await send('DOM.enable')
    await send('CSS.enable')
    const { root } = await send('DOM.getDocument', { depth: 0 })
    for (let i = 0; i < rows.length; i++) {
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-taste-type="${i}"]` }).catch(() => ({ nodeId: 0 }))
      if (!nodeId) continue
      const { fonts = [] } = await send('CSS.getPlatformFontsForNode', { nodeId }).catch(() => ({ fonts: [] }))
      const best = [...fonts].sort((a, b) => (b.glyphCount ?? 0) - (a.glyphCount ?? 0))[0]
      if (best?.familyName) {
        rows[i].rendered = String(best.familyName).replace(/[\u0000-\u001f]/g, ' ').slice(0, 80)
        rows[i].webFont = !!best.isCustomFont
      }
    }
  } finally {
    await send('Runtime.evaluate', { expression: `document.querySelectorAll('[data-taste-type]').forEach((e) => e.removeAttribute('data-taste-type'))` }).catch(() => {})
  }
  return rows
}

