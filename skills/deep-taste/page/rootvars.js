// @ts-check
// Runs in the page: the custom properties declared on :root, html or body, with the value each one
// has right now (computed), so a light pass and a dark pass can be compared. The digest's own `vars`
// lists every declaration in the CSS text, including ones inside a media query that does not apply.
(() => {
  const names = new Set()
  // C7: nested :root declarations and @import-ed sheets count too
  const rootSel = (r) => { for (let p = r; p; p = p.parentRule) { const s = p.selectorText?.trim(); if (s && s !== '&') return /^(:root|html|body)$/.test(s) } return false }
  const sheets = [...document.styleSheets]
  const walk = (list) => { for (const r of list) {
    if (r.type === 3 && r.styleSheet) { sheets.push(r.styleSheet); continue }
    if (r.style && (r.selectorText ? /^(:root|html|body)$/.test(r.selectorText.trim()) : rootSel(r))) for (const p of r.style) if (p.startsWith('--')) names.add(p)
    if (r.cssRules) walk(r.cssRules)
  } }
  for (let i = 0; i < sheets.length && i < 200; i++) { try { walk(sheets[i].cssRules) } catch {} }
  const root = getComputedStyle(document.documentElement), body = getComputedStyle(document.body)
  return [...names].slice(0, 120).map((n) => n + ': ' + (root.getPropertyValue(n).trim() || body.getPropertyValue(n).trim()))
})()
