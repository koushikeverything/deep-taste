// @ts-check
// loop 5: one turn of the wheel. Headless Chrome stops answering the wheel once a key was sent (seen with Escape): after one wait of a
// second it is given up for this connection, and what scrolls there is scrolled by the same amount.
import { timeout } from './chrome.mjs'

/** @type {WeakSet<import('./chrome.mjs').Send>} */
const deaf = new WeakSet()
/** @param {import('./chrome.mjs').Send} send @param {number} x @param {number} y @param {number} d */
export async function wheelBy(send, x, y, d) {
  if (!deaf.has(send)) {
    if (await timeout(send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: d }).then(() => true, () => false), 1000)) return
    deaf.add(send)
  }
  const { frameTree } = await send('Page.getFrameTree')
  const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'deep-taste' })
  await send('Runtime.evaluate', { contextId: executionContextId, expression: `(() => { let e = document.elementFromPoint(${x}, ${y}); while (e && e !== document.documentElement && !(/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight)) e = e.parentElement; (e && e !== document.documentElement ? e : window).scrollBy(0, ${d}) })()` })
}
