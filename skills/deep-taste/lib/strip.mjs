// @ts-check
// loop 5 U6, U7 (R-10, R-11): filmstrips of a page in motion, and how a drawn scene moves, in words. On a visit of their own: a shot
// slows the page down, so nothing is timed here. Pictures are opened in a world of their own, where the page's scripts cannot see them.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sleep, timeout } from './chrome.mjs'
import { wheelBy } from './wheel.mjs'
import { load } from './page.mjs'

/** @typedef {import('./chrome.mjs').Send} Send */
const STRIP = load('strip')

/** An expression in a world of the skill's own: the page cannot patch what it uses, nor keep it waiting. @param {Send} send @param {string} expression @param {number} [ms] */
async function own(send, expression, ms = 5000) {
  const { frameTree } = await send('Page.getFrameTree')
  const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'deep-taste' })
  const r = await timeout(send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true, awaitPromise: true }), ms)
  return !r || r.exceptionDetails ? null : r.result.value
}
/** @param {Send} send @param {string[]} pictures @param {string[]} labels @param {boolean} draw */
const inOwnWorld = (send, pictures, labels, draw) => own(send, `(${STRIP})(${JSON.stringify(pictures)}, ${JSON.stringify(labels)}, ${draw})`, 20_000)
/** @param {Send} send @param {number[]} box @param {number} scale @returns {Promise<string>} */
const shot = async (send, [x, y, width, height], scale) => (await timeout(send('Page.captureScreenshot', { format: 'jpeg', quality: 60, clip: { x, y, width, height, scale } }).catch(() => null), 2500))?.data ?? ''

/** how far down the page is: the page itself, or the window of its own it scrolls in */
const TOP = `(() => { const d = document.documentElement; if (d.scrollHeight >= innerHeight * 1.15) return scrollY; let best = null; for (const e of document.querySelectorAll('body, body *')) { const r = e.getBoundingClientRect(); if (r.width >= innerWidth * 0.5 && r.height >= innerHeight * 0.5 && e.scrollHeight >= e.clientHeight * 1.3 && /auto|scroll/.test(getComputedStyle(e).overflowY) && (!best || e.scrollHeight > best.scrollHeight)) best = e } return best ? best.scrollTop : 0 })()`
/** n shots over about ms, each with the time it was taken @param {Send} send @param {number} n @param {number} ms @param {number} from */
async function burst(send, n, ms, from) {
  const pictures = [], labels = []
  for (let i = 0; i < n; i++) {
    const due = from + (i * ms) / (n - 1) - Date.now()
    if (due > 0) await sleep(due)
    const at = Math.round(Date.now() - from), top = Number(await own(send, 'scrollY')) || 0
    const p = await shot(send, [0, top, 1440, 900], 1 / 3)
    if (p) { labels.push(`${at} ms`); pictures.push(p) }
  }
  return { pictures, labels }
}

/**
 * The strips: the load, and up to four places where something appears on scroll. Returns their files.
 * @param {Send} send @param {{ start: () => Promise<number>, ready?: () => Promise<unknown>, dir: string, stops?: { section: number, y: number }[], until?: number }} o
 * start: sets the page loading again and says when; stops: the scroll at which each reveal begins; until: no further strip is begun after this time
 */
export async function strips(send, { start, ready, dir, stops = [], until = Infinity }) {
  const out = []
  const save = async (/** @type {string} */ name, /** @type {{ pictures: string[], labels: string[] }} */ b) => {
    const png = await inOwnWorld(send, b.pictures, b.labels, true)
    if (!png) return
    writeFileSync(join(dir, name), Buffer.from(png, 'base64'))
    out.push(name)
  }
  await save('load.png', await burst(send, 12, 2600, await start()))
  await ready?.()
  const scenes = await drawnScenes(send)
  const wheel = (/** @type {number} */ d) => wheelBy(send, 3, 450, d)
  for (const s of stops.slice(0, 4)) {
    if (Date.now() > until) break
    // up to just before it begins, then one more turn of the wheel
    for (let i = 0; i < 40; i++) {
      const far = s.y - 210 - (Number(await own(send, TOP)) || 0)
      if (far < 60) break
      await wheel(Math.min(far, 700))
      await sleep(40)
    }
    await sleep(250)
    const from = Date.now()
    await wheel(420)
    await sleep(90) // the turn itself: a shot taken in it is torn
    await save(`section-${s.section}.png`, await burst(send, 8, 1300, from))
  }
  return { files: out, scenes }
}

const KINDS = ['video', 'canvas', 'animation file']
const SCENES = `(() => [...document.querySelectorAll('canvas, video, lottie-player, dotlottie-player, [data-rive], rive-canvas')].map((e) => { const r = e.getBoundingClientRect(); return { kind: e.tagName === 'VIDEO' ? 'video' : e.tagName === 'CANVAS' ? 'canvas' : 'animation file', box: [r.left, r.top + scrollY, r.width, r.height].map(Math.round), top: r.top } }).filter((s) => s.box[2] * s.box[3] > innerWidth * innerHeight * 0.08 && s.top < innerHeight * 0.9 && s.box[2] > 0).slice(0, 2))()`

/** How each drawn scene of the first screen moves. @param {Send} send */
export async function drawnScenes(send) {
  const out = [], boxes = new Set()
  const found = await own(send, SCENES)
  for (const s of (Array.isArray(found) ? found : []).slice(0, 2)) {
    if (!KINDS.includes(s?.kind) || !Array.isArray(s.box) || s.box.length !== 4 || !s.box.every(Number.isFinite)) continue
    // layers of one scene
    if (boxes.has(String(s.box))) continue
    boxes.add(String(s.box))
    const x = Math.max(0, s.box[0]), y = Math.max(0, s.box[1])
    const box = [x, y, Math.min(1440 - x, s.box[2]), Math.min(900, s.box[3])]
    if (box[2] < 40 || box[3] < 40) continue
    const scale = Math.min(1, 320 / box[2])
    const take = async (/** @type {number} */ n, /** @type {(i: number) => Promise<unknown>} */ between) => { const l = []; for (let i = 0; i < n; i++) { const p = await shot(send, box, scale); if (p) l.push(p); await between(i) } return l }
    const idle = await inOwnWorld(send, await take(9, () => sleep(350)), [], false)
    const led = await inOwnWorld(send, await take(9, async (i) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0] + (box[2] * (1 + (i % 8))) / 9, y: Math.min(880, box[1] + box[3] * (i % 2 ? 0.3 : 0.7)) }); await sleep(350) }), [], false)
    if (!idle) continue
    out.push(sceneOf({ kind: s.kind, area: Math.round(((box[2] * box[3]) / (1440 * 900)) * 100), idle, led }))
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 450 })
  return out
}

/** @param {number[]} v */
const mean = (v) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : 0)
/**
 * In words: how much of it changes, and whether it answers to the pointer. Pure.
 * @param {{ kind: string, area: number, idle: { next: number[], first: number[] }, led: { next: number[] } | null }} s
 */
export function sceneOf({ kind, area, idle, led }) {
  const still = mean(idle.next), under = led ? mean(led.next) : 0
  // back to its first picture after having left it: it goes round
  const far = Math.max(...idle.first), round = idle.first.some((v, i) => i >= 2 && far > 0.02 && v < far * 0.15)
  return { kind, area, changes: Math.round(still * 100), pace: still < 0.004 ? 'still' : still < 0.05 ? 'slow' : still < 0.25 ? 'steady' : 'fast', loops: round, pointer: under > still * 1.8 + 0.01 }
}
