// 1.5.1: signs that a page moves, counted after it was scrolled through: what sticks, runs, plays, comes in, is drawn, or is
// held by a script. Read-only; numbers only. A page with none of them may still move (lib/motion.mjs is what tells).
() => {
  const seen = (/** @type {Element} */ e) => { const r = e.getBoundingClientRect(); return r.width >= 8 && r.height >= 8 }
  let stick = 0, held = 0, films = 0, scenes = 0
  for (const e of [...document.querySelectorAll('body *')].slice(0, 6000)) {
    if (e.closest('header, nav, [role=banner]')) continue
    const cs = getComputedStyle(e)
    // a block that sticks, with room to do so
    if (cs.position === 'sticky' && seen(e) && (e.parentElement?.getBoundingClientRect().height ?? 0) > e.getBoundingClientRect().height + 80) stick++
    const own = /** @type {HTMLElement} */ (e).style
    if (own && (/translate|matrix|scale|rotate/.test(own.transform) || own.opacity || /transform|opacity/.test(own.willChange)) && seen(e)) held++
  }
  for (const v of document.querySelectorAll('video')) if ((v.autoplay || !v.paused) && seen(v)) films++
  for (const c of document.querySelectorAll('canvas')) { const r = c.getBoundingClientRect(); if (r.width * r.height > innerWidth * innerHeight * 0.1) scenes++ }
  const on = new Set(), once = new Set()
  for (const a of document.getAnimations()) {
    const f = /** @type {any} */ (a.effect)
    if (!f?.target || f.pseudoElement || !seen(f.target) || 'transitionProperty' in a) continue
    ;(f.getComputedTiming().iterations === Infinity ? on : once).add(f.target)
  }
  return { stick, runs: on.size, enters: once.size, films, scenes, held: held >= 3 ? held : 0 }
}
