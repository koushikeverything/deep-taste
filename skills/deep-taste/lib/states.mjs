// @ts-check
// Interaction states of the first screen's actions, shot in place.
import { join } from 'node:path'
import { evaluate, screenshot, sleep } from './chrome.mjs'
import { TARGETS } from './page.mjs'

/**
 * The first screen's actions, at rest and hovered: states the digest can only list.
 * @param {import('./chrome.mjs').Send} send
 * @param {string} out folder for hover-<i>-rest.png and hover-<i>-hover.png
 * @returns {Promise<string[]>} one summary line per target
 */
export async function hoverShots(send, out) {
  await evaluate(send, 'scrollTo(0, 0)')
  await sleep(300)
  const targets = await evaluate(send, TARGETS)
  const lines = []
  for (const [i, t] of targets.entries()) {
    const pad = 24
    const clip = { x: Math.max(0, t.x - pad), y: Math.max(0, t.y - pad), width: t.w + pad * 2, height: t.h + pad * 2 }
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
    await sleep(500)
    const before = join(out, `hover-${i + 1}-rest.png`)
    await screenshot(send, before, clip, 2)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: t.x + t.w / 2, y: t.y + t.h / 2 })
    await sleep(700)
    const after = join(out, `hover-${i + 1}-hover.png`)
    await screenshot(send, after, clip, 2)
    lines.push(`${before}\n${after}  "${t.label}" · ${t.transition}`)
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
  return lines
}
