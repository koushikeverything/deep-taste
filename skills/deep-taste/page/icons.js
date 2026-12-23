// @ts-check
// Runs in the page, not in Node: the icons on the page (R-07), each inline SVG (top level, icon-sized)
// and icon-font glyph with its box, glyph extent, stroke width, paint (fill or stroke) and colour, and
// its identity from class tokens, a data-icon attribute or a <use> symbol id.
// I1: the colour is the one painted: the most common computed fill (or stroke) of the SVG's shapes,
// a <use>'s symbol resolved against the <use> (currentColor = its color); a CSS mask icon (8–32 px,
// mask-image with a background colour) takes its background colour; a Private Use Area ::before glyph
// its color. Each icon also records its context: tab, nav, button, link, row, heading or other.
// S13, enforced here:
// - `vendorable: true` only for an allow-listed open set, identified without ambiguity, and never for
//   a logo. Licences (as given in the loop-2 brief, checked live 2026-12-14): Octicons MIT, Lucide
//   ISC, Heroicons MIT, Phosphor MIT, Tabler MIT, Feather MIT, Material Symbols / Material Icons
//   Apache-2.0. Anything else (Font Awesome, a product's own glyphs, an unknown class) is false.
// - The SVG markup kept (up to 30 distinct icons) is rebuilt from an allow-list: elements svg g path
//   circle rect line polyline polygon ellipse use; geometry and paint attributes only; a <use> keeps
//   only a local #id. No script, style, foreignObject, on* attribute, url() or external href survives.
// R-01 (loop 3): each icon also gets `meaning` (lookup words from its symbol id, data-icon, <title>,
// aria-label or control label; P5: [a-z] words only), `container` ({ fill, radius, box } of the tile it
// sits in, or null) and `drawn` (1.4.2: a simple figure read off its shapes), `look` (1.4.3: { solid, line, fill, even, top, grid }, how it is drawn) and `key` (set:name, else drawn, else the meaning, else size:WxH). R-02: the result's `logo`
// is { kind: svg|img|css, slot: { box, color }, logoSvg? (sanitised as above), src? (a reference,
// F-03: never fetched here) } or null.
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
    const raw = set && set !== 'ambiguous' ? sets.get(set) || extra || dataIcon : dataIcon
    // check S-P2-2: a name is [a-z0-9-]{1,60} ("_" read as "-") or nothing: page prose in a data-icon
    // or a ligature never becomes a key or a stand-in's "stand-in for"; the meaning or size keys it then
    const low = raw ? String(raw).toLowerCase().replace(/_/g, '-') : ''
    const name = /^[a-z0-9-]{1,60}$/.test(low) ? low : null
    return { set, name, classes: classes.slice(0, 12).map((c) => c.slice(0, 60)), dataIcon: dataIcon ? dataIcon.slice(0, 60) : null, symbol: symbol ? symbol.slice(0, 60) : null }
  }
  // a logo: inside a link to the site's root, labelled with the site's name, or within a brand/logo element
  const site = (document.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || location.hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0] || '').toLowerCase()
  const isLogo = (el) => {
    const a = el.closest('a[href]')
    if (a) { try { const u = new URL(a.getAttribute('href'), location.href); if (u.origin === location.origin && (u.pathname === '/' || u.pathname === '')) return true } catch {} }
    const names = [el.getAttribute('aria-label'), el.querySelector('title')?.textContent, a?.getAttribute('aria-label')].map((x) => (x || '').trim().toLowerCase())
    if (site && site.length > 2 && names.some((x) => x.includes(site) && x.length <= site.length + 12)) return true // not "news about <site>"
    // 1.4.2: the element that says logo or brand is the mark's own small box, and says so by name: a wrapper around
    // the page, or a colour utility (text-brand-500), is no logo
    const NAMED = /(?:^|[-_]|header|footer|site|nav|navbar|main|company|app)(?:logo|brand|logotype|wordmark)(?:[-_\d]|$)/i
    const UTILITY = /:|^(?:text|bg|border|fill|stroke|ring|from|via|to|shadow|outline|decoration|accent|caret|divide)-/
    for (let e = el, i = 0; e && e !== document.body && i < 8; e = e.parentElement, i++) {
      const b = e.getBoundingClientRect()
      if (i && (b.width > 400 || b.height > 160)) return false
      const parts = String(e.getAttribute('class') || '').split(/\s+/).flatMap((c) => (UTILITY.test(c) ? [] : [c.replace(/([a-z])([A-Z])/g, '$1-$2')]))
      if ([...parts, e.id || '', e.getAttribute('data-testid') || ''].some((x) => NAMED.test(x)) || /\blogo\b/i.test(e.getAttribute('aria-label') || '')) return true
    }
    return false
  }
  const hiddenUp = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return true
      if (/absolute|fixed/.test(cs.position) && /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(cs.clip)) return true
    }
    return false
  }

  // I1: where an icon sits, from role or tag: the nearest tab, nav/rail item, button, link, row or heading
  const contextOf = (el) => {
    for (let e = el.parentElement, i = 0; e && e !== document.body && i < 8; e = e.parentElement, i++) {
      const role = e.getAttribute('role') || ''
      const tag = e.tagName.toLowerCase()
      if (role === 'tab') return 'tab'
      if (/^h[1-6]$/.test(tag) || role === 'heading') return 'heading'
      const inNav = !!e.closest('nav, aside, [role=navigation], [role=tablist], [role=menubar]')
      if (/^(tr|li)$/.test(tag) || /^(row|listitem|option|treeitem|gridcell)$/.test(role)) return inNav ? 'nav' : 'row'
      if (tag === 'button' || /^(button|menuitem|menuitemcheckbox|menuitemradio|switch)$/.test(role) || (tag === 'input' && /^(button|submit)$/i.test(e.type))) return inNav ? 'nav' : 'button'
      if ((tag === 'a' && e.hasAttribute('href')) || role === 'link') return inNav ? 'nav' : 'link'
    }
    return el.closest('nav, aside, [role=navigation]') ? 'nav' : 'other'
  }
  // I1: the painted colour of one shape: a <use> is resolved into its symbol, where an unset or
  // currentColor paint takes the <use>'s own computed paint or color
  const SHAPE_SEL = 'path, circle, rect, line, polyline, polygon, ellipse'
  const paintsOf = (s) => {
    const cs = getComputedStyle(s)
    const own = (k) => {
      const v = k === 'fill' ? cs.fill : cs.stroke
      if (v === 'none') return null
      if (k === 'fill' && !(+cs.fillOpacity > 0)) return null
      if (k === 'stroke' && !(parseFloat(cs.strokeWidth) > 0 && +cs.strokeOpacity > 0)) return null
      return colorOf(v)
    }
    if (s.tagName.toLowerCase() !== 'use') return [{ fill: own('fill'), stroke: own('stroke'), width: parseFloat(cs.strokeWidth) }]
    const ref = (s.getAttribute('href') || s.getAttribute('xlink:href') || '').trim()
    let target = null
    try { target = ref.startsWith('#') ? document.getElementById(ref.slice(1)) : null } catch {}
    if (!target) return [{ fill: own('fill'), stroke: own('stroke'), width: parseFloat(cs.strokeWidth) }]
    const shapes = target.matches(SHAPE_SEL) ? [target] : [...target.querySelectorAll(SHAPE_SEL)].slice(0, 60)
    // the first paint attribute or inline style from the shape up to the symbol, else the <use>'s
    const spec = (t, k) => {
      for (let e = t; e; e = e.parentElement) {
        const v = (e.style && e.style.getPropertyValue(k)) || e.getAttribute(k)
        if (v) return v.trim()
        if (e === target) break
      }
      return null
    }
    return shapes.map((t) => {
      const one = (k) => {
        const v = spec(t, k)
        if (v == null || /^inherit$/i.test(v)) return own(k)
        if (/^none$/i.test(v)) return null
        if (/^currentcolor$/i.test(v)) return colorOf(cs.color)
        return colorOf(getComputedStyle(t)[k]) || colorOf(v)
      }
      const w = parseFloat(spec(t, 'stroke-width') || cs.strokeWidth)
      return { fill: one('fill'), stroke: one('stroke'), width: w }
    })
  }
  const most = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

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

  // R-01 / P5: an icon's meaning, as lookup words only: lowercase [a-z]{2,20}, at most 4, from the
  // first of: its <use> symbol id, data-icon, the SVG <title>, aria-label, the nearest control's label.
  // A prefix up to an "icon" marker (cu3-icon-, icon-, ic-) goes, camelCase is split, and digits,
  // version tags (v4) and filler (ia, svg) are dropped: cu3-icon-v4IaSidebarCalendar → sidebar calendar
  const FILLER = new Set(['icon', 'icons', 'ic', 'icn', 'ico', 'svg', 'ia', 'glyph', 'sym', 'symbol', 'img', 'image'])
  const MARKER = new Set(['icon', 'icons', 'ic', 'icn', 'ico'])
  /** @param {string | null | undefined} raw @returns {string[]} */
  const wordsOf = (raw) => {
    if (!raw) return []
    let parts = String(raw).slice(0, 200).split(/[^A-Za-z0-9]+/).filter(Boolean)
    const mark = parts.findIndex((p) => MARKER.has(p.toLowerCase()))
    if (mark >= 0 && mark < parts.length - 1) parts = parts.slice(mark + 1)
    const out = []
    for (const p of parts) {
      if (/\d.*\d/.test(p) && !/[a-z][A-Z]/.test(p)) continue // a hashed token (a1b2c3)
      const toks = p.match(/[A-Z]?[a-z]+|[A-Z]+(?![a-z])|\d+/g) || []
      toks.forEach((t, n) => {
        if (/^\d/.test(t) || /^\d/.test(toks[n + 1] || '')) return // a digit, or a tag before one (v4, cu3)
        const w = t.toLowerCase()
        if (/^[a-z]{2,20}$/.test(w) && !FILLER.has(w) && !out.includes(w)) out.push(w)
      })
    }
    return out.slice(0, 4)
  }
  const CONTROL = 'button, a[href], summary, [role=button], [role=tab], [role=link], [role=menuitem], [role=option], [role=treeitem]'
  const controlLabel = (el) => {
    const c = el.parentElement?.closest(CONTROL)
    if (!c) return null
    const t = c.getAttribute('aria-label') || c.getAttribute('title') || (c.textContent || '').replace(/\s+/g, ' ').trim()
    return t && t.length <= 60 ? t : null
  }
  /** @param {Element} el @param {{ symbol: string | null, dataIcon: string | null }} id */
  const meaningOf = (el, id) => {
    const sources = [id.symbol, id.dataIcon, el.querySelector?.(':scope > title')?.textContent, el.getAttribute('aria-label'), controlLabel(el)]
    for (const s of sources) {
      const w = wordsOf(s)
      if (w.length) return w.join(' ')
    }
    return null
  }
  // R-01: the tile, badge or circle an icon sits in: the nearest ancestor within 2.5× the icon's box
  // that paints a background or is rounded by a quarter of its size or more
  /** @param {Element} el @param {DOMRect} r */
  const containerOf = (el, r) => {
    for (let e = el.parentElement, i = 0; e && e !== document.body && i < 6; e = e.parentElement, i++) {
      const b = e.getBoundingClientRect()
      if (b.width > r.width * 2.5 + 0.5 || b.height > r.height * 2.5 + 0.5) return null
      const cs = getComputedStyle(e)
      const fill = colorOf(cs.backgroundColor)
      const radius = parseFloat(cs.borderTopLeftRadius) || 0
      if (fill || (radius > 0 && radius >= Math.min(b.width, b.height) / 4)) return { fill, radius: round(radius), box: [Math.round(b.left), Math.round(b.top), round(b.width), round(b.height)] }
    }
    return null
  }
  /**
   * 1.4.2 (A-09): what a simple icon draws, read off its shapes: a chevron, an arrow, a cross, a plus, a tick… or
   * null. The words around an icon say what its control does ("quick add shoe", "previous"), often not what it shows.
   * The shapes are painted on a canvas that is never put in the page, and held to each figure's centre lines.
   */
  const G = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const N = 72
  let drawnSize = 0
  /** the shapes of an <svg> (a <use> as its target), each with its transform inside the svg or symbol @param {Element} svg */
  const partsOf = (svg) => {
    const out = []
    const add = (s, root, paint) => {
      // no simple figure is this long, and a page must not make the run paint for minutes: a figure, then all of them
      const size = (s.getAttribute('d') || s.getAttribute('points') || '').length
      if (out.length >= 12 || size > 4000 || (drawnSize += size + 50) > 200000) throw new Error('no simple figure')
      let m = new DOMMatrix()
      for (let e = s; e && e !== root; e = e.parentElement) {
        // read one by one: consolidate() would merge the page's own list of them
        const list = e.transform?.baseVal
        for (let i = Math.min(list?.numberOfItems ?? 0, 20) - 1; i >= 0; i--) { const l = list.getItem(i).matrix; m = new DOMMatrix([l.a, l.b, l.c, l.d, l.e, l.f]).multiply(m) }
      }
      const v = (k) => { try { return s[k].baseVal.value } catch { return 0 } }
      const p = new Path2D(), tag = s.localName
      if (tag === 'path') p.addPath(new Path2D(s.getAttribute('d') || ''))
      else if (tag === 'line') { p.moveTo(v('x1'), v('y1')); p.lineTo(v('x2'), v('y2')) }
      else if (tag === 'rect') p.rect(v('x'), v('y'), v('width'), v('height'))
      else if (tag === 'circle') p.arc(v('cx'), v('cy'), v('r'), 0, 7)
      else if (tag === 'ellipse') p.ellipse(v('cx'), v('cy'), v('rx'), v('ry'), 0, 0, 7)
      else { const pts = [...(s.points || [])]; pts.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); if (tag === 'polygon') p.closePath() }
      const cs = getComputedStyle(s), o = paint ? getComputedStyle(paint) : cs
      const has = (k) => s.getAttribute(k) !== null || s.style?.[k]
      const fill = (has('fill') ? cs : o).fill, stroke = (has('stroke') ? cs : o).stroke
      out.push({ p, m, fill: fill !== 'none' && colorOf(fill), stroke: stroke !== 'none' && colorOf(stroke), w: parseFloat((has('stroke-width') ? cs : o).strokeWidth) || 1, even: cs.fillRule === 'evenodd' })
    }
    for (const s of [...svg.querySelectorAll(SHAPE_SEL + ', use')].slice(0, 13)) {
      if (s.closest('defs, clipPath, mask, symbol')) continue
      if (s.localName !== 'use') { add(s, svg, null); continue }
      const ref = s.getAttribute('href') || s.getAttribute('xlink:href') || ''
      const target = /^#[\w:.-]+$/.test(ref) ? document.getElementById(ref.slice(1)) : null
      if (!target) return []
      for (const k of target.matches(SHAPE_SEL) ? [target] : [...target.querySelectorAll(SHAPE_SEL)].slice(0, 13)) add(k, target, s)
    }
    return out
  }
  /**
   * 1.4.3 (A-09): how the icon is drawn, whatever it shows: solid or in lines, the line's weight and the drawing's length as a
   * share of the icon's box (%), whether its left mirrors its right, and its top: a point (a star), a dip (a heart) or flat (a bookmark).
   * ink: its pixels, the drawing 64 long on its longer side; grown: raster pixels per 1% of the icon's box
   */
  const lookOf = (ink, [L, T, R, B], grown, fill, figure) => {
    const w = R - L, h = B - T, on = new Uint8Array((N + 2) * (N + 2)), at = (x, y) => (y + 1) * (N + 2) + x + 1
    for (const [x, y] of ink) on[at(x, y)] = 1
    // each pixel's distance to the nearest unpainted one (two passes, 1 straight and 1.4 across)
    const far = Float32Array.from(on, (v) => (v ? 99 : 0)), W2 = N + 2
    const least = (i, js, ks) => { for (const j of js) far[i] = Math.min(far[i], far[i + j] + 1); for (const k of ks) far[i] = Math.min(far[i], far[i + k] + 1.4) }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (on[at(x, y)]) least(at(x, y), [-1, -W2], [-W2 - 1, -W2 + 1])
    for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) if (on[at(x, y)]) least(at(x, y), [1, W2], [W2 - 1, W2 + 1])
    const all = ink.map(([x, y]) => at(x, y)), thickest = Math.max(...all.map((i) => far[i])) * 2 - 1
    const solid = !figure && thickest >= 64 * 0.18 // a chevron or a cross is made of lines, however heavy
    // across a line t pixels wide the distances run 1, 2 … 2, 1: their mean is (t + 2) / 4, whatever the line's length
    const t = (4 * all.reduce((sum, i) => sum + far[i], 0)) / all.length - 2
    const line = solid || t <= 0 ? null : Math.round((t / grown) * 10) / 10
    const near = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < N && y + dy >= 0 && y + dy < N && on[at(x + dx, y + dy)]) return true; return false }
    const even = ink.filter(([x, y]) => near(L + R - 1 - x, y)).length / ink.length > 0.96
    // how far down its first ink is, over a strip around each of these places
    const drop = (/** @type {number} */ k) => { const m = L + k * (w - 1); let y = B; for (const p of ink) if (Math.abs(p[0] - m) <= Math.max(1, w * 0.03) && p[1] < y) y = p[1]; return (y - T) / h }
    const mid = drop(0.5), side = [drop(0.25), drop(0.75)]
    const top = !even ? null : mid < 0.05 && Math.min(...side) > 0.15 ? 'point' : mid > 0.08 && Math.max(...side) < 0.05 ? 'dip' : mid < 0.04 && Math.max(...side) < 0.04 ? 'flat' : null
    // 1.4.4: the drawing in 8 × 8 squares, each 0 to 9 by its ink: enough to tell a bag with a handle from a square one, not to redraw it
    const cells = new Uint16Array(64), dx = Math.floor((64 - w) / 2), dy = Math.floor((64 - h) / 2)
    for (const [x, y] of ink) cells[Math.min(7, Math.max(0, (y - T + dy) >> 3)) * 8 + Math.min(7, Math.max(0, (x - L + dx) >> 3))]++
    const grid = [...cells].map((n) => Math.min(9, Math.round((n / 64) * 9))).join('')
    return { solid, line, fill, even, top, grid }
  }
  /** @param {Element} svg @returns {{ name: string | null, look: any } | null} */
  const drawnShape = (svg) => {
    if (!G) return null
    try {
      const parts = partsOf(svg)
      if (!parts.length) return null
      G.canvas.width = G.canvas.height = N
      const paint = (/** @type {DOMMatrix} */ view) => {
        G.setTransform(1, 0, 0, 1, 0, 0)
        G.clearRect(0, 0, N, N)
        for (const s of parts) {
          G.setTransform(view.multiply(s.m))
          if (s.fill) G.fill(s.p, s.even ? 'evenodd' : 'nonzero')
          if (s.stroke) { G.lineWidth = s.w; G.stroke(s.p) }
        }
        const d = G.getImageData(0, 0, N, N).data, ink = []
        for (let i = 0; i < N * N; i++) if (d[i * 4 + 3] > 127) ink.push([i % N, Math.floor(i / N)])
        return ink
      }
      const boxOf = (ink) => { const xs = ink.map((p) => p[0]), ys = ink.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs) + 1, Math.max(...ys) + 1] }
      // find the ink in the viewBox, then paint again with the ink filling the canvas
      const vb = /** @type {SVGSVGElement} */ (svg).viewBox?.baseVal, r0 = svg.getBoundingClientRect()
      const [vx, vy, vw, vh] = vb && vb.width && vb.height ? [vb.x, vb.y, vb.width, vb.height] : [0, 0, r0.width, r0.height]
      const k0 = N / Math.max(vw, vh)
      let ink = paint(new DOMMatrix().scale(k0).translate(-vx, -vy))
      if (ink.length < 12) return null
      const [a, b, c, d] = boxOf(ink)
      const k1 = (N - 8) / Math.max(c - a, d - b)
      ink = paint(new DOMMatrix().translate(4, 4).scale(k1).translate(-a, -b).scale(k0).translate(-vx, -vy))
      if (ink.length < 40) return null
      const [L, T, R, B] = boxOf(ink), w = R - L, h = B - T
      const said = (/** @type {string | null} */ name) => ({ name, look: lookOf(ink, [L, T, R, B], (k1 * N) / 100, Math.min(100, Math.round((Math.max(c - a, d - b) / N) * 100)), !!name) })
      const lines = { 'chevron-right': [[0, 0, 1, 0.5], [1, 0.5, 0, 1]], 'chevron-left': [[1, 0, 0, 0.5], [0, 0.5, 1, 1]], 'chevron-down': [[0, 0, 0.5, 1], [0.5, 1, 1, 0]], 'chevron-up': [[0, 1, 0.5, 0], [0.5, 0, 1, 1]], x: [[0, 0, 1, 1], [1, 0, 0, 1]], plus: [[0.5, 0, 0.5, 1], [0, 0.5, 1, 0.5]], menu: [[0, 0, 1, 0], [0, 0.5, 1, 0.5], [0, 1, 1, 1]] }
      /** @type {[string, number[][]][]} */
      const figures = Object.entries(lines)
      for (const k of [0.3, 0.36, 0.42]) figures.push(['check', [[0, 0.5, k, 1], [k, 1, 1, 0]]], ['check', [[0, 0.62, k, 1], [k, 1, 1, 0]]])
      for (const k of [0.3, 0.4, 0.5, 0.6]) {
        figures.push(['arrow-right', [[0, 0.5, 1, 0.5], [1 - k, 0, 1, 0.5], [1, 0.5, 1 - k, 1]]], ['arrow-left', [[0, 0.5, 1, 0.5], [k, 0, 0, 0.5], [0, 0.5, k, 1]]], ['arrow-down', [[0.5, 0, 0.5, 1], [0, 1 - k, 0.5, 1], [0.5, 1, 1, 1 - k]]], ['arrow-up', [[0.5, 0, 0.5, 1], [0, k, 0.5, 0], [0.5, 0, 1, k]]])
      }
      for (const k of [0, 0.15, 0.3, 0.45]) figures.push(['arrow-up-right', [[0, 1, 1, 0], [k, 0, 1, 0], [1, 0, 1, 1 - k]]], ['arrow-down-right', [[0, 0, 1, 1], [k, 1, 1, 1], [1, 1, 1, k]]])
      if (h < w * 0.3) return said(ink.length > w * h * 0.85 ? 'minus' : null)
      if (w < h * 0.3) return said(null)
      const few = ink.filter((_, i) => i % Math.ceil(ink.length / 300) === 0)
      const set = new Set(ink.map(([x, y]) => y * N + x))
      let best = null, least = 0.055 * N // the largest mean slack that still counts
      for (const [name, segs] of figures) {
        // the centre lines sit half a stroke inside the ink's box; the stroke is the ink's area over their length
        let t = 0, at = segs
        for (let i = 0; i < 3; i++) {
          at = segs.map(([x1, y1, x2, y2]) => [L + t / 2 + x1 * (w - t), T + t / 2 + y1 * (h - t), L + t / 2 + x2 * (w - t), T + t / 2 + y2 * (h - t)])
          t = ink.length / at.reduce((s, [x1, y1, x2, y2]) => s + Math.hypot(x2 - x1, y2 - y1), 0)
        }
        if (t > N * 0.19) continue // too heavy to be a line: a solid shape
        const far = ([x, y]) => Math.min(...at.map(([x1, y1, x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, u = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - x1 - u * dx, y - y1 - u * dy) }))
        let miss = 0, all = 0
        for (const [x1, y1, x2, y2] of at) for (let i = 0; i <= 24; i++) { all++; if (!set.has(Math.floor(y1 + ((y2 - y1) * i) / 24) * N + Math.floor(x1 + ((x2 - x1) * i) / 24))) miss++ }
        if (miss / all > 0.06) continue
        const off = few.map((p) => Math.max(0, far([p[0] + 0.5, p[1] + 0.5]) - t / 2)).sort((x, y) => x - y)
        const slack = off[Math.floor(off.length * 0.97)]
        if (slack < least) { least = slack; best = name }
      }
      return said(best)
    } catch {
      return null
    }
  }
  /** R-01: set:name, else the meaning, else the size. @param {{ set: string | null, name: string | null }} id @param {string | null} meaning @param {DOMRect} r */
  const keyOf = (id, meaning, r, drawn = null) => (id.set && id.set !== 'ambiguous' && id.name ? `${id.set}:${id.name}` : drawn || meaning || `size:${Math.round(r.width)}x${Math.round(r.height)}`)
  const extra = (el, id, r, shape = null) => {
    const meaning = meaningOf(el, id), drawn = shape?.name ?? null
    return { meaning, ...(drawn ? { drawn } : {}), ...(shape?.look ? { look: shape.look } : {}), container: containerOf(el, r), key: keyOf(id, meaning, r, drawn) }
  }

  const icons = []
  const svgs = []
  const seen = new Map(), shapes = new Map()
  /** @type {any} R-02: the logo's slot, its sanitised markup when inline SVG, else its src as a reference (F-03) */
  let logoFound = null
  const SHAPES = 'path, circle, rect, line, polyline, polygon, ellipse, use'
  for (const svg of document.querySelectorAll('svg')) {
    if (icons.length >= 300) break
    if (svg.parentElement?.closest('svg')) continue // only top-level SVGs
    const r = svg.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.right <= 0 || r.left >= innerWidth || hiddenUp(svg)) continue
    const logo = isLogo(svg)
    if (Math.max(r.width, r.height) > 64 && !(logo && r.width <= 320 && r.height <= 120)) continue // an illustration or chart, not an icon
    // I1: count the painted colour of every shape; the icon's colour covers the most shapes
    let stroke = null, filled = false, stroked = false
    const fills = new Map(), strokes = new Map()
    for (const s of [...svg.querySelectorAll(SHAPES)].slice(0, 60)) {
      if (s.closest('foreignObject')) continue
      for (const p of paintsOf(s)) {
        if (p.fill) { filled = true; fills.set(p.fill, (fills.get(p.fill) || 0) + 1) }
        if (p.stroke) { stroked = true; stroke ??= round(p.width); strokes.set(p.stroke, (strokes.get(p.stroke) || 0) + 1) }
      }
    }
    if (!filled && !stroked) continue
    const color = filled ? most(fills) : most(strokes)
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
    const box = [Math.round(r.left), Math.round(r.top), round(r.width), round(r.height)]
    if (logo && !logoFound && markup.length <= 40000) logoFound = { kind: 'svg', slot: { box, color }, logoSvg: markup }
    icons.push({
      kind: 'svg', box, extent, stroke: stroked ? stroke : null, paint, color,
      context: contextOf(svg),
      ...id, vendorable, ...(logo ? { logo: true } : {}),
      style: `${Math.round(Math.max(r.width, r.height))}px ${paint}${stroked ? ' ' + stroke : ''} ${color}`,
      svg: ref ?? null,
      ...extra(svg, id, r, logo ? null : (shapes.has(markup) ? shapes : shapes.set(markup, shapes.size < 80 ? drawnShape(svg) : null)).get(markup)),
    })
  }
  // F-03: a logo drawn by an <img> or a CSS background: the slot, and its src as a reference only.
  // The page script never fetches it.
  const srcRef = (s) => {
    const v = String(s || '').trim()
    if (/^data:/i.test(v)) return v.slice(0, Math.min(40, v.indexOf(',') > 0 ? v.indexOf(',') : 40)) + ',…' // check S-P2-2: 40 characters at most
    try { const u = new URL(v, location.href); return /^https?:$/.test(u.protocol) ? u.href.slice(0, 500) : null } catch { return null }
  }
  const logoBox = (el) => {
    const r = el.getBoundingClientRect()
    return r.width >= 8 && r.height >= 8 && r.width <= 320 && r.height <= 120 && r.right > 0 && r.left < innerWidth && !hiddenUp(el) ? r : null
  }
  if (!logoFound) {
    for (const img of [...document.querySelectorAll('img')].slice(0, 200)) {
      const r = logoBox(img)
      const alt = (img.getAttribute('alt') || '').toLowerCase()
      if (!r || !(isLogo(img) || (site.length > 2 && alt.includes(site)) || /logo/.test(alt))) continue
      logoFound = { kind: 'img', slot: { box: [Math.round(r.left), Math.round(r.top), round(r.width), round(r.height)], color: null }, src: srcRef(img.currentSrc || img.getAttribute('src')) }
      break
    }
  }
  if (!logoFound) {
    for (const el of [...document.querySelectorAll('a[href], [class*="logo" i], [class*="brand" i], [id*="logo" i]')].slice(0, 300)) {
      const bg = getComputedStyle(el).backgroundImage
      const m = bg && bg.match(/url\(["']?([^"')]+)["']?\)/)
      const r = m ? logoBox(el) : null
      if (!r || !isLogo(el) || el.querySelector('svg, img')) continue
      logoFound = { kind: 'css', slot: { box: [Math.round(r.left), Math.round(r.top), round(r.width), round(r.height)], color: null }, src: srcRef(m[1]) }
      break
    }
  }
  // I1: CSS mask icons: an element 8–32 px with a mask-image and a background colour, painted that colour
  for (const el of document.body.querySelectorAll('*')) {
    if (icons.length >= 300) break
    if (el.closest('svg')) continue
    const cs = getComputedStyle(el)
    const mask = cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage && cs.webkitMaskImage !== 'none' ? cs.webkitMaskImage : ''
    if (!mask) continue
    const r = el.getBoundingClientRect()
    if (r.width < 8 || r.height < 8 || r.width > 32 || r.height > 32 || r.right <= 0 || r.left >= innerWidth || hiddenUp(el)) continue
    const color = colorOf(cs.backgroundColor)
    if (!color) continue
    const name = (mask.match(/([\w-]+)\.svg/) || [])[1] || null
    icons.push({
      kind: 'mask', box: [Math.round(r.left), Math.round(r.top), round(r.width), round(r.height)], extent: [round(r.width), round(r.height)], stroke: null, paint: 'fill', color,
      context: contextOf(el), set: null, name: name && /^[a-z0-9-]{1,60}$/.test(name.toLowerCase()) ? name.toLowerCase() : null, vendorable: false,
      style: `${Math.round(Math.max(r.width, r.height))}px fill ${color}`,
      svg: null,
      ...extra(el, { set: null, name: null, symbol: name, dataIcon: el.getAttribute('data-icon') }, r),
    })
  }
  // icon fonts: a ligature (Material) or a private-use glyph in ::before (Font Awesome, Phosphor, Tabler,
  // or a product's own font: I1, a Private Use Area glyph counts on its own)
  const ctx = document.createElement('canvas').getContext('2d')
  for (const el of document.body.querySelectorAll('*')) {
    if (icons.length >= 300) break
    if (el.children.length || el.closest('svg')) continue
    const cs = getComputedStyle(el)
    const before = getComputedStyle(el, '::before')
    const pua = /^["'][-]["']$/.test(before.content) || /^["'](?:[\ud83c-\udbff][\udc00-\udfff])["']$/.test(before.content)
    const text = (el.textContent || '').trim()
    const byClass = tokensOf(el).some((t) => setOf(t))
    const byFont = /icon|material|awesome|phosphor|tabler|glyph|symbols/i.test(cs.fontFamily + ' ' + before.fontFamily)
    if (!(pua || (byClass && text && text.length <= 40 && !/\s/.test(text)) || (byFont && text && text.length <= 40))) continue
    if (!byClass && !byFont && !pua) continue
    if (!pua && !/^(i|span|em|b)$/i.test(el.tagName)) continue // beyond i/span/em/b, only a Private Use Area glyph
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
      context: contextOf(el),
      ...id, vendorable: !logo && !!id.set && VENDORABLE.has(id.set), ...(logo ? { logo: true } : {}),
      style: `${round(parseFloat(src.fontSize))}px font ${color}`,
      svg: null,
      ...extra(el, id, r),
    })
  }
  return { url: location.href, count: icons.length, icons, svgs, logo: logoFound }
})()
