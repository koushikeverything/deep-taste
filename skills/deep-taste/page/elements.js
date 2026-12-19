// @ts-check
// Runs in the page, not in Node: up to 120 visible landmarks, controls and items, each with the box and the
// computed style a canvas piece copies at 1:1 (R-06): role, kind, label, box [x, y, w, h] in viewport
// pixels, font { size, weight, lineHeight, family, stack }, padding [t, r, b, l], radius, border, fill,
// ink and shadow. An open layer's elements come first (layer: true), then main (or the largest content
// region) with its controls and items (rows, list items), then the shell's landmarks and controls (at
// most 30). Component kinds (table, bar, code) follow the content landmark (component: kind). Invisible elements (zero size, hidden, transparent, clipped, covered) are left out. Labels are page text: data, cleaned to one line of 60 characters.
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
  const radiusOf = (s) => s.split(' ').map((t) => (/\de[+-]?\d/i.test(t) || (t.endsWith('px') && parseFloat(t) >= 9999) ? '9999px' : t)).join(' ')
  const shadowOf = (s) => {
    if (!s || s === 'none') return null
    const keep = s.split(/,(?![^(]*\))/).map((x) => x.trim()).filter((l) => {
      const col = l.match(/rgba?\([^)]*\)/)
      if (col && hex(col[0]) === null) return false
      const lens = (l.replace(/rgba?\([^)]*\)/g, '').match(/-?[\d.]+px/g) || []).map(parseFloat)
      return !(lens.length >= 2 && lens.every((v) => v === 0))
    })
    return keep.length ? keep.join(', ') : null
  }
  const px = (v) => Math.round(parseFloat(v) * 100) / 100
  const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  const LANDMARK = 'nav, header, aside, main, footer, [role=navigation], [role=banner], [role=complementary], [role=main], [role=contentinfo], [role=search]'
  const CONTROL = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=checkbox], [role=switch], [role=radio], [role=combobox], [role=treeitem], [role=slider], [contenteditable=""], [contenteditable=true]'
  const IMPLICIT = { nav: 'navigation', header: 'banner', aside: 'complementary', main: 'main', footer: 'contentinfo', a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', summary: 'button', dialog: 'dialog', tr: 'row', li: 'listitem', article: 'article' }
  const srOnly = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (/absolute|fixed/.test(cs.position) && /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(cs.clip)) return true
      if (/inset\(\s*50%/.test(cs.clipPath)) return true
    }
    return false
  }
  // C6: visible to a person: a real box on screen, not hidden, transparent, clipped away by an
  // overflow ancestor, or covered at its centre by something else
  const seen = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (cs.display === 'none' || +cs.opacity === 0) return false
    }
    return getComputedStyle(el).visibility !== 'hidden'
  }
  const shown = (el, layer) => {
    let r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return null
    if (!seen(el) || srOnly(el)) return null
    // clipped by an overflow ancestor: what is left of the box must still be a box
    let [x0, y0, x1, y1] = [r.left, r.top, r.right, r.bottom]
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
      const q = p.getBoundingClientRect()
      x0 = Math.max(x0, q.left); y0 = Math.max(y0, q.top); x1 = Math.min(x1, q.right); y1 = Math.min(y1, q.bottom)
      if (x1 - x0 < 2 || y1 - y0 < 2) return null
    }
    // covered at the centre of its visible part (a landmark or a layer contains what is on top of it)
    const cx = Math.min(Math.max((Math.max(x0, 0) + Math.min(x1, innerWidth)) / 2, 0), innerWidth - 1)
    const cy = Math.min(Math.max((Math.max(y0, 0) + Math.min(y1, innerHeight)) / 2, 0), innerHeight - 1)
    const h = document.elementFromPoint(cx, cy)
    // (an ancestor at the point means el is not on top there: an ancestor's ::after, or the like)
    if (h && !el.contains(h) && !(layer && layer.contains(h))) return null
    return r
  }
  // C4: an open layer is one a person sees: on screen, a real size, not hidden or transparent
  const LAYER = 'dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [role=listbox], [popover]:popover-open'
  const layerShown = (el) => {
    const r = el.getBoundingClientRect()
    return r.width >= 2 && r.height >= 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && !el.hidden && seen(el)
  }
  const labelOf = (el, landmark) => {
    const by = el.getAttribute('aria-labelledby')
    const named = el.getAttribute('aria-label') || (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ') : '')
    if (named || landmark) return clean(named)
    const tag = el.tagName.toLowerCase()
    if ((tag === 'input' && !/^(button|submit|reset)$/i.test(el.type)) || tag === 'textarea' || tag === 'select') return clean(el.labels?.[0]?.innerText || el.getAttribute('placeholder') || el.name)
    return clean(el.innerText || el.value || el.title || el.querySelector('img[alt]')?.alt || el.querySelector('svg title')?.textContent || '')
  }
  const border = (cs) => {
    const side = (s) => (parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && hex(cs['border' + s + 'Color']) ? `${px(cs['border' + s + 'Width'])}px ${cs['border' + s + 'Style']} ${hex(cs['border' + s + 'Color'])}` : 'none')
    const all = ['Top', 'Right', 'Bottom', 'Left'].map(side)
    return all.every((s) => s === 'none') ? null : all.every((s) => s === all[0]) ? all[0] : all.join(' / ')
  }
  const describe = (el, r, landmark) => {
    const cs = getComputedStyle(el)
    const tag = el.tagName.toLowerCase()
    const role = el.getAttribute('role') || (tag === 'input' ? ({ checkbox: 'checkbox', radio: 'radio', range: 'slider', button: 'button', submit: 'button', reset: 'button', search: 'searchbox' })[el.type] || 'textbox' : IMPLICIT[tag] || null)
    return {
      role,
      kind: landmark ? (/^(nav|header|aside|main|footer)$/.test(tag) ? tag : role) : el.getAttribute('role') || (tag === 'input' ? 'input:' + (el.type || 'text') : tag === 'a' ? 'link' : tag),
      label: labelOf(el, landmark),
      box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      font: { size: px(cs.fontSize), weight: parseInt(cs.fontWeight, 10), lineHeight: cs.lineHeight === 'normal' ? 'normal' : px(cs.lineHeight), family: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), stack: cs.fontFamily.split(',').map((x) => x.replace(/["']/g, '').trim()).filter(Boolean).join(', ') },
      padding: [px(cs.paddingTop), px(cs.paddingRight), px(cs.paddingBottom), px(cs.paddingLeft)],
      radius: cs.borderTopLeftRadius === '0px' && cs.borderBottomRightRadius === '0px' ? null : radiusOf(cs.borderRadius),
      border: border(cs),
      fill: hex(cs.backgroundColor),
      ink: hex(cs.color),
      shadow: shadowOf(cs.boxShadow),
    }
  }
  // C1, C2: at most 120 entries: an open layer's elements first (layer: true), then the content
  // (main, or the largest region that is not shell) with its controls and items, then the shell's
  // landmarks and controls, at most 30 of those
  const CAP = 120, SHELL_CAP = 30
  const ITEM = 'tr, [role=row], li, [role=listitem], article, [role=article], [role=gridcell]'
  const out = []
  const taken = new Set()
  const chosen = []
  /** @param {Element} el @param {'landmark' | 'control' | 'item'} type @param {object} extra @param {Element} [layer] */
  const add = (el, type, extra, layer = undefined) => {
    if (out.length >= CAP || taken.has(el)) return false
    if (chosen.some((p) => p.contains(el))) return false // a control inside a control is part of it
    const r = shown(el, layer)
    if (!r) return false
    taken.add(el)
    if (type === 'control') chosen.push(el)
    out.push({ ...describe(el, r, type === 'landmark'), ...extra })
    return true
  }
  const controlsIn = (root, extra, layer, max = CAP) => {
    let n = 0
    for (const el of root.querySelectorAll(CONTROL)) { if (n >= max) break; if (add(el, 'control', extra, layer)) n++ }
    return n
  }
  const layers = [...document.querySelectorAll(LAYER)].filter(layerShown).filter((l, i, all) => !all.some((o) => o !== l && o.contains(l)))
  for (const l of layers) {
    add(l, 'landmark', { layer: true }, l)
    controlsIn(l, { layer: true }, l)
  }
  const SHELL = 'nav, header, aside, footer, [role=navigation], [role=banner], [role=complementary], [role=contentinfo]'
  const inShell = (el) => !!el.closest(SHELL) && !el.closest('main, [role=main]')
  let content = document.querySelector('main, [role=main]')
  if (!content || !shown(content)) {
    // the largest visible region that is not shell
    let best = null, area = 0
    for (const el of document.querySelectorAll('body > *, body > * > *, body > * > * > *')) {
      if (el.matches(SHELL) || inShell(el) || layers.some((l) => l.contains(el))) continue
      const r = el.getBoundingClientRect()
      const a = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0))
      if (a > area && !el.querySelector(SHELL)) { best = el; area = a }
    }
    content = best
  }
  if (content && content.matches(LANDMARK)) add(content, 'landmark', {})
  // loop 3 U6 (R-07b): component kinds a canvas needs a piece for, after the content landmark and
  // before its controls, at most 12: a table (its header cells' text-align), a segmented bar (under
  // 12px tall, over 100px wide, two or more side-by-side children of different fills spanning its
  // width) and a code block (pre). Each has kind and component set to table, bar or code.
  const COMPONENTS = 12
  let comps = 0
  const component = (el, kind, extra) => {
    if (comps >= COMPONENTS || out.length >= CAP || taken.has(el) || layers.some((l) => l.contains(el))) return
    const r = shown(el)
    if (!r) return
    taken.add(el)
    out.push({ ...describe(el, r, false), kind, component: kind, ...extra })
    comps++
  }
  const alignOf = (cs) => {
    const a = cs.textAlign.replace(/^-(internal|webkit)-/, '')
    return a === 'start' ? (cs.direction === 'rtl' ? 'right' : 'left') : a === 'end' ? (cs.direction === 'rtl' ? 'left' : 'right') : a
  }
  for (const t of document.querySelectorAll('table')) {
    const head = [...(t.tHead?.rows[0]?.cells || t.rows[0]?.querySelectorAll('th') || [])].filter((c) => c.tagName === 'TH')
    const aligns = head.slice(0, 12).map((c) => alignOf(getComputedStyle(c)))
    const count = new Map()
    for (const a of aligns) count.set(a, (count.get(a) || 0) + 1)
    const headAlign = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null
    component(t, 'table', { headAlign, headAligns: aligns, cols: Math.max(head.length, t.rows[0]?.cells.length || 0), rows: t.rows.length })
  }
  for (const el of document.querySelectorAll('pre')) if (!el.parentElement?.closest('pre')) component(el, 'code', { lines: Math.min(9999, (el.innerText.match(/\n/g) || []).length + 1) })
  for (const el of [...document.body.querySelectorAll('*')].slice(0, 4000)) {
    if (comps >= COMPONENTS || el.children.length < 2) continue
    const r = el.getBoundingClientRect()
    if (r.height >= 12 || r.height < 2 || r.width <= 100) continue
    const kids = [...el.children].map((k) => ({ r: k.getBoundingClientRect(), fill: hex(getComputedStyle(k).backgroundColor) })).filter((k) => k.r.width > 0 && k.r.height > 0)
    const painted = kids.filter((k) => k.fill)
    if (painted.length < 2 || new Set(painted.map((k) => k.fill)).size < 2) continue
    if (painted.some((k) => Math.abs(k.r.top - r.top) > 2)) continue // side by side, not stacked
    const span = painted.reduce((n, k) => n + k.r.width, 0)
    if (span < r.width * 0.9) continue
    component(el, 'bar', { segments: painted.slice(0, 12).map((k) => ({ fill: k.fill, share: Math.round((k.r.width / r.width) * 1000) / 1000 })) })
  }
  if (content) {
    for (const el of content.querySelectorAll(CONTROL + ', ' + ITEM)) {
      if (out.length >= CAP) break
      if (layers.some((l) => l.contains(el))) continue
      add(el, el.matches(CONTROL) ? 'control' : 'item', {})
    }
  }
  let shell = 0
  for (const el of document.querySelectorAll(LANDMARK)) {
    if (shell >= SHELL_CAP) break
    if (content && content.contains(el)) continue
    if (add(el, 'landmark', {})) shell++
  }
  for (const el of document.querySelectorAll(CONTROL)) {
    if (shell >= SHELL_CAP || out.length >= CAP) break
    if ((content && content.contains(el)) || layers.some((l) => l.contains(el))) continue
    if (add(el, 'control', {})) shell++
  }
  return out
})()
