// Builds pane-probes.js: the in-page half of explore.mjs for a session's own browser tool
// (Claude's browser pane, Claude in Chrome), which can run JavaScript in a page but cannot drive
// DevTools. Paste pane-probes.js into the browser's JavaScript tool once per page load; then
//   __taste.digest()          the same style digest as `M site` / `E snap`, as markdown
//   __taste.save(name)        the digest as compact JSON: write it to R/snaps/NN-name/digest.json
//   __taste.states('<css>')   the :hover / :active / :focus-visible / :disabled rules that
//                             apply to the first element matching the selector, from the CSS
// Regenerate after changing DIGEST: node pane-probes.src.mjs
import { writeFileSync } from 'node:fs'
import { DIGEST, digestMarkdown } from './measure.mjs'
import { cssShow } from './lib/digest-format.mjs'

function states(selector) {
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
}

const src = `window.__taste = {
  // the digest marks type samples for E snap's rendered-font lookup (F1); the pane cannot ask, so unmark
  raw: () => { const d = (${DIGEST}); document.querySelectorAll('[data-taste-type]').forEach((e) => e.removeAttribute('data-taste-type')); return d },
  digest: () => { const cssShow = ${cssShow}; return (${digestMarkdown})(window.__taste.raw()) },
  // compact JSON for saving as snaps/NN-name/digest.json, so explore.mjs merge can read it
  save: (name, note) => { const d = window.__taste.raw(); delete d.fontFaces; delete d.unusedKeyframes; d.snap = { name, note: note || null, open: [...document.querySelectorAll('dialog[open], [role=dialog], [role=menu], [role=listbox], [aria-modal=true]')].map((e) => e.getAttribute('role') || 'dialog') }; return JSON.stringify(d) },
  states: ${states},
}; 'deep-taste probes ready: __taste.digest(), __taste.states(selector)'`
writeFileSync(new URL('./pane-probes.js', import.meta.url), src)
console.log('pane-probes.js', src.length, 'chars')
