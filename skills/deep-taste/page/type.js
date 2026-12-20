// @ts-check
// Runs in the page, not in Node (loop 4 U4: R-05): the page's text roles and how each is set, read
// from computed styles only (no input events, no DOM writes, no scrolling, no storage, no network).
// Returns
//   { roles: { display?, h1?, h2?, h3?, body?, eyebrow? }, prose: { heading?, subheading?, body?, list?, code?, quote?, caption?, figure? } | null,
//     effects: { gradientText, stroke, shadow, highlights: [{ kind, in }], mixedFamilies } }
// Each role: { selector, count, family, face: { name, web }, size, lineHeight, weight, style, tracking: { px, em },
//   transform, wrap, measure, maxWidth, colour, variation, features, numeric }
// - selector: a CSS path to the role's first sample (for lib/fluid.mjs:authored); built from tag names
//   and :nth-of-type, plus an id only when it is a plain identifier.
// - measure: characters per line, the largest over up to 6 samples (text length ÷ rendered lines).
// - face: the first family of the stack that document.fonts reports loaded (web: true), else the
//   first family named (web: false; the platform drew it).
// - prose roles appear on article pages only: inside an <article> of 200+ words, or a block holding
//   4+ paragraphs of 40+ words.
// Text is read only to count characters and words; no page string is returned except families and CSS values (capped).
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const cap = (s, n = 120) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0
  const cs = (el) => getComputedStyle(el)
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim()
  const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false
    return !el.checkVisibility || el.checkVisibility({ contentVisibilityAuto: true })
  }
  const rgbHex = (c) => {
    const m = String(c).match(/^rgba?\(([^)]*)\)$/)
    if (!m) return cap(c, 40)
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    const h = '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
    return p.length > 3 && p[3] < 1 ? h + ' @' + Math.round(p[3] * 100) + '%' : h
  }
  const IDENT = /^[A-Za-z][\w-]{0,60}$/
  const selectorOf = (el) => {
    const parts = []
    for (let e = el; e && e.nodeType === 1 && e !== document.documentElement; e = e.parentElement) {
      if (e.id && IDENT.test(e.id) && document.querySelectorAll('#' + e.id).length === 1) { parts.unshift('#' + e.id); break }
      const tag = e.tagName.toLowerCase()
      if (tag === 'body') { parts.unshift('body'); break }
      const same = e.parentElement ? [...e.parentElement.children].filter((k) => k.tagName === e.tagName) : [e]
      parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(e) + 1})` : tag)
    }
    return parts.join(' > ').slice(0, 400)
  }
  const loaded = new Set()
  try { for (const f of document.fonts) if (f.status === 'loaded') loaded.add(String(f.family).replace(/^["']|["']$/g, '').toLowerCase()) } catch {}
  const faceOf = (family) => {
    const list = String(family).split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''))
    const web = list.find((f) => loaded.has(f.toLowerCase()))
    return { name: cap(web || list[0], 80), web: !!web }
  }
  const linesOf = (el, s) => {
    const r = el.getBoundingClientRect()
    const lh = s.lineHeight === 'normal' ? px(s.fontSize) * 1.2 : px(s.lineHeight)
    return Math.max(1, Math.round(r.height / (lh || 1)))
  }
  /** one role from its samples (elements in page order) */
  const roleOf = (els) => {
    els = els.filter(shown)
    if (!els.length) return null
    const el = els[0]
    const s = cs(el)
    const size = px(s.fontSize)
    const tr = s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing)
    let measure = 0
    for (const e of els.slice(0, 6)) {
      const t = (e.textContent || '').replace(/\s+/g, ' ').trim()
      if (t) measure = Math.max(measure, Math.round(t.length / linesOf(e, cs(e))))
    }
    const wrap = [s.textWrapMode, s.textWrapStyle].filter((v) => v && v !== 'wrap' && v !== 'auto').join(' ') || (s.textWrap && s.textWrap !== 'wrap' ? s.textWrap : 'wrap')
    return {
      selector: selectorOf(el),
      count: els.length,
      family: cap(s.fontFamily, 160),
      face: faceOf(s.fontFamily),
      size,
      lineHeight: s.lineHeight === 'normal' ? 'normal' : px(s.lineHeight),
      weight: +s.fontWeight || 400,
      style: s.fontStyle,
      tracking: { px: tr, em: size ? Math.round((tr / size) * 1000) / 1000 : 0 },
      transform: s.textTransform,
      wrap: cap(wrap, 40),
      measure,
      maxWidth: s.maxWidth === 'none' ? null : cap(s.maxWidth, 40),
      colour: rgbHex(s.color),
      variation: s.fontVariationSettings === 'normal' ? null : cap(s.fontVariationSettings, 120),
      features: s.fontFeatureSettings === 'normal' ? null : cap(s.fontFeatureSettings, 120),
      numeric: s.fontVariantNumeric === 'normal' ? null : cap(s.fontVariantNumeric, 60),
    }
  }
  const all = [...document.body.querySelectorAll('*')].slice(0, 6000)
  const texty = all.filter((e) => !/^(script|style|noscript|template|svg|code|pre)$/i.test(e.tagName) && !e.closest('svg') && ownText(e))
  // article pages: the prose root
  /** @type {Element | null} */
  let proseRoot = [...document.querySelectorAll('article')].find((a) => words(a.textContent || '') >= 200 && shown(a)) || null
  if (!proseRoot) {
    for (const e of all) {
      const ps = [...e.children].filter((k) => k.tagName === 'P' && words(k.textContent || '') >= 40)
      if (ps.length >= 4) { proseRoot = e; break }
    }
  }
  const inProse = (e) => !!proseRoot && proseRoot.contains(e)
  const roles = {}
  const sized = texty.filter(shown).map((e) => ({ e, size: px(cs(e).fontSize) }))
  const big = sized.filter((x) => !x.e.closest('a[href], button')).sort((a, b) => b.size - a.size)[0]
  if (big && big.size >= 40) roles.display = roleOf([big.e])
  for (const h of ['h1', 'h2', 'h3']) {
    const els = [...document.querySelectorAll(h)].filter((e) => !inProse(e) || h === 'h1')
    const r = roleOf(els)
    if (r) roles[h] = r
  }
  // body: the style that sets the most characters among 13–22px text outside headings, links and buttons
  const groups = new Map()
  for (const { e, size } of sized) {
    if (size < 13 || size > 22 || e.closest('h1, h2, h3, h4, h5, h6, a[href], button, label, nav, header, footer') || inProse(e)) continue
    const s = cs(e)
    const k = [s.fontFamily, size, s.fontWeight, s.lineHeight].join('|')
    const g = groups.get(k) || { els: [], chars: 0 }
    g.els.push(e)
    g.chars += ownText(e).length
    groups.set(k, g)
  }
  const bodyG = [...groups.values()].sort((a, b) => b.chars - a.chars)[0]
  if (bodyG) roles.body = roleOf(bodyG.els)
  // eyebrow: a short label just above a heading, set apart by case, tracking or size
  const eyebrows = []
  for (const h of document.querySelectorAll('h1, h2, h3')) {
    const prev = h.previousElementSibling
    if (!prev || !ownText(prev) || words(prev.textContent || '') > 5 || !shown(prev)) continue
    const s = cs(prev), hs = cs(h)
    const tracked = s.letterSpacing !== 'normal' && px(s.letterSpacing) / px(s.fontSize) >= 0.05
    if (s.textTransform === 'uppercase' || tracked || px(s.fontSize) <= px(hs.fontSize) * 0.5) eyebrows.push(prev)
  }
  if (eyebrows.length) roles.eyebrow = roleOf(eyebrows)
  // prose roles
  let prose = null
  if (proseRoot) {
    const q = (sel) => [...proseRoot.querySelectorAll(sel)]
    prose = {}
    const add = (k, els) => { const r = roleOf(els); if (r) prose[k] = r }
    add('heading', q('h2'))
    add('subheading', q('h3'))
    add('body', q('p').filter((p) => words(p.textContent || '') >= 20 && !p.closest('blockquote, figure, li')))
    add('list', q('li'))
    add('code', q('pre, code').filter((c) => !c.parentElement?.closest('pre')))
    add('quote', q('blockquote'))
    add('caption', q('figcaption'))
    const fig = q('figure').filter(shown)[0]
    if (fig) {
      const img = fig.querySelector('img, picture, video')
      const s = img ? cs(img) : cs(fig)
      const rs = cs(proseRoot)
      const column = proseRoot.getBoundingClientRect().width - px(rs.paddingLeft) - px(rs.paddingRight)
      // full: as wide as the text column (or wider, a breakout figure)
      prose.figure = { count: q('figure').length, radius: px(s.borderTopLeftRadius), width: Math.round(fig.getBoundingClientRect().width), full: Math.round(fig.getBoundingClientRect().width) >= Math.round(column) - 2 }
    }
  }
  // text effects on display text and headings
  const heads = [...document.querySelectorAll('h1, h2, h3')].filter(shown).slice(0, 60)
  if (roles.display && big && !heads.includes(big.e)) heads.unshift(big.e)
  const effects = { gradientText: 0, stroke: 0, shadow: 0, highlights: [], mixedFamilies: 0 }
  const clipText = (s) => /text/.test(s.backgroundClip || '') || /text/.test(s.webkitBackgroundClip || '')
  for (const h of heads) {
    const hs = cs(h)
    const tag = h.tagName.toLowerCase()
    const inner = [h, ...h.querySelectorAll('*')].slice(0, 40)
    if (inner.some((e) => clipText(cs(e)) && /gradient/.test(cs(e).backgroundImage))) effects.gradientText++
    if (inner.some((e) => px(cs(e).webkitTextStrokeWidth) > 0)) effects.stroke++
    if (hs.textShadow && hs.textShadow !== 'none') effects.shadow++
    let mixed = false
    for (const k of h.querySelectorAll('span, em, strong, b, i, mark, u, a')) {
      if (!ownText(k) || !shown(k)) continue
      const s = cs(k)
      const kinds = []
      if (s.color !== hs.color && !clipText(s)) kinds.push('colour')
      if (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== hs.backgroundColor) kinds.push('background')
      if (s.fontFamily !== hs.fontFamily) { kinds.push('family'); mixed = true }
      if (s.fontStyle !== hs.fontStyle) kinds.push('italic')
      if (s.textDecorationLine !== hs.textDecorationLine && s.textDecorationLine !== 'none') kinds.push('underline')
      if (clipText(s) && /gradient/.test(s.backgroundImage)) kinds.push('gradient')
      if (kinds.length && effects.highlights.length < 20) effects.highlights.push({ kind: kinds.join('+'), in: tag })
    }
    if (mixed) effects.mixedFamilies++
  }
  return { roles, prose, effects }
})()
