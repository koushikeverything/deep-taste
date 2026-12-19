// @ts-check
// Runs in the page, not in Node (loop 4 U5: R-06): surface effects, read from computed styles (and,
// where the browser exposes no computed value, from readable stylesheets; cross-origin ones are
// skipped). No input events, no DOM writes, no scrolling, no storage, no network, no pixels read.
// Returns
//   { selection: { colour, background } | null,
//     scrollbar: { width, colour, webkit: { width } | null },
//     cursors: { pointer, text, custom, other, follower },
//     glass: { count, items: [{ box, blur, fill, where }] },
//     gradientBorders: { count, items: [{ box, how }] },
//     glow: { count, items: [{ box, kind, colour, blur }] },
//     blend: { [mode]: count },
//     art: [{ box, kinds: ['radial' | 'mesh' | 'conic' | 'linear' | 'noise' | 'grid' | 'dots' | 'blur-blob'], where }] }
// Boxes are document pixels [x, y, w, h]. Colours are #rrggbb (" @n%" when translucent). Custom cursor
// images and background URLs are counted, never returned.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const SX = scrollX, SY = scrollY
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0
  const cs = (el, p) => getComputedStyle(el, p)
  const rgba = (c) => {
    const m = c && String(c).match(/^(?:rgba?\(([^)]*)\)|color\(srgb ([^)]*)\))$/)
    if (!m) return null
    const [b, alpha] = (m[1] || m[2]).split('/')
    const p = b.split(/[\s,]+/).filter(Boolean).map(Number)
    const rgb = m[1] ? p.slice(0, 3) : p.slice(0, 3).map((v) => v * 255)
    const a = alpha != null ? parseFloat(alpha) : m[1] && p.length > 3 ? p[3] : 1
    return [...rgb.map((v) => Math.min(255, Math.max(0, v))), a]
  }
  const hex = (c) => {
    const v = rgba(c)
    if (!v) return null
    const h = '#' + v.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
    return v[3] < 1 ? h + ' @' + Math.round(v[3] * 100) + '%' : h
  }
  /** saturation (0–1) of an rgba array: how far from grey */
  const sat = (v) => {
    const mx = Math.max(v[0], v[1], v[2]) / 255, mn = Math.min(v[0], v[1], v[2]) / 255
    return mx === 0 ? 0 : (mx - mn) / mx
  }
  const box = (r) => [Math.round(r.left + SX), Math.round(r.top + SY), Math.round(r.width), Math.round(r.height)]
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return null
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden') return null
    return r
  }
  const all = [...document.querySelectorAll('body, body *')].filter((e) => !/^(script|style|link|meta|template|noscript|br|source)$/i.test(e.tagName)).slice(0, 5000)
  /** readable rules (cross-origin sheets throw and are skipped), flattened through @media and @supports */
  const rules = []
  const walk = (list, depth) => {
    for (const r of list) {
      if (rules.length > 20000) return
      if (r.selectorText) rules.push(r)
      else if (r.cssRules && depth < 6) try { walk(r.cssRules, depth + 1) } catch {}
    }
  }
  for (const sh of document.styleSheets) try { walk(sh.cssRules, 0) } catch {}

  // ::selection: computed on body text, else the first readable ::selection rule
  let selection = null
  const probe = document.querySelector('p, h1, h2, li') || document.body
  try {
    const s = cs(probe, '::selection')
    const bg = rgba(s.backgroundColor)
    if (bg && bg[3] > 0) selection = { colour: hex(s.color), background: hex(s.backgroundColor) }
  } catch {}
  if (!selection) {
    const r = rules.find((x) => /::selection/.test(x.selectorText))
    if (r) selection = { colour: r.style.color ? hex(r.style.color) || String(r.style.color).slice(0, 40) : null, background: r.style.backgroundColor ? hex(r.style.backgroundColor) || String(r.style.backgroundColor).slice(0, 40) : null }
  }
  // scrollbar
  const hs = cs(document.documentElement)
  const wk = rules.filter((x) => /::-webkit-scrollbar(?![-\w])/.test(x.selectorText))
  const thumb = rules.find((x) => /::-webkit-scrollbar-thumb/.test(x.selectorText))
  const scrollbar = {
    width: hs.scrollbarWidth || 'auto',
    colour: hs.scrollbarColor && hs.scrollbarColor !== 'auto' ? String(hs.scrollbarColor).split(/\s(?![^(]*\))/).map((c) => hex(c) || c.slice(0, 30)).join(' ') : null,
    webkit: wk.length || thumb ? { width: wk.map((x) => x.style.width).find(Boolean) || null, thumb: thumb ? hex(thumb.style.backgroundColor) || null : null, radius: thumb?.style.borderRadius || null } : null,
  }
  // cursors in use
  const cursors = { pointer: 0, text: 0, custom: 0, other: 0, follower: false }
  // glass, gradient borders, glow, blend, art
  const glass = [], borders = [], glow = [], art = []
  const blend = {}
  const SPLIT = /,(?![^(]*\))/
  const colourIn = (s) => (s.match(/(rgba?\([^)]*\)|color\(srgb[^)]*\)|#[0-9a-f]{3,8})/i) || [])[0]
  const glowOf = (shadow, min) => {
    if (!shadow || shadow === 'none') return null
    for (const part of shadow.split(SPLIT)) {
      if (/inset/.test(part)) continue
      const c = rgba(colourIn(part))
      const nums = part.replace(/(rgba?\([^)]*\)|color\([^)]*\))/g, '').match(/-?[\d.]+px/g) || []
      const blur = px(nums[2] || '0')
      if (c && c[3] > 0.15 && sat(c) >= 0.3 && blur >= min) return { colour: hex(colourIn(part)), blur }
    }
    return null
  }
  const artOf = (s, el, r) => {
    const kinds = []
    const bi = s.backgroundImage || 'none'
    if (bi !== 'none') {
      const radial = (bi.match(/radial-gradient\(/g) || []).length
      const small = /(^|\s|,)([1-9]|[1-5]\d|6[0-4])(\.\d+)?px/.test(s.backgroundSize || '')
      const repeating = /repeating-/.test(bi)
      if (/feTurbulence|noise|grain/i.test(bi)) kinds.push('noise')
      else if (repeating || (small && /gradient/.test(bi))) kinds.push(radial && !/linear-gradient/.test(bi) ? 'dots' : 'grid')
      else if (radial >= 2) kinds.push('mesh')
      else if (radial) kinds.push('radial')
      else if (/conic-gradient/.test(bi)) kinds.push('conic')
      else if (/linear-gradient/.test(bi) && r.height >= 200) kinds.push('linear')
    }
    const f = s.filter || ''
    const m = f.match(/blur\(([\d.]+)px\)/)
    if (m && +m[1] >= 30 && (bi !== 'none' || (rgba(s.backgroundColor)?.[3] ?? 0) > 0)) kinds.push('blur-blob')
    return kinds
  }
  // ids of SVG filters that draw grain (feTurbulence), for elements that use them through filter: url(#id)
  const grainIds = new Set([...document.querySelectorAll('filter')].filter((f) => f.querySelector('feTurbulence') && f.id).map((f) => f.id))
  for (const el of all) {
    const s = cs(el)
    const c = s.cursor
    // counted where it is set, not where it is inherited
    if (c && c !== 'auto' && c !== 'default' && !(el.parentElement && cs(el.parentElement).cursor === c)) {
      if (/url\(/.test(c)) cursors.custom++
      else if (c === 'pointer') cursors.pointer++
      else if (c === 'text') cursors.text++
      else cursors.other++
    }
    const r = shown(el)
    if (!r) continue
    if (s.position === 'fixed' && s.pointerEvents === 'none' && r.width <= 80 && r.height <= 80 && px(s.borderTopLeftRadius) >= r.width / 2 - 1) cursors.follower = true
    const wbf = /** @type {any} */ (s).webkitBackdropFilter
    const bf = s.backdropFilter && s.backdropFilter !== 'none' ? s.backdropFilter : wbf && wbf !== 'none' ? wbf : null
    if (bf && glass.length < 12) {
      const tag = el.tagName.toLowerCase()
      glass.push({ box: box(r), blur: px((bf.match(/blur\(([\d.]+)px\)/) || [])[1] || '0'), fill: hex(s.backgroundColor), where: /^(header|nav|aside|dialog|footer)$/.test(tag) ? tag : el.getAttribute('role') === 'dialog' ? 'dialog' : 'block' })
    }
    for (const p of [null, '::before', '::after']) {
      const ps = p ? cs(el, p) : s
      if (p && (ps.content === 'none' || ps.content === 'normal')) continue
      const where = p || 'self'
      if (borders.length < 12) {
        const maskImg = ps.maskImage || ps.webkitMaskImage || 'none'
        const composite = [ps.maskComposite, ps.webkitMaskComposite].join(' ')
        const how = /gradient/.test(ps.borderImageSource || '') ? 'border-image'
          : /gradient/.test(maskImg) && /exclude|xor|destination-out|subtract/.test(composite) && /gradient/.test(ps.backgroundImage) ? 'mask'
          : /border-box/.test(ps.backgroundClip) && /padding-box/.test(ps.backgroundClip) && /gradient/.test(ps.backgroundImage) && px(ps.borderTopWidth) > 0 ? 'background-clip' : null
        if (how) borders.push({ box: box(r), how, where })
      }
      if (glow.length < 12) {
        const g = glowOf(ps.boxShadow, 20) ? { kind: 'box-shadow', ...glowOf(ps.boxShadow, 20) } : glowOf(ps.textShadow, 8) ? { kind: 'text-shadow', ...glowOf(ps.textShadow, 8) } : /drop-shadow/.test(ps.filter) && glowOf(ps.filter.replace(/drop-shadow\(([^()]*(\([^)]*\))?[^()]*)\)/g, '$1'), 8) ? { kind: 'drop-shadow', ...glowOf(ps.filter.replace(/drop-shadow\(([^()]*(\([^)]*\))?[^()]*)\)/g, '$1'), 8) } : null
        if (g) glow.push({ box: box(r), ...g, where })
      }
      if (art.length < 30 && r.width >= 120 && r.height >= 80) {
        const kinds = artOf(ps, el, r)
        const ref = (String(ps.filter).match(/url\(["']?[^#)]*#([^"')]+)/) || [])[1]
        if (ref && grainIds.has(ref)) kinds.push('noise')
        if (kinds.length) art.push({ box: box(r), kinds, where })
      }
    }
    for (const [k, v] of [['mix', s.mixBlendMode], ['background', s.backgroundBlendMode]])
      for (const mode of String(v || 'normal').split(',').map((x) => x.trim()))
        if (mode && mode !== 'normal') blend[`${k}:${mode}`] = (blend[`${k}:${mode}`] || 0) + 1
  }
  // grain drawn by an inline SVG filter (feTurbulence)
  for (const t of document.querySelectorAll('feTurbulence')) {
    const svg = t.closest('svg')
    const used = svg && shown(svg)
    if (used && used.width >= 120 && used.height >= 80 && art.length < 30) art.push({ box: box(used), kinds: ['noise'], where: 'svg' })
  }
  return {
    selection,
    scrollbar,
    cursors,
    glass: { count: glass.length, items: glass },
    gradientBorders: { count: borders.length, items: borders },
    glow: { count: glow.length, items: glow },
    blend,
    art,
  }
})()
