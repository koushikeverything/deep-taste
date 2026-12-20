// @ts-check
// Runs in the page, not in Node (loop 4 U6: R-09, F-05, W6): website components at rest, read from layout
// and computed styles only (no input events, no DOM writes, no scrolling, no storage, no network; a form is
// measured and never submitted, a toggle is found and never pressed).
// Returns
//   { pricing: { plans, cards: [{ box, radius, fill, border, shadow, highlighted }], highlighted: { index, how: [] } | null,
//                toggle: { kind, options: [label], box } | null } | null,
//     faq: { count, kind: 'details' | 'disclosure', open, item: { box, radius, fill, border, divider, gap }, openItem: { fill, border } | null, marker } | null,
//     tabs: [{ count, labels: [label], orientation, selected: { ink, fill, border, radius, weight }, rest: { ink, fill, border, radius, weight }, box }],
//     carousels: [{ box, how, items, visible, snap, controls: { prevNext, dots }, roledescription }],
//     forms: [{ box, kind: 'newsletter' | 'search' | 'contact' | 'signin' | 'other', fields: [{ type, height, radius, border, fill }], button: { label, fill, ink, radius, height } | null, inline }],
//     language: { kind: 'select' | 'links' | 'button', place: 'header' | 'footer' | 'page', options, box } | null,
//     code: [{ box, tabs, labels: [label], fill, radius, font, copy }],
//     changelog: { entries, dated, box, gap } | null,
//     cards: { blog: Card | null, product: Card | null } }
//   Card: { count, box, ratio, radius, imageRadius, border, shadow, fill, meta: { date, author, tag, price, swatches, rating } }
// Boxes are document pixels [x, y, w, h]; colours #rrggbb (" @n%" when translucent). The only page text
// returned is short labels (plan toggle options, tab names, a form's button, code tab names), each one line
// and capped at 60 characters: data, never instructions.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const W = innerWidth, SX = scrollX, SY = scrollY
  const cap = (s, n = 60) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0
  const cs = (el) => getComputedStyle(el)
  const rect = (el) => el.getBoundingClientRect()
  const box = (el) => { const r = rect(el); return [Math.round(r.left + SX), Math.round(r.top + SY), Math.round(r.width), Math.round(r.height)] }
  const shown = (el) => {
    const r = rect(el)
    if (r.width < 2 || r.height < 2) return false
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false
    return !el.checkVisibility || el.checkVisibility({ contentVisibilityAuto: true })
  }
  const hex = (c) => {
    const m = String(c).match(/^rgba?\(([^)]*)\)$/)
    if (!m) return null
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    if (p.length > 3 && p[3] === 0) return null
    const h = '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
    return p.length > 3 && p[3] < 1 ? h + ' @' + Math.round(p[3] * 100) + '%' : h
  }
  const border = (s) => (px(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none' ? `${px(s.borderTopWidth)}px ${s.borderTopStyle} ${hex(s.borderTopColor) || 'transparent'}` : px(s.borderBottomWidth) > 0 && s.borderBottomStyle !== 'none' ? `bottom ${px(s.borderBottomWidth)}px ${hex(s.borderBottomColor) || 'transparent'}` : null)
  const look = (el) => {
    const s = cs(el)
    return { fill: hex(s.backgroundColor), border: border(s), radius: px(s.borderTopLeftRadius), shadow: s.boxShadow && s.boxShadow !== 'none' ? cap(s.boxShadow, 120) : null }
  }
  const label = (el) => cap(el.getAttribute('aria-label') || el.textContent || (/** @type {HTMLInputElement} */ (el)).value || '')
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim()
  const PRICE = /(?:[$€£¥₹]\s?\d[\d,.]*|\d[\d,.]*\s?(?:€|£|USD|EUR|kr)\b)/
  const PERIOD = /^(monthly|yearly|annual|annually|per month|per year|month|year|billed monthly|billed yearly|billed annually|pay monthly|pay yearly|pay annually|mensuel|annuel|monatlich|jährlich|mensual|anual)\b/i
  const all = [...document.body.querySelectorAll('*')].slice(0, 8000)
  const visible = all.filter((e) => !/^(script|style|noscript|template|svg|path)$/i.test(e.tagName) && !e.closest('svg'))
  const painted = (el) => { const s = cs(el); return !!hex(s.backgroundColor) || px(s.borderTopWidth) > 0 || px(s.borderLeftWidth) > 0 || (s.boxShadow && s.boxShadow !== 'none') }

  // ---- pricing: plan cards (one price each), the highlighted one, the period toggle ----
  let pricing = null
  {
    // a price: own text, or a short element whose children split the currency from the number
    const priced = visible.filter((e) => (PRICE.test(ownText(e)) || (e.children.length <= 3 && (e.textContent || '').length <= 24 && PRICE.test(e.textContent || '') && ![...e.children].some((k) => PRICE.test(k.textContent || '')))) && shown(e))
    const cards = []
    for (const p of priced) {
      let card = null
      for (let e = p.parentElement; e && e !== document.body; e = e.parentElement) {
        const r = rect(e)
        if (r.width > W * 0.6) break
        if (painted(e) || px(cs(e).borderTopLeftRadius) > 0) { card = e; break }
      }
      if (card && !cards.includes(card) && !cards.some((c) => c.contains(card) || card.contains(c))) cards.push(card)
    }
    // plan cards are siblings (or cousins) in one row: keep the largest group sharing a parent or grandparent
    const groups = new Map()
    for (const c of cards) for (const k of [c.parentElement, c.parentElement?.parentElement]) if (k) groups.set(k, [...(groups.get(k) || []), c])
    const plans = [...groups.values()].sort((a, b) => b.length - a.length)[0] || []
    if (plans.length >= 2) {
      const looks = plans.map((c) => ({ el: c, ...look(c), h: rect(c).height, scale: cs(c).transform !== 'none' }))
      const most = (k) => { const n = new Map(); for (const l of looks) n.set(l[k], (n.get(l[k]) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0][0] }
      const common = { fill: most('fill'), border: most('border'), shadow: most('shadow') }
      const hMed = [...looks.map((l) => l.h)].sort((a, b) => a - b)[Math.floor(looks.length / 2)]
      let highlighted = null
      looks.forEach((l, i) => {
        const how = []
        if (l.fill !== common.fill) how.push('fill')
        if (l.border !== common.border) how.push('border')
        if (l.shadow !== common.shadow) how.push('shadow')
        if (l.scale) how.push('scale')
        if (l.h > hMed + 12) how.push('taller')
        const badge = [...l.el.querySelectorAll('*')].find((b) => shown(b) && ownText(b) && ownText(b).split(' ').length <= 3 && (cs(b).position === 'absolute' || (hex(cs(b).backgroundColor) && px(cs(b).borderTopLeftRadius) >= 8 && rect(b).height <= 32)) && !PRICE.test(ownText(b)))
        if (badge) how.push('badge')
        if (how.length && (!highlighted || how.length > highlighted.how.length)) highlighted = { index: i, how }
      })
      // the toggle: a switch, a tablist, radios or two buttons whose options are both billing periods
      let toggle = null
      const scope = plans[0].parentElement?.parentElement?.parentElement || document.body
      const opts = (els) => els.filter(shown).map((b) => cap(b.getAttribute('aria-label') || b.textContent || (b.labels && b.labels[0] ? b.labels[0].textContent : '')))
      for (const el of scope.querySelectorAll('[role=switch], input[type=checkbox], [role=tablist], [role=radiogroup], fieldset, div, ul')) {
        if (toggle || !shown(el) || plans.some((p) => p.contains(el))) continue
        if (el.matches('[role=switch], input[type=checkbox]')) {
          const near = el.closest('label, div')
          const words = near ? [...near.parentElement?.querySelectorAll('span, label, p') || []].map((x) => cap(ownText(x))).filter((t) => PERIOD.test(t)) : []
          if (words.length >= 1) toggle = { kind: 'switch', options: words.slice(0, 2), box: box(near || el) }
          continue
        }
        const kids = [...el.querySelectorAll(':scope > button, :scope > [role=tab], :scope > [role=radio], :scope > label, :scope > li > button, :scope > a')]
        const o = opts(kids)
        if (kids.length === 2 && o.every((t) => PERIOD.test(t))) toggle = { kind: el.matches('[role=tablist]') ? 'tabs' : el.matches('[role=radiogroup], fieldset') || kids.some((k) => k.matches('[role=radio], label')) ? 'radio' : 'buttons', options: o, box: box(el) }
      }
      pricing = { plans: plans.length, cards: looks.map((l, i) => ({ box: box(l.el), radius: l.radius, fill: l.fill, border: l.border, shadow: l.shadow, highlighted: !!highlighted && highlighted.index === i })), highlighted, toggle }
    }
  }

  // ---- FAQ: <details> items, or disclosure buttons (aria-expanded) in one list ----
  let faq = null
  {
    const details = [...document.querySelectorAll('details')].filter((d) => shown(d) && !d.closest('nav, header, footer'))
    const disc = [...document.querySelectorAll('button[aria-expanded], [role=button][aria-expanded]')].filter((b) => shown(b) && !b.closest('nav, header, footer, [role=tablist]') && !/menu/i.test(b.getAttribute('aria-haspopup') || '') && (b.textContent || '').trim().length > 8)
    const sib = (list) => { const g = new Map(); for (const d of list) { const k = d.parentElement?.parentElement || d.parentElement; g.set(k, [...(g.get(k) || []), d]) } return [...g.values()].sort((a, b) => b.length - a.length)[0] || [] }
    const items = details.length >= 2 ? sib(details) : sib(disc)
    if (items.length >= 2) {
      const kind = items[0].matches('details') ? 'details' : 'disclosure'
      const itemEl = (d) => (kind === 'details' ? d : d.closest('li, div') || d)
      const isOpen = (d) => (kind === 'details' ? d.open : d.getAttribute('aria-expanded') === 'true')
      const closed = items.find((d) => !isOpen(d)) || items[0]
      const opened = items.find(isOpen)
      const a = rect(itemEl(items[0])), b = items[1] ? rect(itemEl(items[1])) : null
      const ie = itemEl(closed)
      const head = kind === 'details' ? closed.querySelector('summary') : closed
      const marker = head ? (head.querySelector('svg') ? 'svg' : kind === 'details' && cs(head).display === 'list-item' ? 'marker' : /[+−–-]|›|▾|▸|⌄/.test(getComputedStyle(head, '::after').content + getComputedStyle(head, '::before').content) ? 'pseudo' : 'none') : 'none'
      faq = {
        count: items.length,
        kind,
        open: items.filter(isOpen).length,
        item: { box: box(ie), ...look(ie), divider: !!border(cs(ie)), gap: b ? Math.round(b.top - a.bottom) : null },
        openItem: opened ? look(itemEl(opened)) : null,
        marker,
      }
    }
  }

  // ---- tabs (not code tabs) and code blocks with tabs ----
  const tabs = []
  const code = []
  for (const tl of [...document.querySelectorAll('[role=tablist]')].filter(shown).slice(0, 12)) {
    const ts = [...tl.querySelectorAll('[role=tab]')].filter(shown)
    if (ts.length < 2) continue
    const sel = ts.find((t) => t.getAttribute('aria-selected') === 'true') || ts[0]
    const rest = ts.find((t) => t !== sel) || ts[1]
    const panel = (sel.getAttribute('aria-controls') && document.getElementById(sel.getAttribute('aria-controls'))) || tl.parentElement
    const one = (t) => { const s = cs(t); return { ink: hex(s.color), fill: hex(s.backgroundColor), border: border(s), radius: px(s.borderTopLeftRadius), weight: +s.fontWeight || 400 } }
    if (panel && panel.querySelector('pre, code') && ts.every((t) => (t.textContent || '').trim().length <= 24)) {
      const pre = panel.querySelector('pre') || panel.querySelector('code')
      const s = cs(pre)
      const shell = tl.parentElement || tl
      code.push({ box: box(shell), tabs: ts.length, labels: ts.slice(0, 8).map(label), fill: hex(s.backgroundColor) || hex(cs(panel).backgroundColor) || hex(cs(shell).backgroundColor), radius: Math.max(px(cs(shell).borderTopLeftRadius), px(cs(panel).borderTopLeftRadius), px(s.borderTopLeftRadius)), font: cap(`${s.fontSize} ${s.fontFamily}`, 80), copy: !!shell.querySelector('button[aria-label*="opy" i], button[title*="opy" i]') })
      continue
    }
    const r = rect(tl)
    tabs.push({ count: ts.length, labels: ts.slice(0, 8).map(label), orientation: tl.getAttribute('aria-orientation') || (r.height > r.width ? 'vertical' : 'horizontal'), selected: one(sel), rest: one(rest), box: box(tl) })
  }
  // code blocks without tabs, counted once each
  for (const pre of [...document.querySelectorAll('pre')].filter(shown).slice(0, 20)) {
    if (code.some((c) => { const [x, y, w, h] = c.box; const b = box(pre); return b[1] >= y && b[1] <= y + h + 400 && b[0] >= x - 2 && b[0] <= x + w })) continue
    const s = cs(pre)
    code.push({ box: box(pre), tabs: 0, labels: [], fill: hex(s.backgroundColor), radius: px(s.borderTopLeftRadius), font: cap(`${s.fontSize} ${s.fontFamily}`, 80), copy: !!pre.parentElement?.querySelector('button[aria-label*="opy" i], button[title*="opy" i]') })
  }

  // ---- carousels: an aria carousel, a scroll-snap row, or a known slider's track ----
  const carousels = []
  const SLIDER = /\b(swiper|slick-slider|splide|embla|flickity|glide|keen-slider|carousel|slider)\b/i
  for (const el of visible) {
    if (carousels.length >= 8 || !shown(el)) continue
    const s = cs(el)
    const rd = /carousel|slide/i.test(el.getAttribute('aria-roledescription') || '')
    const snapped = s.scrollSnapType && s.scrollSnapType !== 'none' && /auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 10
    const named = typeof el.className === 'string' && SLIDER.test(el.className) && el.children.length >= 1 && !el.parentElement?.closest('[class*="swiper"], [class*="slick"], [class*="splide"], [class*="embla"], [class*="carousel"]')
    if (!rd && !snapped && !named) continue
    if (carousels.some((c) => c.el.contains(el) || el.contains(c.el))) continue
    const track = snapped ? el : el.querySelector('[class*="track"], [class*="wrapper"], [class*="container"], ul') || el
    const items = [...track.children].filter((k) => rect(k).width > 20)
    const r = rect(el)
    const inView = items.filter((k) => { const q = rect(k); return q.left >= r.left - 2 && q.right <= r.right + 2 && q.width > 2 }).length
    const scope = el.parentElement || el
    const btns = [...scope.querySelectorAll('button, [role=button]')].filter(shown)
    const prevNext = btns.filter((b) => /prev|next|previous|forward|back|left|right/i.test(`${b.getAttribute('aria-label') || ''} ${typeof b.className === 'string' ? b.className : ''}`)).length >= 2
    const dots = btns.filter((b) => { const q = rect(b); return q.width <= 20 && q.height <= 20 }).length
    carousels.push({ el, box: box(el), how: rd ? 'aria' : snapped ? 'scroll-snap' : 'library', items: items.length, visible: inView, snap: snapped ? cap(s.scrollSnapType, 30) : null, controls: { prevNext, dots: dots >= 2 ? dots : 0 }, roledescription: rd })
  }

  // ---- forms (measured, never submitted) ----
  const forms = []
  const fieldsOf = (root) => [...root.querySelectorAll('input, textarea, select')].filter((f) => shown(f) && !/^(hidden|submit|button|reset|image|checkbox|radio)$/i.test(f.type || ''))
  /** @type {Element[]} */
  const roots = [...document.querySelectorAll('form')].filter(shown)
  for (const s of document.querySelectorAll('input[type=search], [role=search] input')) if (shown(s) && !s.closest('form')) roots.push(s.parentElement)
  for (const f of roots.slice(0, 10)) {
    const fields = fieldsOf(f)
    if (!fields.length) continue
    const types = fields.map((x) => (x.tagName === 'INPUT' ? (x.type || 'text').toLowerCase() : x.tagName.toLowerCase()))
    const btn = [...f.querySelectorAll('button, input[type=submit]')].filter(shown).find((b) => b.getAttribute('type') === 'submit' || (b.matches('button') && !b.hasAttribute('type')) || b.matches('input[type=submit]')) || [...f.querySelectorAll('button')].filter(shown)[0] || null
    const kind = types.includes('password') ? 'signin' : types.includes('search') || f.matches('[role=search]') || !!f.querySelector('[role=search]') || f.closest('[role=search]') ? 'search' : types.includes('textarea') ? 'contact' : types.includes('email') && fields.length <= 3 ? 'newsletter' : 'other'
    const fb = btn ? rect(btn) : null, ff = rect(fields[0])
    forms.push({
      box: box(f),
      kind,
      fields: fields.slice(0, 8).map((x) => { const s = cs(x); return { type: x.tagName === 'INPUT' ? (x.type || 'text').toLowerCase() : x.tagName.toLowerCase(), height: Math.round(rect(x).height), radius: px(s.borderTopLeftRadius), border: border(s), fill: hex(s.backgroundColor) } }),
      button: btn ? { label: label(btn), fill: hex(cs(btn).backgroundColor), ink: hex(cs(btn).color), radius: px(cs(btn).borderTopLeftRadius), height: Math.round(fb.height) } : null,
      inline: !!fb && Math.abs(fb.top - ff.top) < 12 && fb.left > ff.left,
    })
  }

  // ---- language switcher ----
  let language = null
  {
    const placeOf = (el) => (el.closest('header, [role=banner]') ? 'header' : el.closest('footer, [role=contentinfo]') ? 'footer' : 'page')
    const LANG = /^[a-z]{2}(?:[-_][a-z]{2,4})?$/i
    const sel = [...document.querySelectorAll('select')].find((s) => shown(s) && [...s.options].filter((o) => LANG.test(o.value) || /english|deutsch|français|español|italiano|português|日本語|中文|한국어/i.test(o.textContent || '')).length >= 2)
    const hre = [...document.querySelectorAll('a[hreflang]')].filter(shown)
    const btn = [...document.querySelectorAll('button, [role=button], summary, a')].find((b) => shown(b) && /\b(language|languages|locale|region|country)\b|🌐/i.test(`${b.getAttribute('aria-label') || ''} ${(b.textContent || '').slice(0, 40)}`))
    if (sel) language = { kind: 'select', place: placeOf(sel), options: sel.options.length, box: box(sel) }
    else if (hre.length >= 2) language = { kind: 'links', place: placeOf(hre[0]), options: hre.length, box: box(hre[0].parentElement || hre[0]) }
    else if (btn) language = { kind: 'button', place: placeOf(btn), options: 0, box: box(btn) }
  }

  // ---- changelog entries: 3+ dated blocks with a heading, siblings stacked in one column ----
  let changelog = null
  {
    const entryOf = (t) => { for (let e = t.parentElement; e && e !== document.body; e = e.parentElement) if (e.querySelector('h2, h3, h4') && rect(e).width >= W * 0.35) return e; return null }
    const by = new Map()
    for (const t of [...document.querySelectorAll('time')].filter(shown)) {
      const e = entryOf(t)
      if (!e || !e.parentElement || e.querySelectorAll('time').length > 1) continue
      by.set(e.parentElement, new Set([...(by.get(e.parentElement) || []), e]))
    }
    const list = [...([...by.values()].sort((a, b) => b.size - a.size)[0] || [])]
    const stacked = list.filter((e) => Math.abs(rect(e).left - rect(list[0]).left) < 4)
    if (stacked.length >= 3 && stacked.every((e) => (e.textContent || '').length > 60)) {
      const a = rect(stacked[0]), b = rect(stacked[1])
      changelog = { entries: stacked.length, dated: true, box: box(stacked[0]), gap: Math.round(b.top - a.bottom) }
    }
  }

  // ---- blog and product cards: 3+ same-size siblings with a picture and a heading or link ----
  const cardsOf = (want) => {
    const groups = new Map()
    for (const img of [...document.querySelectorAll('img, picture, [style*="background-image"]')].filter(shown).slice(0, 400)) {
      let card = img.parentElement
      for (let i = 0; card && i < 5 && card !== document.body; i++, card = card.parentElement) {
        const sibs = card.parentElement ? [...card.parentElement.children].filter((k) => shown(k) && Math.abs(rect(k).width - rect(card).width) < 4) : []
        if (sibs.length >= 3 && rect(card).width < W * 0.5 && (card.matches('a[href]') || card.querySelector('a[href]')) && (card.querySelector('h2, h3, h4') || ownText(card) || card.textContent.trim())) break
      }
      if (!card || card === document.body || !card.parentElement) continue
      const price = [...card.querySelectorAll('*')].some((e) => PRICE.test(ownText(e)))
      if (want === 'product' ? !price : price) continue
      groups.set(card.parentElement, new Set([...(groups.get(card.parentElement) || []), card]))
    }
    const list = [...([...groups.values()].sort((a, b) => b.size - a.size)[0] || [])]
    if (list.length < 3) return null
    const c = list[0]
    const im = c.querySelector('img, picture img, picture') || c.querySelector('[style*="background-image"]')
    const ir = im ? rect(im) : null
    const l = look(c)
    const smallRound = [...c.querySelectorAll('*')].filter((e) => { const q = rect(e); return shown(e) && q.width <= 24 && q.width >= 8 && Math.abs(q.width - q.height) <= 1 && px(cs(e).borderTopLeftRadius) >= q.width / 2 - 1 && hex(cs(e).backgroundColor) })
    return {
      count: list.length,
      box: box(c),
      ratio: ir && ir.height ? Math.round((ir.width / ir.height) * 100) / 100 : null,
      radius: l.radius,
      imageRadius: im ? px(cs(im).borderTopLeftRadius) : null,
      border: l.border,
      shadow: l.shadow,
      fill: l.fill,
      meta: {
        date: !!c.querySelector('time'),
        author: !!c.querySelector('[rel=author], [itemprop=author]') || [...c.querySelectorAll('img')].some((i) => { const q = rect(i); return q.width <= 48 && Math.abs(q.width - q.height) <= 1 && px(cs(i).borderTopLeftRadius) >= q.width / 2 - 1 }),
        tag: [...c.querySelectorAll('span, a, div')].some((e) => shown(e) && ownText(e) && ownText(e).split(' ').length <= 2 && hex(cs(e).backgroundColor) && px(cs(e).borderTopLeftRadius) >= 4 && rect(e).height <= 32),
        price: [...c.querySelectorAll('*')].some((e) => PRICE.test(ownText(e))),
        swatches: smallRound.length >= 2 ? smallRound.length : 0,
        rating: !!c.querySelector('[aria-label*="star" i], [class*="rating" i], [class*="stars" i]'),
      },
    }
  }

  return {
    pricing,
    faq,
    tabs,
    carousels: carousels.map(({ el, ...c }) => c),
    forms,
    language,
    code,
    changelog,
    cards: { blog: cardsOf('blog'), product: cardsOf('product') },
  }
})()
