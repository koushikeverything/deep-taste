// @ts-check
// Runs in the page, not in Node: the icons on the page (R-07), each inline SVG (top level, icon-sized)
// and icon-font glyph with its box, glyph extent, stroke width, paint (fill or stroke) and colour, and
// its identity from class tokens, a data-icon attribute or a <use> symbol id.
// S13, enforced here:
// - `vendorable: true` only for an allow-listed open set, identified without ambiguity, and never for
//   a logo. Licences (as given in the loop-2 brief, checked live 2026-12-14): Octicons MIT, Lucide
//   ISC, Heroicons MIT, Phosphor MIT, Tabler MIT, Feather MIT, Material Symbols / Material Icons
//   Apache-2.0. Anything else (Font Awesome, a product's own glyphs, an unknown class) is false.
// - The SVG markup kept (up to 30 distinct icons) is rebuilt from an allow-list: elements svg g path
//   circle rect line polyline polygon ellipse use; geometry and paint attributes only; a <use> keeps
//   only a local #id. No script, style, foreignObject, on* attribute, url() or external href survives.
// Plain JS, no Node APIs. Loaded by lib/walk.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const hex = (c) => {
    const m = c && String(c).match(/^(?:rgba?\(([^)]*)\)|color\(srgb ([^)]*)\))$/)
    if (!m) return c || null
    const [body, alpha] = (m[1] || m[2]).split('/')
    const p = body.split(/[\s,]+/).filter(Boolean).map(Number)
    const rgb = m[1] ? p.slice(0, 3) : p.slice(0, 3).map((v) => v * 255)
    const a = alpha != null ? parseFloat(alpha) : m[1] && p.length > 3 ? p[3] : 1
    if (a === 0) return null
    const h = '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
    return a < 1 ? h + ' @' + Math.round(a * 100) + '%' : h
  }
  // S5: a measured colour is hex (with an optional @alpha) or nothing: a url() paint server or a
  // keyword never reaches icons.json
  const colorOf = (v) => {
    const h = hex(v)
    return h && /^#[0-9a-f]{6}(?: @\d+%)?$/i.test(String(h)) ? h : null
  }
  const round = (v) => Math.round(v * 10) / 10
  const VENDORABLE = new Set(['octicons', 'lucide', 'heroicons', 'phosphor', 'tabler', 'feather', 'material-symbols', 'material-icons'])
  const STYLE_TOKENS = /^(fa|fas|far|fab|fal|fad|fa-(solid|regular|brands|light|thin|duotone|sharp|fw|lg|xs|sm|1x|2x|3x|spin)|ph|ph-(bold|fill|light|thin|duotone)|ti|icon|icon-tabler|octicon|lucide|feather|heroicon|heroicons|svg-inline--fa)$/
  // a class (or symbol id) token → [set, glyph name or null]
  const setOf = (t) => {
    let m
    if ((m = t.match(/^octicon(?:-(.+))?$/))) return ['octicons', m[1] || null]
    if ((m = t.match(/^lucide(?:-(.+))?$/))) return ['lucide', m[1] && m[1] !== 'icon' ? m[1] : null]
    if ((m = t.match(/^heroicons?(?:-(?:o-|s-|m-|mini-|solid-|outline-)?(.+))?$/))) return ['heroicons', m[1] || null]
    if ((m = t.match(/^(?:ph|phosphor)(?:-(.+))?$/))) return ['phosphor', m[1] && !/^(bold|fill|light|thin|duotone)$/.test(m[1]) ? m[1] : null]
    if ((m = t.match(/^(?:ti|tabler|icon-tabler)(?:-(.+))?$/))) return ['tabler', m[1] || null]
    if ((m = t.match(/^feather(?:-(.+))?$/))) return ['feather', m[1] || null]
    if ((m = t.match(/^material-symbols(?:-(?:outlined|rounded|sharp))?$/))) return ['material-symbols', null]
    if ((m = t.match(/^material-icons(?:-(?:outlined|round|sharp|two-tone))?$/))) return ['material-icons', null]
    if ((m = t.match(/^(?:fa|fas|far|fab|fal|fad|svg-inline--fa)$|^fa-(.+)$/))) return ['fontawesome', m[1] && !STYLE_TOKENS.test(t) ? m[1] : null]
    return null
  }
  const tokensOf = (el) => [...el.classList].map(String)
  const identify = (el, extra) => {
    const classes = tokensOf(el)
    const dataIcon = el.getAttribute('data-icon') || el.parentElement?.getAttribute('data-icon') || null
    const use = el.querySelector?.('use')
    const href = use ? use.getAttribute('href') || use.getAttribute('xlink:href') || '' : ''
    const symbol = /^#[\w:.-]+$/.test(href) ? href.slice(1) : null
    const sets = new Map()
    for (const t of [...classes, ...(symbol ? [symbol] : [])]) {
      const s = setOf(t)
      if (s) sets.set(s[0], sets.get(s[0]) || s[1])
    }
    if (dataIcon && el.getAttribute('data-prefix')?.startsWith('fa')) sets.set('fontawesome', dataIcon)
    const set = sets.size === 1 ? [...sets.keys()][0] : sets.size > 1 ? 'ambiguous' : null
    const name = set && set !== 'ambiguous' ? sets.get(set) || extra || dataIcon : dataIcon
    return { set, name: name ? String(name).slice(0, 60) : null, classes: classes.slice(0, 12).map((c) => c.slice(0, 60)), dataIcon: dataIcon ? dataIcon.slice(0, 60) : null, symbol: symbol ? symbol.slice(0, 60) : null }
  }
  // a logo: inside a link to the site's root, labelled with the site's name, or within a brand/logo element
  const site = (document.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || location.hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0] || '').toLowerCase()
  const isLogo = (el) => {
    const a = el.closest('a[href]')
    if (a) { try { const u = new URL(a.getAttribute('href'), location.href); if (u.origin === location.origin && (u.pathname === '/' || u.pathname === '')) return true } catch {} }
    const named = [el.getAttribute('aria-label'), el.querySelector('title')?.textContent, a?.getAttribute('aria-label')].filter(Boolean).join(' ').toLowerCase()
    if (site && site.length > 2 && named.includes(site)) return true
    return !!el.closest('[class*="logo" i], [class*="brand" i], [id*="logo" i], [aria-label*="logo" i], [data-testid*="logo" i]')
  }
  const hiddenUp = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return true
      if (/absolute|fixed/.test(cs.position) && /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(cs.clip)) return true
    }
    return false
  }

  // S13: the allow-listed rebuild of an SVG
  const ELS = new Set(['svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'use'])
  const ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'width', 'height', 'viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'clip-rule', 'transform', 'opacity'])
  const esc = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // S5 / S13: every kept attribute has a grammar; a value outside it is dropped, never escaped and kept
  const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?'
  const numRe = new RegExp(`^${NUM}(?:px|%)?$`)
  const listRe = new RegExp(`^(?:${NUM})(?:[\\s,]+${NUM})*$`)
  const viewBoxRe = new RegExp(`^${NUM}(?:[\\s,]+${NUM}){3}$`)
  const transformRe = new RegExp(`^(?:\\s*(?:matrix|translate|scale|rotate|skewX|skewY)\\s*\\(\\s*${NUM}(?:[\\s,]+${NUM})*\\s*\\)\\s*,?)+$`)
  const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\- ]*$/
  /** paint: none, currentColor or #hex only (an rgb() is turned into hex first) @param {string} v */
  const paintOk = (v) => {
    if (v === 'none' || v === 'currentColor') return v
    const h = /^#[0-9a-f]{3,8}$/i.test(v) ? v : hex(v)
    if (!h) return null
    const m = String(h).match(/^(#[0-9a-f]{6})(?: @(\d+)%)?$/i)
    if (m) return m[2] ? m[1] + Math.round((+m[2] / 100) * 255).toString(16).padStart(2, '0') : m[1]
    return /^#[0-9a-f]{3,8}$/i.test(String(h)) ? String(h) : null
  }
  const NUMERIC = new Set(['cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'stroke-width', 'opacity'])
  const ENUMS = { 'stroke-linecap': /^(butt|round|square)$/, 'stroke-linejoin': /^(miter|round|bevel|arcs|miter-clip)$/, 'fill-rule': /^(nonzero|evenodd)$/, 'clip-rule': /^(nonzero|evenodd)$/ }
  /** The value to keep for an attribute, or null to drop it. @param {string} name @param {string} raw */
  const clean = (name, raw) => {
    const v = String(raw).replace(/\s+/g, ' ').trim()
    if (v.length > 4000) return null
    if (name === 'd') return PATH.test(v) ? v : null
    if (NUMERIC.has(name)) return numRe.test(v) ? v : null
    if (name === 'points') return listRe.test(v) ? v : null
    if (name === 'viewBox') return viewBoxRe.test(v) ? v : null
    if (name === 'transform') return transformRe.test(v) ? v : null
    if (name === 'fill' || name === 'stroke') return paintOk(v)
    if (ENUMS[name]) return ENUMS[name].test(v) ? v : null
    return null
  }
  const sanitise = (node, depth) => {
    const tag = node.localName
    if (!ELS.has(tag)) return ''
    let attrs = depth === 0 ? ' xmlns="http://www.w3.org/2000/svg"' : ''
    for (const a of node.attributes) {
      const v = ATTRS.has(a.name) ? clean(a.name, a.value) : null
      if (v !== null) attrs += ` ${a.name}="${esc(v)}"`
    }
    if (tag === 'use') {
      const h = node.getAttribute('href') || node.getAttribute('xlink:href') || ''
      if (!/^#[\w:.-]+$/.test(h)) return '' // only a local symbol; an external or script href is dropped with its element
      attrs += ` href="${esc(h)}"`
    }
    if (depth === 0) {
      // paint set by CSS rather than attributes, so the copy draws like the page
      const cs = getComputedStyle(node)
      // S5: computed paint is kept only as none, currentColor or #hex (a url() paint server is dropped)
      const paint = (v) => (v === 'none' ? 'none' : v === cs.color ? 'currentColor' : paintOk(v))
      const add = (name, v) => {
        const ok = v == null ? null : clean(name, String(v))
        if (ok !== null) attrs += ` ${name}="${esc(ok)}"`
      }
      if (!node.hasAttribute('fill')) add('fill', paint(cs.fill))
      if (!node.hasAttribute('stroke') && cs.stroke !== 'none') add('stroke', paint(cs.stroke))
      if (!node.hasAttribute('stroke-width') && cs.stroke !== 'none') add('stroke-width', parseFloat(cs.strokeWidth))
      if (!node.hasAttribute('stroke-linecap') && cs.strokeLinecap !== 'butt') add('stroke-linecap', cs.strokeLinecap)
      if (!node.hasAttribute('stroke-linejoin') && cs.strokeLinejoin !== 'miter') add('stroke-linejoin', cs.strokeLinejoin)
    }
    const kids = [...node.children].map((c) => sanitise(c, depth + 1)).join('')
    return kids ? `<${tag}${attrs}>${kids}</${tag}>` : `<${tag}${attrs}/>`
  }

  const icons = []
  const svgs = []
  const seen = new Map()
  const SHAPES = 'path, circle, rect, line, polyline, polygon, ellipse, use'
  for (const svg of document.querySelectorAll('svg')) {
    if (icons.length >= 300) break
    if (svg.parentElement?.closest('svg')) continue // only top-level SVGs
    const r = svg.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.right <= 0 || r.left >= innerWidth || hiddenUp(svg)) continue
    const logo = isLogo(svg)
    if (Math.max(r.width, r.height) > 64 && !(logo && r.width <= 320 && r.height <= 120)) continue // an illustration or chart, not an icon
    let stroke = null, filled = false, stroked = false, fillColor = null, strokeColor = null
    for (const s of [...svg.querySelectorAll(SHAPES)].slice(0, 60)) {
      if (s.closest('foreignObject')) continue
      const cs = getComputedStyle(s)
      const f = cs.fill !== 'none' && +cs.fillOpacity > 0 && colorOf(cs.fill)
      const k = cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0 && +cs.strokeOpacity > 0 && colorOf(cs.stroke)
      if (f) { filled = true; fillColor ??= f }
      if (k) { stroked = true; stroke ??= round(parseFloat(cs.strokeWidth)); strokeColor ??= k }
    }
    if (!filled && !stroked) continue
    const color = filled ? fillColor : strokeColor
    let extent = [round(r.width), round(r.height)]
    try {
      const bb = /** @type {SVGSVGElement} */ (svg).getBBox()
      const vb = /** @type {SVGSVGElement} */ (svg).viewBox?.baseVal
      const scale = vb && vb.width && vb.height ? Math.min(r.width / vb.width, r.height / vb.height) : 1
      extent = [round(bb.width * scale), round(bb.height * scale)]
    } catch {}
    const id = identify(svg)
    const paint = filled && stroked ? 'fill+stroke' : filled ? 'fill' : 'stroke'
    const vendorable = !logo && !!id.set && VENDORABLE.has(id.set)
    const markup = sanitise(svg, 0)
    let ref = seen.get(markup)
    if (ref === undefined && svgs.length < 30 && markup.length <= 8000) {
      ref = svgs.length
      seen.set(markup, ref)
      svgs.push({ set: id.set, name: id.name, vendorable, ...(logo ? { logo: true } : {}), markup })
    }
    icons.push({
      kind: 'svg', box: [Math.round(r.left), Math.round(r.top), round(r.width), round(r.height)], extent, stroke: stroked ? stroke : null, paint, color,
      ...id, vendorable, ...(logo ? { logo: true } : {}),
      style: `${Math.round(Math.max(r.width, r.height))}px ${paint}${stroked ? ' ' + stroke : ''} ${color}`,
      svg: ref ?? null,
    })
  }
  // icon fonts: a ligature (Material) or a private-use glyph in ::before (Font Awesome, Phosphor, Tabler)
  const ctx = document.createElement('canvas').getContext('2d')
  for (const el of document.querySelectorAll('i, span, em, b')) {
    if (icons.length >= 300) break
    if (el.children.length) continue
    const cs = getComputedStyle(el)
    const before = getComputedStyle(el, '::before')
    const pua = /^["'][-]["']$/.test(before.content) || /^["'](?:[\ud83c-\udbff][\udc00-\udfff])["']$/.test(before.content)
    const text = (el.textContent || '').trim()
    const byClass = tokensOf(el).some((t) => setOf(t))
    const byFont = /icon|material|awesome|phosphor|tabler|glyph|symbols/i.test(cs.fontFamily + ' ' + before.fontFamily)
    if (!(pua || (byClass && text && text.length <= 40 && !/\s/.test(text)) || (byFont && text && text.length <= 40))) continue
    if (!byClass && !byFont) continue
    const r = el.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.right <= 0 || r.left >= innerWidth || hiddenUp(el)) continue
    const src = pua ? before : cs
    const glyph = pua ? before.content.slice(1, -1) : text
    let extent = [round(parseFloat(src.fontSize)), round(parseFloat(src.fontSize))]
    if (ctx) {
      ctx.font = `${src.fontStyle} ${src.fontWeight} ${src.fontSize} ${src.fontFamily}`
      const m = ctx.measureText(glyph)
      if (m.actualBoundingBoxRight + m.actualBoundingBoxLeft > 0) extent = [round(m.actualBoundingBoxLeft + m.actualBoundingBoxRight), round(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)]
    }
    const id = identify(el, pua ? null : text)
    const logo = isLogo(el)
    const color = colorOf(src.color)
    icons.push({
      kind: 'font', box: [Math.round(r.left), Math.round(r.top), round(r.width), round(r.height)], extent, stroke: null, paint: 'fill', color,
      ...id, vendorable: !logo && !!id.set && VENDORABLE.has(id.set), ...(logo ? { logo: true } : {}),
      style: `${round(parseFloat(src.fontSize))}px font ${color}`,
      svg: null,
    })
  }
  return { url: location.href, count: icons.length, icons, svgs }
})()
