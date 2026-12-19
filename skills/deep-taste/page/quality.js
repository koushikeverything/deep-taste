// @ts-check
// Runs in the page, not in Node (loop 4 U7: R-11): the raw inputs of the quality signals, for
// lib/quality.mjs. Read-only: computed styles, the Performance timeline's resource entries (already
// loaded, nothing is fetched) and readable stylesheets; no input, no DOM writes, no scrolling, no pixels.
// Returns
//   { pairs: [{ role, fg, bg, size, weight, count }],      // text colour over the colour behind it
//     fonts: { files: [format], faces },                   // one entry per font file loaded; loaded @font-face count
//     images: [format],                                    // per visible <img>, from currentSrc
//     drawn: { area, firstScreen },                        // canvas, video, Lottie, Rive, model and large inline SVG area, ÷ page and ÷ first screen
//     focus: { rules } | null }                            // :focus / :focus-visible rules in readable sheets (null: none readable)
// Colours are #rrggbb, composited (text alpha over its background, translucent fills over what is behind).
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const W = innerWidth, H = innerHeight
  const cs = (el) => getComputedStyle(el)
  const px = (v) => parseFloat(v) || 0
  const rgba = (c) => {
    const m = c && String(c).match(/^(?:rgba?\(([^)]*)\)|color\(srgb ([^)]*)\))$/)
    if (!m) return null
    const [b, alpha] = (m[1] || m[2]).split('/')
    const p = b.split(/[\s,]+/).filter(Boolean).map(Number)
    const rgb = m[1] ? p.slice(0, 3) : p.slice(0, 3).map((v) => v * 255)
    const a = alpha != null ? parseFloat(alpha) : m[1] && p.length > 3 ? p[3] : 1
    return [...rgb.map((v) => Math.min(255, Math.max(0, v))), a]
  }
  const hexOf = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1)
  const scheme = cs(document.documentElement).colorScheme || ''
  const BASE = /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches) ? [18, 18, 18, 1] : [255, 255, 255, 1]
  const behind = (el) => {
    const layers = []
    for (let e = el; e; e = e.parentElement) {
      const c = rgba(cs(e).backgroundColor)
      if (c && c[3] > 0) {
        layers.push(c)
        if (c[3] >= 1) break
      }
    }
    let out = layers.length && layers[layers.length - 1][3] >= 1 ? layers.pop() : BASE
    while (layers.length) out = over(layers.pop(), out)
    return out
  }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return null
    const s = cs(el)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return null
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) return null
    return r
  }
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
  const isButton = (el) => el.matches('a[href], button, [role=button]') && (rgba(cs(el).backgroundColor)?.[3] ?? 0) > 0.5
  const roleOf = (el) => {
    const t = el.tagName.toLowerCase()
    if (/^h1$/.test(t)) return 'h1'
    if (/^h[23]$/.test(t)) return 'h2-h3'
    if (el.closest('a[href], button, [role=button]')) return isButton(el.closest('a[href], button, [role=button]')) ? 'button' : el.closest('nav, header') ? 'nav' : 'link'
    if (el.closest('footer, [role=contentinfo]')) return 'footer'
    return px(cs(el).fontSize) < 14 ? 'small' : 'body'
  }
  /** pairs: per role, the colour pair that sets the most characters */
  const tally = new Map()
  for (const el of [...document.body.querySelectorAll('*')].slice(0, 6000)) {
    if (/^(script|style|noscript|template|svg)$/i.test(el.tagName) || el.closest('svg') || !ownText(el) || !shown(el)) continue
    const s = cs(el)
    const fg = rgba(s.color)
    if (!fg || fg[3] === 0) continue
    if (/text/.test(s.backgroundClip || '') || /text/.test(/** @type {any} */ (s).webkitBackgroundClip || '')) continue
    const bg = behind(el)
    const fgc = fg[3] < 1 ? over(fg, bg) : fg
    const role = roleOf(el)
    const chars = [...el.childNodes].filter((n) => n.nodeType === 3).reduce((n, t) => n + t.textContent.trim().length, 0)
    const key = role + '|' + hexOf(fgc) + '|' + hexOf(bg)
    const e = tally.get(key) || { role, fg: hexOf(fgc), bg: hexOf(bg), size: Math.round(px(s.fontSize) * 100) / 100, weight: +s.fontWeight || 400, count: 0, chars: 0 }
    e.count++
    e.chars += chars
    tally.set(key, e)
  }
  const best = new Map()
  for (const e of tally.values()) if (!best.has(e.role) || best.get(e.role).chars < e.chars) best.set(e.role, e)
  const order = ['h1', 'h2-h3', 'body', 'small', 'link', 'nav', 'button', 'footer']
  const pairs = [...best.values()].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role)).map(({ chars, ...e }) => e)
  // fonts: files from the resource timeline (already loaded); faces from document.fonts
  const files = []
  try {
    for (const r of performance.getEntriesByType('resource')) {
      const m = String(r.name).split(/[?#]/)[0].match(/\.(woff2|woff|ttf|otf|eot)$/i)
      if (m) files.push(m[1].toLowerCase())
    }
  } catch {}
  let faces = 0
  try { for (const f of document.fonts) if (f.status === 'loaded') faces++ } catch {}
  // image formats per visible <img>
  const images = []
  for (const im of [...document.images].slice(0, 400)) {
    if (!shown(im)) continue
    const src = String(im.currentSrc || im.getAttribute('src') || '')
    const d = src.match(/^data:image\/([a-z0-9+.-]+)/i)
    const m = src.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)
    const f = (d ? d[1] : m ? m[1] : 'other').toLowerCase().replace('svg+xml', 'svg').replace('jpeg', 'jpg')
    images.push(/^(jpg|png|webp|avif|gif|svg|jxl|bmp|ico)$/.test(f) ? f : 'other')
  }
  // drawn share: run-time-drawn media over the page and over the first screen
  const pageArea = Math.max(1, Math.max(document.documentElement.scrollWidth, W) * Math.max(document.documentElement.scrollHeight, H))
  let area = 0, first = 0
  for (const el of document.querySelectorAll('canvas, video, lottie-player, dotlottie-player, rive-canvas, model-viewer, spline-viewer, svg')) {
    if (el.tagName.toLowerCase() === 'svg' && el.parentElement?.closest('svg')) continue
    const r = shown(el)
    if (!r) continue
    if (el.tagName.toLowerCase() === 'svg' && (r.width < 200 || r.height < 200)) continue
    area += r.width * r.height
    first += Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0))
  }
  // focus styles in readable stylesheets
  let readable = 0, rules = 0
  const walk = (list, depth) => {
    for (const r of list) {
      if (r.selectorText) { if (/:focus(-visible|-within)?\b/.test(r.selectorText)) rules++ }
      else if (r.cssRules && depth < 6) try { walk(r.cssRules, depth + 1) } catch {}
    }
  }
  for (const sh of document.styleSheets) try { walk(sh.cssRules, 0); readable++ } catch {}
  return { pairs, fonts: { files, faces }, images, drawn: { area: Math.round((area / pageArea) * 1000) / 1000, firstScreen: Math.round((Math.min(first, W * H) / (W * H)) * 1000) / 1000 }, focus: readable ? { rules } : null }
})()
