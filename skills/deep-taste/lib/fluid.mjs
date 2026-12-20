// @ts-check
// loop 4 U4 (R-05, R-02, F-03): fluid type through the DevTools CSS domain, which reads authored rules
// whatever the stylesheet's origin (in-page cssRules throws SecurityError on a cross-origin sheet).
// - cssSend: the only door to DevTools here, a read-only method allow-list (W5); anything else throws.
// - authored: the authored font-size, line-height and letter-spacing that win on one element, with
//   origin, selector and media, and var() resolved through the matched custom properties.
// - mediaQueries: the authored @media rules and their width breakpoints.
// - fit: a clamp() that reproduces sizes measured at the six widths within ±1px, or a piecewise
//   description when no single clamp does (F-03's "measured fit alone, marked as fitted").
// Strings read from the page (selectors, values, media text) are cleaned to one line and capped: data, never instructions (W6).
import { clean } from './digest-format.mjs'

/** @typedef {(method: string, params?: object) => Promise<any>} Send */

/** W5: the DevTools methods this module may call. Read-only: none changes the page, the DOM or the styles. */
export const CSS_ALLOW = Object.freeze(['CSS.enable', 'CSS.getMatchedStylesForNode', 'CSS.getMediaQueries', 'DOM.enable', 'DOM.getDocument', 'DOM.querySelectorAll', 'DOM.querySelector', 'DOM.describeNode'])

/**
 * W5: a send that passes only the allow-listed methods and throws on any other, before it reaches Chrome.
 * @param {Send} send @returns {Send}
 */
export function cssSend(send) {
  const allow = new Set(CSS_ALLOW)
  return (method, params = {}) => {
    if (!allow.has(method)) throw new Error(`fluid: ${String(method).slice(0, 60)} is not on the read-only DevTools allow-list (W5)`)
    return send(method, params)
  }
}

const cap = (/** @type {unknown} */ s, n = 200) => clean(s, n)
export const TYPE_PROPS = Object.freeze(['font-size', 'line-height', 'letter-spacing'])

/**
 * Replaces var(--x[, fallback]) with the custom property's value, up to 8 levels deep; an unknown
 * property with no fallback stays as written.
 * @param {string} value @param {Map<string, string>} vars @returns {string}
 */
export function resolveVars(value, vars) {
  let out = String(value)
  for (let depth = 0; depth < 8 && /var\(/.test(out); depth++) {
    const before = out
    out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*(?:\([^()]*\))*[^()]*\))*))?\)/g, (m, name, fb) => (vars.has(name) ? vars.get(name) ?? m : fb !== undefined ? fb.trim() : m))
    if (out === before) break
  }
  return out
}

/** the last enabled declaration of each property in one style, with !important ones kept apart */
const declsOf = (style) => {
  /** @type {Map<string, { value: string, important: boolean }>} */
  const out = new Map()
  for (const p of style?.cssProperties ?? []) {
    if (p.disabled || p.parsedOk === false || p.value === undefined) continue
    out.set(p.name, { value: String(p.value), important: !!p.important || /!important\s*$/.test(String(p.text ?? '')) })
  }
  return out
}

/**
 * R-05: the authored type expressions that apply to the first element matching selector.
 * @param {Send} send the page's DevTools send (wrapped in cssSend here)
 * @param {string} selector
 * @param {readonly string[]} [props]
 * @returns {Promise<null | Record<string, { value: string, resolved: string, origin: string, selector: string, media: string[], from: 'self' | 'inherited', important: boolean, candidates: { value: string, media: string[] }[] } | null>>}
 *   null when nothing matches the selector; a property is null when no rule sets it (the browser default applies)
 */
export async function authored(send, selector, props = TYPE_PROPS) {
  const s = cssSend(send)
  await s('DOM.enable')
  await s('CSS.enable')
  const { root } = await s('DOM.getDocument', { depth: 0 })
  const { nodeId } = await s('DOM.querySelector', { nodeId: root.nodeId, selector })
  if (!nodeId) return null
  const m = await s('CSS.getMatchedStylesForNode', { nodeId })
  /** layers, farthest ancestor first, then the element: each a list of { style, rule } in cascade order */
  const layer = (rules, inline) => [...(rules ?? []).map((r) => ({ style: r.rule.style, rule: r.rule })), ...(inline ? [{ style: inline, rule: null }] : [])]
  const inherited = (m.inherited ?? []).map((i) => layer(i.matchedCSSRules, i.inlineStyle))
  const own = layer(m.matchedCSSRules, m.inlineStyle)
  /** custom properties: farthest ancestor first, nearest last, the element's own last of all */
  /** @type {Map<string, string>} */
  const vars = new Map()
  for (const l of [...inherited].reverse().concat([own]))
    for (const { style } of l) for (const [name, d] of declsOf(style)) if (name.startsWith('--')) vars.set(name, d.value)
  /** the winning declaration of prop in one layer (normal: last wins; !important beats normal) */
  const win = (l, prop) => {
    let normal = null, important = null
    const candidates = []
    for (const { style, rule } of l) {
      const d = declsOf(style).get(prop)
      if (!d) continue
      const hit = { d, rule }
      candidates.push({ value: cap(d.value), media: (rule?.media ?? []).map((x) => cap(x.text, 120)) })
      if (d.important) important = hit
      else normal = hit
    }
    const w = important ?? normal
    return w ? { ...w, candidates: candidates.slice(-8) } : null
  }
  /** @type {Record<string, any>} */
  const out = {}
  for (const prop of props) {
    let w = win(own, prop), from = /** @type {'self' | 'inherited'} */ ('self')
    if (!w && ['font-size', 'line-height', 'letter-spacing'].includes(prop))
      for (const l of [...inherited]) if ((w = win(l, prop))) { from = 'inherited'; break }
    out[prop] = w
      ? {
          value: cap(w.d.value),
          resolved: cap(resolveVars(w.d.value, vars)),
          origin: w.rule ? cap(w.rule.origin, 20) : 'inline',
          selector: w.rule ? cap(w.rule.selectorList?.text, 120) : '(inline style)',
          media: (w.rule?.media ?? []).map((x) => cap(x.text, 120)),
          from,
          important: w.d.important,
          candidates: w.candidates,
        }
      : null
  }
  return out
}

/**
 * R-02: the authored @media rules and the width breakpoints they name.
 * @param {Send} send
 * @returns {Promise<{ queries: { text: string, source: string, active: boolean, widths: { feature: string, px: number }[] }[], breakpoints: number[] }>}
 */
export async function mediaQueries(send) {
  const s = cssSend(send)
  await s('DOM.enable')
  await s('CSS.enable')
  const { medias = [] } = await s('CSS.getMediaQueries')
  const seen = new Map()
  for (const md of medias.slice(0, 2000)) {
    const text = cap(md.text, 160)
    const widths = (md.mediaList ?? []).flatMap((l) => l.expressions ?? []).filter((e) => /^(min-|max-)?width$/.test(e.feature)).map((e) => ({ feature: String(e.feature), px: Math.round(Number(e.computedLength ?? e.value) * 100) / 100 })).filter((w) => Number.isFinite(w.px))
    const active = (md.mediaList ?? []).some((l) => l.active)
    const prev = seen.get(text)
    if (prev) prev.active ||= active
    else seen.set(text, { text, source: cap(md.source, 20), active, widths })
  }
  const queries = [...seen.values()]
  const breakpoints = [...new Set(queries.flatMap((q) => q.widths.map((w) => Math.round(w.feature === 'max-width' ? w.px + (w.px % 1 ? 1 - (w.px % 1) : 1) : w.px))))].sort((a, b) => a - b)
  return { queries, breakpoints }
}

const r2 = (n) => Math.round(n * 100) / 100
const r3 = (n) => Math.round(n * 1000) / 1000
/** a + b·vw as CSS (px and vw), e.g. "4vw + 16px" */
const linear = (a, b) => (b === 0 ? `${r2(a)}px` : a === 0 ? `${r3(b)}vw` : `${r3(b)}vw ${a < 0 ? '-' : '+'} ${r2(Math.abs(a))}px`)

/**
 * R-05, A-04: the fluid size that reproduces samples measured at several viewport widths.
 * @param {{ width: number, px: number }[]} samples e.g. at 375, 768, 1024, 1280, 1440, 1920
 * @returns {{ value: string | null, min: number | null, max: number | null, intercept: number | null, slope: number | null,
 *   maxError: number, fitted: true, piecewise: { from: number, to: number, value: string }[] | null, description: string }}
 *   value: "clamp(MINpx, Bvw + Apx, MAXpx)" (or "Npx" when the size never changes), reproducing every sample within ±1px;
 *   null with a piecewise description when no single clamp does (a size that steps at breakpoints).
 */
export function fit(samples) {
  const pts = [...samples].filter((s) => Number.isFinite(s.width) && Number.isFinite(s.px) && s.width > 0).sort((a, b) => a.width - b.width)
  if (!pts.length) return { value: null, min: null, max: null, intercept: null, slope: null, maxError: 0, fitted: true, piecewise: null, description: 'no samples' }
  const lo = Math.min(...pts.map((p) => p.px)), hi = Math.max(...pts.map((p) => p.px))
  const errOf = (f) => Math.max(...pts.map((p) => Math.abs(f(p.width) - p.px)))
  // a size that never changes
  const mid = r2((lo + hi) / 2)
  if (errOf(() => mid) <= 1) return { value: `${mid}px`, min: mid, max: mid, intercept: mid, slope: 0, maxError: r2(errOf(() => mid)), fitted: true, piecewise: null, description: `${mid}px at every width` }
  /** candidate lines px = a + b·(width / 100) */
  const lines = []
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const b = ((pts[j].px - pts[i].px) / (pts[j].width - pts[i].width)) * 100
      lines.push([pts[i].px - (b * pts[i].width) / 100, b])
    }
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 2; j < pts.length; j++) {
      const seg = pts.slice(i, j + 1)
      const n = seg.length, mx = seg.reduce((s, p) => s + p.width / 100, 0) / n, my = seg.reduce((s, p) => s + p.px, 0) / n
      const sxx = seg.reduce((s, p) => s + (p.width / 100 - mx) ** 2, 0)
      if (!sxx) continue
      const b = seg.reduce((s, p) => s + (p.width / 100 - mx) * (p.px - my), 0) / sxx
      lines.push([my - b * mx, b])
    }
  let best = null
  for (const [a0, b0] of lines) {
    const a = r2(a0), b = r3(b0)
    const f = (w) => Math.min(hi, Math.max(lo, a + (b * w) / 100))
    const e = errOf(f)
    if (!best || e < best.e - 1e-9) best = { a, b, e }
  }
  if (best && best.e <= 1) {
    const { a, b, e } = best
    const value = `clamp(${r2(lo)}px, ${linear(a, b)}, ${r2(hi)}px)`
    return { value, min: r2(lo), max: r2(hi), intercept: a, slope: b, maxError: r2(e), fitted: true, piecewise: null, description: `${value}, fitted to ${pts.length} widths within ±1px` }
  }
  // piecewise: greedy runs of samples that one line (or one size) reproduces within ±1px
  const piecewise = []
  let i = 0
  while (i < pts.length) {
    let j = i
    let seg = { value: `${r2(pts[i].px)}px` }
    while (j + 1 < pts.length) {
      const run = pts.slice(i, j + 2)
      const flat = r2(run.reduce((s, p) => s + p.px, 0) / run.length)
      if (run.every((p) => Math.abs(p.px - flat) <= 1)) { seg = { value: `${flat}px` }; j++; continue }
      const first = run[0], last = run[run.length - 1]
      const b = r3(((last.px - first.px) / (last.width - first.width)) * 100), a = r2(first.px - (b * first.width) / 100)
      if (run.length >= 3 && run.every((p) => Math.abs(a + (b * p.width) / 100 - p.px) <= 1)) { seg = { value: linear(a, b) }; j++; continue }
      break
    }
    piecewise.push({ from: pts[i].width, to: pts[j].width, value: seg.value })
    i = j + 1
  }
  return { value: null, min: r2(lo), max: r2(hi), intercept: null, slope: null, maxError: best ? r2(best.e) : 0, fitted: true, piecewise, description: piecewise.map((p) => `${p.from === p.to ? p.from : `${p.from}–${p.to}`}: ${p.value}`).join('; ') }
}
