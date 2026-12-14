// @ts-check
// Runs in the page, not in Node: up to 40 visible landmarks and controls, each with the box and the
// computed style a canvas piece copies at 1:1 (R-06): role, kind, label, box [x, y, w, h] in viewport
// pixels, font { size, weight, lineHeight, family, stack }, padding [t, r, b, l], radius, border, fill,
// ink and shadow. Landmarks come first (the shell: nav, header, aside, main, footer and their roles),
// then the controls in page order. Labels are page text: data, cleaned to one line of 60 characters.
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
  const IMPLICIT = { nav: 'navigation', header: 'banner', aside: 'complementary', main: 'main', footer: 'contentinfo', a: 'link', button: 'button', select: 'combobox', textarea: 'textbox', summary: 'button' }
  const srOnly = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e)
      if (/absolute|fixed/.test(cs.position) && /^rect\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\)$/.test(cs.clip)) return true
      if (/inset\(\s*50%/.test(cs.clipPath)) return true
    }
    return false
  }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return null
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || srOnly(el)) return null
    return r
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
  const out = []
  for (const el of document.querySelectorAll(LANDMARK)) {
    if (out.length >= 40) break
    const r = shown(el)
    if (r) out.push(describe(el, r, true))
  }
  const chosen = []
  for (const el of document.querySelectorAll(CONTROL)) {
    if (out.length >= 40) break
    if (chosen.some((p) => p.contains(el))) continue // a control inside a control is part of it
    const r = shown(el)
    if (!r) continue
    chosen.push(el)
    out.push(describe(el, r, false))
  }
  return out
})()
