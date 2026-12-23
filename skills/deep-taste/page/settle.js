// @ts-check
// Runs in the page, not in Node: scroll through once so lazy images and in-view reveals have run, then back to the top.
// 1.4.3 (A-09): right after a load the page's own reveal code may not be running yet, and one pass at a fixed pace left
// whole sections at opacity 0. So the blocks still hidden are visited again, each until it shows, for 3 rounds and 8 s
// at most, and the one-off transitions under way are let finish. Slides that fade over a shown one are not waited for.
// once: only the pass itself, as before 1.4.3 (a signed-in product, where scrolling to a thing again can mark it seen).
// Called as (SETTLE)(): the page's height, 20000 at most; with count, nothing scrolls and the number of hidden blocks is returned.
// Plain JS, no Node APIs, no DOM writes. Loaded by lib/page.mjs and passed to Runtime.evaluate as one expression.
(async (count, once) => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms))
  const H = () => document.documentElement.scrollHeight
  const to = (y) => scrollTo({ left: 0, top: y, behavior: 'instant' }) // a page can ask for smooth scrolling, which never gets there in one step
  const box = (e) => e.getBoundingClientRect()
  const unseen = (e) => +getComputedStyle(e).opacity < 0.05
  /** blocks of the page's flow, wide and tall enough to matter, that are transparent and hold something */
  const hidden = () => {
    const out = []
    for (const e of [...document.querySelectorAll('body *')].slice(0, 8000)) {
      if (!unseen(e) || out.some((o) => o.contains(e))) continue
      const cs = getComputedStyle(e), r = box(e)
      if (!/^(static|relative)$/.test(cs.position) || r.width < innerWidth * 0.4 || r.height < 40 || r.left >= innerWidth || r.right <= 0 || r.top + scrollY > 20000) continue
      if (e.closest('[aria-hidden=true], [inert], dialog, [role=dialog], svg') || !((e.textContent || '').trim() || e.querySelector('img, picture, video, canvas, svg'))) continue
      const over = [...(e.parentElement?.children ?? [])].slice(0, 40).some((o) => { if (o === e || unseen(o)) return false; const q = box(o); return Math.min(q.right, r.right) - Math.max(q.left, r.left) > r.width * 0.8 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > r.height * 0.8 })
      if (!over) out.push(e)
      if (out.length >= 60) break
    }
    return out
  }
  if (count) return hidden().length
  for (let y = 0; y < Math.min(H(), 20000); y += innerHeight * 0.8) { to(y); await s(160) }
  const t0 = performance.now(), left = () => performance.now() - t0 < 8000
  // a round that shows nothing ends it, unless the page is so new that its code may not have started
  for (let round = 0, was = Infinity; !once && round < 3 && left(); round++) {
    const wait = hidden()
    if (!wait.length || (wait.length >= was && performance.now() > 9000)) break
    was = wait.length
    for (const e of wait) {
      if (!left()) break
      if (!unseen(e)) continue
      to(Math.max(0, box(e).top + scrollY - innerHeight * 0.35))
      for (let i = 0; i < 4 + round * 4 && unseen(e); i++) await s(100)
    }
  }
  // the fades that this started (an endless animation is no fade)
  const fading = () => document.getAnimations().some((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime) && a.timeline === document.timeline)
  for (let i = 0; !once && i < 12 && fading(); i++) await s(100)
  to(0)
  await s(600)
  return Math.min(H(), 20000)
})
