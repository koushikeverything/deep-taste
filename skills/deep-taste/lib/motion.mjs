// @ts-check
// loop 5 U2, U4 (R-01, R-09): visits a page with the recorder (page/motion.js) in place: the load, a wheel down with rests, a rest, a
// little way back up, the pointer moved without a press. A second, shorter visit under reduced motion. Read-only.
import { load } from './page.mjs'
import { wheelBy } from './wheel.mjs'
import { sleep } from './chrome.mjs'
import { readMotion } from './motion-read.mjs'

/** @typedef {import('./chrome.mjs').Send} Send */
const SOURCE = load('motion')
/** The recorder's own world: the page's scripts have no way into it. */
export const WORLD = 'deep-taste-motion'
/** The longest a visit scrolls, ms. @type {number} */
export const SCROLL_MS = 17000

/** Calls the recorder in its world. @param {Send} send @returns {Promise<(expr: string) => Promise<any>>} */
async function inWorld(send) {
  const { frameTree } = await send('Page.getFrameTree')
  const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: WORLD })
  return async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, contextId: executionContextId, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error('The page went away while its motion was recorded. Run motion once more; if it says so again, record another page and say in coverage.md which one was left out.')
    return r.result.value
  }
}

/**
 * One visit. opts.reload loads the page again (the caller guards it, waits for its load and checks for a challenge); opts.ready puts a
 * cookie banner or a box over the page away. short: load and scroll only, for the visit under reduced motion.
 * edges (1.5.1): a little way down and back only, to see what the bars at the screen's edges do: the visit as a phone.
 * open: presses what may be pressed (the caller's guard decides), telling each press to the function it is given.
 * @param {Send} send @param {{ reload: () => Promise<void>, ready?: () => Promise<unknown>, open?: (tell: (what: string) => Promise<unknown>) => Promise<unknown>, short?: boolean, edges?: boolean }} opts
 */
export async function record(send, { reload, ready, open, short = false, edges = false }) {
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: SOURCE, worldName: WORLD })
  try {
    await reload()
    const call = await inWorld(send)
    if (!(await call('!!globalThis.__motion'))) throw new Error('The recorder did not start on this page. Run motion once more; if it says so again, record another page and say in coverage.md which one was left out.')
    // what loads: until nothing new has moved for a while
    const began = Date.now(), least = short ? 1200 : 3000
    for (let was = -1, still = 0; Date.now() - began < (short ? 3000 : 7000);) {
      await sleep(250)
      const n = await call('__motion.busy()')
      still = n === was ? still + 1 : 0
      was = n
      if (Date.now() - began >= least && still >= 3) break
    }
    await call("__motion.phase('ready')")
    await ready?.()
    await sleep(300)
    const at = await call('__motion.ground()')
    const wheel = (/** @type {number} */ d) => wheelBy(send, at.x, at.y, d)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y })
    const header = { top: await call('__motion.header()'), down: null, up: null }, bars = { top: await call('__motion.bars()'), down: null, up: null }
    /** @type {{ ms: number, frames: number } | null} */
    let smooth = null
    const room = at.height > at.view * 1.15
    let stopped = false
    if (room) {
      // one turn of the wheel: does the page jump, or glide after it?
      if (!short) await call('__motion.stay()')
      const mark = await call("__motion.phase('scroll')")
      await wheel(Math.min(300, Math.max(1, await call('__motion.left()'))))
      await sleep(short ? 500 : 1400)
      smooth = await call(`__motion.glide(${mark})`)
      const start = Date.now(), limit = short ? 7000 : SCROLL_MS
      // steps small enough that a reveal is seen to begin; a rest now and then, so what runs by time parts from what follows the wheel
      const stride = short ? 300 : Math.round(Math.min(160, Math.max(100, (at.height * 125) / SCROLL_MS))) // a long page is walked faster, up to where a reveal is still seen to begin
      let far = 0, run = /** @type {number | null} */ (null)
      for (let i = 1, last = -1, stuck = 0; ; i++) {
        if (Date.now() - start > limit) { stopped = true; break }
        // 1.5.1: never on past the foot: some pages open another there. One that glides is let come to rest before its last stretch
        // asked for only where the foot may be near
        far -= stride
        let left = far > stride * 9 ? far : await call('__motion.left()')
        const glides = !!smooth && smooth.frames > 5
        if (glides && run === null && left < stride * 7) { await sleep(700); run = left = await call('__motion.left()') } // from here on the rest is counted, not asked for
        else if (run !== null) { if (run <= 2) { await sleep(700); run = await call('__motion.left()') } left = /** @type {number} */ (run) }
        // the page may trail the wheel: near the foot, wait until it stands
        if (!glides) for (let k = 0, was = -1; left < stride * 3 && left !== was && k < 12; k++) { was = left; await sleep(70); left = await call('__motion.left()') }
        if (left > 2) { const d = Math.min(stride, left); await wheel(d); if (run !== null) run -= d }
        await sleep(short ? 50 : 60)
        if (!short && i % 2 === 0) await call('__motion.stay()')
        if (i % 8) continue
        await sleep(short ? 60 : 420)
        const y = await call('__motion.top()')
        if (!bars.down && (y > 500 || left <= 2)) { header.down = await call('__motion.header()'); bars.down = await call('__motion.bars()'); if (edges) break }
        far = left = await call('__motion.left()') // it may have grown
        stuck = y === last ? stuck + 1 : 0
        last = y
        // the foot: does the page grow a little later, as a list that loads more does?
        if (left <= 2 && y > 0) {
          for (let k = 0; k < (short ? 3 : 9) && left <= 2; k++) { await sleep(200); left = await call('__motion.left()') }
          if (left <= 2) break
          far = left; stuck = 0; run = null
        }
        if (stuck >= 2) break
      }
    }
    if (!short && room) await call('__motion.stay()')
    /** @type {any[]} */
    const pins = short ? [] : await call('__motion.pins()')
    /** @type {any[]} what changed at once under the pointer */
    const now = [], pointed = /** @type {string[]} */ ([]), covered = /** @type {string[]} */ ([]), inside = /** @type {Record<string, number[]>} */ ({})
    if (edges && room) {
      for (let i = 0; i < 5; i++) { await wheel(-100); await sleep(70) }
      await sleep(500)
      header.up = await call('__motion.header()'); bars.up = await call('__motion.bars()')
    }
    if (!short) {
      await call("__motion.phase('rest')")
      await sleep(2600)
      if (room) {
        await call("__motion.phase('back')")
        for (let i = 0; i < 9; i++) { await wheel(-100); await sleep(70) }
        await sleep(500)
        header.up = await call('__motion.header()'); bars.up = await call('__motion.bars()')
      }
      await call("__motion.phase('pointer')")
      for (let i = 0; i <= 24; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 300 + i * 34, y: 450 + Math.round(160 * Math.sin(i / 4)) }); await sleep(30) }
      await sleep(500)
      // U5: the pointer rests on one thing of each kind; then, where the caller allows it, a part is opened and closed
      for (let i = 0; i < 5; i++) {
        await call("__motion.phase('between')")
        const t = await call(`__motion.target(${i})`)
        if (!t) break
        // the pointer waits beside the thing, wherever that is: from there its coming is seen
        const off = await call(`__motion.away(${i})`), leave = () => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: off.x, y: off.y })
        await leave()
        await sleep(300)
        const on = /^(button|link|card|nav item)$/.test(t.name) ? t.name : 'button'
        await call(`__motion.peek(${i})`)
        await sleep(400)
        await call('__motion.settle()')
        await call(`__motion.phase('hover ${on}')`)
        const spot = (await call(`__motion.where(${i})`)) ?? t
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot.x, y: spot.y })
        await sleep(900) // a script's hover is seen only as long as it is watched
        if (!(await call(`__motion.holds(${i})`))) { covered.push(on); continue }
        inside[on] = await call(`__motion.turned(${i})`)
        pointed.push(on)
        const moving = await call('__motion.moving()')
        await call(`__motion.phase('leave ${on}')`)
        await leave()
        await sleep(400)
        now.push(...(await call('__motion.back()')).map((/** @type {any} */ x) => ({ ...x, on })))
        // 1.5.1: something a script turns may spin on after the pointer has gone
        if (moving) for (let k = 0; k < 18 && (await call('__motion.moving()')); k++) await sleep(250)
      }
      await call("__motion.phase('between')")
      await open?.(async (what) => call(`__motion.phase('${/^(open|close) (tab|part)$/.test(what) ? what : 'between'}')`))
    }
    const raw = await call('(() => { __motion.stop(); return __motion.take() })()')
    return { raw, header, bars, smooth, pins, stopped, windowed: at.windowed, now, pointed, covered, inside }
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {})
  }
}

/**
 * The motion of the page: a full visit, and one under reduced motion.
 * @param {Send} send @param {{ reload: () => Promise<void>, ready?: () => Promise<unknown>, open?: (tell: (what: string) => Promise<unknown>) => Promise<unknown>, sections?: [number, number][], phone?: (on: boolean) => Promise<unknown> }} opts sections: [top, height] at 1440; phone: makes the tab a phone and a desktop again
 */
export async function motionOf(send, opts) {
  const full = await record(send, opts)
  let calm = null
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  try { calm = await record(send, { ...opts, short: true }) } catch (e) {
    if (/** @type {any} */ (e)?.challenge || /** @type {any} */ (e)?.wall || /** @type {any} */ (e)?.stop) throw e
  } finally { await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: '' }] }).catch(() => {}) }
  // 1.5.1: and as a phone, where a header often behaves otherwise
  let phone = null
  if (opts.phone) {
    try { await opts.phone(true); phone = await record(send, { reload: opts.reload, ready: opts.ready, short: true, edges: true }) } catch (e) {
      // sent elsewhere as a phone: that visit is left out, and the rest is kept
      if (/** @type {any} */ (e)?.challenge || /** @type {any} */ (e)?.wall) throw e
    } finally { await opts.phone(false).catch(() => {}) }
  }
  return readMotion(full, { sections: opts.sections ?? [], calm, phone })
}
