// @ts-check
// Runs in the page: the first screen's actions worth a state shot, up to n (about half with a fill or
// border, the rest without). Called as (TARGETS)(n). Keeps the elements in window.__tasteTargets so the
// later state shots (focus, press) find the same ones.
(n) => {
    const seen = new Set(), out = [], els = []
    const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 16 && r.height > 12 && r.width < 600 && r.top >= 0 && r.bottom <= innerHeight && cs.visibility !== 'hidden' && +cs.opacity > 0 }
    const filled = (el) => { const cs = getComputedStyle(el); return !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0 }
    const all = [...document.querySelectorAll('a[href], button')].filter((el) => vis(el) && !el.matches(':disabled, [aria-disabled=true]'))
    const pick = (list, k) => { for (const el of list) { if (out.length >= n || k <= 0) break; const key = el.textContent.trim().slice(0, 30); if (!key || seen.has(key)) continue; seen.add(key); k--; const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      els.push(el)
      out.push({ x: r.x, y: r.y, w: r.width, h: r.height, label: key, transition: cs.transitionDuration === '0s' ? 'no transition' : cs.transitionProperty.slice(0, 50) + ' ' + cs.transitionDuration.split(',')[0] + ' ' + cs.transitionTimingFunction.split(/,(?![^(]*\))/)[0] }) } }
    pick(all.filter(filled), Math.ceil(n / 2))
    pick(all.filter((el) => !filled(el)), Math.floor(n / 2))
    // @ts-ignore: a page global the state shots read back
    window.__tasteTargets = els
    return out
  }
