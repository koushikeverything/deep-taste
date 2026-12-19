// @ts-check
// Runs in the page, not in Node (R-03, R-07a, F-04): the screen's regions and bars, read from
// computed styles only (P7: no input events, no DOM writes, no scrolling). Returns
//   { regions: [{ name, how, box, share, surface, ownFill, edges, spans, panel, ... }], bars: [{ kind, label, box, height, in }],
//     container: { box, maxWidth } | null }
// - regions: landmarks (header, banner, nav, aside, navigation, complementary, main, footer); where a
//   name has no landmark, a sidebar, rail, header or canvas inferred by geometry (how: 'inferred');
//   columns (3 or more equal-width siblings over 200px tall, how: 'columns');
// - box [x, y, w, h] in viewport pixels; share = width ÷ 1440;
// - surface: the colour the region shows, its own fill composited over each painted ancestor up to
//   html (and the browser's canvas colour); ownFill: its own background, or null;
// - edges { top, right, bottom, left }: its own border on that side (or that of a same-box child),
//   else the touching neighbour's border, else null;
// - spans: 'full' when the painted fill covers at least 95% of the region's height (a column: of its
//   lane's height), else 'content'; tint: the colour of a transparent region's own painted inner block.
// - panel (1.3.1 L-3): 'yes' when the region paints its own fill or has its own full-height (left or
//   right) border; 'no' when it only shows the surface behind it (the page beneath, not a panel).
// - bars: [role=tablist] and horizontal nav rows inside the header or the canvas, with their heights.
// - container (1.3.1 L-2): within the canvas, the widest element centred in the viewport (left and
//   right margins equal within 2px, each at least 16px), at least half the viewport wide, holding most
//   of the canvas's content: its box and computed max-width (px, or null); null when the content runs
//   edge to edge.
// Labels are page text: data, cleaned to one line of 60 characters.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const W = innerWidth, H = innerHeight
  const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  const px = (v) => Math.round(parseFloat(v) * 100) / 100
  /** a computed colour as [r, g, b, a] (0–255, alpha 0–1), or null */
  const rgba = (c) => {
    const m = c && String(c).match(/^(?:rgba?\(([^)]*)\)|color\(srgb ([^)]*)\))$/)
    if (!m) return null
    const [body, alpha] = (m[1] || m[2]).split('/')
    const p = body.split(/[\s,]+/).filter(Boolean).map(Number)
    const rgb = m[1] ? p.slice(0, 3) : p.slice(0, 3).map((v) => v * 255)
    const a = alpha != null ? parseFloat(alpha) : m[1] && p.length > 3 ? p[3] : 1
    return [...rgb.map((v) => Math.min(255, Math.max(0, v))), a]
  }
  const hexOf = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  /** as elements.js writes a fill: #rrggbb, with " @n%" when translucent; null when transparent */
  const hex = (c) => {
    const v = rgba(c)
    if (!v || v[3] === 0) return null
    return v[3] < 1 ? hexOf(v) + ' @' + Math.round(v[3] * 100) + '%' : hexOf(v)
  }
  const html = document.documentElement
  // what the browser paints under html: dark only when the root's color-scheme is dark in effect
  const scheme = getComputedStyle(html).colorScheme || ''
  const darkCanvas = /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches)
  const BASE = darkCanvas ? [18, 18, 18, 1] : [255, 255, 255, 1]
  /** the colour el shows: its fill over each painted ancestor's, down from the first opaque one */
  const surfaceOf = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor)
      if (c && c[3] > 0) {
        layers.push(c)
        if (c[3] >= 1) break
      }
    }
    let out = layers.length && layers[layers.length - 1][3] >= 1 ? layers.pop() : BASE
    while (layers.length) {
      const c = layers.pop()
      out = [0, 1, 2].map((i) => c[i] * c[3] + out[i] * (1 - c[3])).concat(1)
    }
    return hexOf(out)
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.left >= W || r.top >= H) return null
    for (let e = el; e && e !== html; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || +cs.opacity === 0) return null
    }
    return getComputedStyle(el).visibility === 'hidden' ? null : r
  }
  const boxOf = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]
  const near = (a, b, t = 2) => Math.abs(a - b) <= t
  const sameBox = (a, b, t = 2) => near(a.left, b.left, t) && near(a.top, b.top, t) && near(a.width, b.width, t) && near(a.height, b.height, t)
  const SIDES = ['Top', 'Right', 'Bottom', 'Left']
  const OPP = { Top: 'Bottom', Bottom: 'Top', Left: 'Right', Right: 'Left' }
  const sideOf = (cs, s) => (parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && hex(cs['border' + s + 'Color']) ? `${px(cs['border' + s + 'Width'])}px ${cs['border' + s + 'Style']} ${hex(cs['border' + s + 'Color'])}` : null)
  /** the region's own border on a side: its own, or that of a child with the same box (up to 3 deep) */
  const ownEdge = (el, r, s) => {
    for (let e = el, d = 0; e && d < 4; d++) {
      const b = sideOf(getComputedStyle(e), s)
      if (b) return b
      e = [...e.children].find((k) => sameBox(k.getBoundingClientRect(), r, 1)) || null
    }
    return null
  }
  /** the neighbour's border that touches this side: the element just outside it, or an ancestor of it, whose facing edge is on the line */
  const neighbourEdge = (el, r, s) => {
    const x = s === 'Left' ? r.left - 1 : s === 'Right' ? r.right + 1 : (Math.max(r.left, 0) + Math.min(r.right, W)) / 2
    const y = s === 'Top' ? r.top - 1 : s === 'Bottom' ? r.bottom + 1 : (Math.max(r.top, 0) + Math.min(r.bottom, H)) / 2
    if (x < 0 || y < 0 || x >= W || y >= H) return null
    const line = s === 'Top' ? r.top : s === 'Bottom' ? r.bottom : s === 'Left' ? r.left : r.right
    for (let e = document.elementFromPoint(x, y); e && e !== html && e !== document.body; e = e.parentElement) {
      if (e === el || e.contains(el) || el.contains(e)) return null
      const q = e.getBoundingClientRect()
      const at = OPP[s] === 'Top' ? q.top : OPP[s] === 'Bottom' ? q.bottom : OPP[s] === 'Left' ? q.left : q.right
      if (near(at, line, 1)) {
        const b = sideOf(getComputedStyle(e), OPP[s])
        if (b) return b
      }
    }
    return null
  }
  const edgesOf = (el, r) => {
    /** @type {Record<string, { border: string, own: boolean } | null>} */
    const out = {}
    for (const s of SIDES) {
      const own = ownEdge(el, r, s)
      const nb = own ? null : neighbourEdge(el, r, s)
      out[s.toLowerCase()] = own ? { border: own, own: true } : nb ? { border: nb, own: false } : null
    }
    return out
  }
  /**
   * How far down the painted fill reaches, as a share of `ref` px: the region's own fill covers it
   * all; else the union of painted descendants as wide as it (97%) whose colour differs from what is
   * behind them (tint: the colour of the tallest); else the surface is an ancestor's, which covers it all.
   */
  const coverage = (el, r, ref) => {
    if (hex(getComputedStyle(el).backgroundColor)) return { share: r.height / ref, tint: null }
    const behind = surfaceOf(el)
    const spans = []
    const stack = [...el.children]
    let n = 0
    while (stack.length && n++ < 400) {
      const e = /** @type {Element} */ (stack.shift())
      const q = e.getBoundingClientRect()
      if (q.width < r.width * 0.97) continue
      if (hex(getComputedStyle(e).backgroundColor) && surfaceOf(e) !== behind) spans.push([q.top, q.bottom, surfaceOf(e)])
      else stack.push(...e.children)
    }
    if (!spans.length) return { share: 1, tint: null }
    const tint = [...spans].sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0][2]
    spans.sort((a, b) => a[0] - b[0])
    let total = 0, [s0, e0] = spans[0]
    for (const [s, e] of spans.slice(1).map((x) => [x[0], x[1]])) {
      if (s > e0) { total += e0 - s0; [s0, e0] = [s, e] } else e0 = Math.max(e0, e)
    }
    return { share: (total + e0 - s0) / ref, tint }
  }
  const describe = (el, r, name, how, extra = {}, ref = r.height) => {
    const cover = coverage(el, r, Math.max(1, ref))
    const edges = edgesOf(el, r)
    const ownFill = hex(getComputedStyle(el).backgroundColor)
    const surface = surfaceOf(el)
    // 1.3.1 L-3: a panel paints its own fill or draws its own full-height edge; else it shows what is behind it
    const behind = el.parentElement ? surfaceOf(el.parentElement) : hexOf(BASE)
    const panel = ownFill || edges.left?.own || edges.right?.own || surface !== behind ? 'yes' : 'no'
    return {
    name,
    how,
    box: boxOf(r),
    share: Math.round((r.width / 1440) * 1000) / 1000,
    surface,
    ownFill,
    edges,
    spans: cover.share >= 0.95 ? 'full' : 'content',
    ...(cover.tint ? { tint: cover.tint } : {}),
    panel,
    ...extra,
    }
  }

  // 1. Landmarks. Inside main, only a sidebar-shaped nav or aside is a region (a rail); a landmark in
  // any other landmark is part of it. A horizontal nav is a bar, not a region.
  const LAND = 'header, [role=banner], nav, [role=navigation], aside, [role=complementary], main, [role=main], footer, [role=contentinfo]'
  const MAIN = 'main, [role=main]'
  const tall = (r) => r.width < W * 0.4 && r.width >= 48 && Math.min(r.bottom, H) - Math.max(r.top, 0) >= H * 0.5
  const kindOf = (el) => {
    const role = el.getAttribute('role')
    const t = el.tagName.toLowerCase()
    return role === 'banner' || (t === 'header' && !role) ? 'header' : role === 'contentinfo' || (t === 'footer' && !role) ? 'footer' : role === 'main' || (t === 'main' && !role) ? 'main' : 'side'
  }
  const found = []
  const taken = []
  const keep = (el, r, name, how, extra, ref) => {
    if (taken.some((t) => sameBox(t.r, r))) return
    taken.push({ el, r, name })
    found.push(describe(el, r, name, how, extra, ref))
  }
  for (const el of document.querySelectorAll(LAND)) {
    const r = visible(el)
    if (!r) continue
    const up = el.parentElement?.closest(LAND)
    const k = kindOf(el)
    if (up && !(up.matches(MAIN) && k === 'side' && tall(r))) continue
    if (k === 'header') keep(el, r, 'header', 'landmark', { label: clean(el.getAttribute('aria-label')) })
    else if (k === 'footer') keep(el, r, 'footer', 'landmark', { label: clean(el.getAttribute('aria-label')) })
    else if (k === 'main') keep(el, r, 'canvas', 'landmark', { label: clean(el.getAttribute('aria-label')) })
    else if (tall(r)) keep(el, r, r.left + r.width / 2 < W / 2 ? 'sidebar' : 'rail', 'landmark', { label: clean(el.getAttribute('aria-label')) })
    else if (r.top <= 2 && r.width >= W * 0.5 && r.height <= 160 && !up) keep(el, r, 'header', 'landmark', { label: clean(el.getAttribute('aria-label')) })
  }

  // 2. F-04: div soup. Where a name has no landmark: a block at least 80% of the viewport tall at
  // the left or right edge, narrower than 40%, is a sidebar or rail; a block at the top reaching the
  // right edge, at least half as wide and under 160px tall, is a header. The outermost wins.
  const has = (n) => found.some((f) => f.name === n)
  const inside = (el) => taken.some((t) => t.el.contains(el))
  const all = [...document.body.querySelectorAll('*')].slice(0, 4000)
  const want = { sidebar: !has('sidebar'), rail: !has('rail'), header: !has('header') }
  if (want.sidebar || want.rail || want.header)
    for (const el of all) {
      if (inside(el) || /^(script|style|svg|img|video|canvas|iframe|br|link|meta|template|noscript)$/i.test(el.tagName)) continue
      const r = el.getBoundingClientRect()
      if (r.width < 48 || r.height < 24) continue
      const seenH = Math.min(r.bottom, H) - Math.max(r.top, 0)
      if (seenH >= H * 0.8 && r.width < W * 0.4 && visible(el)) {
        if (want.sidebar && r.left <= 2) { keep(el, r, 'sidebar', 'inferred'); want.sidebar = false; continue }
        if (want.rail && r.right >= W - 2) { keep(el, r, 'rail', 'inferred'); want.rail = false; continue }
      }
      if (want.header && r.top >= -1 && r.top <= 2 && r.right >= W - 2 && r.width >= W * 0.5 && r.height <= 160 && visible(el)) { keep(el, r, 'header', 'inferred'); want.header = false }
    }
  // the canvas: the largest block that holds no region and overlaps none, at least a quarter of the viewport
  if (!has('canvas')) {
    let best = null, area = 0
    const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) > 4 && Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) > 4
    for (const el of all) {
      if (inside(el) || taken.some((t) => el.contains(t.el))) continue
      const r = el.getBoundingClientRect()
      const a = Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0))
      if (a <= area || a < W * H * 0.25 || taken.some((t) => overlap(t.r, r)) || !visible(el)) continue
      best = { el, r }
      area = a
    }
    if (best) keep(best.el, best.r, 'canvas', 'inferred')
  }

  // 3. Columns: 3 or more side-by-side siblings of one width (±2px), each over 200px tall. The lane
  // (their parent) is the height a column's fill is held to.
  let groups = 0
  for (const p of all) {
    if (groups >= 2 || p.children.length < 3) continue
    const kids = [...p.children].map((k) => ({ k, r: k.getBoundingClientRect() })).filter(({ r }) => r.height > 200 && r.width >= 80)
    if (kids.length < 3) continue
    const w = kids[0].r.width
    const same = kids.filter(({ r }) => near(r.width, w))
    const xs = new Set(same.map(({ r }) => Math.round(r.left)))
    if (same.length < 3 || xs.size < same.length || !visible(same[0].k)) continue
    if (taken.some((t) => t.name === 'column' && t.el.contains(p))) continue
    groups++
    const lane = p.getBoundingClientRect()
    const gap = Math.round(same[1].r.left - same[0].r.right)
    same.slice(0, 12).forEach(({ k, r }, i) => {
      taken.push({ el: k, r, name: 'column' })
      found.push(describe(k, r, 'column', 'columns', { index: i + 1, of: same.length, gap }, lane.height))
    })
  }

  // 4. Bars: tab lists anywhere, and horizontal nav rows inside the header or the canvas
  const bars = []
  const regionOf = (el) => taken.filter((t) => t.el.contains(el) && t.name !== 'column').map((t) => t.name).pop() || null
  for (const el of document.querySelectorAll('[role=tablist], nav, [role=navigation]')) {
    if (bars.length >= 12) break
    const r = visible(el)
    if (!r || bars.some((b) => b.el.contains(el) || el.contains(b.el))) continue
    const tab = el.getAttribute('role') === 'tablist'
    const where = regionOf(el)
    if (!tab && !(where === 'header' || where === 'canvas')) continue
    if (!tab && !(r.height <= 80 && r.width > r.height * 2)) continue
    bars.push({ el, kind: tab ? 'tablist' : 'nav', label: clean(el.getAttribute('aria-label')), box: boxOf(r), height: Math.round(r.height), in: where })
  }
  // 5. 1.3.1 L-2: the main content container, inside the canvas. Content is the canvas's visible
  // leaves (elements with their own text, and pictures); the container holds more than half of them.
  let container = null
  const canvasEl = taken.find((t) => t.name === 'canvas')?.el
  if (canvasEl) {
    const leaves = []
    for (const el of [canvasEl, ...canvasEl.querySelectorAll('*')].slice(0, 4000)) {
      const own = /^(img|svg|video|canvas|picture|input|textarea|select)$/i.test(el.tagName) || [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
      if (!own || el.parentElement?.closest('svg')) continue
      const q = el.getBoundingClientRect()
      if (q.width > 0 && q.height > 0) leaves.push(el)
    }
    let best = null
    if (leaves.length > 600) leaves.splice(600) // A-10 fix review (P3): capped, so a heavy page cannot stall the probe
    for (const el of [canvasEl, ...canvasEl.querySelectorAll('*')].slice(0, 1500)) {
      const q = el.getBoundingClientRect()
      const l = q.left, rm = W - q.right
      if (q.width < W * 0.5 || l < 16 || rm < 16 || !near(l, rm) || (best && q.width <= best.r.width)) continue
      if (!visible(el)) continue
      const held = leaves.filter((x) => el.contains(x)).length
      if (!leaves.length || held * 2 <= leaves.length) continue
      best = { el, r: q }
    }
    if (best) {
      const mw = getComputedStyle(best.el).maxWidth
      container = { box: boxOf(best.r), maxWidth: /^[\d.]+px$/.test(mw) ? Math.round(parseFloat(mw)) : null }
    }
  }
  return { regions: found, bars: bars.map(({ el, ...b }) => b), container }
})()
