// @ts-check
// Loop 4 check round 1, W6: page-script results are cleaned in Node before they are written. A page can patch
// the prototypes the in-page caps use (String.prototype.slice, getComputedStyle…), so the caps inside page/*.js
// are a courtesy, not a guard. scrub() is the guard: every string one line (no line breaks or other control
// characters) and capped with "…", every array capped, the depth bounded, and anything that is not a plain
// value (a function, a class instance, a symbol) dropped. Pure.

// 1.4.4: and characters nobody sees (zero-width, direction marks, tags): text an agent would read and the user would not
const CONTROL = /(?:[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]|\udb40[\udc00-\udfff])+/g

/**
 * @param {unknown} value a page script's result (as Runtime.evaluate returned it by value)
 * @param {{ str?: number, depth?: number, items?: number }} [o] str: the longest string kept (with its "…");
 *   depth: how many levels of arrays and objects are kept (deeper ones become null); items: the most entries
 *   kept of an array, and of an object's keys
 * @returns {any}
 */
export function scrub(value, { str = 200, depth = 8, items = 200 } = {}) {
  /** @param {unknown} v @param {number} d @returns {any} */
  const go = (v, d) => {
    if (v === undefined) return undefined // dropped from an object, null in an array
    if (v === null) return null
    if (typeof v === 'string') {
      const s = v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()
      return s.length > str ? s.slice(0, Math.max(0, str - 1)) + '…' : s
    }
    if (typeof v === 'number') return Number.isFinite(v) ? v : null
    if (typeof v === 'boolean') return v
    if (typeof v !== 'object') return undefined // a function, symbol or bigint: dropped
    if (d >= depth) return null
    if (Array.isArray(v)) return v.slice(0, items).map((x) => go(x, d + 1)).map((x) => (x === undefined ? null : x))
    const proto = Object.getPrototypeOf(v)
    if (proto !== Object.prototype && proto !== null) return undefined // not a plain object: dropped
    /** @type {Record<string, any>} */
    const out = {}
    for (const k of Object.keys(v).slice(0, items)) {
      const x = go(/** @type {any} */ (v)[k], d + 1)
      if (x !== undefined) out[go(k, 0)] = x
    }
    return out
  }
  const r = go(value, 0)
  return r === undefined ? null : r
}
