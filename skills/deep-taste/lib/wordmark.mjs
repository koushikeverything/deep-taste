// @ts-check
// 1.4.5 (A-09): an open font near a drawn wordmark. A header whose name is drawn (an SVG, a picture) got "a neutral mark of
// this size" and nothing on its letters, so rebuilt headers looked like no one's. The logo's slot is photographed large in
// the tab (DevTools), page/wordmark.js measures its letters, and the families of facetable.json built most like them are
// named, for the user's own name or a neutral one to be set in. The logo's drawing, its picture and its name are never kept:
// what leaves this file is numbers, a hex colour and family names of our own table.
import { faceTable, shapeAt } from './fonts.mjs'
import { load } from './page.mjs'

const WORDMARK = load('wordmark')
/** @typedef {{ letters: number, caps: boolean, x: number, stem: number, thin: number, feet: number | null, pitch: number, cap: number, foot: number, ink: string | null }} Letters */
/** @typedef {{ names: string[], weight: number, serif: boolean, contrast: 'high' | 'some' | 'low', caps: boolean, size: number, tracking: number, ink: string | null }} Mark */

/** What page/wordmark.js reads of a word over what page/faces.js read of the face's o and alphabet: the median over 33 families, three words each (2026-12-24) */
const BY = /** @type {Record<string, { stem: number, thin: number, pitch: number }>} */ ({ 'caps-serif': { stem: 0.95, thin: 0.92, pitch: 0.99 }, 'caps-sans': { stem: 1, thin: 0.99, pitch: 0.96 }, 'small-serif': { stem: 0.93, thin: 0.83, pitch: 1.04 }, 'small-sans': { stem: 1.03, thin: 0.89, pitch: 1.07 } })
const fin = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v)

/**
 * The three families nearest to the measured letters, with the weight and the size (px) at which the first one draws them. Pure.
 * @param {Letters | null} m @param {number} height the slot's, in px @param {Record<string, any>} [table] @returns {Mark | null}
 */
export function nearest(m, height, table = faceTable()) {
  if (!m || ![m.letters, m.x, m.stem, m.thin, m.pitch, m.cap].every(fin) || m.letters < 4 || m.stem < 15 || m.stem > 420 || m.cap <= 0 || m.cap > 1) return null
  // no letter with a thin stroke to read: the contrast is unknown, and the face named says it
  const contrast = m.thin > 0 ? Math.min(1, m.thin / m.stem) : null
  // feet say serif; without an upright letter to read them on, only a sharp contrast does
  const serif = fin(m.feet) ? /** @type {number} */ (m.feet) > 130 : contrast !== null && contrast < 0.4
  const by = BY[`${m.caps ? 'caps' : 'small'}-${serif ? 'serif' : 'sans'}`]
  const rows = []
  for (const [name, at] of Object.entries(table)) {
    if (at[400].mono || at[400].serif > 130 !== serif) continue
    const has = (at.wght ?? [400]).filter((/** @type {number} */ w) => w >= 300 && w <= 900)
    let best = null
    for (const w of has.length ? has : [400]) {
      const f = shapeAt(at, w), k = 1000 / f.cap
      const stem = f.stem * k * by.stem, thin = f.thin * k * by.thin
      // how wide the letters run tells capitals apart; of a few small letters it says little
      const run = Math.abs((m.caps ? f.upper : f.lower) * k * by.pitch - m.pitch) / m.pitch
      const far = Math.abs(stem - m.stem) / m.stem + (contrast === null ? 0 : Math.abs(Math.min(1, thin / stem) - contrast) * 1.5) + (m.caps ? 0 : (Math.abs(f.x * k * 1.02 - m.x) / m.x) * 3) + Math.min(0.3, run) * (m.caps ? 1.5 : 0.15)
      if (!best || far < best.far) best = { far, name, weight: w, f }
    }
    if (best) rows.push(best)
  }
  rows.sort((a, b) => a.far - b.far)
  if (!rows.length) return null
  const { f, weight } = rows[0], size = (m.cap * height) / (f.cap / 1000)
  const seen = contrast ?? Math.min(1, f.thin / f.stem)
  const track = Math.round(((m.pitch * f.cap) / 1000 - (m.caps ? f.upper : f.lower) * by.pitch) / 10) / 100
  return { names: rows.slice(0, 3).map((r) => r.name), weight, serif, contrast: seen < 0.4 ? 'high' : seen < 0.66 ? 'some' : 'low', caps: !!m.caps, size: Math.round(size * 10) / 10, tracking: Math.abs(track) >= 0.08 ? Math.max(-0.1, Math.min(0.6, track)) : 0, ink: /^#[0-9a-f]{6}$/.test(String(m.ink)) ? m.ink : null }
}

/**
 * The logo slot [x, y, w, h] (page px, the page at its top) read as letters. Nothing is written to disk.
 * @param {import('./chrome.mjs').Send} send @param {number[]} box @returns {Promise<Mark | null>}
 */
export async function wordmark(send, box) {
  const [x, y, w, h] = box
  if (!box.every(fin) || w < 40 || h < 8 || w > 1440 || h > 160 || w / h < 1.5) return null
  const pad = 3, scale = Math.min(12, 2400 / (w + 2 * pad), 240 / (h + 2 * pad))
  const clip = { x: Math.max(0, x - pad), y: Math.max(0, y - pad), width: w + 2 * pad, height: h + 2 * pad, scale }
  const shot = await send('Page.captureScreenshot', { format: 'png', clip })
  // the shot can hold what the page itself may not read (a frame, a picture from elsewhere): it is measured in a world of its
  // own, where the page's scripts can neither see it nor have changed the functions that open it
  const { frameTree } = await send('Page.getFrameTree')
  const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'deep-taste' })
  const r = await send('Runtime.evaluate', { expression: `(${WORDMARK})(${JSON.stringify(shot.data)})`, contextId: executionContextId, returnByValue: true, awaitPromise: true })
  return r.exceptionDetails ? null : nearest(r.result.value, clip.height)
}
