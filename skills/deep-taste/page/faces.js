// @ts-check
// Runs in the page, not in Node (1.4.2, A-09): how the page's web fonts are built, so that `M fonts` can fetch
// the right file of an open family and choose a substitute for a closed one by its shape, not by its name.
// Returns [{ family, weight, italic, opsz, m }], the faces that set the most characters first, at most 6:
// - family: the first family of the stack that document.fonts reports loaded; weight: the one it is used at most;
//   italic: the page sets text in its italic;
// - opsz: true when the letters are proportioned by their size (an optical-size axis);
// - m, in thousandths of the em: { lower, upper, digits: mean advances; x, cap: heights; stem: the side of the o;
//   thin: its top; serif: the H's feet over its stems ×100; mono: every letter as wide }.
// Drawn on a canvas that is never put in the page: letters of this file's own, no DOM writes, no page text
// returned, no font file read, no network. Plain JS, no Node APIs. Loaded by lib/page.mjs.
(() => {
  const web = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '').toLowerCase()))
  /** @type {Map<string, { chars: number, italic: boolean, weights: Map<number, number> }>} */
  const used = new Map()
  if (web.size) for (const el of [...document.body.querySelectorAll('*')].slice(0, 6000)) {
    if (/^(script|style|noscript|template)$/i.test(el.tagName)) continue
    let chars = 0
    for (const n of el.childNodes) if (n.nodeType === 3) chars += (n.textContent || '').trim().length
    if (!chars) continue
    const s = getComputedStyle(el)
    const family = s.fontFamily.split(',').map((f) => f.trim().replace(/["']/g, '')).find((f) => web.has(f.toLowerCase()))
    if (!family) continue
    const u = used.get(family) ?? { chars: 0, italic: false, weights: new Map() }
    u.chars += chars
    u.italic ||= s.fontStyle !== 'normal'
    const w = Math.min(900, Math.max(100, +s.fontWeight || 400))
    u.weights.set(w, (u.weights.get(w) || 0) + chars)
    used.set(family, u)
  }
  const c = document.createElement('canvas')
  c.width = 400
  c.height = 300
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return []
  const LOWER = 'abcdefghijklmnopqrstuvwxyz', UPPER = LOWER.toUpperCase()
  const EM = 200
  const mille = (/** @type {number} */ v) => Math.round((v / EM) * 1000)
  /** the dark runs of a row (or column) of the canvas, in px @param {Uint8ClampedArray} d @param {number} at @param {boolean} row */
  const runs = (d, at, row) => {
    const out = []
    let n = 0
    for (let i = 0; i <= (row ? 400 : 300); i++) {
      const on = i < (row ? 400 : 300) && d[(row ? at * 400 + i : i * 400 + at) * 4 + 3] > 127
      if (on) n++
      else if (n) { out.push(n); n = 0 }
    }
    return out
  }
  const spec = (/** @type {string} */ family, /** @type {number} */ weight, /** @type {number} */ px) => `${weight} ${px}px "${family.replace(/["\\]/g, '')}"`
  const faceOf = (/** @type {string} */ family, /** @type {number} */ weight) => {
    const set = (/** @type {number} */ px) => { g.font = spec(family, weight, px) }
    set(EM)
    const wide = (/** @type {string} */ t) => g.measureText(t).width
    const m = { lower: mille(wide(LOWER) / 26), upper: mille(wide(UPPER) / 26), digits: mille(wide('0123456789') / 10), x: mille(g.measureText('x').actualBoundingBoxAscent), cap: mille(g.measureText('H').actualBoundingBoxAscent), stem: 0, thin: 0, serif: 100, mono: Math.abs(wide('i') - wide('m')) < 1 }
    const draw = (/** @type {string} */ t) => { g.clearRect(0, 0, 400, 300); g.fillText(t, 60, 230); return g.getImageData(0, 0, 400, 300).data }
    const o = g.measureText('o')
    let d = draw('o')
    const midY = Math.round(230 - (o.actualBoundingBoxAscent - o.actualBoundingBoxDescent) / 2), midX = Math.round(60 + (o.actualBoundingBoxRight - o.actualBoundingBoxLeft) / 2)
    m.stem = mille(runs(d, midY, true)[0] ?? 0)
    m.thin = mille(runs(d, midX, false)[0] ?? 0)
    d = draw('H') // not I: some sans faces give it feet
    const H = g.measureText('H').actualBoundingBoxAscent
    const mid = runs(d, Math.round(230 - H / 4), true).reduce((a, b) => a + b, 0), foot = runs(d, 230 - 3, true).reduce((a, b) => a + b, 0)
    m.serif = mid ? Math.round((foot / mid) * 100) : 100
    // the same letters at two sizes: a face without optical sizes keeps its proportions
    set(12)
    const small = wide(LOWER + UPPER) / 12
    set(72)
    return { opsz: Math.abs(wide(LOWER + UPPER) / 72 / small - 1) > 0.01, m }
  }
  return [...used].sort((a, b) => b[1].chars - a[1].chars).slice(0, 6).flatMap(([family, u]) => {
    // only a face already loaded: drawing another would fetch it, and measure the fallback meanwhile
    const weight = [...u.weights].sort((a, b) => b[1] - a[1]).map((w) => w[0]).find((w) => document.fonts.check(spec(family, w, EM), LOWER + UPPER + '0123456789'))
    return !weight ? [] : { family: family.slice(0, 80), weight, italic: u.italic, ...faceOf(family, weight) }
  })
})()
