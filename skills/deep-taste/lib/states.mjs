// @ts-check
// Interaction states, shot in place: the first screen's actions at rest, hovered, focused from the
// keyboard and pressed; one safe field at rest, focused and with a typed sample; disabled controls.
// Safety, enforced here: a press never activates what it presses (pressShot), and typing goes only
// into a field page/fields.js judged safe, never a password, card or code field, and never Enter.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate, screenshot, sleep } from './chrome.mjs'
import { FIELDS, TARGETS } from './page.mjs'

/** @typedef {import('./chrome.mjs').Send} Send */

const PAD = 24
/** @param {{x: number, y: number, w: number, h: number}} t */
const clipOf = (t) => ({ x: Math.max(0, t.x - PAD), y: Math.max(0, t.y - PAD), width: t.w + PAD * 2, height: t.h + PAD * 2 })
/** Page box of a stashed element, in document pixels. @param {Send} send @param {string} ref */
const box = (send, ref) => evaluate(send, `(() => { const r = ${ref}.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height } })()`)
const away = (send) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })

/**
 * The first screen's actions, at rest and hovered: states the digest can only list.
 * explore.mjs calls it with no options and gets hover-<i>-rest|hover.png, as always. M site passes
 * { count, states: true }: the shots are named state-<i>-rest|hover.png and hover-* become copies.
 * @param {Send} send
 * @param {string} out folder
 * @param {{ count?: number, states?: boolean }} [opts]
 * @returns {Promise<string[]>} one summary line per target
 */
export async function hoverShots(send, out, { count = 4, states = false } = {}) {
  await evaluate(send, 'scrollTo(0, 0)')
  await sleep(300)
  const targets = await evaluate(send, `(${TARGETS})(${count})`)
  const lines = []
  for (const [i, t] of targets.entries()) {
    const clip = clipOf(t)
    const name = (s) => join(out, states ? `state-${i + 1}-${s}.png` : `hover-${i + 1}-${s}.png`)
    await away(send)
    await sleep(500)
    const before = name('rest')
    await screenshot(send, before, clip, 2)
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: t.x + t.w / 2, y: t.y + t.h / 2 })
    await sleep(700)
    const after = name('hover')
    await screenshot(send, after, clip, 2)
    if (states) for (const s of ['rest', 'hover']) copyFileSync(name(s), join(out, `hover-${i + 1}-${s}.png`))
    lines.push(`${before}\n${after}  "${t.label}" · ${t.transition}`)
  }
  await away(send)
  return lines
}

/**
 * Tabs through the page until the target has focus, so :focus-visible applies as it does for a
 * keyboard user. Falls back to .focus() after `limit` presses (focus traps, tabindex=-1).
 * @param {Send} send @param {string} ref an expression for the element @param {number} [limit]
 * @returns {Promise<'keyboard' | 'forced'>}
 */
export async function focusByKeyboard(send, ref, limit = 80) {
  await evaluate(send, 'document.activeElement?.blur?.()')
  for (let k = 0; k < limit; k++) {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 })
    if (await evaluate(send, `document.activeElement === ${ref}`)) return 'keyboard'
  }
  await evaluate(send, `${ref}.focus()`)
  return 'forced'
}

/**
 * Shoots the target held down, without activating it. A capture-phase click blocker is installed
 * first; the button is released away from the target; if the page navigated anyway, `restore` is
 * called and the result says so.
 * @param {Send} send @param {string} ref @param {{x: number, y: number, w: number, h: number}} t viewport box
 * @param {string} file @param {{x: number, y: number, width: number, height: number}} clip
 * @param {() => Promise<void>} restore
 * @returns {Promise<'held' | 'navigated'>}
 */
export async function pressShot(send, ref, t, file, clip, restore) {
  const href = await evaluate(send, `(() => { window.__tasteBlock = (e) => { e.preventDefault(); e.stopImmediatePropagation() }; addEventListener('click', window.__tasteBlock, true); addEventListener('auxclick', window.__tasteBlock, true); return location.href })()`)
  const x = t.x + t.w / 2, y = t.y + t.h / 2
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await sleep(200)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
  await sleep(400)
  await screenshot(send, file, clip, 2)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2, button: 'left', buttons: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 2, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(200)
  const now = await evaluate(send, `(() => { removeEventListener('click', window.__tasteBlock, true); removeEventListener('auxclick', window.__tasteBlock, true); document.activeElement?.blur?.(); void ${ref}; return location.href })()`).catch(() => null)
  if (now === href) return 'held'
  await restore()
  return 'navigated'
}

/**
 * Focus and press for the targets hoverShots found, then one safe field and the disabled controls.
 * Runs after the digest, so nothing it changes on the page reaches digest.json.
 * @param {Send} send @param {string} out @param {() => Promise<void>} restore reloads the page as it was
 * @returns {Promise<string[]>} summary lines
 */
export async function stateShots(send, out, restore) {
  const lines = []
  const n = await evaluate(send, '(window.__tasteTargets || []).length')
  for (let i = 0; i < n; i++) {
    const ref = `window.__tasteTargets[${i}]`
    if (!(await evaluate(send, `!!${ref}?.isConnected`))) { lines.push(`state ${i + 1}: gone from the page after reload, skipped`); continue }
    await evaluate(send, 'scrollTo(0, 0)')
    await away(send)
    const how = await focusByKeyboard(send, ref)
    await evaluate(send, 'scrollTo(0, 0)')
    await sleep(400)
    const t = await box(send, ref)
    const clip = clipOf(t)
    const focus = join(out, `state-${i + 1}-focus.png`)
    await screenshot(send, focus, clip, 2)
    const press = join(out, `state-${i + 1}-press.png`)
    await evaluate(send, 'document.activeElement?.blur?.()') // the pressed shot shows :active alone, not the focus ring left from above
    await away(send)
    await sleep(300)
    const held = await pressShot(send, ref, t, press, clip, restore)
    lines.push(`${focus}  focus ${how === 'keyboard' ? 'reached by Tab' : 'forced with .focus() (Tab never reached it; :focus-visible may not show)'}\n${press}  ${held === 'held' ? 'held down, released off it, click blocked' : 'the page navigated anyway; reloaded'}`)
    if (held === 'navigated') break
  }
  const found = await evaluate(send, FIELDS)
  if (found.field) {
    await evaluate(send, `window.__tasteField.scrollIntoView({ block: 'center' })`)
    await sleep(300)
    const clip = clipOf(await box(send, 'window.__tasteField'))
    const rest = join(out, 'input-rest.png'), focus = join(out, 'input-focus.png'), typed = join(out, 'input-typed.png')
    await screenshot(send, rest, clip, 2)
    await evaluate(send, 'window.__tasteField.focus()')
    await sleep(400)
    await screenshot(send, focus, clip, 2)
    let made = [rest, focus]
    if (found.field.types) {
      await typeSample(send)
      await sleep(300)
      await screenshot(send, typed, clip, 2)
      made.push(typed)
    }
    await evaluate(send, 'window.__tasteField.blur()')
    lines.push(`${made.join('\n')}  ${found.field.kind} "${found.field.label}": rest, focused${found.field.types ? ', with a typed sample' : ''}`)
  } else lines.push('No field safe to type into on this page: no input shots.')
  for (const [i, label] of found.disabled.entries()) {
    const ref = `window.__tasteDisabled[${i}]`
    await evaluate(send, `${ref}.scrollIntoView({ block: 'center' })`)
    await sleep(300)
    const f = join(out, `disabled-${i + 1}.png`)
    await screenshot(send, f, clipOf(await box(send, ref)), 2)
    lines.push(`${f}  disabled "${label}"`)
  }
  if (!found.disabled.length) lines.push('No disabled controls on this page.')
  await evaluate(send, 'scrollTo(0, 0)')
  return lines
}

/** Types the fixed sample into the focused safe field: inserted text, no key events, never Enter. @param {Send} send */
export const typeSample = (send) => send('Input.insertText', { text: 'Sample text' })
