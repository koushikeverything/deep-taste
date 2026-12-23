// @ts-check
// Runs in the page, not in Node: the gate before a canvas is done; what it finds is what reviewers kept finding by eye.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(async () => {
  await document.fonts.ready
  await new Promise((r) => setTimeout(r, 600))
  // loop 4 U9 (R-12, A-07): the six-width pass of a website canvas. lib/check.mjs sets the viewport to one width,
  // widens the frames of the pieces that carry data-section, data-text-role or data-page-type to it, sets
  // __deepTasteSitePass to the width, and runs this script again: it then only reads, per piece, each
  // [data-section]'s content width and theme, each [data-text-role]'s font size, and the data-page-type values.
  // Sizes are layout sizes (offsetWidth, computed font-size), so the canvas's zoom never changes them.
  const sitePass = /** @type {any} */ (window).__deepTasteSitePass
  if (sitePass) {
    const rgbaOf = (c) => { const m = (c || '').match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]] : null }
    const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    const luma = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
    const up = (e) => e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null)
    // as page/sections.js decides it: the first painted ground at or above the section; over a picture or
    // gradient, light text means a dark section
    const themeOf = (el) => {
      for (let e = el; e; e = up(e)) {
        const cs = getComputedStyle(e), c = rgbaOf(cs.backgroundColor)
        if (c && c[3] > 0.5) return luma(c) < 0.4 ? 'dark' : 'light'
        if (cs.backgroundImage !== 'none') { const t = rgbaOf(getComputedStyle(el.querySelector('h1, h2, h3, p') || el).color); return t && luma(t) > 0.5 ? 'dark' : 'light' }
      }
      return null
    }
    const inner = (el) => { const cs = getComputedStyle(el); return Math.round(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) }
    const pieces = []
    for (const sec of document.querySelectorAll('.tc-item')) {
      const id = sec.dataset.id, tpl = document.getElementById(id), root = sec.querySelector('.tc-preview')?.shadowRoot
      if (!root || !tpl) continue
      const sections = [...root.querySelectorAll('[data-section]')].map((el) => {
        const content = el.querySelector('[data-content]')
        return { type: (el.getAttribute('data-section') || '').trim().toLowerCase().slice(0, 40), contentWidth: content ? inner(content) : inner(el), marked: !!content, theme: themeOf(el) }
      })
      const roles = [...root.querySelectorAll('[data-text-role]')].map((el) => ({ role: (el.getAttribute('data-text-role') || '').trim().toLowerCase().slice(0, 40), size: Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100 }))
      const pages = [...(tpl.hasAttribute('data-page-type') ? [tpl] : []), ...root.querySelectorAll('[data-page-type]')].map((el) => (el.getAttribute('data-page-type') || '').trim().toLowerCase().slice(0, 40))
      // A-09: the elements drawn from a blueprint.md item, as drawn (lib/blueprint.mjs:elementChecks holds them)
      const paint = (c) => { const p = rgbaOf(c); return p && p[3] > 0.02 ? c.slice(0, 80) : null }
      const els = [...root.querySelectorAll('[data-el]')].slice(0, 400).map((el) => {
        const cs = getComputedStyle(el)
        // the text's look is on the element that holds the text; the fill, border and radius on the marked one
        const owns = (/** @type {Element} */ e) => [...e.childNodes].some((n) => n.nodeType === 3 && !!n.textContent?.trim())
        const te = owns(el) ? el : [...el.querySelectorAll('*')].find((e) => !/^(style|script)$/i.test(e.tagName) && owns(e)) || el
        const ts = getComputedStyle(te)
        const seenAt = (/** @type {Element | null} */ e) => { let o = 1; for (; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o }
        let line = 'none'
        for (let e = /** @type {Element | null} */ (te); e; e = e.parentElement) { const d = getComputedStyle(e); if (d.textDecorationLine.includes('underline') && !/^(transparent|rgba\(.*, 0\)|.*\/ 0\))$/.test(d.textDecorationColor) && d.textDecorationThickness !== '0px') line = 'underline'; if (e === el) break }
        const sides = ['Top', 'Right', 'Bottom', 'Left'].filter((k) => parseFloat(cs['border' + k + 'Width']) > 0 && cs['border' + k + 'Style'] !== 'none' && paint(cs['border' + k + 'Color']))
        const box = /** @type {HTMLElement} */ (el), rr = cs.borderTopLeftRadius
        return { key: (el.getAttribute('data-el') || '').trim().slice(0, 60), size: Math.round(parseFloat(ts.fontSize) * 100) / 100, weight: +ts.fontWeight || 400, colour: paint(ts.color), inkAt: seenAt(te), at: seenAt(el), line, fill: paint(cs.backgroundColor), border: sides.length ? { colour: paint(cs['border' + sides[0] + 'Color']), all: sides.length === 4 } : null, radius: (rr.includes('%') ? (parseFloat(rr) / 100) * Math.min(box.offsetWidth, box.offsetHeight) : parseFloat(rr)) || 0, h: box.offsetHeight || 0 }
      })
      if (sections.length || roles.length || pages.length || els.length) pieces.push({ id, sections, roles, pages, els })
    }
    return { width: sitePass, pieces }
  }
  const problems = [], warnings = []
  // B6: a short (≤ 150 ms) transition of colour, background, border colour, opacity or box-shadow only,
  // with no animation or keyframes, is a hover tint, not motion: it needs no reduced-motion rule
  const TINT = /^(color|background-color|background|border-color|border-(top|right|bottom|left)-color|outline-color|text-decoration-color|fill|stroke|opacity|box-shadow)$/
  const ms = (t) => (/ms$/i.test(t) ? parseFloat(t) : parseFloat(t) * 1000)
  const topSplit = (v) => { const out = []; let d = 0, cur = ''; for (const ch of v) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = '' } else cur += ch } out.push(cur); return out.map((x) => x.trim()).filter(Boolean) }
  const quietMotion = (src) => {
    const css = src.replace(/\/\*[\s\S]*?\*\//g, '')
    if (/@keyframes|\banimation(-name)?\s*:/.test(css)) return false
    for (const m of css.matchAll(/\btransition(-property|-duration)?\s*:\s*([^;}]+)/g)) {
      const v = m[2].replace(/!important/, '').trim()
      if (m[1] === '-property') { if (!topSplit(v).every((p) => TINT.test(p))) return false; continue }
      if (m[1] === '-duration') { if (!topSplit(v).every((t) => ms(t) <= 150)) return false; continue }
      if (/^none$/i.test(v)) continue
      for (const item of topSplit(v)) {
        const toks = item.match(/[\w-]+\([^)]*\)|\S+/g) || []
        const times = toks.filter((t) => /^-?[\d.]+m?s$/i.test(t))
        const prop = toks.find((t) => !/^-?[\d.]+m?s$/i.test(t) && !/^(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|cubic-bezier\(.*\)|steps\(.*\)|linear\(.*\)|allow-discrete|normal)$/i.test(t)) || 'all'
        if (!TINT.test(prop) || !times.length || ms(times[0]) > 150) return false
      }
    }
    return true
  }
  const tpls = [...document.querySelectorAll('template[data-name]')]
  const header = [...document.body.childNodes].find((n) => n.nodeType === 8 && /Rules:/.test(n.textContent))?.textContent ?? ''
  if (!header) problems.push('No header comment with Feels / Rules / Swaps / Avoid.')
  if (/\bSOURCE\b|\bDATE\b|FAMILY|URL, file name|one line, in plain words/.test(header) || /Taste · SOURCE/.test(document.title)) problems.push('The header or <title> still has template placeholders.')
  const app = /^\s*Screens:/m.test(header)
  const rules = (header.split(/Rules:/)[1] || '').split(/\n\s*(Swaps|Avoid):/)[0].split('\n').filter((l) => /^\s*-\s/.test(l))
  if (rules.length < 3 || rules.length > 6) problems.push('Rules: ' + rules.length + ' found; write 3–6.')
  rules.filter((l) => !/\d/.test(l)).forEach((l) => problems.push('Rule without a number: ' + l.trim()))
  const short = (l) => l.trim().slice(2, 60) + '…'
  rules.filter((l) => l.trim().length > 130).forEach((l) => problems.push('Rule longer than one line (' + l.trim().length + ' chars, keep ≤ 130): ' + short(l)))
  // U9 Figma #17: Swaps may wrap, one indented line per swap; each line ≤ 130 characters, as a rule
  const swaps = (header.split(/(?:^|\n)\s*Swaps:/)[1] || '').split(/\n\s*(?:Avoid|Dismissed|Source|Screens|Feels|Rules):/)[0].split('\n').map((l) => l.trim()).filter(Boolean)
  swaps.filter((l) => l.length > 130).forEach((l) => problems.push('Swaps line longer than one line (' + l.length + ' chars, keep ≤ 130; one line per swap): ' + l.replace(/^-\s*/, '').slice(0, 58) + '…'))
  rules.filter((l) => /\b[xy]\s*[=:]?\s*\d|\(\s*≈?\s*\d+\s*,\s*\d+\s*\)|\bat\s+[xy]\b/i.test(l)).forEach((l) => problems.push('Rule pins a position, which only fits the source: say it as a share or a relation (“text starts at 52% of the width”): ' + short(l)))
  const vars = [...document.querySelectorAll('head style')].map((s) => s.textContent).join('\n').match(/--(?!canvas)[\w-]+\s*:/g) || []
  if (vars.length < 4) problems.push('Put the taste’s values in :root (--taste-ink, --taste-ground, --taste-sans, --taste-ease…), at least 4, and use them in the pieces.')
  const named = (re) => tpls.some((t) => re.test(t.dataset.name || ''))
  if (!named(/^Palette\b/i)) problems.push('No “Palette · …” piece: a swatch for every colour in use, with hex, role and where it appears.')
  if (!named(/^Fonts?\b/i)) problems.push('No “Fonts · …” piece: a card per family with its weights and uses (skip only for a still without text).')
  if (!named(/^Type scale\b/i)) problems.push('No “Type scale · …” piece: every text style in use, labelled role · weight · size/line · tracking.')
  if (!named(/^Signature\b/i)) problems.push('No “Signature · …” piece: the moment people remember from the source, drawn at full fidelity, up to 960 wide.')
  if (!named(/^Application\b/i)) problems.push('No “Application · …” piece: the taste on an element the source does not have.')
  const kind = (t) => (/^(Layout|Signature)\b/i.exec(t.dataset.name || '') || [''])[0].toLowerCase()
  // loop 4 U9 (R-12): in a website canvas (held to a site digest, or with data-section / data-page-type pieces),
  // sections are pieces: a section piece, a page-type layout and the breakpoint table may be as wide as the
  // page; everything else keeps the element rules
  const siteMarks = (t) => t.hasAttribute('data-section') || t.hasAttribute('data-page-type') || !!t.content.querySelector('[data-section], [data-page-type]')
  const site = !!(/** @type {any} */ (window).__deepTasteSite) || tpls.some(siteMarks)
  const sitewide = (t) => site && (siteMarks(t) || /^(Breakpoints?|Layout|Header|Announcement|Menu|Mega menu)\b/i.test(t.dataset.name || ''))
  const wide = tpls.filter((t) => +t.dataset.w > 720)
  const bad = wide.filter((t) => !sitewide(t) && (!kind(t) || (kind(t) === 'signature' && +t.dataset.w > 960)))
  const maxLayouts = app ? 3 : 1, maxItems = site ? 40 : app ? 32 : 14
  if (bad.length || wide.filter((t) => kind(t) === 'layout' && !sitewide(t)).length > maxLayouts || wide.filter((t) => kind(t) === 'signature').length > 1) problems.push((site ? 'Pieces are elements, apart from sections: only section pieces (data-section), page-type layouts (data-page-type), the Breakpoints piece, the Header and menu pieces and one Signature piece (≤ 960) may be wider than 720 (' : 'Pieces are elements, not sections: only ' + maxLayouts + ' Layout piece(s) and one Signature piece (≤ 960) may be wider than 720 (') + (bad.length ? bad : wide).map((t) => t.id + ' ' + t.dataset.w).join(', ') + ').')
  if (tpls.length < 6 || tpls.length > maxItems) problems.push(tpls.length + ' items; make 6–' + maxItems + (site ? ' for a website.' : app ? ' for a whole app.' : '.'))
  const seen = new Set(), names = new Set()
  for (const t of tpls) {
    if (seen.has(t.id)) problems.push('Duplicate id: ' + t.id); seen.add(t.id)
    if (names.has(t.dataset.name)) problems.push('Duplicate name: ' + t.dataset.name); names.add(t.dataset.name)
    if (!t.dataset.w) warnings.push(t.id + ': no data-w; it falls back to 640.')
    if (/TEMPLATE EXAMPLE/.test(t.innerHTML)) problems.push(t.id + ': still the example from the template.')
  }
  const ctx = new OffscreenCanvas(8, 8).getContext('2d')
  const width = (f) => { ctx.font = '40px ' + f; return ctx.measureText('mmmmmmmmmmlli WQ@#gy 0123').width }
  const generic = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|math|emoji|inherit|initial)$/i
  const missing = []
  const items = []
  const grounds = []
  const big = {}
  // R-03 / R-07a (loop 3 U7): with --run, lib/check.mjs sets the measured region and bar sizes (1.3.1 L-4: per layout)
  const measured = /** @type {any} */ (window).__deepTasteMeasured || null
  const lum = (c) => { const m = (c || '').match(/[\d.]+/g); if (!m || (m[3] !== undefined && +m[3] === 0)) return null; const [r, g, b] = m.map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 }
  for (const sec of document.querySelectorAll('.tc-item')) {
    const id = sec.dataset.id, tpl = document.getElementById(id), host = sec.querySelector('.tc-preview'), root = host.shadowRoot
    const src = tpl.innerHTML
    const fams = new Set(), pairs = new Set()
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el)
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) fams.add(cs.fontFamily.split(',')[0].replace(/["']/g, '').trim())
      // what the element fetches: src/href and url() in its images; a data: URI fetches nothing, and
      // the SVG namespace inside one (xmlns="http://www.w3.org/2000/svg") is a name, not a load
      const refs = [el.getAttribute('src'), el.getAttribute('href'), el.getAttribute('xlink:href')]
      for (const v of [cs.backgroundImage, cs.maskImage]) for (const u of (v || '').matchAll(/url\(\s*(["']?)(.*?)\1\s*\)/g)) refs.push(u[2])
      const urls = refs.filter((v) => v && !/^\s*data:/i.test(v)).join(' ').match(/https?:[^"')\s]+/g)?.filter((u) => !/^https?:\/\/www\.w3\.org\//.test(u))
      if (urls) urls.forEach((u) => warnings.push(id + ': loads ' + u.slice(0, 90) + ' — never the source’s own images or files.'))
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && el.getBoundingClientRect().width > 0) pairs.add(parseFloat(cs.fontSize) + '|' + cs.fontWeight)
    }
    const hb = host.getBoundingClientRect()
    const shrunk = hb.width / (/** @type {HTMLElement} */ (host).offsetWidth || hb.width || 1) || 1 // a wide piece is shown scaled down: margins are its own px
    // the text itself, not its box: a centred line in a full-width block is fine
    const edge = [...root.querySelectorAll('*')].find((el) => [...el.childNodes].some((n) => {
      if (n.nodeType !== 3 || !n.textContent.trim()) return false
      const range = document.createRange(); range.selectNodeContents(n); const r = range.getBoundingClientRect()
      return r.width > 0 && ((r.left - hb.left) / shrunk < 2 || (hb.right - r.right) / shrunk < 2)
    }))
    if (edge) warnings.push(id + ': text touches the frame edge ("' + edge.textContent.trim().slice(0, 30) + '"); keep the source’s side margin inside the piece.')
    // Node drops the system faces (lib/fonts.mjs) before calling these unloaded
    for (const f of fams) if (!generic.test(f) && ['monospace', 'serif'].every((b) => width('"' + f + '", ' + b) === width(b))) missing.push({ family: f, id })
    const frame = /** @type {HTMLElement} */ (sec.querySelector('.tc-frame'))
    // Cut off = something painted (text, a picture, a fill, a border, a shadow) reaches past the
    // frame's bottom. Overflow that an inner box clips, or empty padding past the frame, is not
    // content (bench Figma #13: children outside their own box but inside the frame; ClickUp #14:
    // a padded body taller than the frame with nothing painted in the padding). A hairline (≤ 2px) past
    // the edge is not content either.
    if (tpl.dataset.h) {
      const fr = frame.getBoundingClientRect(), scale = fr.height / (frame.offsetHeight || 1)
      const clipped = (el, self) => { let b = Infinity; for (let p = self ? el : el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflowX !== 'visible' || o.overflowY !== 'visible') b = Math.min(b, p.getBoundingClientRect().bottom) } return b }
      const paints = (el, cs) => ['img', 'svg', 'canvas', 'video', 'input', 'textarea', 'select', 'iframe', 'progress', 'meter', 'hr'].includes(el.localName) || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' || ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none')
      let bottom = -Infinity
      const reach = (r, el, self) => { if (r.width <= 0 || r.height <= 0) return; const b = Math.min(r.bottom, clipped(el, self)); if (b > r.top) bottom = Math.max(bottom, b) }
      for (const el of root.querySelectorAll('*')) {
        if (el.parentElement?.closest('svg')) continue
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden') continue
        if (paints(el, cs)) reach(el.getBoundingClientRect(), el)
        for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const range = document.createRange(); range.selectNodeContents(n); reach(range.getBoundingClientRect(), el, true) }
      }
      if (bottom > fr.bottom + 2 * scale) warnings.push(id + ': content is taller than data-h=' + tpl.dataset.h + ' and is cut off.')
    }
    // a [data-region=<name>] drawn more than 2px off its measured size (layout size, before any scaling);
    // navbar (a nav row under Bars) is held by its height only, container by its width only. A name
    // nothing was measured under warns with the names there are (check DX-P3), instead of being
    // skipped silently. 1.3.1 L-4: measured is per layout; the element passes when it matches its name
    // in any layout, or, under an ancestor's data-layout="L<n>" (or the template's), in that layout only.
    if (measured) for (const el of root.querySelectorAll('[data-region]')) {
      const name = (el.getAttribute('data-region') || '').toLowerCase(), key = name === 'tablist' ? 'tabbar' : name
      const ids = Object.keys(measured)
      const pinned = (el.closest('[data-layout]')?.getAttribute('data-layout') || tpl.getAttribute('data-layout') || '').trim()
      if (pinned && !measured[pinned]) { warnings.push(id + ': unknown layout "' + pinned.slice(0, 10) + '": use one of ' + ids.join(', ') + '.'); continue }
      const cands = (pinned ? [pinned] : ids).filter((L) => measured[L][key]).map((L) => ({ L, want: measured[L][key] }))
      if (!cands.length) {
        const names = [...new Set((pinned ? [pinned] : ids).flatMap((L) => Object.keys(measured[L])))]
        if (names.length) warnings.push(id + ': unknown region name "' + name.slice(0, 30) + '"' + (pinned ? ' in layout ' + pinned : '') + ': use one of ' + names.join(', ') + '.')
        continue
      }
      if (!(el instanceof HTMLElement)) continue
      const w = el.offsetWidth, h = el.offsetHeight
      const offOf = (want) => {
        const off = []
        if (want.w && Math.abs(w - want.w) > 2) off.push('width ' + (w > want.w ? '+' : '') + (w - want.w) + 'px')
        if (want.h && Math.abs(h - want.h) > 2) off.push('height ' + (h > want.h ? '+' : '') + (h - want.h) + 'px')
        return off
      }
      if (cands.some((c) => !offOf(c.want).length)) continue
      const size = (want) => (want.w && want.h ? want.w + '×' + want.h : want.w ? want.w + 'px wide' : want.h + 'px tall')
      const far = (want) => (want.w ? Math.abs(w - want.w) : 0) + (want.h ? Math.abs(h - want.h) : 0)
      const best = cands.reduce((a, c) => (far(c.want) < far(a.want) ? c : a))
      const others = cands.filter((c) => c !== best)
      if (ids.length === 1) warnings.push(id + ': [data-region=' + name + '] is ' + w + '×' + h + ', measured ' + size(best.want) + ' (' + offOf(best.want).join(', ') + '): draw it at the measured size, ±2px.')
      else warnings.push(id + ': [data-region=' + name + '] is ' + w + '×' + h + ', measured ' + size(best.want) + ' in ' + best.L + (others.length ? ' (nearest; ' + others.map((c) => size(c.want) + ' in ' + c.L).join(', ') + ')' : '') + ' (' + offOf(best.want).join(', ') + '): draw it at ' + (pinned ? 'that layout\'s size' : 'one layout\'s size') + ', ±2px' + (pinned ? '.' : ', and mark the piece with data-layout="L<n>".'))
    }
    if (/transition|animation|@keyframes/.test(src) && !/prefers-reduced-motion/.test(src) && !quietMotion(src)) problems.push(id + ': has motion but no prefers-reduced-motion rule.')
    if (/<(button|a |input|select|textarea)/.test(src) && !/:focus-visible/.test(src)) problems.push(id + ': interactive but no :focus-visible style.')
    if (!/:host\s*\{[^}]*background/.test(src)) warnings.push(id + ': :host has no background; the source’s ground is part of the taste.')
    grounds.push(lum(getComputedStyle(host).backgroundColor))
    // large lines, to catch the same headline shown in several pieces
    for (const el of root.querySelectorAll('*')) {
      const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim().toLowerCase()
      if (own.length < 4 || parseFloat(getComputedStyle(el).fontSize) < 28) continue
      ;(big[own] ||= new Set()).add(id)
    }
    const grey = [...root.querySelectorAll('*')].find((el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect(), hint = (el.className + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('role') || '')).toLowerCase()
      if (r.width < 100 || r.height < 80 || el.textContent.trim() || cs.backgroundImage !== 'none' || el.children.length > 1 || el.querySelector('svg, canvas, img, video')) return false
      if (!/photo|image|img|picture|media|device|screen|product|hero|shot|thumb|cover/.test(hint)) return false
      const m = cs.backgroundColor.match(/[\d.]+/g); if (!m || (m[3] !== undefined && +m[3] === 0)) return false
      const [r0, g0, b0] = m.map(Number), mx = Math.max(r0, g0, b0), mn = Math.min(r0, g0, b0)
      return mx - mn < 14
    })
    if (grey) warnings.push(id + ': a flat grey box stands in for a picture (.' + String(grey.className).split(' ')[0] + '); draw it in the source’s colours and light.')
    items.push({ id, w: +tpl.dataset.w || 640, name: tpl.dataset.name, pairs: [...pairs].map((p) => p.split('|').map(Number)), ...(tpl.hasAttribute('data-page-type') || root.querySelector('[data-section], [data-text-role], [data-page-type], [data-el]') ? { site: true } : {}) })
  }
  for (const [line, ids] of Object.entries(big)) if (ids.size > 1) problems.push('“' + line + '” is a large line in ' + [...ids].join(', ') + ': each piece gets its own copy, so the canvas shows more of the taste.')
  return { problems, warnings, items, title: document.title, app, site, missing }
})()
