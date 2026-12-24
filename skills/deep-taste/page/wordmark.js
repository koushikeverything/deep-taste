// @ts-check
// Runs in the page, not in Node (1.4.5, A-09): what kind of letters a drawn wordmark is set in, so that the canvas can set a
// name of its own in an open face near it. Called as (WORDMARK)(png), png being the base64 of a large DevTools shot of the
// header's logo slot (lib/wordmark.mjs). The letters are found as separate shapes and measured; nothing is recognised or read.
// Returns null for a symbol (fewer than four letters, or a busy ground), else measures only:
// { letters, caps (all one height), x (small letters over the capitals' height, ×1000), stem, thin (the thick and the thin
// strokes over the capitals' height, ×1000), feet (ink at the foot of the upright letters over their stems, ×100: 100 none),
// pitch (mean distance from one letter to the next over the capitals' height, ×1000), cap (the height, in parts of the slot's), ink }
// Drawn on a canvas that is never put in the page. No DOM writes, no network, no picture or text returned. Plain JS.
(async (png) => {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0))
  const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const W = bmp.width, H = bmp.height
  if (W * H > 6e6 || W < 40 || H < 20) return null
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(bmp, 0, 0)
  const d = g.getImageData(0, 0, W, H).data
  // the ground: the commonest colour of the slot's edge
  const tally = new Map()
  const edge = (/** @type {number} */ i) => { const k = [d[i] >> 3, d[i + 1] >> 3, d[i + 2] >> 3].join(); const t = tally.get(k) ?? [0, 0, 0, 0]; t[0]++; t[1] += d[i]; t[2] += d[i + 1]; t[3] += d[i + 2]; tally.set(k, t) }
  for (let x = 0; x < W; x++) { edge(x * 4); edge(((H - 1) * W + x) * 4) }
  for (let y = 0; y < H; y++) { edge(y * W * 4); edge((y * W + W - 1) * 4) }
  const t = [...tally.values()].sort((a, b) => b[0] - a[0])[0]
  if (t[0] < (W + H) * 2 * 0.6) return null // a picture under it
  const bg = [t[1] / t[0], t[2] / t[0], t[3] / t[0]]
  const far = (/** @type {number} */ i) => Math.hypot(d[i] - bg[0], d[i + 1] - bg[1], d[i + 2] - bg[2])
  let most = 0
  for (let i = 0; i < d.length; i += 4) most = Math.max(most, far(i))
  if (most < 60) return null
  const ink = new Float32Array(W * H), id = new Int32Array(W * H)
  const high = (/** @type {any} */ p) => p.y1 - p.y0 + 1, wide = (/** @type {any} */ p) => p.x1 - p.x0 + 1
  const mid = (/** @type {number[]} */ v) => [...v].sort((a, b) => a - b)[v.length >> 1]
  /** the separate shapes, and the line of letters among them; the darkest of what is looked for draws at full strength @param {number} full @param {number} cut */
  const find = (full, cut) => {
    id.fill(0)
    for (let i = 0; i < ink.length; i++) ink[i] = Math.min(1, far(i * 4) / full)
    /** @type {{ x0: number, x1: number, y0: number, y1: number, n: number, k: number }[]} */
    let parts = [], last = 0
    const stack = new Int32Array(W * H)
    for (let s = 0; s < ink.length; s++) {
      if (ink[s] < cut || id[s]) continue
      const p = { x0: W, x1: 0, y0: H, y1: 0, n: 0, k: ++last }
      let top = 0
      stack[top++] = s
      id[s] = p.k
      while (top) {
        const i = stack[--top], x = i % W, y = (i / W) | 0
        p.n++; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y)
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
          const j = ny * W + nx
          if (!id[j] && ink[j] >= cut) { id[j] = p.k; stack[top++] = j }
        }
      }
      if (p.n > 12) parts.push(p)
      if (parts.length > 200) return []
    }
    // the line of letters: the foot most tall shapes share; marks, dots and a symbol beside the name fall out
    const tall = parts.filter((p) => high(p) >= H * 0.12)
    if (tall.length < 4) return []
    // of two lines the larger one is the name, not the one with more letters
    let line = /** @type {typeof parts} */ ([]), weight = 0
    for (const p of tall) {
      const on = tall.filter((q) => Math.abs(q.y1 - p.y1) <= high(p) * 0.08 && high(q) > high(p) * 0.45 && high(q) < high(p) * 2.1)
      const weigh = on.length < 4 ? 0 : on.length * mid(on.map(high))
      if (weigh > weight) { line = on; weight = weigh }
    }
    return line
  }
  // the letters' own ink, not that of a stronger emblem beside them
  let line = find(most, 0.25)
  if (line.length < 4) return null
  const strong = mid(line.map((p) => { let v = 0; for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) { const i = y * W + x; if (id[i] === p.k) v = Math.max(v, ink[i]) } return v }))
  line = find(most * strong, 0.4)
  if (line.length < 4) return null
  const usual = mid(line.map(high))
  line = line.filter((p) => high(p) <= usual * 1.75 && wide(p) <= usual * 2.4).sort((a, b) => a.x0 - b.x0)
  // small letters joined by a ligature or a rule are one wide shape: too few left says it is no name
  if (line.length < 4) return null
  // bars of one size are a sign, not a name
  const twin = (/** @type {any} */ p) => line.filter((q) => Math.abs(high(q) - high(p)) <= 2 && Math.abs(wide(q) - wide(p)) <= 2 && Math.abs(q.n - p.n) <= p.n * 0.03).length
  if (Math.max(...line.map(twin)) >= line.length * 0.8) return null
  // capitals or tall letters, and the small ones: two heights with a gap between, or one
  const hs = line.map(high).sort((a, b) => b - a), lows = (/** @type {number} */ c) => hs.filter((h) => h < c * 0.84)
  // one drawn letter can stand over a line of capitals: they are capitals all the same
  const under = hs[Math.floor(hs.length * 0.08)], caps = lows(under).length < line.length * 0.25
  const cap = caps ? under : hs[Math.floor(hs.length * 0.05)], small = lows(cap)
  const foot = mid(line.map((p) => p.y1))
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {any} */ p) => (id[y * W + x] === p.k ? ink[y * W + x] : 0)
  /** the runs of ink of a shape along a row or a column, in px @returns {number[]} */
  const runs = (/** @type {any} */ p, /** @type {number} */ v, /** @type {boolean} */ row) => {
    const out = []
    let n = 0
    for (let u = row ? p.x0 : p.y0; u <= (row ? p.x1 : p.y1) + 1; u++) {
      const a = u > (row ? p.x1 : p.y1) ? 0 : row ? at(u, v, p) : at(v, u, p)
      if (a > 0.02) n += a
      else if (n) { out.push(n); n = 0 }
    }
    return out.filter((r) => r > 0.6)
  }
  /** @type {number[]} */ const thick = [], /** @type {number[]} */ fine = [], /** @type {number[]} */ feet = []
  for (const p of line) {
    const h = high(p), w = wide(p)
    const rows = [0.32, 0.42, 0.6, 0.7].map((f) => runs(p, Math.round(p.y0 + h * f), true))
    const across = rows.flat()
    if (across.length) thick.push(Math.max(...rows.map((r) => (r.length ? mid(r) : 0)).filter(Boolean).sort((a, b) => a - b).slice(0, 3)))
    if (w > h * 0.35) { const v = [0.45, 0.5, 0.55].flatMap((f) => runs(p, Math.round(p.x0 + w * f), false)).filter((r) => r < h * 0.45); if (v.length) fine.push(Math.min(...v)) }
    // upright letters: the same one or two stems at a quarter and at two fifths of the height; do they stand on feet?
    const a = runs(p, Math.round(p.y1 - h * 0.22), true), b = runs(p, Math.round(p.y1 - h * 0.34), true), f = runs(p, p.y1 - Math.max(1, Math.round(h * 0.018)), true)
    const sum = (/** @type {number[]} */ v) => v.reduce((x, y) => x + y, 0)
    if (a.length && a.length === b.length && a.length <= 3 && f.length <= a.length && f.length && Math.abs(sum(a) - sum(b)) < sum(a) * 0.06) feet.push((sum(f) / sum(a)) * 100)
  }
  const pitches = line.slice(1).map((p, i) => (p.x0 + p.x1 - line[i].x0 - line[i].x1) / 2)
  const near = pitches.filter((v) => v < mid(pitches) * 1.7) // not over a word space
  const mean = (/** @type {number[]} */ v) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length)
  const mille = (/** @type {number} */ v) => Math.round((v / cap) * 1000)
  // each letter's colour; letters of several colours have none to name
  const cols = line.map((p) => {
    const c = [0, 0, 0]
    let n = 0
    for (let y = p.y0; y <= p.y1; y++) for (let x = p.x0; x <= p.x1; x++) { const i = y * W + x; if (id[i] === p.k && ink[i] > 0.9) { n++; for (let k = 0; k < 3; k++) c[k] += d[i * 4 + k] } }
    return n ? c.map((v) => v / n) : null
  })
  // (an emblem on their line may differ: nine in ten do)
  const one = cols.find((f) => f && cols.filter((c) => c && Math.hypot(c[0] - f[0], c[1] - f[1], c[2] - f[2]) < 40).length >= Math.min(cols.length - 1, cols.length * 0.85)) ?? null
  const q = (/** @type {number[]} */ v, /** @type {number} */ f) => [...v].sort((a, b) => a - b)[Math.floor((v.length - 1) * f)]
  return {
    letters: line.length, caps, x: caps ? 1000 : mille(mid(small)), stem: mille(q(thick, 0.6)), thin: fine.length ? mille(q(fine, 0.35)) : 0,
    feet: feet.length >= 2 ? Math.round(mid(feet)) : null, pitch: mille(mean(near)), cap: Math.round((cap / H) * 1000) / 1000, foot: Math.round((foot / H) * 1000) / 1000,
    ink: one ? '#' + one.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') : null,
  }
})
