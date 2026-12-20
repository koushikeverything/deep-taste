// @ts-check
// Runs in the page, not in Node (loop 4 U5: R-07, F-05, W7): the style of the page's imagery and media,
// never the assets. Reads element boxes, attributes and computed styles only: no pixels (no
// getContext, no canvas reads, no image decoding), no downloads, no input, no DOM writes, no scrolling.
// Returns
//   { counts: { img, svg, video, canvas, iframe, lottie, rive, model, spline },
//     items: [{ tag, box, format, natural, ratio, aspect, fit, radius, border, shadow, mask, clip, filter, frame, guess, basis, fills? }],
//     videos: [{ box, poster, controls, autoplay, loop, muted, playsinline, play }],
//     overlays: number,                 // play buttons drawn over a still (video opens in an overlay)
//     drawn: [{ kind, box, share, engine }], libraries: string[],
//     logos: { count, height, width, monochrome, how } | null,
//     spots: number }                   // small illustrations inside cards
// - format: from currentSrc's data: type or file extension (jpg, png, webp, avif, gif, svg), 'inline-svg', or null.
// - guess: photo | illustration | screenshot | 3d | abstract | icon | logo | unknown, a suggestion with
//   its basis; the agent confirms it by looking at a crop (R-07).
// - frame: 'browser' (a frame with three small round dots), 'device' (a phone-shaped rounded frame),
//   'card' (a padded rounded frame with a border or shadow), or null.
// - drawn: canvas, Lottie, Rive, Spline and <model-viewer>; engine from the canvas's data-engine
//   attribute and library globals (THREE, PIXI, BABYLON, lottie, rive), read and never called.
// Page strings (URLs, alt text) are never returned; a URL only yields its format.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const W = innerWidth, H = innerHeight, SX = scrollX, SY = scrollY
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0
  const cs = (el) => getComputedStyle(el)
  const box = (r) => [Math.round(r.left + SX), Math.round(r.top + SY), Math.round(r.width), Math.round(r.height)]
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return null
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden') return null
    return r
  }
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const NAMED = [[1, 1], [4, 3], [3, 2], [16, 9], [21, 9], [2, 1], [3, 4], [2, 3], [9, 16], [4, 5], [5, 4]]
  const aspectOf = (w, h) => {
    if (!w || !h) return null
    const r = w / h
    const n = NAMED.find(([a, b]) => Math.abs(r - a / b) / (a / b) < 0.02)
    if (n) return `${n[0]}:${n[1]}`
    const g = gcd(Math.round(w), Math.round(h))
    return Math.round(w) / g <= 32 ? `${Math.round(w) / g}:${Math.round(h) / g}` : `${Math.round(r * 100) / 100}:1`
  }
  const formatOf = (url) => {
    if (!url) return null
    const d = String(url).match(/^data:image\/([a-z0-9+.-]+)/i)
    if (d) return d[1].toLowerCase().replace('svg+xml', 'svg').replace('jpeg', 'jpg')
    const m = String(url).split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)
    const ext = m ? m[1].toLowerCase().replace('jpeg', 'jpg') : null
    return ext && /^(jpg|png|webp|avif|gif|svg|jxl|bmp|ico|heic)$/.test(ext) ? ext : null
  }
  const shadowOf = (s) => (s.boxShadow && s.boxShadow !== 'none' ? 'yes' : null)
  const borderOf = (s) => (px(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none' ? `${px(s.borderTopWidth)}px ${s.borderTopStyle}` : null)
  /** a frame around el: browser chrome (three small round dots), a phone, or a padded card */
  const frameOf = (el, r) => {
    for (let a = el.parentElement, d = 0; a && d < 4 && a !== document.body; a = a.parentElement, d++) {
      const q = a.getBoundingClientRect()
      const s = cs(a)
      const pad = [r.left - q.left, q.right - r.right, r.top - q.top, q.bottom - r.bottom]
      if (pad.some((p) => p < -1) || pad.some((p) => p > 80)) continue
      const dots = [...a.querySelectorAll('*')].slice(0, 60).filter((k) => {
        if (k === el || k.contains(el)) return false
        const b = k.getBoundingClientRect()
        return b.width >= 6 && b.width <= 16 && Math.abs(b.width - b.height) <= 1 && px(cs(k).borderTopLeftRadius) >= b.width / 2 - 1 && b.bottom <= r.top + 2
      })
      if (dots.length >= 3) return 'browser'
      const radius = px(s.borderTopLeftRadius)
      const tallish = q.height / q.width
      if (radius >= 24 && tallish >= 1.8 && tallish <= 2.4) return 'device'
      if (radius >= 8 && (borderOf(s) || shadowOf(s)) && pad.every((p) => p >= 4)) return 'card'
    }
    return null
  }
  const svgFills = (svg) => {
    const set = new Set()
    for (const e of [svg, ...svg.querySelectorAll('*')].slice(0, 400)) {
      const s = cs(e)
      for (const v of [s.fill, s.stroke]) if (v && v !== 'none' && !/^url/.test(v)) set.add(v)
    }
    return set.size
  }
  // logos: rows of 4+ small pictures of one height
  const smalls = []
  const items = []
  const counts = { img: 0, svg: 0, video: 0, canvas: 0, iframe: 0, lottie: 0, rive: 0, model: 0, spline: 0 }
  const els = [...document.querySelectorAll('img, svg, video, canvas, iframe, lottie-player, dotlottie-player, dotlottie-wc, rive-canvas, model-viewer, spline-viewer, [data-lottie], [data-animation-path]')].slice(0, 800)
  for (const el of els) {
    const tag = el.tagName.toLowerCase()
    if (tag === 'svg' && el.parentElement?.closest('svg, lottie-player, dotlottie-player, [data-lottie], [data-animation-path]')) continue
    const r = shown(el)
    if (!r) continue
    if (tag === 'img') counts.img++
    else if (tag === 'svg') counts.svg++
    else if (tag === 'video') counts.video++
    else if (tag === 'canvas') counts.canvas++
    else if (tag === 'iframe') counts.iframe++
    else if (/lottie/.test(tag) || el.hasAttribute('data-lottie') || el.hasAttribute('data-animation-path')) counts.lottie++
    else if (/rive/.test(tag)) counts.rive++
    else if (tag === 'model-viewer') counts.model++
    else if (tag === 'spline-viewer') counts.spline++
    if (r.width <= 260 && r.height >= 12 && r.height <= 80 && r.width >= r.height * 0.8 && (tag === 'img' || tag === 'svg')) smalls.push({ el, r })
    if (items.length >= 60) continue
    const s = cs(el)
    const m = /** @type {any} */ (el)
    const src = tag === 'img' ? m.currentSrc || el.getAttribute('src') : tag === 'video' ? m.currentSrc || el.getAttribute('poster') : null
    const format = tag === 'svg' ? 'inline-svg' : formatOf(src)
    const natural = tag === 'img' && m.naturalWidth ? [m.naturalWidth, m.naturalHeight] : tag === 'video' && m.videoWidth ? [m.videoWidth, m.videoHeight] : null
    const frame = r.width >= 120 ? frameOf(el, r) : null
    const fills = tag === 'svg' ? svgFills(el) : undefined
    items.push({ el, tag, r, format, natural, frame, fills, s })
  }
  // libraries and engines, read from globals and attributes (never called)
  const g = /** @type {any} */ (window)
  const libraries = []
  if (g.THREE) libraries.push('three')
  if (g.PIXI) libraries.push('pixi')
  if (g.BABYLON) libraries.push('babylon')
  if (g.lottie || g.bodymovin || customElements.get('lottie-player') || customElements.get('dotlottie-player') || counts.lottie) libraries.push('lottie')
  if (g.rive || counts.rive) libraries.push('rive')
  if (counts.spline || customElements.get('spline-viewer')) libraries.push('spline')
  if (counts.model) libraries.push('model-viewer')
  const logoSet = new Set()
  let logos = null
  for (const a of smalls) {
    const row = smalls.filter((b) => Math.abs(b.r.top - a.r.top) <= 8 && Math.abs(b.r.height - a.r.height) <= 6)
    if (row.length < 4 || (logos && logos.count >= row.length)) continue
    row.forEach((b) => logoSet.add(b.el))
    const mid = (xs) => [...xs].sort((p, q) => p - q)[Math.floor(xs.length / 2)]
    // monochrome: a grey or flattening filter, or reduced opacity, on every logo or on their row
    const filters = row.map((b) => {
      let f = '', o = 1
      for (let e = b.el; e && e !== document.body; e = e.parentElement) {
        const s = cs(e)
        if (s.filter && s.filter !== 'none') f += ' ' + s.filter
        o *= +s.opacity
      }
      return { f, o }
    })
    const how = filters.every((x) => /grayscale\((1|100%)\)/.test(x.f)) ? 'grayscale' : filters.every((x) => /brightness\(0/.test(x.f) || /invert\(/.test(x.f)) ? 'brightness' : null
    const single = row.every((b) => b.el.tagName.toLowerCase() === 'svg') && new Set(row.flatMap((b) => [...b.el.querySelectorAll('*')].map((k) => cs(k).fill).filter((v) => v && v !== 'none'))).size === 1
    const faded = filters.every((x) => x.o < 1)
    logos = { count: row.length, height: Math.round(mid(row.map((b) => b.r.height))), width: Math.round(mid(row.map((b) => b.r.width))), monochrome: !!(how || single), how: how || (single ? 'single-fill' : null), opacity: faded ? Math.round(Math.min(...filters.map((x) => x.o)) * 100) / 100 : 1 }
  }
  const drawn = []
  const out = items.map(({ el, tag, r, format, natural, frame, fills, s }) => {
    let guess = 'unknown', basis = ''
    const engine = tag === 'canvas' ? String(el.getAttribute('data-engine') || '').replace(/[^\w .-]/g, '').slice(0, 40) || null : null
    const big = r.width >= 120 && r.height >= 120
    if (logoSet.has(el)) { guess = 'logo'; basis = 'one of a row of small same-height pictures' }
    else if (r.width <= 48 && r.height <= 48) { guess = 'icon'; basis = 'at most 48px' }
    else if (tag === 'model-viewer' || (tag === 'canvas' && (/three|babylon/i.test(engine || '') || g.THREE || g.BABYLON) && big)) { guess = '3d'; basis = tag === 'model-viewer' ? '<model-viewer>' : `a WebGL canvas (${engine || libraries.filter((l) => /three|babylon/.test(l)).join(', ')})` }
    else if (tag === 'video') { guess = 'unknown'; basis = format ? `video (poster ${format})` : 'video' }
    else if (frame === 'browser' || frame === 'device') { guess = 'screenshot'; basis = `inside a ${frame} frame` }
    else if (tag === 'canvas' || /lottie|rive|spline/.test(tag) || el.hasAttribute('data-lottie')) { guess = 'abstract'; basis = 'drawn at run time' }
    else if (format === 'svg' || (tag === 'svg' && (fills ?? 0) >= 2)) { guess = 'illustration'; basis = format === 'svg' ? 'an SVG file' : `inline SVG, ${fills} colours` }
    else if (format === 'jpg' || format === 'avif' || format === 'webp' || format === 'heic') { guess = 'photo'; basis = `${format}, a photographic format` }
    else if (format === 'png' && frame === 'card') { guess = 'screenshot'; basis = 'png in a card frame' }
    else if (format === 'png' || format === 'gif') { guess = 'unknown'; basis = `${format}: photo, screenshot or illustration (look at the crop)` }
    if (tag === 'canvas' || /lottie|rive|spline|model-viewer/.test(tag) || el.hasAttribute('data-lottie') || el.hasAttribute('data-animation-path'))
      if (drawn.length < 12) drawn.push({ kind: tag === 'canvas' ? 'canvas' : /lottie/.test(tag) || el.hasAttribute('data-lottie') || el.hasAttribute('data-animation-path') ? 'lottie' : /rive/.test(tag) ? 'rive' : tag === 'spline-viewer' ? 'spline' : 'model-viewer', box: box(r), share: Math.round(((Math.min(r.width, W) * Math.min(r.height, H)) / (W * H)) * 100) / 100, engine })
    const mask = s.maskImage && s.maskImage !== 'none' ? 'mask' : s.webkitMaskImage && s.webkitMaskImage !== 'none' ? 'mask' : null
    return {
      tag, box: box(r), format, natural,
      ratio: Math.round((r.width / r.height) * 100) / 100,
      aspect: aspectOf(r.width, r.height),
      fit: tag === 'img' || tag === 'video' ? s.objectFit : null,
      radius: px(s.borderTopLeftRadius),
      border: borderOf(s),
      shadow: shadowOf(s),
      mask,
      clip: s.clipPath && s.clipPath !== 'none' ? String(s.clipPath).replace(/\(.*$/, '') : null,
      filter: s.filter && s.filter !== 'none' ? String(s.filter).replace(/url\([^)]*\)/g, 'url()').slice(0, 80) : null,
      frame, guess, basis,
      ...(fills !== undefined ? { fills } : {}),
    }
  })
  // videos and how they play
  const videos = [...document.querySelectorAll('video')].slice(0, 12).map((v) => {
    const r = shown(v)
    if (!r) return null
    return { box: box(r), poster: v.hasAttribute('poster'), controls: v.hasAttribute('controls'), autoplay: v.hasAttribute('autoplay'), loop: v.hasAttribute('loop'), muted: v.hasAttribute('muted') || v.muted, playsinline: v.hasAttribute('playsinline'), play: 'inline' }
  }).filter(Boolean)
  // overlays: a play control centred over a still picture
  let overlays = 0
  for (const b of [...document.querySelectorAll('button, a[href], [role=button]')].slice(0, 400)) {
    const r = shown(b)
    if (!r || r.width > 160 || r.height > 160) continue
    const label = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('class') || '') + ' ' + (b.textContent || '').slice(0, 40)
    if (!/play|watch|video/i.test(label)) continue
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    const under = [...document.querySelectorAll('img, picture, video')].some((im) => {
      if (im === b || b.contains(im)) return false
      const q = im.getBoundingClientRect()
      return q.width >= r.width * 2 && Math.abs(q.left + q.width / 2 - cx) <= q.width * 0.15 && Math.abs(q.top + q.height / 2 - cy) <= q.height * 0.15
    })
    if (under) overlays++
  }
  for (const f of document.querySelectorAll('iframe')) {
    const src = f.getAttribute('src') || ''
    const r = shown(f)
    if (r && /youtube|youtu\.be|vimeo|wistia|loom/i.test(src) && videos.length < 12) videos.push({ box: box(r), poster: false, controls: true, autoplay: /autoplay=1/.test(src), loop: /loop=1/.test(src), muted: /mute=1|muted=1/.test(src), playsinline: false, play: 'embed' })
  }
  // spot illustrations: small SVG pictures inside blocks that also hold text
  let spots = 0
  for (const it of items) {
    if (logoSet.has(it.el) || it.r.width < 32 || it.r.width > 240 || it.r.height > 240) continue
    if (!(it.format === 'svg' || (it.tag === 'svg' && (it.fills ?? 0) >= 2))) continue
    const card = it.el.parentElement
    if (card && (card.textContent || '').trim().length >= 12) spots++
  }
  return { counts, items: out, videos, overlays, drawn, libraries, logos, spots }
})()
