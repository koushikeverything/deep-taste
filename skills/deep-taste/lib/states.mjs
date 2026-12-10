// @ts-check
// Interaction states, shot in place: the first screen's actions at rest, hovered, focused from the
// keyboard and pressed; one safe field at rest, focused and with a typed sample; disabled controls.
// Safety, enforced here: a press sends no input event at all (pressShot forces :active through
// DevTools), and the typed sample is set as the value of a field page/fields.js judged safe, after
// checking it is still that field that has focus: no key, input or change events, never Enter.
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { evaluate, screenshot, sleep } from './chrome.mjs'
import { FIELDS, TARGETS } from './page.mjs'
import { clean, quote } from './digest-format.mjs'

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
    lines.push(`${before}\n${after}  ${quote(t.label, 30)} · ${clean(t.transition, 120)}`)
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

/** The DOM node id of a stashed element, for CSS.forcePseudoState. @param {Send} send @param {string} ref */
async function nodeOf(send, ref) {
  await send('DOM.enable')
  await send('CSS.enable')
  await send('DOM.getDocument', { depth: 0 })
  const { result } = await send('Runtime.evaluate', { expression: ref })
  const { nodeId } = await send('DOM.requestNode', { objectId: result.objectId })
  return nodeId
}

/**
 * Shoots the target as pressed without pressing it: :hover and :active are forced on the element
 * through DevTools and no mouse, pointer or key event is sent, so no handler on the page can run.
 * A pressed look drawn by a script on pointerdown (not by :active) is not seen.
 * @param {Send} send @param {string} ref @param {string} file
 * @param {{x: number, y: number, width: number, height: number}} clip
 */
export async function pressShot(send, ref, file, clip) {
  const nodeId = await nodeOf(send, ref)
  await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover', 'active'] })
  await sleep(400)
  await screenshot(send, file, clip, 2)
  await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] })
}

/**
 * Focus and press for the targets hoverShots found, then one safe field and the disabled controls.
 * Runs after the digest, so nothing it changes on the page reaches digest.json.
 * @param {Send} send @param {string} out
 * @returns {Promise<string[]>} summary lines
 */
export async function stateShots(send, out) {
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
    await pressShot(send, ref, press, clip)
    lines.push(`${focus}  focus ${how === 'keyboard' ? 'reached by Tab' : 'forced with .focus() (Tab never reached it; :focus-visible may not show)'}\n${press}  pressed: :active forced, no click or pointer event sent`)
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
    const typedOk = found.field.types && (await typeSample(send))
    if (typedOk) {
      await sleep(300)
      await screenshot(send, typed, clip, 2)
      made.push(typed)
    }
    await evaluate(send, 'window.__tasteField.blur()')
    const note = !found.field.types ? '' : typedOk ? ', with a typed sample' : '; no typed sample (focus moved off the field, or it no longer looked safe)'
    lines.push(`${made.join('\n')}  ${found.field.kind} ${quote(found.field.label, 30)}: rest, focused${note}`)
  } else lines.push('No field safe to type into on this page: no input shots.')
  for (const [i, label] of found.disabled.entries()) {
    const ref = `window.__tasteDisabled[${i}]`
    await evaluate(send, `${ref}.scrollIntoView({ block: 'center' })`)
    await sleep(300)
    const f = join(out, `disabled-${i + 1}.png`)
    await screenshot(send, f, clipOf(await box(send, ref)), 2)
    lines.push(`${f}  disabled ${quote(label, 30)}`)
  }
  if (!found.disabled.length) lines.push('No disabled controls on this page.')
  await evaluate(send, 'scrollTo(0, 0)')
  return lines
}

/**
 * Shows the fixed sample in the safe field: only if that field still has focus and still passes the
 * safety test, it sets the value directly. No key, input or change event is sent, never Enter.
 * @param {Send} send @returns {Promise<boolean>} whether the sample was set
 */
export const typeSample = (send) =>
  evaluate(send, `(() => { const el = window.__tasteField; if (!el || document.activeElement !== el || !window.__tasteSafe?.(el)) return false; el.value = 'Sample text'; return true })()`)

/** Parses --states: a whole number of actions, 0 to 20 (0 skips them). @param {string} v @returns {number} */
export function parseStates(v) {
  const n = /^\d+$/.test(String(v).trim()) ? Number(v) : NaN
  if (!(n >= 0 && n <= 20)) throw new Error(`--states takes a whole number from 0 to 20 (got "${v}"); 0 skips the state shots.`)
  return n
}
