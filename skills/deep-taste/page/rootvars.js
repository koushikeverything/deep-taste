// @ts-check
// Runs in the page: the custom properties declared on :root, html or body, with the value each one
// has right now (computed), so a light pass and a dark pass can be compared. The digest's own `vars`
// lists every declaration in the CSS text, including ones inside a media query that does not apply.
(() => {
  const names = new Set()
  const walk = (list) => { for (const r of list) {
    if (r.selectorText && /^(:root|html|body)$/.test(r.selectorText.trim())) for (const p of r.style) if (p.startsWith('--')) names.add(p)
    if (r.cssRules) walk(r.cssRules)
  } }
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules) } catch {} }
  const root = getComputedStyle(document.documentElement), body = getComputedStyle(document.body)
  return [...names].slice(0, 120).map((n) => n + ': ' + (root.getPropertyValue(n).trim() || body.getPropertyValue(n).trim()))
})()
