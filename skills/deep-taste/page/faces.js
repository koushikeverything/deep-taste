// @ts-check
// Runs in the page, not in Node (1.4.2, A-09): how the page's web fonts are built, so that `M fonts` can fetch
// the right file of an open family and choose a substitute for a closed one by its shape, not by its name.
// Returns [{ family, weight, italic, opsz, m, weights }], the faces that set the most characters first, at most 6:
// - family: the first family of the stack that document.fonts reports loaded; weight: the one it is used at most;
//   italic: the page sets text in its italic;
// - opsz: true when the letters are proportioned by their size (an optical-size axis);
// - m, in thousandths of the em: { lower, upper, digits: mean advances; x, cap: heights; stem: the side of the o;
//   thin: its top; serif: the H's feet over its stems ×100; mono: every letter as wide; form: how wide each small
//   letter and six capitals are against the mean, in % (a round face has a wide o, a humanist one a narrow e and s) };
// - weights (1.4.4): each weight the page sets text in, at most 8, the most used first: { weight, chars, stem, run, caps }
//   (run, caps: the mean advance of an ordinary line, in small letters and in capitals), so a stand-in can be matched at each.
// Called with { at: [[family, weight]] } (lib/fonts.mjs, on a blank page of its own), it returns those measures for a font file.
// Drawn on a canvas that is never put in the page: letters of this file's own, no DOM writes, no page text
// returned, no font file read, no network. Plain JS, no Node APIs. Loaded by lib/page.mjs.
((ask) => {
  const web = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '').toLowerCase()))
  /** @type {Map<string, { chars: number, italic: boolean, weights: Map<number, number> }>} */
  const used = new Map()
  if (web.size && !ask) for (const el of [...document.body.querySelectorAll('*')].slice(0, 6000)) {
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
  const EM = 200, LINE = 'and the ones that we have in here are made to last for years to come'
  const mille = (/** @type {number} */ v) => Math.round((v / EM) * 1000)
  const fine = (/** @type {number} */ v) => Math.round((v / EM) * 10000) / 10
  /** how wide the first stroke of a row (or column) is, in px and parts of one: its edge pixels count by their ink @param {Uint8ClampedArray} d @param {number} at @param {boolean} row */
  const stroke = (d, at, row) => {
    let sum = 0
    for (let i = 0; i < (row ? 400 : 300); i++) {
      const a = d[(row ? at * 400 + i : i * 400 + at) * 4 + 3]
      if (a > 8) sum += a / 255
      else if (sum > 1) break
      else sum = 0
    }
    return sum
  }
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
    const each = [...LOWER, ...'EMORST'].map(wide), mean = each.reduce((a, b) => a + b, 0) / each.length
    const m = { lower: mille(wide(LOWER) / 26), upper: mille(wide(UPPER) / 26), digits: mille(wide('0123456789') / 10), x: mille(g.measureText('x').actualBoundingBoxAscent), cap: mille(g.measureText('H').actualBoundingBoxAscent), stem: 0, thin: 0, serif: 100, mono: Math.abs(wide('i') - wide('m')) < 1, form: each.map((v) => Math.round((v / mean) * 100)) }
    const draw = (/** @type {string} */ t) => { g.clearRect(0, 0, 400, 300); g.fillText(t, 60, 230); return g.getImageData(0, 0, 400, 300).data }
    const o = g.measureText('o')
    let d = draw('o')
    const midY = Math.round(230 - (o.actualBoundingBoxAscent - o.actualBoundingBoxDescent) / 2), midX = Math.round(60 + (o.actualBoundingBoxRight - o.actualBoundingBoxLeft) / 2)
    m.stem = fine(stroke(d, midY, true))
    m.thin = fine(stroke(d, midX, false))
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
  /** one weight: its strokes and how long a line runs @param {string} family @param {number} weight */
  const cut = (family, weight) => {
    g.font = spec(family, weight, EM)
    const o = g.measureText('o'), midY = Math.round(230 - (o.actualBoundingBoxAscent - o.actualBoundingBoxDescent) / 2)
    g.clearRect(0, 0, 400, 300)
    g.fillText('o', 60, 230)
    const stem = fine(stroke(g.getImageData(0, 0, 400, 300).data, midY, true))
    return { stem, run: fine(g.measureText(LINE).width / LINE.length), caps: fine(g.measureText(LINE.toUpperCase()).width / LINE.length) }
  }
  if (ask) return ask.at.map((/** @type {[string, number]} */ [family, weight]) => ({ weight, ...cut(family, weight) }))
  return [...used].sort((a, b) => b[1].chars - a[1].chars).slice(0, 6).flatMap(([family, u]) => {
    // only a face already loaded: drawing another would fetch it, and measure the fallback meanwhile
    const ready = [...u.weights].sort((a, b) => b[1] - a[1]).filter(([w]) => document.fonts.check(spec(family, w, EM), LOWER + UPPER + ' 0123456789')), weight = ready[0]?.[0]
    return !weight ? [] : { family: family.slice(0, 80), weight, italic: u.italic, ...faceOf(family, weight), weights: ready.slice(0, 8).map(([w, chars]) => ({ weight: w, chars, ...cut(family, w) })) }
  })
})
