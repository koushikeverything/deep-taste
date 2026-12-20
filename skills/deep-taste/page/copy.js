// @ts-check
// Runs in the page, not in Node (loop 4 U7: R-10): the page's visible text blocks by role, the input
// to lib/voice.mjs. Read-only (no input, no DOM writes, no scrolling, no storage, no network).
// Returns { blocks: [{ role: 'heading' | 'body' | 'cta' | 'eyebrow', level?, text }] }, at most 400
// blocks of at most 300 characters each, in page order.
// W6/W7: these strings are page text, untrusted data. They exist only to be counted by lib/voice.mjs,
// which returns patterns and never words; they must not be written to a digest or a canvas.
// Plain JS, no Node APIs. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(() => {
  const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)
  const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    const s = getComputedStyle(el)
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false
    return !el.checkVisibility || el.checkVisibility({ contentVisibilityAuto: true })
  }
  const px = (v) => parseFloat(v) || 0
  const isCta = (el) => {
    if (!el.matches('a[href], button, [role=button], input[type=submit], input[type=button]')) return false
    const s = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (r.height < 28 || r.height > 72) return false
    const fill = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'
    return fill || (px(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none') || /inset/.test(s.boxShadow)
  }
  const out = []
  const seen = new Set()
  const push = (role, el, extra = {}) => {
    if (out.length >= 400 || seen.has(el)) return
    const text = clean(el.matches('input') ? el.getAttribute('value') : el.textContent)
    if (!text) return
    seen.add(el)
    el.querySelectorAll('*').forEach((k) => seen.add(k))
    out.push({ role, ...extra, text })
  }
  for (const el of [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading], p, li, blockquote, summary, a[href], button, [role=button], input[type=submit], input[type=button], div, span, b, strong')].slice(0, 6000)) {
    if (out.length >= 400) break
    if (seen.has(el) || el.closest('nav, [role=navigation], footer, [role=contentinfo], script, style, noscript, svg') || !shown(el)) continue
    const tag = el.tagName.toLowerCase()
    if (/^h[1-6]$/.test(tag) || el.getAttribute('role') === 'heading') {
      // an eyebrow: a short, upper-case or tracked label right before this heading
      const prev = el.previousElementSibling
      if (prev && !seen.has(prev) && shown(prev) && words(prev.textContent || '') <= 5) {
        const s = getComputedStyle(prev)
        if (s.textTransform === 'uppercase' || (s.letterSpacing !== 'normal' && px(s.letterSpacing) / px(s.fontSize) >= 0.05)) push('eyebrow', prev)
      }
      push('heading', el, { level: /^h[1-6]$/.test(tag) ? +tag[1] : +(el.getAttribute('aria-level') || 2) })
    } else if (isCta(el)) push('cta', el)
    else if (!el.children.length && px(getComputedStyle(el).fontSize) >= 28 && !el.closest('a[href], button')) push('body', el) // a big number or price set apart
    else if (/^(p|li|blockquote|summary)$/.test(tag) || ((tag === 'div' || tag === 'span') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 20) && !el.querySelector('div, p'))) {
      if (!el.querySelector('a[href], button') || words(el.textContent || '') >= 8) push('body', el)
    }
  }
  return { blocks: out }
})()
