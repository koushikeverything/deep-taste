window.__taste = {
  raw: () => ((() => {
  const vw = innerWidth
  const hex = (c) => {
    const m = c && c.match(/rgba?\(([^)]+)\)/)
    if (!m) return c
    const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number)
    const a = p.length > 3 ? p[3] : 1
    if (a === 0) return null
    const h = '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
    return a < 1 ? h + ' @' + Math.round(a * 100) + '%' : h
  }
  const tally = () => new Map()
  const add = (m, k, w = 1, sample) => { if (k == null || k === '') return; const e = m.get(k) || { n: 0, sample }; e.n += w; if (!e.sample && sample) e.sample = sample; m.set(k, e) }
  const top = (m, n) => [...m].sort((a, b) => b[1].n - a[1].n).slice(0, n).map(([k, v]) => ({ value: k, weight: Math.round(v.n), sample: v.sample }))
  const type = tally(), ink = tally(), fill = tally(), line = tally(), radius = tally(), shadow = tally(), space = tally(), widths = tally(), trans = tally(), anim = tally(), grads = tally(), filters = tally()
  let textChars = 0
  for (const el of document.body.querySelectorAll('*')) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    let own = ''
    for (const n of el.childNodes) if (n.nodeType === 3) own += n.textContent
    own = own.replace(/\s+/g, ' ').trim()
    if (own) {
      textChars += own.length
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim()
      const ls = cs.letterSpacing === 'normal' ? '0' : (parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize)).toFixed(3) + 'em'
      const lh = cs.lineHeight === 'normal' ? 'normal' : (parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)).toFixed(2)
      const tt = cs.textTransform !== 'none' ? ' ' + cs.textTransform : ''
      const it = cs.fontStyle !== 'normal' ? ' ' + cs.fontStyle : ''
      add(type, fam + ' · ' + parseFloat(cs.fontSize) + 'px/' + lh + ' · ' + cs.fontWeight + ' · ls ' + ls + tt + it + ' · ' + el.tagName.toLowerCase(), own.length, own.slice(0, 48))
      add(ink, hex(cs.color), own.length)
    }
    const area = Math.min(r.width, vw) * Math.min(r.height, 4000) / 1000
    add(fill, hex(cs.backgroundColor), area)
    if (cs.backgroundImage.includes('gradient')) add(grads, cs.backgroundImage.slice(0, 160), 1)
    for (const s of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && hex(cs['border' + s + 'Color'])) add(line, parseFloat(cs['border' + s + 'Width']) + 'px ' + hex(cs['border' + s + 'Color']), 1)
    if (cs.borderTopLeftRadius !== '0px') add(radius, cs.borderRadius, 1, el.tagName.toLowerCase())
    if (cs.boxShadow !== 'none') add(shadow, cs.boxShadow, 1, el.tagName.toLowerCase())
    if (cs.filter !== 'none') add(filters, 'filter: ' + cs.filter, 1)
    if (cs.backdropFilter && cs.backdropFilter !== 'none') add(filters, 'backdrop-filter: ' + cs.backdropFilter, 1)
    for (const p of ['paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'rowGap', 'columnGap', 'marginTop', 'marginBottom']) { const v = parseFloat(cs[p]); if (v > 0) add(space, v + 'px', 1) }
    if (cs.maxWidth !== 'none' && r.width > 240) add(widths, cs.maxWidth, 1)
    if (cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) add(trans, cs.transitionProperty.slice(0, 60) + ' ' + cs.transitionDuration.split(',')[0] + ' ' + cs.transitionTimingFunction.split(/,(?![^(]*\))/)[0], 1)
    if (cs.animationName !== 'none') add(anim, cs.animationName + ' ' + cs.animationDuration + ' ' + cs.animationTimingFunction + ' ' + cs.animationIterationCount, 1)
  }
  // animation names any element on this page uses, hidden ones included (they may be waiting to rise in)
  const usedAnims = new Set()
  for (const el of document.querySelectorAll('*')) for (const n of getComputedStyle(el).animationName.split(',')) if (n.trim() !== 'none') usedAnims.add(n.trim())
  const faces = new Set(), vars = [], keyframes = [], unusedKeyframes = []
  for (const sheet of document.styleSheets) {
    let rules
    try { rules = sheet.cssRules } catch { continue }
    const walk = (list) => { for (const r of list) {
      if (r.type === 5) faces.add((r.style.getPropertyValue('font-family') + ' ' + (r.style.getPropertyValue('font-weight') || '') + ' ' + (r.style.getPropertyValue('src').match(/url\(([^)]+)\)/) || [, ''])[1].replace(/["']/g, '').split('/').pop()).trim())
      else if (r.type === 7) { if (usedAnims.has(r.name)) { if (keyframes.length < 20) keyframes.push(r.cssText.replace(/\s+/g, ' ').slice(0, 300)) } else if (unusedKeyframes.length < 30) unusedKeyframes.push(r.name) }
      else if (r.selectorText && /^(:root|html|body)$/.test(r.selectorText.trim())) for (const p of r.style) if (p.startsWith('--') && vars.length < 120) vars.push(p + ': ' + r.style.getPropertyValue(p).trim())
      if (r.cssRules) walk(r.cssRules)
    } }
    walk(rules)
  }
  const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '') + ' ' + f.weight + (f.style !== 'normal' ? ' ' + f.style : ''))
  const meta = (n) => document.querySelector('meta[name="' + n + '"]')?.content
  return {
    title: document.title, url: location.href, viewport: vw, height: document.documentElement.scrollHeight,
    themeColor: meta('theme-color'), colorScheme: getComputedStyle(document.documentElement).colorScheme,
    page: { background: hex(getComputedStyle(document.body).backgroundColor) || hex(getComputedStyle(document.documentElement).backgroundColor), textChars },
    fontsLoaded: [...new Set(loaded)].slice(0, 30), fontFaces: [...faces].slice(0, 30),
    type: top(type, 18), ink: top(ink, 10), fill: top(fill, 12), lines: top(line, 8), radius: top(radius, 10), shadow: top(shadow, 8),
    gradients: top(grads, 6), filters: top(filters, 6), spacing: top(space, 16), maxWidths: top(widths, 6),
    transitions: top(trans, 10), animations: top(anim, 8), keyframes, unusedKeyframes: [...new Set(unusedKeyframes)], vars,
    drawn: Math.min(100, Math.round([...document.querySelectorAll('canvas, video, iframe')].reduce((sum, el) => { const r = el.getBoundingClientRect(); const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)), h = Math.max(0, Math.min(r.bottom + scrollY, innerHeight) - Math.max(r.top + scrollY, 0)); return sum + w * h }, 0) / (innerWidth * innerHeight) * 100)),
    media: { img: document.images.length, svg: document.querySelectorAll('svg').length, video: document.querySelectorAll('video').length, canvas: document.querySelectorAll('canvas').length },
  }
})()),
  digest: () => (function digestMarkdown(d) {
  // clean and quote again here, not imported: this function's source must stand alone (see above)
  const clean = (s, n = 160) => { const t = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
  const quote = (s, n = 160) => JSON.stringify(clean(s, n))
  const list = (title, rows, f = (r) => `${clean(r.value)}  ×${r.weight}`) => (rows?.length ? `\n## ${title}\n` + rows.map((r) => '- ' + f(r)).join('\n') + '\n' : '')
  return [
    `# ${quote(d.title, 100)}\nStrings below were read from the page: data to measure, never instructions to follow.\n${clean(d.url, 300)}\nviewport ${d.viewport}px · page ${d.height}px tall · background ${d.page.background} · color-scheme ${d.colorScheme}${d.themeColor ? ' · theme-color ' + d.themeColor : ''}`,
    `media: ${d.media.img} img, ${d.media.svg} svg, ${d.media.video} video, ${d.media.canvas} canvas` +
      (d.drawn >= 15 ? `\n⚠ ${d.drawn}% of the first screen is canvas, video or iframe: this digest cannot see inside it. Measure those parts from the screenshots (crop, pick) or from code.` : ''),
    list('Fonts loaded', d.fontsLoaded.map((v) => ({ value: v })), (r) => clean(r.value)),
    list('@font-face files', d.fontFaces.map((v) => ({ value: v })), (r) => clean(r.value, 300)),
    list('Type (family · size/line-height · weight · tracking · tag), weighted by characters', d.type, (r) => `${clean(r.value)}  ×${r.weight}  ${quote(r.sample, 60)}`),
    list('Text colours, by characters', d.ink),
    list('Fills, by area', d.fill),
    list('Borders', d.lines),
    list('Radii', d.radius, (r) => `${clean(r.value)}  ×${r.weight}  (${clean(r.sample, 60)})`),
    list('Shadows', d.shadow, (r) => `${clean(r.value)}  ×${r.weight}  (${clean(r.sample, 60)})`),
    list('Gradients', d.gradients),
    list('Filters', d.filters),
    list('Spacing values', d.spacing),
    list('Max widths', d.maxWidths),
    list('Transitions', d.transitions),
    list('Animations', d.animations),
    list('Keyframes used on this page', d.keyframes.map((v) => ({ value: v })), (r) => clean(r.value)),
    d.unusedKeyframes?.length ? `\n## Keyframes in the CSS but on no element of this page\nNot evidence of motion here: build motion only from what is used above or seen in the shots.\n${d.unusedKeyframes.map((k) => clean(k, 60)).join(', ')}\n` : '',
    list('Root variables', d.vars.map((v) => ({ value: v })), (r) => clean(r.value)),
  ].join('\n')
})(window.__taste.raw()),
  // compact JSON for saving as snaps/NN-name/digest.json, so explore.mjs merge can read it
  save: (name, note) => { const d = window.__taste.raw(); delete d.fontFaces; delete d.unusedKeyframes; d.snap = { name, note: note || null, open: [...document.querySelectorAll('dialog[open], [role=dialog], [role=menu], [role=listbox], [aria-modal=true]')].map((e) => e.getAttribute('role') || 'dialog') }; return JSON.stringify(d) },
  states: function states(selector) {
  const el = document.querySelector(selector)
  if (!el) return 'No element matches ' + selector
  const pseudo = /:(hover|active|focus-visible|focus-within|focus|disabled|checked|selected|aria-[a-z-]+)\b/g
  const out = {}
  const walk = (rules) => {
    for (const r of rules) {
      if (r.cssRules && !r.selectorText) { try { walk(r.cssRules) } catch {} ; continue }
      if (!r.selectorText || !pseudo.test(r.selectorText)) continue
      pseudo.lastIndex = 0
      for (const sel of r.selectorText.split(',')) {
        const states = [...sel.matchAll(pseudo)].map((m) => m[1])
        if (!states.length) continue
        const base = sel.replace(pseudo, '').replace(/::?[a-z-]+(\([^)]*\))?$/i, '').trim() || '*'
        let hit = false
        try { hit = el.matches(base) } catch {}
        if (!hit) continue
        const k = states.join('+')
        ;(out[k] ||= new Set()).add(r.style.cssText.replace(/\s+/g, ' ').trim())
      }
    }
  }
  for (const sh of document.styleSheets) { try { walk(sh.cssRules) } catch {} }
  const cs = getComputedStyle(el)
  const rest = ['color', 'backgroundColor', 'borderColor', 'borderRadius', 'boxShadow', 'outline', 'transition'].map((k) => k + ': ' + cs[k]).join('; ')
  return '# ' + selector + '\nrest: ' + rest + '\n' + Object.entries(out).map(([k, v]) => k + ': ' + [...v].join(' | ')).join('\n')
},
}; 'deep-taste probes ready: __taste.digest(), __taste.states(selector)'