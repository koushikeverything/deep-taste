// @ts-check
// Runs in the page, not in Node (loop 4 U2: R-03, R-04, R-08, F-07): the page split into sections,
// read from layout and computed styles only (no input events, no DOM writes, no scrolling, no storage,
// no network). Boxes are in document pixels [x, y, w, h] (the viewport box plus scroll offset).
// Returns
//   { page: { width, height, viewport: [w, h] },
//     header: { box, height, sticky, announcement, navItems, cta, logo, theme } | null,
//     sections: [{ index, box, how, tag, pad: [top, bottom], theme, surface, background, bleed, contentWidth,
//                  grid, dividers, features, hero? }],
//     (a section's and the header's `outline`: texts, pills, buttons, cards and media, as measures; A-09)
//     footer: { box, columns, links, legal, theme } | null }
// - The split: landmarks (header, main, footer), full-width blocks, background or theme changes and
//   large vertical gaps. Wrappers (blocks that paint nothing and have no vertical padding) are opened;
//   a heading-only intro block joins the block after it; a short trailing block joins the one before.
//   Works on div-only pages: nothing depends on section tags.
// - features are counts and measures, never text: lib/sections.mjs:classify turns them into a type.
// - Page strings appear only as counts or pattern hits (price, ©, question marks); none is returned.
// - 1.4.3: called with menu, it returns only the menu open over the page, as measures: { box, surface, theme, links, outline } or null.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
((menu) => {
  const W = innerWidth, H = innerHeight, SX = scrollX, SY = scrollY
  const html = document.documentElement, body = document.body
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0
  // colour forms as page/digest.js reads them: Chrome keeps oklch(), lab() and color() in computed styles (Tailwind v4)
  const enc = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) // linear → sRGB
  const dec = (v) => (Math.abs(v) <= 0.04045 ? v / 12.92 : Math.sign(v) * Math.pow((Math.abs(v) + 0.055) / 1.055, 2.4))
  const mul = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2])
  const XYZ_TO_LIN = [[3.2409699, -1.5373832, -0.4986108], [-0.9692436, 1.8759675, 0.0415551], [0.0556301, -0.203977, 1.0569715]]
  const P3_TO_XYZ = [[0.4865709, 0.2656677, 0.1982173], [0.2289746, 0.6917385, 0.0792869], [0, 0.0451134, 1.0439444]]
  const D50_TO_D65 = [[0.9554734, -0.0230985, 0.0632593], [-0.0283697, 1.0099955, 0.0210414], [0.0123014, -0.0205077, 1.3303659]]
  const fromXyz = (xyz) => mul(XYZ_TO_LIN, xyz).map(enc)
  const fromOklab = (L, a, b) => {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3)
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(enc)
  }
  const fromLab = (L, a, b) => {
    const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
    const f = (t) => (t > 6 / 29 ? t * t * t : 3 * (6 / 29) * (6 / 29) * (t - 4 / 29))
    return fromXyz(mul(D50_TO_D65, [0.96422 * f(fx), f(fy), 0.82521 * f(fz)]))
  }
  const polar = (c, h) => [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)]
  const rgba = (c) => {
    const m = c && String(c).match(/^\s*(rgba?|color|oklch|oklab|lch|lab)\(([^)]*)\)\s*$/)
    if (!m) return null
    const num = (v) => (v === 'none' ? 0 : v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v))
    const [b, alpha] = m[2].split('/')
    const p = b.split(/[\s,]+/).filter(Boolean)
    let a = alpha != null ? num(alpha.trim()) : 1
    let rgb
    if (/^rgb/.test(m[1])) {
      if (alpha == null && p.length > 3) a = num(p[3])
      return [...p.slice(0, 3).map((v) => Math.min(255, Math.max(0, +v))), a]
    }
    const L = m[1] === 'color' ? 0 : num(p[0]) * (/^l/.test(m[1]) && p[0].endsWith('%') ? 100 : 1)
    if (m[1] === 'color') {
      const space = p.shift()
      const v = p.slice(0, 3).map(num)
      if (space === 'srgb') rgb = v
      else if (space === 'srgb-linear') rgb = v.map(enc)
      else if (space === 'display-p3') rgb = fromXyz(mul(P3_TO_XYZ, v.map(dec)))
      else return null
    } else if (m[1] === 'oklab') rgb = fromOklab(L, num(p[1]), num(p[2]))
    else if (m[1] === 'oklch') rgb = fromOklab(L, ...polar(num(p[1]), num(p[2])))
    else if (m[1] === 'lab') rgb = fromLab(L, num(p[1]), num(p[2]))
    else rgb = fromLab(L, ...polar(num(p[1]), num(p[2])))
    return [...rgb.map((v) => Math.min(255, Math.max(0, v * 255))), a]
  }
  const hexOf = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  const lum = (c) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
  }
  const fromHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const cs = (el, p) => getComputedStyle(el, p)
  const scheme = cs(html).colorScheme || ''
  const BASE = /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches) ? [18, 18, 18, 1] : [255, 255, 255, 1]
  const surfaceOf = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(cs(e).backgroundColor)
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
  const ownFill = (el) => {
    const c = rgba(cs(el).backgroundColor)
    return c && c[3] > 0.05 ? c : null
  }
  const SKIP = /^(script|style|link|meta|template|noscript|br|wbr|head|title|source|track|param)$/i
  const MEDIA = /^(img|picture|video|canvas|svg|iframe|object|embed|model-viewer|lottie-player|dotlottie-player|spline-viewer)$/i
  const rect = (el) => el.getBoundingClientRect()
  const docBox = (r) => [Math.round(r.left + SX), Math.round(r.top + SY), Math.round(r.width), Math.round(r.height)]
  const shown = (el) => {
    if (SKIP.test(el.tagName)) return null
    const r = rect(el)
    if (r.width < 2 || r.height < 2) return null
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return null
    // closed <details> content and content-visibility: hidden subtrees keep a box but are not drawn
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) return null
    return r
  }
  /** rows: items grouped by vertical overlap (an item joins a row when it overlaps the row's first item by half its height) */
  const rowsOf = (items) => {
    const rows = []
    for (const it of [...items].sort((a, b) => a.r.top - b.r.top)) {
      const row = rows.find((rw) => Math.min(rw[0].r.bottom, it.r.bottom) - Math.max(rw[0].r.top, it.r.top) >= Math.min(rw[0].r.height, it.r.height) * 0.5)
      if (row) row.push(it)
      else rows.push([it])
    }
    return rows
  }
  const windowed = (el) => /^\d/.test(el.getAttribute('data-taste-unroll') || '')
  // 1.4.5: the window a page scrolls in, unrolled by page/unroll.js, is the page's flow wherever it is placed
  const outOfFlow = (el) => /^(fixed|absolute)$/.test(cs(el).position) && !windowed(el)
  const LIMIT = 3000
  const desc = (el) => [...el.querySelectorAll('*')].slice(0, LIMIT)
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim()
  const wordCount = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length
  const PRICE = /(^|[^\w])([$€£¥₹]\s?\d[\d.,]*|\d[\d.,]*\s?(€|£|USD|EUR|GBP|kr|zł)(?![a-z]))/i
  const NUMBERISH = /^[\s~≈<>]*[$€£]?\d[\d.,]*\s*(%|\+|[kKmMbB]\+?|x|×|ms|s|h)?\+?[\s*]*$/

  // ---- header and announcement bar (R-08) ----
  const LANDHEAD = 'header, [role=banner]'
  const LANDFOOT = 'footer, [role=contentinfo]'
  const topLevel = (el, sel) => !el.parentElement?.closest(sel + ', article, section, main, [role=main]')
  const linksIn = (el) => [...el.querySelectorAll('a[href], [role=link]')].filter((a) => shown(a))
  let headerEl = [...document.querySelectorAll(LANDHEAD)].find((el) => {
    const r = shown(el)
    return r && topLevel(el, LANDHEAD) && r.top + SY <= 80 && r.width >= W * 0.6
  }) || null
  // 1.4.3: how surely a button opens the menu: 3 by its name or what it controls, 2 by its id or class, 1 when it only opens something; 0 for another tool of the header
  const menuSure = (b) => {
    const name = [b.getAttribute('aria-label') || '', b.getAttribute('title') || '', (b.textContent || '').trim().slice(0, 30)].join(' '), own = [b.id, typeof b.className === 'string' ? b.className : ''].join(' ')
    const MENUISH = /menu|navigation|\bnav\b|burger|drawer/i, OTHER = /search|cart|\bbag\b|basket|account|profile|log ?in|sign ?in|language|locale|country|currency|theme|wishlist|favou?rite/i
    if (/\b(?:main |site |mobile )?(?:menu|navigation)\b|burger/i.test(name) && !OTHER.test(name)) return 3
    if (OTHER.test(name + ' ' + own + ' ' + (b.getAttribute('aria-controls') || ''))) return 0
    return MENUISH.test(name + ' ' + (b.getAttribute('aria-controls') || '')) ? 3 : MENUISH.test(own) ? 2 : b.hasAttribute('aria-expanded') && !(b.textContent || '').trim() ? 1 : 0
  }
  const isMenuButton = (b) => menuSure(b) > 1
  const menuButtonIn = (el) => [...el.querySelectorAll('button, [role=button], summary, a[href^="#"], a:not([href])')].filter((b) => { const r = shown(b); return r && r.width <= 160 && r.height <= 90 }).map((b) => ({ b, sure: menuSure(b) })).filter((x) => x.sure).sort((x, y) => y.sure - x.sure)[0]?.b ?? null
  // 1.4.3: the site's mark, linked to its front page
  const homeMark = (el) => [...el.querySelectorAll('a[href]')].slice(0, 60).find((a) => {
    if (!shown(a) || !a.querySelector('svg, img') || a.getAttribute('href').includes('#') || isMenuButton(a)) return false
    try { const u = new URL(a.getAttribute('href'), location.href); return u.hostname.replace(/^www\./, '') === location.hostname.replace(/^www\./, '') && /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/i.test(u.pathname) } catch { return false }
  }) || null
  const barAt = (el) => { const r = shown(el); return r && r.top + SY <= 120 && r.top + SY > -4 && r.width >= W * 0.6 && r.height >= 24 && r.height <= 200 ? r : null }
  const blocks = () => [...body.querySelectorAll('div, nav, section, header')].slice(0, LIMIT)
  // no header landmark: the bar that holds the mark and the links, or the button to them. A thin strip of offers above it is not the header
  if (!headerEl) headerEl = blocks().find((el) => barAt(el) && homeMark(el) && (linksIn(el).length >= 3 || menuButtonIn(el)) && !el.querySelector('h1, main')) || null
  if (!headerEl) {
    // div-only page: the first block at the top, at least 60% wide, at most 200px tall, holding 3+ links
    for (const el of [...body.querySelectorAll('div, nav')].slice(0, LIMIT)) {
      const r = shown(el)
      if (!r || r.top + SY > 80 || r.width < W * 0.6 || r.height > 200 || r.height < 24) continue
      if (linksIn(el).length < 3) continue
      headerEl = el
      break
    }
  }
  // 1.4.3: on a phone the links are in a menu: the bar at the top is the block that holds the menu button, and a link beside it
  if (!headerEl && W <= 800) headerEl = blocks().find((el) => barAt(el) && el.querySelector('a[href]') && menuButtonIn(el)) || null
  // the strip above a header that was found by its mark: no section of the page
  const stripEl = headerEl && !headerEl.matches(LANDHEAD) ? blocks().find((el) => { const q = barAt(el), h = rect(headerEl); return q && !el.contains(headerEl) && !headerEl.contains(el) && q.width >= W * 0.9 && q.height <= 56 && q.bottom <= h.top + 24 && q.top + SY <= 8 && !!(el.textContent || '').trim() }) || null : null
  let footerEl = [...document.querySelectorAll(LANDFOOT)].reverse().find((el) => shown(el) && topLevel(el, LANDFOOT)) || null
  const pageH = Math.max(html.scrollHeight, body.scrollHeight)

  // ---- the split (R-03) ----
  const isWrapper = (el, r) => {
    const s = cs(el)
    if (ownFill(el) && surfaceOf(el) !== (el.parentElement ? surfaceOf(el.parentElement) : hexOf(BASE))) return false
    if (s.backgroundImage !== 'none') return false
    if (px(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none') return false
    return px(s.paddingTop) + px(s.paddingBottom) < 16 || r.height > H * 2.5
  }
  // 1.4.4: a display: contents wrapper has no box of its own: what it holds stands in its place
  const kidsOf = (el, n = 0) => [...el.children].flatMap((k) => (n < 6 && !SKIP.test(k.tagName) && cs(k).display === 'contents' ? kidsOf(k, n + 1) : [k]))
  const blockKids = (el) => kidsOf(el).map((k) => ({ k, r: shown(k) })).filter(({ k, r }) => r && r.height >= 24 && !(outOfFlow(k) && k !== headerEl))
  const headingIn = (el) => el.matches('h1, h2, h3, h4, h5, h6, [role=heading]') || !!el.querySelector('h1, h2, h3, h4, h5, h6, [role=heading]')
  /** 1.4.4: one of a row: a box of its kind beside it (a slide, a card), up to the section el; its fill and width are not the band's */
  const inRow = (d, el) => {
    for (let k = d; k && k !== el; k = k.parentElement) {
      const q = rect(k)
      // its nearest neighbours only: a list can hold thousands
      const near = []
      for (let x = k.previousElementSibling, i = 0; x && i < 3; x = x.previousElementSibling, i++) near.push(x)
      for (let x = k.nextElementSibling, i = 0; x && i < 3; x = x.nextElementSibling, i++) near.push(x)
      if (near.some((x) => { if (x.tagName !== k.tagName) return false; const z = shown(x); return !!z && Math.abs(z.top - q.top) < 24 && Math.abs(z.width - q.width) <= q.width * 0.25 && (z.left >= q.right - 2 || z.right <= q.left + 2) })) return true
    }
    return false
  }
  // 1.4.4: words or a button laid over the box (a hero's text on its picture): opened, only the picture would be left
  const laidOver = (el, r, kids) => r.height <= H * 1.6 && [...el.children].some((k) => {
    const q = k !== headerEl && outOfFlow(k) && cs(k).position === 'absolute' && shown(k)
    if (!q || q.bottom <= r.top || q.top >= r.bottom || q.right <= r.left || q.left >= r.right) return false
    if (!(k.textContent || '').trim() && !k.matches('button, a[href]') && !k.querySelector('button, a[href]')) return false
    return (q.width >= r.width * 0.5 && q.height >= r.height * 0.5) || (kids.length === 1 && (MEDIA.test(kids[0].k.tagName) || (!!kids[0].k.querySelector('img, video, picture, canvas') && !(kids[0].k.textContent || '').trim())))
  })
  const shouldOpen = (el, r) => {
    if (el.matches('main, [role=main]')) return true
    if (windowed(el)) return true // 1.4.5: the window the page scrolls in, painted or not
    const kids = blockKids(el)
    if (laidOver(el, r, kids)) return false
    // a text flow (an article body) is one section: most of its children are prose elements
    const prose = kids.filter(({ k }) => /^(p|h[1-6]|ul|ol|dl|pre|blockquote|figure|table|hr)$/i.test(k.tagName)).length
    if (kids.length >= 3 && prose >= kids.length * 0.5 && !el.querySelector(':scope > section')) return false
    if (kids.length === 1) return isWrapper(el, r) && !MEDIA.test(kids[0].k.tagName) && kids[0].r.height >= r.height * 0.85
    // 1.4.5: a low row (a trail, a tag) over one block of many screens: the block is the page, and opens in its turn
    const inner = r.width - px(cs(el).paddingLeft) - px(cs(el).paddingRight)
    // not a heading over its own list, and not over blocks of one size: those are a section's
    const parts = (k) => blockKids(k).filter(({ r: q }) => q.height >= 120).map(({ r: q }) => q.height)
    const set = (k) => { const v = blockKids(k).filter(({ r: q }) => q.height >= 120).map((x) => x.k); return v.length >= 4 && v[0].tagName !== 'SECTION' && v.every((x) => x.tagName === v[0].tagName && x.className === v[0].className) }
    const unlike = (k) => { if (set(k)) return false; const v = parts(k); return v.length === 1 || (v.length >= 2 && Math.max(...v) > Math.min(...v) * 1.5) }
    if (r.height > H * 2.5 && !el.matches('section, article') && isWrapper(el, r) && kids.some(({ k, r: q }) => q.height >= r.height * 0.9 && unlike(k)) && !kids.some(({ k, r: q }) => q.height < r.height * 0.9 && headingIn(k)) && kids.some(({ k, r: q }) => q.height >= r.height * 0.9 && q.width >= inner * 0.9 && !MEDIA.test(k.tagName) && shouldOpen(k, q))) return true
    const bands = kids.filter(({ r: q }) => q.width >= r.width * 0.9)
    if (bands.length < 2) return false
    // 1.4.4: slides, side by side or on top of one another, are one section
    if (bands.every(({ r: q }) => Math.abs(q.top - bands[0].r.top) < Math.min(q.height, bands[0].r.height) * 0.5)) return false
    // theme changes inside: two bands that paint different colours
    const fills = new Set(bands.filter(({ k, r: q }) => q.height >= 120 && ownFill(k)).map(({ k }) => surfaceOf(k)))
    if (fills.size >= 2) return true
    if (!isWrapper(el, r)) {
      // a large vertical gap between two tall bands that each hold a heading
      for (let i = 1; i < bands.length; i++) {
        const a = bands[i - 1], b = bands[i]
        if (b.r.top - a.r.bottom >= 96 && a.r.height >= 120 && b.r.height >= 120 && headingIn(a.k) && headingIn(b.k)) return true
      }
      // 1.4.4: a painted box over many screens that holds unlike tall bands is the page's ground, not a section
      const tall = bands.filter(({ r: q }) => q.height >= 300).map(({ r: q }) => q.height)
      return r.height > H * 2.5 && tall.length >= 2 && Math.max(...tall) > Math.min(...tall) * 1.25
    }
    return bands.filter(({ k, r: q }) => q.height >= 120 || ownFill(k) || /^(section|article|aside|header|footer)$/i.test(k.tagName)).length >= 2
  }
  /** @type {Element[][]} */
  const groups = []
  let nested = 0
  const visit = (el, depth) => {
    for (const { k, r } of blockKids(el)) {
      if (groups.length >= 60) return
      if (k === headerEl || k === footerEl || k === stripEl) continue
      if (stripEl && k.contains(stripEl) && r.height <= 200) { visit(k, depth + 1); continue }
      if ((headerEl && k.contains(headerEl)) || (footerEl && k.contains(footerEl))) { visit(k, depth + (windowed(k) && nested++ < 60 ? 0 : 1)); continue }
      if (headerEl && headerEl.contains(k)) continue
      // 1.4.5: the boxes around a page's own window do not use up the depth
      if (depth < 12 && shouldOpen(k, r)) { visit(k, depth + (windowed(k) && nested++ < 60 ? 0 : 1)); continue }
      groups.push([k])
    }
  }
  visit(body, 0)

  // headingOnly: a short block that holds a heading and little else (an intro)
  const headingOnly = (els) => {
    const r = unionRect(els)
    if (r.height > 260) return false
    if (!els.some(headingIn)) return false
    const media = els.reduce((n, e) => n + [...e.querySelectorAll('img, video, canvas, picture, iframe, form, input')].length, 0)
    const words = els.reduce((n, e) => n + wordCount(e.textContent || ''), 0)
    return media === 0 && words <= 60
  }
  function unionRect(els) {
    let t = Infinity, l = Infinity, b = -Infinity, rr = -Infinity
    for (const e of els) {
      const q = rect(e)
      t = Math.min(t, q.top); l = Math.min(l, q.left); b = Math.max(b, q.bottom); rr = Math.max(rr, q.right)
    }
    return { top: t, left: l, bottom: b, right: rr, width: rr - l, height: b - t }
  }
  const paintOf = (els) => surfaceOf(els[0])
  // 1.4.4: as seen, top to bottom: a phone layout can put the last block first
  groups.sort((a, b) => { const p = unionRect(a), q = unionRect(b); return Math.abs(p.top - q.top) < 4 ? 0 : p.top - q.top })
  // merge: intro + next block; a short trailing block (a "see all" row) into the one before
  for (let i = 0; i < groups.length - 1; i++) {
    const a = groups[i], b = groups[i + 1]
    const ra = unionRect(a), rb = unionRect(b)
    const gap = rb.top - ra.bottom
    const same = paintOf(a) === paintOf(b)
    if (same && gap < 140 && headingOnly(a) && !headingOnly(b)) {
      groups.splice(i, 2, [...a, ...b])
      i--
    } else if (same && gap < 64 && rb.height < 100 && !headingIn(b[0]) && !b[0].querySelector('form, input, img, svg')) {
      groups.splice(i, 2, [...a, ...b])
      i--
    }
  }
  if (footerEl) groups.push([footerEl])

  // ---- per-section measures ----
  const BUTTONISH = (el) => {
    if (!el.matches('a[href], button, [role=button], input[type=submit], input[type=button]')) return false
    const s = cs(el)
    const r = rect(el)
    if (r.height < 28 || r.height > 72 || r.width > 420) return false
    const fill = ownFill(el)
    const border = px(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none'
    const inset = /inset/.test(s.boxShadow)
    return !!fill || border || inset || px(s.paddingLeft) >= 12
  }
  const ctaOf = (el, behind) => {
    const s = cs(el)
    const r = rect(el)
    const fill = ownFill(el)
    const filled = !!fill && hexOf(fill) !== behind
    const border = px(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none' ? `${px(s.borderTopWidth)}px ${s.borderTopStyle}` : /inset/.test(s.boxShadow) ? 'inset shadow' : null
    return { box: docBox(r), height: Math.round(r.height), radius: px(s.borderTopLeftRadius), fill: filled ? hexOf(fill) : null, border, weight: +s.fontWeight || 400, size: px(s.fontSize), kind: filled ? 'filled' : border ? 'outline' : 'text' }
  }
  const sideBg = (el) => {
    const out = []
    for (const p of [null, '::before', '::after']) {
      const s = cs(el, p)
      if (p && (s.content === 'none' || s.content === 'normal')) continue
      const bi = s.backgroundImage
      if (bi && bi !== 'none' && !/text/.test(s.backgroundClip || s.webkitBackgroundClip || '')) out.push({ where: p || 'self', image: bi, size: s.backgroundSize })
    }
    return out
  }
  // SVG filters that draw grain (feTurbulence), used through filter: url(#id)
  const grainIds = new Set([...document.querySelectorAll('filter')].filter((f) => f.querySelector('feTurbulence') && f.id).map((f) => f.id))
  /** background: colour, gradients, image, pattern; from the section's own layers, its pseudo-elements and a decorative child covering it */
  const backgroundOf = (els, r) => {
    const el = els[0]
    const layers = sideBg(el)
    let cover = null
    for (const d of desc(el).slice(0, 400)) {
      const q = rect(d)
      if (q.width < r.width * 0.9 || q.height < r.height * 0.8) continue
      if (!(outOfFlow(d) || /^(img|video|canvas|picture)$/i.test(d.tagName))) {
        // 1.4.4: a block in the flow that covers the band and paints a gradient is its ground (an offers strip)
        layers.push(...sideBg(d).filter((x) => x.where === 'self' && /gradient/.test(x.image)).map((x) => ({ ...x, where: 'child' })))
        continue
      }
      if (/^(img|picture|video|canvas|svg)$/i.test(d.tagName)) { cover = d.tagName.toLowerCase(); break }
      layers.push(...sideBg(d).map((x) => ({ ...x, where: 'child' })))
      const ref = (String(cs(d).filter).match(/url\(["']?[^#)]*#([^"')]+)/) || [])[1]
      if (ref && grainIds.has(ref)) layers.push({ where: 'child', image: 'feTurbulence', size: '' })
    }
    const all = layers.map((l) => l.image).join(', ')
    const radial = (all.match(/radial-gradient\(/g) || []).length
    const linear = (all.match(/(?<!repeating-)linear-gradient\(/g) || []).length
    const conic = (all.match(/conic-gradient\(/g) || []).length
    const repeating = /repeating-(linear|radial)-gradient\(/.test(all)
    const urls = (all.match(/url\(/g) || []).length
    const small = layers.some((l) => /gradient/.test(l.image) && /(^|\s)([1-9]|[1-5]\d|6[0-4])px/.test(l.size || ''))
    const noise = /feTurbulence|noise|grain/i.test(all) || !!el.querySelector('feTurbulence')
    const pattern = noise ? 'noise' : (repeating || small) ? (radial && !linear ? 'dots' : 'grid') : null
    const gradient = radial >= 2 ? 'mesh' : radial ? 'radial' : conic ? 'conic' : linear ? 'linear' : null
    const fill = ownFill(el)
    // 1.4.4: a plain linear gradient, whole: its angle and its colours, so nobody reads them off a picture
    const plain = !pattern && linear === 1 && !radial && !conic && !urls && !cover ? /(?<!-)linear-gradient\(((?:[^()]|\([^()]*\))*)\)/.exec(all) : null
    const parts = plain ? plain[1].split(/,(?![^(]*\))/).map((x) => x.trim()) : []
    const turned = parts.length > 0 && /^(?:-?[\d.]+(?:deg|turn|rad)|to )/.test(parts[0])
    const angle = !parts.length ? null : /^-?[\d.]+deg$/.test(parts[0]) ? Math.round(parseFloat(parts[0])) : ({ 'to right': 90, 'to left': 270, 'to top': 0, 'to bottom': 180 })[parts[0]] ?? (/^(?:rgb|color|okl|lab|lch)/.test(parts[0]) ? 180 : null)
    const stops = parts.map((x) => { const m = /^([a-z]+\([^)]*\))(?:\s+(-?[\d.]+)%)?$/.exec(x), c = m && rgba(m[1]); return c && c[3] > 0.95 ? [hexOf(c), m[2] === undefined ? null : Math.round(+m[2])] : null }).filter(Boolean)
    const line = angle !== null && stops.length >= 2 && stops.length <= 5 && stops.length === parts.length - (turned ? 1 : 0) ? { angle, stops } : null
    return {
      ...(line ? { line } : {}),
      color: fill ? hexOf(fill) : null,
      gradient: pattern && pattern !== 'noise' && !(radial >= 2) ? null : gradient,
      image: urls > 0 && !noise ? true : cover === 'img' || cover === 'picture' ? true : false,
      media: cover === 'video' || cover === 'canvas' || cover === 'svg' ? cover : null,
      pattern,
    }
  }
  const textColourLum = (el) => {
    const h = el.querySelector('h1, h2, h3, p') || el
    const c = rgba(cs(h).color)
    return c ? lum(c) : 0
  }
  const themeOf = (el, surface, bg) => {
    if (bg.image || bg.media) return textColourLum(el) > 0.5 ? 'dark' : 'light'
    return lum(fromHex(surface)) < 0.4 ? 'dark' : 'light'
  }
  /** the painted block that is the band: the section if it paints, else an inner block that paints and spans most of its height */
  const paintedBox = (el, r) => {
    if (ownFill(el) || cs(el).backgroundImage !== 'none') return { el, r }
    for (const d of desc(el).slice(0, 300)) {
      const q = rect(d)
      if (q.height >= r.height * 0.6 && q.width >= r.width * 0.5 && ownFill(d) && surfaceOf(d) !== surfaceOf(el) && !inRow(d, el)) return { el: d, r: q }
    }
    return null
  }
  const contentWidthOf = (el, r) => {
    let best = null
    // 1.4.5: cards one above another (a phone's grid): the column is as wide as the card, not as what is padded inside it
    const cards = cardsOf(el), stack = cards.length >= 2 && cards.every((c) => Math.abs(rect(cards[0]).left - rect(c).left) < 4) && rect(cards[1]).top >= rect(cards[0]).bottom - 2 ? new Set(cards) : null
    for (const d of [el, ...desc(el).slice(0, 600)]) {
      if (stack && d !== el && !stack.has(d) && cards.some((c) => c.contains(d))) continue
      const q = rect(d)
      if (q.height < 24 || q.width < r.width * 0.3) continue
      const l = q.left - r.left, rm = r.right - q.right
      if (Math.abs(l - rm) > 2) continue
      if (d !== el && q.width >= r.width - 1) continue
      if (d !== el && inRow(d, el)) continue // the card or slide in the middle of a row is as centred as the column
      const s = cs(d)
      const inner = stack?.has(d) ? q.width : q.width - px(s.paddingLeft) - px(s.paddingRight)
      if (!best || inner < best) if (d === el || q.height >= r.height * 0.3 || stack?.has(d)) best = inner
    }
    return Math.round(Math.min(W, best || r.width)) // a ticker runs past the page; its column does not
  }
  /** the main repeating group: a parent whose children sit side by side */
  const gridOf = (el) => {
    let best = null, score = 0
    for (const p of [el, ...desc(el)]) {
      if (p.children.length < 2 || p.children.length > 60) continue
      const kids = [...p.children].map((k) => ({ k, r: shown(k) })).filter(({ k, r }) => r && r.width >= 60 && r.height >= 40 && !outOfFlow(k))
      if (kids.length < 2) continue
      const rows = rowsOf(kids)
      if (!rows.some((rw) => rw.length >= 2)) continue
      const s = kids.reduce((n, { r }) => n + r.width * r.height, 0) * (kids.length >= 3 ? 1.5 : 1)
      if (s > score) { score = s; best = { p, kids, rows } }
    }
    if (!best) return null
    const { p, kids, rows } = best
    const ps = cs(p)
    const first = kids[0].r
    const row = [...rows.reduce((a, b) => (b.length > a.length ? b : a))].sort((a, b) => a.r.left - b.r.left)
    const tracks = ps.display.includes('grid') && ps.gridTemplateColumns !== 'none' ? ps.gridTemplateColumns.split(/\s+(?![^(]*\))/).filter((t) => /px$/.test(t)) : []
    const columns = tracks.length || row.length
    const gapCol = /^[\d.]+px$/.test(ps.columnGap) ? px(ps.columnGap) : row.length > 1 ? Math.round(row[1].r.left - row[0].r.right) : 0
    const gapRow = /^[\d.]+px$/.test(ps.rowGap) ? px(ps.rowGap) : 0
    const tw = tracks.length ? px(tracks[0]) : (first.width)
    const rowTracks = ps.display.includes('grid') ? ps.gridTemplateRows.split(/\s+/).filter((t) => /px$/.test(t)).map(px) : []
    const rh = rowTracks.length ? Math.min(...rowTracks) : Math.min(...kids.map(({ r }) => r.height))
    const spans = kids.slice(0, 16).map(({ r }) => [Math.max(1, Math.round((r.width + gapCol) / (tw + gapCol))), Math.max(1, Math.round((r.height + gapRow) / (rh + gapRow)))])
    const sizes = new Set(spans.map((s) => s.join('x')))
    const bento = kids.length >= 4 && rows.length >= 2 && sizes.size >= 2 && spans.some(([c, rr]) => c > 1 || rr > 1)
    return { display: ps.display, columns, rows: rows.length, items: kids.length, gap: [Math.round(gapRow), Math.round(gapCol)], spans, bento }
  }
  const borderSide = (s, side) => (px(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none' ? `${px(s['border' + side + 'Width'])}px ${s['border' + side + 'Style']} ${hexOf(rgba(s['border' + side + 'Color']) || [0, 0, 0])}` : null)
  const dividersOf = (el, r) => {
    const s = cs(el)
    let top = borderSide(s, 'Top'), bottom = borderSide(s, 'Bottom')
    if (s.clipPath && s.clipPath !== 'none') { top ||= 'clip-path'; bottom ||= 'clip-path' }
    for (const sv of el.querySelectorAll('svg')) {
      const q = rect(sv)
      if (q.width < r.width * 0.9 || q.height > 160 || q.height < 4) continue
      if (Math.abs(q.top - r.top) <= 4) top ||= 'svg-edge'
      if (Math.abs(q.bottom - r.bottom) <= 4) bottom ||= 'svg-edge'
    }
    const rules = [...el.querySelectorAll('hr')].filter((h) => shown(h)).length
    return { top, bottom, rules }
  }
  const padOf = (els, r) => {
    let t = Infinity, b = -Infinity
    for (const el of els)
      for (const d of [el, ...desc(el)]) {
        const leaf = MEDIA.test(d.tagName) || /^(input|button|textarea|select)$/i.test(d.tagName) || ownText(d) || (d !== el && (ownFill(d) || px(cs(d).borderBottomWidth) > 0) && rect(d).height < r.height * 0.9)
        if (!leaf) continue
        const q = shown(d)
        if (!q || q.width < 2 || outOfFlow(d) && q.width >= r.width * 0.9) continue
        t = Math.min(t, q.top); b = Math.max(b, q.bottom)
      }
    return t === Infinity ? [0, 0] : [Math.max(0, Math.round(t - r.top)), Math.max(0, Math.round(r.bottom - b))]
  }
  /** repeated siblings: cards. Returns the largest set of 3+ siblings of one tag with similar width */
  const cardsOf = (el) => {
    let best = []
    for (const p of [el, ...desc(el)]) {
      if (p.children.length < 2 || p.children.length > 80) continue
      const kids = [...p.children].filter((k) => { const q = shown(k); return q && q.width >= 80 && q.height >= 60 })
      if (kids.length < 2) continue
      const tag = kids[0].tagName
      const w = rect(kids[0]).width
      const same = kids.filter((k) => k.tagName === tag && Math.abs(rect(k).width - w) <= Math.max(8, w * 0.1))
      if (same.length > best.length) best = same
    }
    return best.length >= 2 ? best : []
  }
  /** a short bold line that is not a link or a button: a card title on a page without heading tags */
  const boldLine = (el) => [...el.querySelectorAll('*')].slice(0, 200).some((d) => {
    const t = ownText(d)
    return t && wordCount(t) <= 8 && (+cs(d).fontWeight || 400) >= 600 && !d.closest('a[href], button') && !PRICE.test(t) && !NUMBERISH.test(t) && !!shown(d)
  })
  const priceIn = (el) => {
    let n = 0
    for (const d of [el, ...desc(el)]) if (PRICE.test(ownText(d)) && shown(d)) n++
    return n
  }
  const featuresOf = (els, r, i, of) => {
    const el = els[0]
    const all = els.flatMap((e) => [e, ...desc(e)])
    const vis = all.filter((d) => !SKIP.test(d.tagName))
    const levels = {}
    let maxFont = 0, words = 0, paragraphs = 0, longParagraphs = 0, questions = 0, stats = 0, images = 0, logos = []
    let mediaArea = 0, mediaBox = null
    for (const d of vis) {
      const tag = d.tagName.toLowerCase()
      const t = ownText(d)
      const hl = /^h[1-6]$/.test(tag) ? +tag[1] : d.getAttribute('role') === 'heading' ? +(d.getAttribute('aria-level') || 2) : 0
      if (hl && shown(d)) {
        levels[hl] = (levels[hl] || 0) + 1
        if (/\?\s*$/.test((d.textContent || '').trim())) questions++
      }
      if (t) {
        const q = shown(d)
        if (!q) continue
        const s = cs(d)
        const fs = px(s.fontSize)
        maxFont = Math.max(maxFont, fs)
        const w = wordCount(t)
        words += w
        if (fs >= 28 && NUMBERISH.test(t) && !PRICE.test(t) && t.length <= 12) stats++
        if (/^(summary|button)$/.test(tag) && /\?\s*$/.test(t)) questions++
      }
      if (tag === 'p') {
        const w = wordCount(d.textContent || '')
        if (w >= 8) paragraphs++
        if (w >= 40) longParagraphs++
      }
      if (MEDIA.test(tag) && !d.parentElement?.closest('svg, picture')) {
        const q = shown(d)
        if (!q) continue
        if (tag === 'svg' && q.width < 64 && q.height < 64 && !(q.height <= 80 && q.width >= 48)) continue
        images++
        const a = q.width * q.height
        if (a > mediaArea) { mediaArea = a; mediaBox = q }
        if (q.height >= 12 && q.height <= 80 && q.width <= 260 && q.width >= q.height * 0.8 && (tag === 'img' || tag === 'svg' || tag === 'picture')) logos.push(q)
      }
    }
    // logos: the largest row of 4+ small pictures of one height, with little text around them
    let logoRow = 0
    const used = new Set()
    for (const a of logos) {
      if (used.has(a)) continue
      const row = logos.filter((b) => Math.abs(b.top - a.top) <= 8 && Math.abs(b.height - a.height) <= 6)
      row.forEach((b) => used.add(b))
      if (row.length > logoRow) logoRow = row.length
    }
    const headings = Object.values(levels).reduce((a, b) => a + b, 0)
    const cards = els.map(cardsOf).sort((a, b) => b.length - a.length)[0] || []
    const cardFacts = cards.map((c) => ({ img: !!c.querySelector('img, picture, video'), price: priceIn(c) > 0, time: !!c.querySelector('time'), heading: headingIn(c) || boldLine(c), quote: !!c.querySelector('blockquote, q') || /^[\s]*[“"«]/.test(c.textContent || ''), avatar: [...c.querySelectorAll('img')].some((im) => { const q = rect(im); return q.width <= 72 && Math.abs(q.width - q.height) <= 2 && /50%|9999|999px/.test(cs(im).borderRadius + '') || px(cs(im).borderTopLeftRadius) >= q.width / 2 - 1 }) }))
    const countIf = (f) => cardFacts.filter(f).length
    const forms = els.reduce((n, e) => n + e.querySelectorAll('form').length, 0)
    const email = els.reduce((n, e) => n + e.querySelectorAll('input[type=email], input[name*=mail i], input[autocomplete=email], input[placeholder*="@"]').length, 0)
    const inputs = els.reduce((n, e) => n + [...e.querySelectorAll('input, select, textarea')].filter((x) => x.getAttribute('type') !== 'hidden').length, 0)
    const buyForm = els.some((e) => [...e.querySelectorAll('form')].some((f) => !!f.querySelector('select, input[type=radio], input[type=number]') && !!f.querySelector('button, [type=submit]')))
    const details = els.reduce((n, e) => n + e.querySelectorAll('details').length, 0)
    const expanded = els.reduce((n, e) => n + e.querySelectorAll('[aria-expanded]').length, 0)
    const quotes = els.reduce((n, e) => n + e.querySelectorAll('blockquote, q').length, 0)
    const buttons = vis.filter(BUTTONISH)
    const links = vis.filter((d) => d.matches('a[href]')).length
    // link columns: lists or blocks of 3+ links stacked vertically, side by side
    const linkCols = new Set()
    for (const p of vis) {
      const as = [...p.children].filter((k) => k.matches('a[href]') || (k.matches('li') && k.querySelector('a[href]')))
      if (as.length < 3) continue
      const xs = new Set(as.map((a) => Math.round(rect(a).left / 4)))
      if (xs.size === 1) linkCols.add(p)
    }
    const legal = vis.some((d) => /©|\(c\)\s*\d{4}|copyright/i.test(ownText(d))) || els.some((e) => !!e.querySelector('a[href*="privacy" i], a[href*="terms" i], a[href*="legal" i]'))
    const article = els.some((e) => e.matches('article') && wordCount(e.textContent || '') >= 200) || (longParagraphs >= 3 && paragraphs >= 4)
    const mediaShare = r.width * r.height ? Math.round((mediaArea / (r.width * r.height)) * 100) / 100 : 0
    let mediaPlace = null
    if (mediaBox) {
      const cx = mediaBox.left + mediaBox.width / 2
      mediaPlace = mediaBox.width >= r.width * 0.9 && mediaBox.height >= r.height * 0.8 ? 'background' : mediaBox.width >= r.width * 0.6 ? (mediaBox.top > r.top + r.height * 0.3 ? 'below' : 'above') : cx > r.left + r.width / 2 ? 'right' : 'left'
    }
    return {
      index: i, of,
      landmark: el.matches(LANDFOOT) ? 'footer' : el.matches('article') ? 'article' : el.matches('section') ? 'section' : el.matches('aside') ? 'aside' : null,
      top: Math.round(r.top + SY), heightRatio: Math.round((r.height / H) * 100) / 100,
      headings, levels, questions, maxFont,
      words, paragraphs, longParagraphs, article,
      images, mediaShare, mediaPlace, logoRow,
      prices: priceIn(el) + els.slice(1).reduce((n, e) => n + priceIn(e), 0),
      cards: cards.length,
      cardsWith: { img: countIf((c) => c.img), price: countIf((c) => c.price), time: countIf((c) => c.time), heading: countIf((c) => c.heading), quote: countIf((c) => c.quote), avatar: countIf((c) => c.avatar) },
      stats, quotes, details, expanded, forms, email, inputs, buyForm,
      buttons: buttons.length, links, linkColumns: linkCols.size, legal,
    }
  }
  const heroOf = (els, r, surface) => {
    const el = els[0]
    // 1.4.4: of a carousel, the slide on screen: not one waiting beside it, or faded out
    const seen = (d) => { const q = shown(d); if (!q || q.left >= W || q.right <= 0) return false; let o = 1; for (let k = d; k && k !== body; k = k.parentElement) o *= +cs(k).opacity; return o > 0.05 }
    const texts = els.flatMap((e) => [e, ...desc(e)]).filter((d) => ownText(d) && seen(d))
    const h1 = els.flatMap((e) => [...e.querySelectorAll('h1')]).find(seen)
    const head = h1 ? h1 : texts.sort((a, b) => px(cs(b).fontSize) - px(cs(a).fontSize))[0]
    if (!head) return null
    const hs = cs(head), hr = rect(head)
    const lh = hs.lineHeight === 'normal' ? px(hs.fontSize) * 1.2 : px(hs.lineHeight)
    const lines = Math.max(1, Math.round(hr.height / lh))
    const chars = (head.textContent || '').replace(/\s+/g, ' ').trim().length
    const after = texts.filter((d) => d !== head && !head.contains(d) && !d.contains(head) && rect(d).top >= hr.bottom - 2 && px(cs(d).fontSize) < px(hs.fontSize) && px(cs(d).fontSize) >= 15 && !d.closest('a, button')).sort((a, b) => rect(a).top - rect(b).top)[0]
    let sub = null
    if (after) {
      const ss = cs(after), sr = rect(after)
      const slh = ss.lineHeight === 'normal' ? px(ss.fontSize) * 1.2 : px(ss.lineHeight)
      const sl = Math.max(1, Math.round(sr.height / slh))
      sub = { size: px(ss.fontSize), lines: sl, measure: Math.round((after.textContent || '').replace(/\s+/g, ' ').trim().length / sl), colour: hexOf(rgba(ss.color) || [0, 0, 0]) }
    }
    const ctas = els.flatMap((e) => [...e.querySelectorAll('a[href], button, [role=button]')]).filter((b) => seen(b) && BUTTONISH(b)).slice(0, 4).map((b) => ctaOf(b, surface))
    const primary = ctas.find((c) => c.kind === 'filled') || null
    const secondary = ctas.find((c) => c !== primary) || null
    const first = Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0))
    const f = featuresOf(els, r, 0, 1)
    return {
      headline: { size: px(hs.fontSize), lineHeight: Math.round(lh * 100) / 100, weight: +hs.fontWeight || 400, tracking: hs.letterSpacing === 'normal' ? 0 : px(hs.letterSpacing), lines, measure: Math.round(chars / lines), align: hs.textAlign, width: Math.round(hr.width) },
      sub,
      ctas: { count: ctas.length, primary, secondary },
      media: f.mediaPlace || 'none',
      firstScreen: Math.round((first / H) * 100) / 100,
    }
  }

  /**
   * A-09: what a section holds, as measures only (never text): texts, pills and buttons, cards and media, top to
   * bottom, one entry per look (n: how many share it). box is [x, y, w, h] with x from the page's left edge and y
   * from the section's top. A text's own (or its parent's) small painted or bordered box makes it a pill.
   */
  const outlineOf = (els, r) => {
    // the opacity an element is seen at, its ancestors' included
    const seenAt = (e) => { let o = 1; for (let k = e; k && k !== body; k = k.parentElement) o *= +cs(k).opacity; return o }
    const hexA = (c, o = 1) => { const p = rgba(c); if (!p) return null; const a = p[3] * o; return a > 0.02 ? hexOf(p) + (a < 0.995 ? ' @' + Math.round(a * 100) + '%' : '') : null }
    const at = (q) => [Math.round(q.left + SX), Math.round(q.top - r.top), Math.round(q.width), Math.round(q.height)]
    const edge = (s, o) => {
      const on = ['Top', 'Right', 'Bottom', 'Left'].filter((k) => px(s['border' + k + 'Width']) > 0 && s['border' + k + 'Style'] !== 'none' && hexA(s['border' + k + 'Color'], o))
      return on.length ? { w: px(s['border' + on[0] + 'Width']), colour: hexA(s['border' + on[0] + 'Color'], o), all: on.length === 4 } : null
    }
    const roundOf = (e, s) => { const v = s.borderTopLeftRadius, b = rect(e); return Math.min(999, /%/.test(v) ? Math.round((parseFloat(v) / 100) * Math.min(b.width, b.height)) : px(v)) }
    // a text's own left and width (a heading's box is as wide as its column, whatever it says), with its line boxes' height
    const inkBox = (d, q) => {
      const g = document.createRange()
      g.selectNodeContents(d)
      const b = g.getBoundingClientRect()
      return b.width > 0 && b.width < q.width ? { left: b.left, top: q.top, width: b.width, height: q.height } : q
    }
    const found = new Map()
    const put = (key, item, area) => {
      const f = found.get(key)
      if (!f) return found.set(key, { item: { ...item, n: 1 }, area })
      f.item.n++
      f.area += area
      const d = item.box[1] - f.item.box[1]
      if (!f.item.step && d > 4 && Math.abs(item.box[0] - f.item.box[0]) < 8) f.item.step = d
    }
    const cards = els.map(cardsOf).sort((a, b) => b.length - a.length)[0] || []
    if (cards.length >= 2) {
      const row = cards.filter((c) => Math.abs(rect(c).top - rect(cards[0]).top) < 8).sort((a, b) => rect(a).left - rect(b).left)
      // a bare wrapper (<li>) around the card: the look is its one child's
      let e = cards[0]
      for (let k = 0; k < 3 && !hexA(cs(e).backgroundColor) && !edge(cs(e)) && !px(cs(e).borderTopLeftRadius); k++) {
        const kids = [...e.children].filter((x) => shown(x))
        if (kids.length !== 1 || rect(kids[0]).width * rect(kids[0]).height < 0.9 * rect(e).width * rect(e).height) break
        e = kids[0]
      }
      const s = cs(e), o = seenAt(e)
      put('card', { kind: 'card', box: at(rect(e)), radius: roundOf(e, s), fill: hexA(s.backgroundColor, o), border: edge(s, o), columns: row.length, gap: row.length > 1 && rect(row[1]).left >= rect(row[0]).right ? Math.round(rect(row[1]).left - rect(row[0]).right) : null }, 1e9)
      found.get('card').item.n = cards.length
    }
    // drawn to the size of its box, so no texture, sprite or small sign; one that holds a picture is that picture's ground
    const isPicture = (d, r) => {
      const s = cs(d)
      if (!/url\(/.test(s.backgroundImage)) return false
      const b = rect(d), size = s.backgroundSize.split(',')[0].trim(), w = /^([\d.]+)(px|%)/.exec(size)
      if (b.width < 80 || b.height < 60 || (b.width >= r.width * 0.9 && b.height >= r.height * 0.8)) return false
      if (!/^(cover|contain)$/.test(size) && !(w && (w[2] === '%' ? +w[1] >= 60 : +w[1] >= b.width * 0.6)) && !(size === 'auto' && s.backgroundRepeat === 'no-repeat' && b.width >= 200 && b.height >= 150)) return false
      return !d.querySelector('img, picture, video, canvas, svg')
    }
    let seen = 0
    const sets = new Map()
    const drawn = new Set() // a button, a pill or a heading is one item, however many spans its text is split into
    for (const d of els.flatMap((e) => [e, ...desc(e)])) {
      if (SKIP.test(d.tagName) || d.parentElement?.closest('svg')) continue
      const tag = d.tagName.toLowerCase()
      // 1.4.5: a block that shows a picture as its background and holds no words is a picture too, unless it is the band's own ground
      const backed = !MEDIA.test(tag) && !els.includes(d) && !(d.textContent || '').trim() && isPicture(d, r)
      const media = backed || (MEDIA.test(tag) && !d.parentElement?.closest('picture'))
      const t = media ? '' : ownText(d)
      if (!t && !media) continue
      const q = shown(d)
      if (!q || q.left + SX >= W || q.right + SX <= 0 || q.bottom <= r.top || q.top >= r.bottom) continue
      if (++seen > 900) break
      const o = seenAt(d)
      if (o < 0.02) continue
      const s = cs(d)
      if (media) {
        if (q.width < 40 || q.height < 40) continue
        // 1.4.4: the coloured tile a picture stands on, when the band around it is another colour
        let tile = null
        for (let e = d.parentElement, i = 0; e && !els.includes(e) && i < 6; e = e.parentElement, i++) {
          const b = rect(e)
          if (b.width > Math.max(q.width * 1.8, q.width + 80) || b.width >= r.width * 0.9) break
          const f = hexA(cs(e).backgroundColor, seenAt(e))
          if (f) { if (surfaceOf(e) !== surfaceOf(els[0])) tile = { box: at(b), fill: f, radius: roundOf(e, cs(e)) }; break }
        }
        // 1.4.5: every picture of a set counts, by its look. A set of many sizes gives six looks at most, the rest going with the nearest
        const look = ['m', tag, Math.round(q.width / 8), Math.round(q.height / 8)].join('|'), inCard = cards.length >= 2 && cards.some((c) => c.contains(d))
        if (inCard && !found.has(look) && sets.size >= 6) { const near = [...sets].sort((a, b) => Math.abs(a[1] - q.width * q.height) - Math.abs(b[1] - q.width * q.height))[0][0]; found.get(near).item.n++; continue }
        if (inCard) sets.set(look, q.width * q.height)
        put(look, { kind: 'media', tag: backed ? 'picture' : tag, box: at(q), radius: roundOf(d, s) || roundOf(d.parentElement, cs(d.parentElement)), ...(tile ? { tile } : {}) }, q.width * q.height)
        continue
      }
      const size = px(s.fontSize)
      const up = [d]
      for (let e = d; up.length < 5 && !els.includes(e) && e.parentElement; ) up.push((e = e.parentElement))
      // the painted box the text sits in: its own, or an ancestor's that holds this text and little else
      const shell = up.find((e) => {
        if (els.includes(e) && e !== d) return false
        const z = cs(e), b = rect(e)
        if (e !== d && !/^(a|button)$/i.test(e.tagName) && e.getAttribute('role') !== 'button' && (e.textContent || '').trim().length > t.length * 1.5 + 4) return false
        return b.height <= 80 && b.width <= Math.max(420, q.width * 1.6) && (px(z.paddingLeft) >= 4 || px(z.borderTopLeftRadius) > 0) && (!!hexA(z.backgroundColor) || !!edge(z)?.all)
      })
      const z = shell ? cs(shell) : null, zo = shell ? seenAt(shell) : 1
      // an underline shows on the text inside the element that sets it
      // (1.4.4: one in a transparent colour, or of no thickness, waits for the pointer: it is not there)
      const unseenLine = (/** @type {CSSStyleDeclaration} */ v) => /^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/.test(v.textDecorationColor) || v.textDecorationThickness === '0px'
      const lined = up.slice(0, Math.max(1, up.findIndex((e) => /^(a|button|p|li|h[1-6])$/i.test(e.tagName)) + 1)).map((e) => cs(e)).filter((v) => !unseenLine(v)).map((v) => v.textDecorationLine).find((v) => v !== 'none')
      const line = lined || 'none'
      const head = d.closest('h1, h2, h3, h4, h5, h6')
      const hd = head ? head.tagName.toLowerCase() : ''
      if (shell && drawn.has(shell)) continue
      if (shell) drawn.add(shell)
      const split = head && head !== d && !shell
      if (split) {
        const look = [size, s.fontWeight, s.color].join('|')
        if ([...drawn].some((x) => Array.isArray(x) && x[0] === head && x[1] === look)) continue
        drawn.add([head, look])
      }
      const item = {
        kind: shell ? (shell.closest('a[href], button, [role=button]') ? 'button' : 'pill') : 'text',
        tag: hd || (tag === 'p' || d.closest('p') ? 'p' : d.closest('a[href]') ? 'a' : tag),
        box: at(shell ? rect(shell) : split ? inkBox(head, rect(head)) : inkBox(d, q)),
        font: s.fontFamily.split(',')[0].replace(/["']/g, '').trim().slice(0, 40),
        size, lineHeight: s.lineHeight === 'normal' ? null : px(s.lineHeight), weight: +s.fontWeight || 400,
        tracking: size && s.letterSpacing !== 'normal' ? Math.round((px(s.letterSpacing) / size) * 1000) / 1000 : 0,
        colour: hexA(s.color, o), align: s.textAlign, transform: s.textTransform, line,
        ...(z ? { fill: hexA(z.backgroundColor, zo), border: edge(z, zo), radius: roundOf(shell, z) } : {}),
      }
      put([item.kind, hd, item.font, size, item.weight, item.colour, item.transform, line, item.fill, item.border?.colour, shell ? 0 : Math.round((q.left + SX) / 200)].join('|'), item, size * size * Math.min(60, t.length))
    }
    // 1.4.2 (A-09): the lines and frames between things, and the small icons: a band's rows read by its hairlines.
    // They are kept apart from the 18 below, so neither pushes the other out
    const fine = new Map()
    const mark = (kind, q, colour, w) => {
      if (!colour || q.right + SX <= 0 || q.left + SX >= W || q.bottom < r.top - 1 || q.top > r.bottom + 1) return
      const key = [kind, colour, w, Math.round(q.width / 8), Math.round(q.height / 8)].join('|'), box = at(q), f = fine.get(key)
      if (!f) return fine.set(key, { item: { kind, tag: '', box, n: 1, fill: colour, ...(kind === 'frame' ? { border: { w, colour, all: true } } : {}) }, area: Math.max(q.width, q.height) })
      if (Math.abs(f.item.box[0] - box[0]) < 3 && Math.abs(f.item.box[1] - box[1]) < 3) return // one line, drawn by two neighbours
      f.item.n++
      f.area += Math.max(q.width, q.height)
      const d = box[1] - f.item.box[1]
      if (!f.item.step && d > 4 && Math.abs(box[0] - f.item.box[0]) < 8) f.item.step = d
    }
    const box4 = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
    const thin = (q) => (q.height <= 3 && q.height > 0 && q.width >= 40) || (q.width <= 3 && q.width > 0 && q.height >= 24)
    /** the sides of a box that carry a border, when not all four do (a full border is the item's own) */
    const sides = (q, s, o, whole) => {
      const e = edge(s, o)
      if (!e) return
      if (e.all) { if (whole && q.width >= 40 && q.height >= 24) mark('frame', q, e.colour, e.w); return }
      for (const k of ['Top', 'Right', 'Bottom', 'Left']) {
        const w = px(s['border' + k + 'Width']), c = w > 0 && w <= 3 && s['border' + k + 'Style'] !== 'none' ? hexA(s['border' + k + 'Color'], o) : null
        if (!c) continue
        const b = k === 'Top' ? box4(q.left, q.top, q.width, w) : k === 'Bottom' ? box4(q.left, q.bottom - w, q.width, w) : k === 'Left' ? box4(q.left, q.top, w, q.height) : box4(q.right - w, q.top, w, q.height)
        if (thin(b)) mark('rule', b, c, w)
      }
    }
    let looked = 0
    for (const d of els.flatMap((e) => [e, ...desc(e)])) {
      if (SKIP.test(d.tagName) || ++looked > 1500) continue
      const inSvg = d.parentElement?.closest('svg')
      if (inSvg) {
        // a hairline drawn as SVG
        if (!/^(line|path|rect)$/i.test(d.tagName)) continue
        const q = d.getBoundingClientRect(), s = cs(d)
        const lineish = (q.height <= 3 && q.width >= 40) || (q.width <= 3 && q.height >= 24)
        const c = lineish && +seenAt(d) > 0.02 ? hexA(s.stroke !== 'none' ? s.stroke : s.fill, seenAt(d)) : null
        if (c) mark('rule', box4(q.left, q.top, Math.max(1, q.width), Math.max(1, q.height)), c, Math.round(Math.min(q.width, q.height)) || 1)
        continue
      }
      const s = cs(d)
      if (s.display === 'none' || s.visibility === 'hidden') continue
      const q = rect(d), o = seenAt(d)
      if (o < 0.02 || q.width <= 0) continue
      if (d.tagName.toLowerCase() === 'svg') {
        if (q.width >= 8 && q.height >= 8 && q.width < 40 && q.height < 40 && !(cards.length >= 2 && cards.slice(1).some((c) => c.contains(d)))) {
          const g = d.querySelector('path, line, circle, rect, polyline, polygon, ellipse, use'), gs = g ? cs(g) : s
          mark('icon', q, hexA(gs.fill !== 'none' ? gs.fill : gs.stroke, o) || hexA(s.color, o), 0)
        }
        continue
      }
      if (thin(q)) mark('rule', q, hexA(s.backgroundColor, o) || (edge(s, o) || {}).colour || null, Math.round(Math.min(q.width, q.height)))
      else if (px(s.borderTopLeftRadius) < 4) sides(q, s, o, false)
      for (const p of ['::before', '::after']) {
        const z = cs(d, p)
        if (z.content === 'none' || z.content === 'normal' || z.display === 'none' || z.position !== 'absolute' || s.position === 'static') continue
        const po = o * +z.opacity, w = parseFloat(z.width), h = parseFloat(z.height), left = parseFloat(z.left), top = parseFloat(z.top)
        if (po < 0.02 || ![w, h, left, top].every(Number.isFinite)) continue
        const bw = z.boxSizing === 'border-box' ? [0, 0] : [px(z.borderLeftWidth) + px(z.borderRightWidth) + px(z.paddingLeft) + px(z.paddingRight), px(z.borderTopWidth) + px(z.borderBottomWidth) + px(z.paddingTop) + px(z.paddingBottom)]
        const b = box4(q.left + px(s.borderLeftWidth) + left, q.top + px(s.borderTopWidth) + top, w + bw[0], h + bw[1])
        if (thin(b)) mark('rule', b, hexA(z.backgroundColor, po) || (edge(z, po) || {}).colour || null, Math.round(Math.min(b.width, b.height)))
        else sides(b, z, po, true)
      }
    }
    const few = (kind, n) => [...fine.values()].filter((f) => f.item.kind === kind).sort((a, b) => b.area - a.area).slice(0, n)
    // those that weigh most, 18 in a section of a screen or so, in reading order, with the lines, frames and icons among them
    // 1.4.4: a section of several screens holds more looks than one of one: a product page's buying column went missing
    const most = Math.min(48, Math.round(18 * Math.max(1, r.height / (H * 1.5))))
    return [...[...found.values()].sort((a, b) => b.area - a.area).slice(0, most), ...few('rule', 8), ...few('frame', 3), ...few('icon', 5)].map((f) => f.item).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0])
  }
  /** the marks, and the rest of the header: what is drawn inside a mark is the mark's, not an item of its own */
  const withMarks = (marks, rest) => {
    const inside = (o) => marks.some((k) => o.box[0] >= k.box[0] - 2 && o.box[1] >= k.box[1] - 2 && o.box[0] + o.box[2] <= k.box[0] + k.box[2] + 2 && o.box[1] + o.box[3] <= k.box[1] + k.box[3] + 2)
    return [...marks, ...rest.filter((o) => !(/^(media|icon)$/.test(o.kind) && o.n === 1 && inside(o)))]
  }
  /** 1.4.3: the header's logo slot and menu button, as boxes: a wide wordmark is no icon and too low to be a picture */
  const headMarks = (r) => {
    const el = /** @type {Element} */ (headerEl), out = []
    const at = (q) => [Math.round(q.left + SX), Math.round(q.top - r.top), Math.round(q.width), Math.round(q.height)]
    const inkOf = (e) => { const c = rgba(cs(e).color); return c ? hexOf(c) : null }
    const mark = [...(homeMark(el)?.querySelectorAll('svg, img') ?? [])].find((m) => { const q = shown(m); return q && q.width >= 12 && q.height >= 8 && q.height <= 160 })
    if (mark) out.push({ kind: 'logo', tag: '', box: at(rect(mark)), n: 1, fill: null })
    const b = W <= 800 ? menuButtonIn(el) : null
    if (b) out.push({ kind: 'menu', tag: '', box: at(rect(b)), n: 1, fill: inkOf(b), radius: Math.min(999, px(cs(b).borderTopLeftRadius)) })
    return out
  }
  if (menu) {
    // the topmost layer under the middle of the screen, or under its upper part, that holds links and is no part of the page's flow
    for (const y of [0.5, 0.3, 0.75]) for (const x of [0.5, 0.8, 0.2]) {
      let best = null
      for (let e = document.elementFromPoint(W * x, H * y); e && e !== body && e !== html; e = e.parentElement) {
        const q = shown(e)
        if (q && (outOfFlow(e) || e.matches('dialog, [role=dialog], [popover]') || (headerEl && headerEl.contains(e))) && q.width >= W * 0.4 && q.height >= H * 0.25 && linksIn(e).length + [...e.querySelectorAll('button')].filter((b) => shown(b)).length >= 3 && !e.querySelector('main, [role=main]') && !(headerEl && e !== headerEl && e.contains(headerEl) && e.scrollHeight > H * 1.5)) best = e
      }
      let clear = 1
      for (let e = best; e && e !== html; e = e.parentElement) clear *= +cs(e).opacity
      if (!best || clear < 0.95) continue // still fading in
      // the panel as seen: what runs past the screen is not in the picture
      const q = rect(best), top = Math.max(0, q.top), bottom = Math.min(H, q.bottom)
      const r = { top, bottom, left: q.left, right: q.right, width: q.width, height: bottom - top }
      const paint = [best, ...desc(best)].find((d) => ownFill(d) && rect(d).height >= r.height * 0.6 && rect(d).width >= r.width * 0.8) || best
      return { box: [Math.round(q.left), Math.round(top), Math.round(q.width), Math.round(bottom - top)], surface: surfaceOf(paint), theme: lum(fromHex(surfaceOf(paint))) < 0.4 ? 'dark' : 'light', links: linksIn(best).length, outline: outlineOf([best], r).filter((o) => o.box[1] < r.height) }
    }
    return null
  }
  const sections = []
  // 1.4.4: a strip of offers or a search row above it is not the hero: the first section of some height is, unless the page's title stands in the low one
  const titled = (els) => els.some((e) => [e, ...desc(e)].some((d) => (d.tagName === 'H1' || px(cs(d).fontSize) >= 32) && ownText(d) && shown(d)))
  const tops = groups.map((els) => unionRect(els)), high = tops.findIndex((q) => q.height >= 120)
  const top = high > 0 && high <= 3 && tops[high].top + SY < H * 0.6 && !groups.slice(0, high).some(titled) ? high : 0
  groups.forEach((els, i) => {
    const r = unionRect(els)
    const el = els[0]
    const surface = surfaceOf(el)
    const bg = backgroundOf(els, r)
    const painted = paintedBox(el, r)
    const s = {
      index: i,
      box: docBox(r),
      how: el === footerEl ? 'landmark' : els.length > 1 ? 'merged' : /^(section|article|aside|footer)$/i.test(el.tagName) ? 'tag' : 'block',
      tag: el.tagName.toLowerCase(),
      pad: padOf(els, r),
      theme: themeOf(el, painted ? surfaceOf(painted.el) : surface, bg),
      surface: painted ? surfaceOf(painted.el) : surface,
      background: bg,
      bleed: painted ? (painted.r.width >= W * 0.98 ? 'full' : 'contained') : 'unpainted',
      contentWidth: contentWidthOf(els.length > 1 ? els[els.length - 1] : el, rect(els.length > 1 ? els[els.length - 1] : el)),
      grid: els.map(gridOf).filter(Boolean).sort((a, b) => b.items - a.items)[0] || null,
      dividers: dividersOf(el, r),
      features: { ...featuresOf(els, r, i, groups.length), first: i === top },
      outline: outlineOf(els, r),
    }
    sections.push(s)
  })
  // R-04: hero extras on the first section, when it starts within the first screen
  if (sections.length && sections[top].box[1] < H) {
    const hero = heroOf(groups[top], tops[top], sections[top].surface)
    if (hero) sections[top].hero = hero
  }

  // ---- header anatomy (R-08) ----
  let header = null
  if (headerEl) {
    // 1.4.3: a header can be no taller than its strip while the bar with the logo and the menu hangs below it: the bar counts
    const own = rect(headerEl)
    // only when the header's own box lacks them: a closed mega menu hangs there too
    const inOwn = (d) => { const q = d && shown(d); return !!q && q.bottom <= own.bottom + 4 }
    const seen = (e) => { let o = 1; for (let k = e; k && k !== body; k = k.parentElement) o *= +cs(k).opacity; return o > 0.05 }
    const whole = inOwn(homeMark(headerEl)) || linksIn(headerEl).filter(inOwn).length >= 3
    const hung = whole ? [] : desc(headerEl).filter((d) => outOfFlow(d) && d.querySelector('a[href]') && barAt(d) && seen(d)).map(rect).filter((q) => q.bottom > own.bottom + 4 && q.top <= own.bottom + 40)
    const below = hung.length ? Math.max(...hung.map((q) => q.bottom)) : own.bottom
    const r = { top: own.top, left: own.left, right: own.right, width: own.width, bottom: below, height: below - own.top }
    const s = cs(headerEl)
    let announcement = null
    const rows = blockKids(headerEl)
    const prev = headerEl.previousElementSibling
    const prevR = prev && shown(prev)
    // the bar: a thin full-width first row above the nav row, or a thin full-width block just before the header
    const bar = rows.length >= 2 && rows[0].r.height <= 56 && rows[0].r.width >= r.width * 0.9 && rows[1].r.top >= rows[0].r.bottom - 1 && !rows[0].k.matches('nav, [role=navigation]') && !rows[0].k.querySelector('nav, [role=navigation]') ? rows[0] : prevR && prevR.height <= 56 && prevR.width >= W * 0.9 && prevR.top + SY < 60 ? { k: prev, r: prevR } : stripEl ? { k: stripEl, r: rect(stripEl) } : null
    if (bar) announcement = { height: Math.round(bar.r.height), surface: surfaceOf(bar.k), theme: lum(fromHex(surfaceOf(bar.k))) < 0.4 ? 'dark' : 'light', link: !!bar.k.querySelector('a[href]'), dismiss: !!bar.k.querySelector('button') }
    const navRoot = headerEl.querySelector('nav, [role=navigation]') || headerEl
    const ctas = [...headerEl.querySelectorAll('a[href], button')].filter((b) => shown(b) && BUTTONISH(b) && !!ownFill(b))
    const items = linksIn(navRoot).filter((a) => !(bar && bar.k.contains(a)) && !ctas.includes(a) && !a.querySelector('svg, img') && wordCount(a.textContent || '') <= 4)
    const logo = !!headerEl.querySelector('a[href] svg, a[href] img')
    const pos = s.position
    header = {
      box: docBox(r),
      height: Math.round(r.height - (bar && headerEl.contains(bar.k) ? bar.r.height : 0)),
      sticky: /^(sticky|fixed)$/.test(pos),
      announcement,
      navItems: items.length,
      cta: ctas.length ? ctaOf(ctas[ctas.length - 1], surfaceOf(headerEl)) : null,
      logo,
      outline: withMarks(headMarks(r), outlineOf([headerEl], r)).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]),
      surface: surfaceOf(headerEl),
      transparent: !ownFill(headerEl) && !headerEl.querySelector(':scope > *') ? true : !ownFill(headerEl),
      theme: lum(fromHex(surfaceOf(headerEl))) < 0.4 ? 'dark' : 'light',
    }
  }
  // ---- footer anatomy (R-08) ----
  let footer = null
  const fEl = footerEl || (groups.length ? groups[groups.length - 1][0] : null)
  if (fEl) {
    const f = sections[sections.length - 1]?.features
    if (footerEl || (f && f.linkColumns >= 2)) {
      const r = rect(fEl)
      const legalRow = [...desc(fEl)].filter((d) => shown(d) && (/©|copyright/i.test(ownText(d)) || d.matches('a[href*="privacy" i]'))).map((d) => rect(d)).sort((a, b) => b.bottom - a.bottom)[0]
      footer = { box: docBox(r), columns: f ? f.linkColumns : 0, links: f ? f.links : 0, legal: legalRow ? { bottom: Math.round(r.bottom - legalRow.bottom), height: Math.round(legalRow.height) } : null, theme: sections[sections.length - 1]?.theme ?? null }
    }
  }
  return { page: { width: W, height: pageH, viewport: [W, H] }, header, sections, footer }
})
